import { randomInt } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type OrderStatus } from "../../../../generated/prisma/client.js";
import { verifyDualAuthAndAgentPolicy } from "../security/agentIamPolicy.js";
import { assertDietAndAllergenSafe } from "../guardrails/statefulGuard.js";
import { executeVerifiedAutoRefund } from "../services/cancellationPolicy.js";
import { calculateDynamicEtaMins } from "../utils/eta.js";
import { generateOrderTitle } from "../utils/orderTitle.js";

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

const HIGH_VALUE_THRESHOLD = 2000;

async function buildCartResponse(userId: string, diet: "veg" | "jain" | "eggetarian" | "nonveg", allergens: string[]) {
  const prisma = getPrisma();
  const cartItems = await prisma.cartItem.findMany({
    where: { userId },
    include: { dish: { include: { restaurant: true } } },
  });

  const subtotal = cartItems.reduce((s, ci) => s + ci.dish.price * ci.quantity, 0);
  const uniqueRestaurants = Array.from(new Set(cartItems.map((ci) => ci.restaurantId)));
  const deliveryFee =
    cartItems.length > 0 ? 35 + Math.max(0, uniqueRestaurants.length - 1) * 15 : 0;
  const taxes = cartItems.length > 0 ? Math.round(subtotal * 0.05) : 0;
  const total = subtotal + deliveryFee + taxes;
  const allergenSafetyVerified = cartItems.every(
    (ci) => assertDietAndAllergenSafe({ diet, allergens }, ci.dish).ok
  );

  return {
    id: `cart_${userId.slice(0, 8)}`,
    restaurantId: uniqueRestaurants.length === 1 ? uniqueRestaurants[0] : null,
    restaurantName:
      uniqueRestaurants.length === 1
        ? cartItems[0]?.dish.restaurant.name ?? null
        : uniqueRestaurants.length > 1
          ? `${uniqueRestaurants.length} Kitchens`
          : null,
    items: cartItems.map((ci) => ({
      dishId: ci.dishId,
      restaurantId: ci.restaurantId,
      restaurantName: ci.dish.restaurant.name,
      name: ci.dish.name,
      vegType:
        ci.dish.veg_type === "egg" || ci.dish.veg_type === "nonveg" ? ci.dish.veg_type : "veg",
      jainFriendly: ci.dish.jain_friendly,
      allergens: ci.dish.allergens,
      unitPrice: ci.dish.price,
      quantity: ci.quantity,
    })),
    subtotal,
    deliveryFee,
    taxes,
    total,
    allergenSafetyVerified,
    requiresHighValueConfirmation: total > HIGH_VALUE_THRESHOLD,
    highValueThreshold: HIGH_VALUE_THRESHOLD,
    blockedReason: null,
  };
}

function buildOrderResponse(order: {
  id: string;
  title?: string | null;
  restaurantName: string;
  itemsJson: unknown;
  totalAmount: number;
  status: OrderStatus;
  etaMins: number;
  createdAt: Date;
  cancellationReason: string | null;
  statusTimeline: unknown;
}) {
  const timelineObj =
    typeof order.statusTimeline === "object" && order.statusTimeline !== null
      ? (order.statusTimeline as Record<string, string>)
      : {};

  const stages: Array<{ status: OrderStatus; label: string }> = [
    { status: "PLACED", label: "Order Placed" },
    { status: "ACCEPTED", label: "Kitchen Accepted" },
    { status: "PREPARING", label: "Chef Preparing" },
    { status: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
    { status: "DELIVERED", label: "Delivered" },
  ];
  const currentIdx = stages.findIndex((s) => s.status === order.status);

  return {
    id: order.id,
    orderId: order.id,
    title: order.title ?? order.restaurantName,
    restaurantName: order.restaurantName,
    items: Array.isArray(order.itemsJson) ? order.itemsJson : [],
    total: order.totalAmount,
    status: order.status,
    etaMinutes: order.etaMins,
    placedAt: order.createdAt.toISOString(),
    cancellable: order.status === "PLACED" || order.status === "ACCEPTED",
    cancellationReason: order.cancellationReason,
    timeline: stages.map((st, idx) => ({
      status: st.status,
      label: st.label,
      timestamp: timelineObj[st.status] ?? null,
      completed: idx <= currentIdx,
    })),
  };
}

export const cartAndOrdersRouter = Router();

cartAndOrdersRouter.get("/api/prompts/suggested", (req: Request, res: Response) => {
  const city = typeof req.query.city === "string" && req.query.city ? req.query.city : "Bengaluru";
  const diet = typeof req.query.diet === "string" && req.query.diet ? req.query.diet : "veg";
  res.status(200).json([
    {
      id: "sp_1",
      label: `Best ${diet} meals in ${city} under ₹500`,
      prompt: `Find ${diet} dishes in ${city} under ₹500`,
      tag: "Personalized",
    },
    {
      id: "sp_2",
      label: "Crispy South Indian dosa & filter coffee",
      prompt: `Show me authentic South Indian dosa options in ${city}`,
      tag: "Quick Bite",
    },
    {
      id: "sp_3",
      label: "No-peanut dinner options",
      prompt: `Find dinner dishes in ${city} without peanut`,
      tag: "Allergy Safe",
    },
  ]);
});

cartAndOrdersRouter.get(
  "/api/cart",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({ code: "UNAUTHENTICATED", message: "Not authenticated." });
      return;
    }
    const cart = await buildCartResponse(auth.user.id, auth.user.diet, auth.user.allergens);
    res.status(200).json(cart);
  }
);

cartAndOrdersRouter.post(
  "/api/cart/items",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({ code: "UNAUTHENTICATED", message: "Not authenticated." });
      return;
    }
    const parsed = z
      .object({ dishId: z.string().min(1), quantity: z.number().int().min(1).max(20).default(1) })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ code: "VALIDATION_ERROR", message: "Invalid dishId or quantity." });
      return;
    }

    const prisma = getPrisma();
    const dish = await prisma.dish.findUnique({
      where: { id: parsed.data.dishId },
      include: { restaurant: true },
    });
    if (!dish) {
      res.status(404).json({ code: "DISH_NOT_FOUND", message: "Dish not found." });
      return;
    }
    if (!dish.restaurant.is_open) {
      res.status(409).json({
        code: "RESTAURANT_CLOSED",
        message: `${dish.restaurant.name} is currently closed.`,
      });
      return;
    }
    const safety = assertDietAndAllergenSafe(auth.user, dish);
    if (!safety.ok) {
      res.status(409).json({ code: safety.code, message: safety.reason });
      return;
    }

    await prisma.cartItem.upsert({
      where: { userId_dishId: { userId: auth.user.id, dishId: dish.id } },
      update: { quantity: { increment: parsed.data.quantity } },
      create: {
        userId: auth.user.id,
        dishId: dish.id,
        restaurantId: dish.restaurant_id,
        quantity: parsed.data.quantity,
      },
    });

    const cart = await buildCartResponse(auth.user.id, auth.user.diet, auth.user.allergens);
    res.status(200).json(cart);
  }
);

cartAndOrdersRouter.patch(
  "/api/cart/items/:dishId",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({ code: "UNAUTHENTICATED", message: "Not authenticated." });
      return;
    }
    const parsed = z.object({ quantity: z.number().int().min(0).max(20) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ code: "VALIDATION_ERROR", message: "Invalid quantity." });
      return;
    }
    const prisma = getPrisma();
    const dishId = String(req.params.dishId);

    if (parsed.data.quantity <= 0) {
      await prisma.cartItem.deleteMany({
        where: { userId: auth.user.id, dishId },
      });
    } else {
      await prisma.cartItem.updateMany({
        where: { userId: auth.user.id, dishId },
        data: { quantity: parsed.data.quantity },
      });
    }

    const cart = await buildCartResponse(auth.user.id, auth.user.diet, auth.user.allergens);
    res.status(200).json(cart);
  }
);

cartAndOrdersRouter.delete(
  "/api/cart/items/:dishId",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({ code: "UNAUTHENTICATED", message: "Not authenticated." });
      return;
    }
    const prisma = getPrisma();
    await prisma.cartItem.deleteMany({
      where: { userId: auth.user.id, dishId: String(req.params.dishId) },
    });
    const cart = await buildCartResponse(auth.user.id, auth.user.diet, auth.user.allergens);
    res.status(200).json(cart);
  }
);

cartAndOrdersRouter.post(
  "/api/orders",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({ code: "UNAUTHENTICATED", message: "Not authenticated." });
      return;
    }
    const confirmHighValue = Boolean((req.body as { confirmHighValue?: unknown })?.confirmHighValue);
    const prisma = getPrisma();

    try {
      const order = await prisma.$transaction(async (tx) => {
        const cartItems = await tx.cartItem.findMany({
          where: { userId: auth.user.id },
          include: { dish: { include: { restaurant: true } } },
        });
        if (cartItems.length === 0) {
          throw new Error("EMPTY_CART:Your cart is empty.");
        }

        const subtotal = cartItems.reduce((s, ci) => s + ci.dish.price * ci.quantity, 0);
        const uniqueRestaurants = Array.from(new Set(cartItems.map((ci) => ci.restaurantId)));
        const deliveryFee = 35 + Math.max(0, uniqueRestaurants.length - 1) * 15;
        const gst = Math.round(subtotal * 0.05);
        const total = subtotal + deliveryFee + gst;

        if (total > HIGH_VALUE_THRESHOLD && !confirmHighValue) {
          throw new Error(
            `HIGH_VALUE_ACK_REQUIRED:Orders over ₹${HIGH_VALUE_THRESHOLD} require explicit confirmation.`
          );
        }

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
          userLat: auth.user.lat,
          userLng: auth.user.lng,
        });

        const orderId = `ORD-${randomInt(100000, 999999)}`;
        const nowIso = new Date().toISOString();
        const title = generateOrderTitle(
          cartItems.map((ci) => ({ name: ci.dish.name, quantity: ci.quantity })),
          { diet: auth.user.diet, allergens: auth.user.allergens }
        );

        await tx.cartItem.deleteMany({ where: { userId: auth.user.id } });

        return tx.order.create({
          data: {
            id: orderId,
            userId: auth.user.id,
            title,
            restaurantName,
            itemsJson: cartItems.map((ci) => ({
              dishId: ci.dishId,
              restaurantId: ci.restaurantId,
              restaurantName: ci.dish.restaurant.name,
              name: ci.dish.name,
              vegType:
                ci.dish.veg_type === "egg" || ci.dish.veg_type === "nonveg"
                  ? ci.dish.veg_type
                  : "veg",
              jainFriendly: ci.dish.jain_friendly,
              allergens: ci.dish.allergens,
              unitPrice: ci.dish.price,
              quantity: ci.quantity,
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

      res.status(201).json(buildOrderResponse(order));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "ORDER_FAILED:Unable to place order.";
      const [code, reason] = msg.includes(":") ? msg.split(":", 2) : ["ORDER_FAILED", msg];
      res.status(code === "HIGH_VALUE_ACK_REQUIRED" ? 409 : 400).json({ code, message: reason });
    }
  }
);

cartAndOrdersRouter.get(
  "/api/orders/history",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({ code: "UNAUTHENTICATED", message: "Not authenticated." });
      return;
    }
    const prisma = getPrisma();
    const orders = await prisma.order.findMany({
      where: { userId: auth.user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    res.status(200).json(
      orders.map((o) => ({
        id: o.id,
        orderId: o.id,
        title: o.title ?? o.restaurantName,
        total: o.totalAmount,
        status: o.status,
        restaurantName: o.restaurantName,
        items: Array.isArray(o.itemsJson) ? o.itemsJson : [],
        createdAt: o.createdAt.toISOString(),
        etaMinutes: o.etaMins,
        cancellable: o.status === "PLACED" || o.status === "ACCEPTED",
        cancellationReason: o.cancellationReason,
        timeline: buildOrderResponse(o).timeline,
      }))
    );
  }
);

cartAndOrdersRouter.get(
  "/api/orders/:id",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({ code: "UNAUTHENTICATED", message: "Not authenticated." });
      return;
    }
    const prisma = getPrisma();
    const order = await prisma.order.findUnique({ where: { id: String(req.params.id) } });
    if (!order || order.userId !== auth.user.id) {
      res.status(404).json({ code: "ORDER_NOT_FOUND", message: "Order not found." });
      return;
    }
    res.status(200).json(buildOrderResponse(order));
  }
);

cartAndOrdersRouter.post(
  "/api/orders/:id/cancel",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({ code: "UNAUTHENTICATED", message: "Not authenticated." });
      return;
    }
    const prisma = getPrisma();
    const outcome = await executeVerifiedAutoRefund(prisma, {
      orderId: String(req.params.id),
      authenticatedUserId: auth.user.id,
    });
    if (!outcome.ok) {
      res.status(outcome.code === "ORDER_NOT_FOUND" ? 404 : 409).json(outcome);
      return;
    }
    const updated = await prisma.order.findUnique({ where: { id: outcome.order_id } });
    if (!updated) {
      res.status(404).json({ code: "ORDER_NOT_FOUND", message: "Order not found." });
      return;
    }
    res.status(200).json(buildOrderResponse(updated));
  }
);

cartAndOrdersRouter.post(
  "/api/orders/:id/reorder",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({ code: "UNAUTHENTICATED", message: "Not authenticated." });
      return;
    }
    const prisma = getPrisma();
    const order = await prisma.order.findUnique({ where: { id: String(req.params.id) } });
    if (!order || order.userId !== auth.user.id) {
      res.status(404).json({ code: "ORDER_NOT_FOUND", message: "Order not found." });
      return;
    }

    const rawItems = Array.isArray(order.itemsJson) ? order.itemsJson : [];
    const dishIds = rawItems
      .map((item) => (typeof item === "object" && item !== null ? (item as { dishId?: unknown }).dishId : null))
      .filter((id): id is string => typeof id === "string" && id.length > 0);

    if (dishIds.length === 0) {
      res.status(422).json({
        code: "REORDER_UNAVAILABLE",
        message: "This previous order has no items available to reorder.",
      });
      return;
    }

    const dbDishes = await prisma.dish.findMany({
      where: { id: { in: dishIds } },
      include: { restaurant: true },
    });
    const dishMap = new Map(dbDishes.map((d) => [d.id, d]));

    let addedCount = 0;
    for (const rawItem of rawItems) {
      if (typeof rawItem !== "object" || rawItem === null) continue;
      const itemObj = rawItem as { dishId?: unknown; quantity?: unknown };
      if (typeof itemObj.dishId !== "string") continue;
      const dish = dishMap.get(itemObj.dishId);
      if (!dish || !dish.restaurant.is_open) continue;
      const qty =
        typeof itemObj.quantity === "number" && itemObj.quantity > 0
          ? Math.min(20, Math.floor(itemObj.quantity))
          : 1;

      await prisma.cartItem.upsert({
        where: { userId_dishId: { userId: auth.user.id, dishId: dish.id } },
        update: { quantity: { increment: qty }, restaurantId: dish.restaurant_id },
        create: {
          userId: auth.user.id,
          dishId: dish.id,
          restaurantId: dish.restaurant_id,
          quantity: qty,
        },
      });
      addedCount += 1;
    }

    if (addedCount === 0) {
      res.status(409).json({
        code: "REORDER_UNAVAILABLE",
        message: "Items from this previous order are currently unavailable.",
      });
      return;
    }

    const cart = await buildCartResponse(auth.user.id, auth.user.diet, auth.user.allergens);
    res.status(200).json(cart);
  }
);
