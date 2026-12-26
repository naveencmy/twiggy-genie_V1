import { randomInt } from "node:crypto";
import type { Request, Response } from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type OrderStatus } from "../../../../generated/prisma/client.js";
import type { DualAuthContext } from "../security/agentIamPolicy.js";
import { evaluateAgentIamPolicy } from "../security/agentIamPolicy.js";
import {
  assertDietAndAllergenSafe,
  checkRateLimit,
  computeCartHash,
  sanitizeUntrustedText,
} from "../guardrails/statefulGuard.js";
import { calculateDynamicEtaMins } from "../utils/eta.js";
import { generateOrderTitle } from "../utils/orderTitle.js";
import { executeVerifiedAutoRefund } from "../services/cancellationPolicy.js";

const HIGH_VALUE_THRESHOLD_INR = 2000;
const CONFIRMATION_TTL_MS = 5 * 60 * 1000;

let prismaInstance: PrismaClient | null = null;
function getPrisma(): PrismaClient {
  if (prismaInstance) return prismaInstance;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
  }
  const adapter = new PrismaPg({ connectionString });
  prismaInstance = new PrismaClient({ adapter });
  return prismaInstance;
}

function jsonToolResult(payload: unknown, isError = false) {
  return {
    isError,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload),
      },
    ],
  };
}

function enforceToolIam(agentRole: string, toolName: string): { ok: true } | { ok: false; reason: string } {
  const result = evaluateAgentIamPolicy(agentRole, `mcp:${toolName}`);
  if (!result.allowed) {
    return { ok: false, reason: result.reason };
  }
  return { ok: true };
}

function buildCartTotals(
  cartItems: Array<{
    dishId: string;
    restaurantId: string;
    quantity: number;
    dish: {
      id: string;
      name: string;
      price: number;
      veg_type: string;
      jain_friendly: boolean;
      allergens: string[];
      restaurant: { id: string; name: string; is_open: boolean };
    };
  }>
) {
  const subtotal = cartItems.reduce((sum, ci) => sum + ci.dish.price * ci.quantity, 0);
  const uniqueRestaurants = Array.from(new Set(cartItems.map((ci) => ci.restaurantId)));
  const deliveryFee =
    cartItems.length > 0 ? 35 + Math.max(0, uniqueRestaurants.length - 1) * 15 : 0;
  const gst = cartItems.length > 0 ? Math.round(subtotal * 0.05) : 0;
  const total = subtotal + gst + deliveryFee;

  return { subtotal, gst, deliveryFee, total, uniqueRestaurants };
}

function scheduleOrderLifecycleSimulation(orderId: string): void {
  const prisma = getPrisma();
  const stages: Array<{ delayMs: number; status: OrderStatus; etaMins: number }> = [
    { delayMs: 8000, status: "ACCEPTED", etaMins: 22 },
    { delayMs: 18000, status: "PREPARING", etaMins: 15 },
    { delayMs: 30000, status: "OUT_FOR_DELIVERY", etaMins: 8 },
    { delayMs: 48000, status: "DELIVERED", etaMins: 0 },
  ];

  for (const stage of stages) {
    const timer = setTimeout(async () => {
      try {
        const current = await prisma.order.findUnique({
          where: { id: orderId },
          select: { status: true, statusTimeline: true },
        });
        if (!current || current.status === "CANCELLED" || current.status === "DELIVERED") {
          return;
        }
        const timeline =
          typeof current.statusTimeline === "object" && current.statusTimeline !== null
            ? { ...(current.statusTimeline as Record<string, unknown>) }
            : {};
        timeline[stage.status] = new Date().toISOString();

        await prisma.order.update({
          where: { id: orderId },
          data: {
            status: stage.status,
            etaMins: stage.etaMins,
            statusTimeline: timeline as Record<string, string>,
          },
        });
      } catch {
        // Non-fatal background simulation tick
      }
    }, stage.delayMs);
    timer.unref?.();
  }
}

export function createMcpServerForSession(auth: DualAuthContext): McpServer {
  const prisma = getPrisma();
  const { user, agentRole } = auth;

  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });

  // 1. search_restaurants
  server.registerTool(
    "search_restaurants",
    {
      title: "Search Restaurants",
      description: "Search open restaurants strictly within the authenticated user's city.",
      inputSchema: {
        query: z.string().trim().max(120).optional(),
        cuisine: z.string().trim().max(60).optional(),
        max_price: z.number().int().min(1).max(4).optional(),
        min_rating: z.number().min(0).max(5).optional(),
        max_eta_mins: z.number().int().min(5).max(120).optional(),
      },
    },
    async (args) => {
      const iam = enforceToolIam(agentRole, "search_restaurants");
      if (!iam.ok) return jsonToolResult({ code: "AGENT_IAM_DENIED", message: iam.reason }, true);

      const restaurants = await prisma.restaurant.findMany({
        where: {
          city: { equals: user.city, mode: "insensitive" },
          ...(args.cuisine ? { cuisine: { contains: args.cuisine, mode: "insensitive" } } : {}),
          ...(args.max_price ? { price_band: { lte: args.max_price } } : {}),
          ...(args.min_rating ? { rating: { gte: args.min_rating } } : {}),
          ...(args.query
            ? {
                OR: [
                  { name: { contains: args.query, mode: "insensitive" } },
                  { cuisine: { contains: args.query, mode: "insensitive" } },
                  { description: { contains: args.query, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        take: 25,
        orderBy: { rating: "desc" },
      });

      const enriched = restaurants
        .map((r) => {
          const etaMins = calculateDynamicEtaMins({
            prepTimeMins: 15,
            restaurantLat: r.lat,
            restaurantLng: r.lng,
            userLat: user.lat,
            userLng: user.lng,
          });
          return {
            id: r.id,
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            description: sanitizeUntrustedText(r.description),
            rating: r.rating,
            open_hours: r.open_hours,
            is_open: r.is_open,
            price_band: r.price_band,
            eta_mins: etaMins,
          };
        })
        .filter((r) => (args.max_eta_mins ? r.eta_mins <= args.max_eta_mins : true));

      return jsonToolResult({
        city: user.city,
        count: enriched.length,
        restaurants: enriched,
      });
    }
  );

  // 2. get_menu
  server.registerTool(
    "get_menu",
    {
      title: "Get Restaurant Menu",
      description:
        "Retrieve a restaurant's menu with deterministic diet & allergen safety flags for the user.",
      inputSchema: {
        restaurant_id: z.string().trim().min(1),
        max_price: z.number().int().positive().optional(),
        max_spice: z.number().int().min(0).max(5).optional(),
      },
    },
    async (args) => {
      const iam = enforceToolIam(agentRole, "get_menu");
      if (!iam.ok) return jsonToolResult({ code: "AGENT_IAM_DENIED", message: iam.reason }, true);

      const restaurant = await prisma.restaurant.findUnique({
        where: { id: args.restaurant_id },
      });

      if (!restaurant) {
        return jsonToolResult(
          { code: "RESTAURANT_NOT_FOUND", message: "Restaurant not found." },
          true
        );
      }

      const dishes = await prisma.dish.findMany({
        where: {
          restaurant_id: restaurant.id,
          ...(args.max_price ? { price: { lte: args.max_price } } : {}),
          ...(typeof args.max_spice === "number" ? { spice_level: { lte: args.max_spice } } : {}),
        },
        orderBy: { rating: "desc" },
      });

      const taggedDishes = dishes.map((dish) => {
        const safety = assertDietAndAllergenSafe(user, dish);
        return {
          id: dish.id,
          restaurant_id: dish.restaurant_id,
          name: dish.name,
          veg_type: dish.veg_type,
          jain_friendly: dish.jain_friendly,
          spice_level: dish.spice_level,
          allergens: dish.allergens,
          price: dish.price,
          prep_minutes: dish.prep_minutes,
          rating: dish.rating,
          safe_for_user: safety.ok,
          safety_reason: safety.ok ? "Verified safe for your profile" : safety.reason,
        };
      });

      return jsonToolResult({
        restaurant: {
          id: restaurant.id,
          name: restaurant.name,
          city: restaurant.city,
          is_open: restaurant.is_open,
          description: sanitizeUntrustedText(restaurant.description),
        },
        dishes: taggedDishes,
      });
    }
  );

  // 3. add_to_cart
  server.registerTool(
    "add_to_cart",
    {
      title: "Add to Cart",
      description:
        "Add or increment a dish in the authenticated user's cart after deterministic safety checks.",
      inputSchema: {
        dish_id: z.string().trim().min(1),
        quantity: z.number().int().min(1).max(20).default(1),
      },
    },
    async (args) => {
      const iam = enforceToolIam(agentRole, "add_to_cart");
      if (!iam.ok) return jsonToolResult({ code: "AGENT_IAM_DENIED", message: iam.reason }, true);

      const dish = await prisma.dish.findUnique({
        where: { id: args.dish_id },
        include: { restaurant: true },
      });

      if (!dish) {
        return jsonToolResult({ code: "DISH_NOT_FOUND", message: "Dish not found." }, true);
      }

      if (!dish.restaurant.is_open) {
        return jsonToolResult(
          {
            code: "RESTAURANT_CLOSED",
            message: `${dish.restaurant.name} is currently closed and cannot accept items.`,
          },
          true
        );
      }

      const safety = assertDietAndAllergenSafe(user, dish);
      if (!safety.ok) {
        return jsonToolResult(
          {
            code: safety.code,
            message: safety.reason,
            dishName: safety.dishName,
          },
          true
        );
      }

      const item = await prisma.cartItem.upsert({
        where: {
          userId_dishId: {
            userId: user.id,
            dishId: dish.id,
          },
        },
        update: {
          quantity: { increment: args.quantity },
        },
        create: {
          userId: user.id,
          dishId: dish.id,
          restaurantId: dish.restaurant_id,
          quantity: args.quantity,
        },
      });

      return jsonToolResult({
        status: "ADDED",
        cart_item_id: item.id,
        dish_id: dish.id,
        dish_name: dish.name,
        restaurant_id: dish.restaurant_id,
        quantity: item.quantity,
      });
    }
  );

  // 4. view_cart
  server.registerTool(
    "view_cart",
    {
      title: "View Cart",
      description: "View the authenticated user's cart grouped by restaurant with live totals.",
      inputSchema: {},
    },
    async () => {
      const iam = enforceToolIam(agentRole, "view_cart");
      if (!iam.ok) return jsonToolResult({ code: "AGENT_IAM_DENIED", message: iam.reason }, true);

      const cartItems = await prisma.cartItem.findMany({
        where: { userId: user.id },
        include: {
          dish: {
            include: {
              restaurant: {
                select: { id: true, name: true, is_open: true },
              },
            },
          },
        },
      });

      const { subtotal, gst, deliveryFee, total } = buildCartTotals(cartItems);
      const safetyVerified = cartItems.every(
        (ci) => assertDietAndAllergenSafe(user, ci.dish).ok
      );

      const grouped = new Map<
        string,
        { restaurant_id: string; restaurant_name: string; items: Array<Record<string, unknown>> }
      >();

      for (const ci of cartItems) {
        const entry = grouped.get(ci.restaurantId) ?? {
          restaurant_id: ci.restaurantId,
          restaurant_name: ci.dish.restaurant.name,
          items: [],
        };
        entry.items.push({
          dish_id: ci.dishId,
          name: ci.dish.name,
          quantity: ci.quantity,
          unit_price: ci.dish.price,
          line_total: ci.dish.price * ci.quantity,
        });
        grouped.set(ci.restaurantId, entry);
      }

      return jsonToolResult({
        restaurants: Array.from(grouped.values()),
        subtotal,
        gst,
        delivery_fee: deliveryFee,
        total,
        safety_verified: safetyVerified,
        within_budget: total <= user.defaultBudget,
      });
    }
  );

  // 5. preview_order
  server.registerTool(
    "preview_order",
    {
      title: "Preview Order",
      description:
        "Create a short-lived OrderConfirmation token bound to the current cart hash before checkout.",
      inputSchema: {},
    },
    async () => {
      const iam = enforceToolIam(agentRole, "preview_order");
      if (!iam.ok) return jsonToolResult({ code: "AGENT_IAM_DENIED", message: iam.reason }, true);

      const cartItems = await prisma.cartItem.findMany({
        where: { userId: user.id },
        include: {
          dish: {
            include: {
              restaurant: {
                select: { id: true, name: true, is_open: true },
              },
            },
          },
        },
      });

      if (cartItems.length === 0) {
        return jsonToolResult(
          { code: "EMPTY_CART", message: "Your cart is empty. Add items before previewing." },
          true
        );
      }

      for (const ci of cartItems) {
        if (!ci.dish.restaurant.is_open) {
          return jsonToolResult(
            {
              code: "RESTAURANT_CLOSED",
              message: `${ci.dish.restaurant.name} is closed.`,
            },
            true
          );
        }
        const safety = assertDietAndAllergenSafe(user, ci.dish);
        if (!safety.ok) {
          return jsonToolResult(
            { code: safety.code, message: safety.reason, dishName: safety.dishName },
            true
          );
        }
      }

      const { subtotal, gst, deliveryFee, total } = buildCartTotals(cartItems);
      const cartHash = computeCartHash(
        cartItems.map((ci) => ({
          dishId: ci.dishId,
          quantity: ci.quantity,
          price: ci.dish.price,
        }))
      );

      const requiresHighValueAck = total > HIGH_VALUE_THRESHOLD_INR;
      const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);

      const confirmation = await prisma.orderConfirmation.create({
        data: {
          userId: user.id,
          cartHash,
          totalAmount: total,
          requiresHighValueAck,
          expiresAt,
        },
      });

      return jsonToolResult({
        confirmation_id: confirmation.confirmationId,
        subtotal,
        gst,
        delivery_fee: deliveryFee,
        total_amount: total,
        expires_at: confirmation.expiresAt.toISOString(),
        requires_high_value_ack: confirmation.requiresHighValueAck,
        items: cartItems.map((ci) => ({
          dish_id: ci.dishId,
          name: ci.dish.name,
          restaurant_name: ci.dish.restaurant.name,
          quantity: ci.quantity,
          unit_price: ci.dish.price,
        })),
      });
    }
  );

  // 6. place_order
  server.registerTool(
    "place_order",
    {
      title: "Place Order",
      description:
        "Finalize an order inside a database transaction using a valid, unexpired confirmation_id.",
      inputSchema: {
        confirmation_id: z.string().uuid(),
        high_value_ack: z.boolean().optional(),
      },
    },
    async (args) => {
      const iam = enforceToolIam(agentRole, "place_order");
      if (!iam.ok) return jsonToolResult({ code: "AGENT_IAM_DENIED", message: iam.reason }, true);

      try {
        const order = await prisma.$transaction(async (tx) => {
          const confirmation = await tx.orderConfirmation.findUnique({
            where: { confirmationId: args.confirmation_id },
          });

          if (!confirmation || confirmation.userId !== user.id) {
            throw new Error("CONFIRMATION_INVALID:Confirmation ID not found for this user.");
          }
          if (confirmation.used) {
            throw new Error("CONFIRMATION_USED:This confirmation ID has already been used.");
          }
          if (confirmation.expiresAt.getTime() < Date.now()) {
            throw new Error("CONFIRMATION_EXPIRED:Order preview expired. Please run preview_order again.");
          }
          if (confirmation.requiresHighValueAck && args.high_value_ack !== true) {
            throw new Error(
              `HIGH_VALUE_ACK_REQUIRED:Orders above ₹${HIGH_VALUE_THRESHOLD_INR} require explicit high_value_ack: true.`
            );
          }

          const cartItems = await tx.cartItem.findMany({
            where: { userId: user.id },
            include: {
              dish: {
                include: {
                  restaurant: true,
                },
              },
            },
          });

          if (cartItems.length === 0) {
            throw new Error("EMPTY_CART:Cannot place an order with an empty cart.");
          }

          const currentHash = computeCartHash(
            cartItems.map((ci) => ({
              dishId: ci.dishId,
              quantity: ci.quantity,
              price: ci.dish.price,
            }))
          );

          if (currentHash !== confirmation.cartHash) {
            throw new Error(
              "CART_TAMPERED:Your cart changed after preview_order. Please run preview_order again."
            );
          }

          const { subtotal, gst, deliveryFee, total, uniqueRestaurants } =
            buildCartTotals(cartItems);

          const primaryRestaurant = cartItems[0].dish.restaurant;
          const restaurantName =
            uniqueRestaurants.length === 1
              ? primaryRestaurant.name
              : `${primaryRestaurant.name} + ${uniqueRestaurants.length - 1} more`;

          const maxPrep = Math.max(...cartItems.map((ci) => ci.dish.prep_minutes));
          const etaMins = calculateDynamicEtaMins({
            prepTimeMins: maxPrep,
            restaurantLat: primaryRestaurant.lat,
            restaurantLng: primaryRestaurant.lng,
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
            where: { confirmationId: confirmation.confirmationId },
            data: { used: true },
          });

          await tx.cartItem.deleteMany({
            where: { userId: user.id },
          });

          return tx.order.create({
            data: {
              id: orderId,
              userId: user.id,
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
              status: "PLACED",
              etaMins,
              statusTimeline: { PLACED: nowIso },
            },
          });
        });

        scheduleOrderLifecycleSimulation(order.id);

        return jsonToolResult({
          order_id: order.id,
          restaurant_name: order.restaurantName,
          status: order.status,
          eta_mins: order.etaMins,
          total_amount: order.totalAmount,
          status_timeline: order.statusTimeline,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : "ORDER_FAILED:Unable to place order.";
        const [code, reason] = msg.includes(":") ? msg.split(":", 2) : ["ORDER_FAILED", msg];
        return jsonToolResult({ code, message: reason }, true);
      }
    }
  );

  // 7. track_order
  server.registerTool(
    "track_order",
    {
      title: "Track Order",
      description: "Get live status, ETA, and timeline for an order owned by the user.",
      inputSchema: {
        order_id: z.string().trim().min(1),
      },
    },
    async (args) => {
      const iam = enforceToolIam(agentRole, "track_order");
      if (!iam.ok) return jsonToolResult({ code: "AGENT_IAM_DENIED", message: iam.reason }, true);

      const order = await prisma.order.findUnique({
        where: { id: args.order_id },
      });

      if (!order || order.userId !== user.id) {
        return jsonToolResult({ code: "ORDER_NOT_FOUND", message: "Order not found." }, true);
      }

      return jsonToolResult({
        order_id: order.id,
        restaurant_name: order.restaurantName,
        status: order.status,
        eta_mins: order.etaMins,
        total_amount: order.totalAmount,
        status_timeline: order.statusTimeline,
      });
    }
  );

  // 8. cancel_order (4-Point Auto-Refund Gate + Restaurant-Decision & HITL Policy)
  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description:
        "Run the 4-point deterministic auto-refund gate for PLACED/ACCEPTED orders, or return restaurant-approval / human escalation guidance for later stages.",
      inputSchema: {
        order_id: z.string().trim().min(1),
        reason: z.string().trim().max(300).optional(),
      },
    },
    async (args) => {
      const iam = enforceToolIam(agentRole, "cancel_order");
      if (!iam.ok) return jsonToolResult({ code: "AGENT_IAM_DENIED", message: iam.reason }, true);

      const outcome = await executeVerifiedAutoRefund(prisma, {
        orderId: args.order_id,
        authenticatedUserId: user.id,
        reason: args.reason,
      });

      return jsonToolResult(outcome, !outcome.ok);
    }
  );

  return server;
}

export async function handleMcpPostRequest(req: Request, res: Response): Promise<void> {
  const auth = req.authContext;
  if (!auth) {
    res.status(401).json({
      code: "UNAUTHENTICATED",
      message: "Missing authenticated context.",
    });
    return;
  }

  const rate = checkRateLimit(`mcp:${auth.user.id}`);
  if (!rate.allowed) {
    res.status(429).json({
      code: "RATE_LIMITED",
      message: `Too many requests. Retry in ${rate.retryAfterSeconds}s.`,
    });
    return;
  }

  const server = createMcpServerForSession(auth);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on("close", () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}
