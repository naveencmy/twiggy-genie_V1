import { createHash, randomInt, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type OrderStatus } from "../../../../generated/prisma/client.js";
import type {
  AuthPort,
  AuditPort,
  DbPort,
  IdempotencyPort,
  McpAuthContext,
  McpCoreDeps,
} from "../../../../packages/mcp-core/src/index.js";
import { evaluateAgentIamPolicy } from "../security/agentIamPolicy.js";
import { generateOrderTitle } from "../utils/orderTitle.js";
import { executeVerifiedAutoRefund } from "../services/cancellationPolicy.js";

let prismaInstance: PrismaClient | null = null;
function getPrisma(): PrismaClient {
  if (prismaInstance) return prismaInstance;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured.");
  const adapter = new PrismaPg({ connectionString });
  prismaInstance = new PrismaClient({ adapter });
  return prismaInstance;
}

const idempotencyCache = new Map<string, { value: Record<string, unknown>; expiresAt: number }>();

export function createPrismaMcpDeps(): McpCoreDeps {
  const prisma = getPrisma();

  const db: DbPort = {
    async searchRestaurants({ city, query, cuisine, maxPrice, minRating }) {
      return prisma.restaurant.findMany({
        where: {
          city: { equals: city, mode: "insensitive" },
          ...(cuisine ? { cuisine: { contains: cuisine, mode: "insensitive" } } : {}),
          ...(maxPrice ? { price_band: { lte: maxPrice } } : {}),
          ...(minRating ? { rating: { gte: minRating } } : {}),
          ...(query
            ? {
                OR: [
                  { name: { contains: query, mode: "insensitive" } },
                  { cuisine: { contains: query, mode: "insensitive" } },
                  { description: { contains: query, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        take: 15,
        orderBy: { rating: "desc" },
      });
    },

    async getRestaurantMenu({ restaurantId, maxPrice, maxSpice }) {
      const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId } });
      if (!restaurant) return null;
      const dishes = await prisma.dish.findMany({
        where: {
          restaurant_id: restaurant.id,
          ...(maxPrice ? { price: { lte: maxPrice } } : {}),
          ...(typeof maxSpice === "number" ? { spice_level: { lte: maxSpice } } : {}),
        },
        include: { restaurant: true },
        take: 25,
        orderBy: { rating: "desc" },
      });
      return { restaurant, dishes };
    },

    async getDishById(dishId) {
      return prisma.dish.findUnique({
        where: { id: dishId },
        include: { restaurant: true },
      });
    },

    async upsertCartItem({ userId, dishId, restaurantId, quantity }) {
      await prisma.cartItem.upsert({
        where: { userId_dishId: { userId, dishId } },
        update: { quantity: { increment: quantity }, restaurantId },
        create: { userId, dishId, restaurantId, quantity },
      });
    },

    async getCartItems(userId) {
      return prisma.cartItem.findMany({
        where: { userId },
        include: { dish: { include: { restaurant: true } } },
      });
    },

    async createOrderConfirmation({ userId, cartHash, totalAmount, requiresHighValueAck, expiresAt }) {
      return prisma.orderConfirmation.create({
        data: { userId, cartHash, totalAmount, requiresHighValueAck, expiresAt },
      });
    },

    async placeOrderTransaction({ userId, confirmationId, highValueAck, computeCartHash, computeEtaMins }) {
      return prisma.$transaction(async (tx) => {
        const confirmation = await tx.orderConfirmation.findUnique({
          where: { confirmationId },
        });
        if (!confirmation || confirmation.userId !== userId) {
          throw new Error("CONFIRMATION_INVALID:Invalid confirmation ID.");
        }
        if (confirmation.used) {
          throw new Error("CONFIRMATION_USED:Confirmation has already been used.");
        }
        if (confirmation.expiresAt.getTime() < Date.now()) {
          throw new Error("CONFIRMATION_EXPIRED:Confirmation preview expired.");
        }
        if (confirmation.requiresHighValueAck && !highValueAck) {
          throw new Error("HIGH_VALUE_ACK_REQUIRED:Explicit high_value_ack=true is required.");
        }

        const cartItems = await tx.cartItem.findMany({
          where: { userId },
          include: { dish: { include: { restaurant: true } } },
        });
        if (cartItems.length === 0) {
          throw new Error("EMPTY_CART:Cannot place order with an empty cart.");
        }

        const currentHash = computeCartHash(
          cartItems.map((ci) => ({
            dishId: ci.dishId,
            quantity: ci.quantity,
            price: ci.dish.price,
          }))
        );
        if (currentHash !== confirmation.cartHash) {
          throw new Error("CART_TAMPERED:Cart changed after preview_order.");
        }

        const user = await tx.user.findUnique({ where: { id: userId } });
        if (!user) throw new Error("USER_NOT_FOUND:User not found.");

        const subtotal = cartItems.reduce((s, ci) => s + ci.dish.price * ci.quantity, 0);
        const uniqueRest = Array.from(new Set(cartItems.map((ci) => ci.restaurantId)));
        const deliveryFee = 35 + Math.max(0, uniqueRest.length - 1) * 15;
        const gst = Math.round(subtotal * 0.05);
        const total = subtotal + gst + deliveryFee;
        const primaryRest = cartItems[0].dish.restaurant;
        const restaurantName =
          uniqueRest.length === 1
            ? primaryRest.name
            : `${primaryRest.name} + ${uniqueRest.length - 1} more`;
        const maxPrep = Math.max(...cartItems.map((ci) => ci.dish.prep_minutes));
        const etaMins = computeEtaMins({
          prepTimeMins: maxPrep,
          restaurantLat: primaryRest.lat,
          restaurantLng: primaryRest.lng,
          userLat: user.lat,
          userLng: user.lng,
        });
        const nowIso = new Date().toISOString();
        const orderId = `ORD-${randomInt(100000, 999999)}`;
        const title = generateOrderTitle(
          cartItems.map((ci) => ({ name: ci.dish.name, quantity: ci.quantity })),
          { diet: user.diet, allergens: user.allergens }
        );

        await tx.orderConfirmation.update({
          where: { confirmationId },
          data: { used: true },
        });
        await tx.cartItem.deleteMany({ where: { userId } });

        return tx.order.create({
          data: {
            id: orderId,
            userId,
            title,
            restaurantName,
            itemsJson: cartItems.map((ci) => ({
              dishId: ci.dishId,
              name: ci.dish.name,
              restaurantId: ci.restaurantId,
              restaurantName: ci.dish.restaurant.name,
              quantity: ci.quantity,
              unitPrice: ci.dish.price,
            })),
            subtotal,
            gst,
            deliveryFee,
            totalAmount: total,
            status: "PLACED" as OrderStatus,
            etaMins,
            statusTimeline: { PLACED: nowIso },
          },
        });
      });
    },

    async getOrderById(orderId) {
      return prisma.order.findUnique({ where: { id: orderId } });
    },

    async cancelOrder({ orderId, userId, reason }) {
      const outcome = await executeVerifiedAutoRefund(prisma, {
        orderId,
        authenticatedUserId: userId,
        reason,
      });
      return outcome as unknown as Record<string, unknown>;
    },
  };

  const auth: AuthPort = {
    async verifyBearerToken(authHeader): Promise<McpAuthContext | null> {
      if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
      const token = authHeader.slice(7).trim();
      if (!token) return null;
      const requestId = randomUUID();

      if (token.startsWith("tg_mcp_")) {
        const keyHash = createHash("sha256").update(token).digest("hex");
        const apiKey = await prisma.mcpApiKey.findUnique({
          where: { keyHash },
          include: { user: true },
        });
        if (!apiKey || apiKey.revokedAt || !apiKey.user) return null;
        prisma.mcpApiKey
          .update({ where: { id: apiKey.id }, data: { lastUsedAt: new Date() } })
          .catch(() => {});
        return {
          user: {
            id: apiKey.user.id,
            email: apiKey.user.email,
            name: apiKey.user.name,
            city: apiKey.user.city,
            lat: apiKey.user.lat,
            lng: apiKey.user.lng,
            diet: apiKey.user.diet,
            allergens: apiKey.user.allergens,
            defaultBudget: apiKey.user.defaultBudget,
          },
          agentRole: "TwiggyOrderingAgent",
          requestId,
        };
      }

      const secret = process.env.JWT_SECRET?.trim();
      if (!secret) return null;
      try {
        const decoded = jwt.verify(token, secret) as { sub?: string; agentRole?: string };
        if (!decoded.sub) return null;
        const user = await prisma.user.findUnique({ where: { id: decoded.sub } });
        if (!user) return null;
        return {
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            city: user.city,
            lat: user.lat,
            lng: user.lng,
            diet: user.diet,
            allergens: user.allergens,
            defaultBudget: user.defaultBudget,
          },
          agentRole: decoded.agentRole || "TwiggyOrderingAgent",
          requestId,
        };
      } catch {
        return null;
      }
    },

    evaluateAgentPolicy(agentRole, action) {
      return evaluateAgentIamPolicy(agentRole, action);
    },
  };

  const idempotency: IdempotencyPort = {
    async get(key) {
      const hit = idempotencyCache.get(key);
      if (!hit) return null;
      if (Date.now() > hit.expiresAt) {
        idempotencyCache.delete(key);
        return null;
      }
      return hit.value;
    },
    async set(key, value, ttlMs) {
      idempotencyCache.set(key, { value, expiresAt: Date.now() + ttlMs });
    },
  };

  const audit: AuditPort = {
    log(event) {
      console.info(JSON.stringify({ service: "twiggy-mcp", ...event }));
    },
  };

  return { db, auth, idempotency, audit };
}
