import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../../../generated/prisma/client.js";
import { verifyDualAuthAndAgentPolicy } from "../security/agentIamPolicy.js";
import { assertDietAndAllergenSafe, checkRateLimit } from "../guardrails/statefulGuard.js";
import { runGenieAgentTurn } from "../ai/genieAgent.js";
import { sanitizeAssistantOutput } from "../utils/sanitizeOutput.js";

const ChatRequestSchema = z.object({
  message: z.string().trim().min(1, "Message cannot be empty.").max(2000),
});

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

function writeSseEvent(res: Response, payload: Record<string, unknown>): void {
  if (res.writableEnded) return;
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

async function loadUserSnapshot(userId: string, diet: string, allergens: string[]) {
  const prisma = getPrisma();
  const [cartItems, latestOrder] = await Promise.all([
    prisma.cartItem.findMany({
      where: { userId },
      include: { dish: { include: { restaurant: true } } },
    }),
    prisma.order.findFirst({
      where: {
        userId,
        status: { in: ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"] },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const subtotal = cartItems.reduce((sum, ci) => sum + ci.dish.price * ci.quantity, 0);
  const uniqueRestaurants = Array.from(new Set(cartItems.map((ci) => ci.restaurantId)));
  const deliveryFee =
    cartItems.length > 0 ? 35 + Math.max(0, uniqueRestaurants.length - 1) * 15 : 0;
  const gst = cartItems.length > 0 ? Math.round(subtotal * 0.05) : 0;
  const total = subtotal + gst + deliveryFee;
  const allergenSafetyVerified = cartItems.every((ci) =>
    assertDietAndAllergenSafe({ diet: diet as "veg" | "jain" | "eggetarian" | "nonveg", allergens }, ci.dish).ok
  );

  const cart = {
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
      vegType: ci.dish.veg_type === "egg" || ci.dish.veg_type === "nonveg" ? ci.dish.veg_type : "veg",
      jainFriendly: ci.dish.jain_friendly,
      allergens: ci.dish.allergens,
      unitPrice: ci.dish.price,
      quantity: ci.quantity,
    })),
    subtotal,
    deliveryFee,
    taxes: gst,
    total,
    allergenSafetyVerified,
    requiresHighValueConfirmation: total > 2000,
    highValueThreshold: 2000,
    blockedReason: null,
  };

  const activeOrder = latestOrder
    ? {
        id: latestOrder.id,
        restaurantName: latestOrder.restaurantName,
        items: Array.isArray(latestOrder.itemsJson) ? latestOrder.itemsJson : [],
        total: latestOrder.totalAmount,
        status: latestOrder.status,
        etaMinutes: latestOrder.etaMins,
        placedAt: latestOrder.createdAt.toISOString(),
        cancellable: latestOrder.status === "PLACED" || latestOrder.status === "ACCEPTED",
        cancellationReason: latestOrder.cancellationReason ?? null,
        timeline: [],
      }
    : null;

  return { cart, activeOrder };
}

export const chatRouter = Router();

chatRouter.post(
  "/api/chat",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({
        code: "UNAUTHENTICATED",
        message: "Authentication is required.",
      });
      return;
    }

    const rate = checkRateLimit(`chat:${auth.user.id}`);
    if (!rate.allowed) {
      res.status(429).json({
        code: "RATE_LIMITED",
        message: `You're sending messages too fast. Please wait ${rate.retryAfterSeconds}s.`,
      });
      return;
    }

    const parsed = ChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({
        code: "VALIDATION_ERROR",
        message: "Please enter a valid message.",
      });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    try {
      let streamBuffer = "";
      const idempotencyKey =
        typeof req.headers["idempotency-key"] === "string"
          ? req.headers["idempotency-key"]
          : undefined;
      const result = await runGenieAgentTurn({
        auth,
        userMessage: parsed.data.message,
        idempotencyKey,
        onEvent: (event) => {
          if (event.type === "tool_call") {
            const cleanSummary = sanitizeAssistantOutput(event.summary);
            // Emit both UI-compatible tool_trace and spec tool_call
            writeSseEvent(res, {
              type: "tool_trace",
              trace: {
                id: randomUUID(),
                toolName: event.name,
                status: event.status === "blocked" ? "blocked" : "success",
                summary: cleanSummary,
                durationMs: event.latencyMs,
                sanitizedInput: event.input,
                sanitizedOutput: event.output,
              },
            });
            writeSseEvent(res, {
              ...event,
              summary: cleanSummary,
            } as unknown as Record<string, unknown>);
          } else if (event.type === "text") {
            streamBuffer += event.delta;
            // Flush only sanitized chunks once complete tokens/sentences arrive,
            // or sanitize single-token leaks immediately.
            const sanitizedDelta = sanitizeAssistantOutput(event.delta);
            if (sanitizedDelta || /^\s+$/.test(event.delta)) {
              writeSseEvent(res, {
                type: "token",
                content: /^\s+$/.test(event.delta) ? event.delta : sanitizedDelta,
              });
            }
          } else if (event.type === "dishes") {
            writeSseEvent(res, { type: "dishes", dishes: event.dishes });
          }
        },
      });
      void streamBuffer;

      const snapshot = await loadUserSnapshot(
        auth.user.id,
        auth.user.diet,
        auth.user.allergens
      );

      writeSseEvent(res, { type: "cart_updated", cart: snapshot.cart });
      writeSseEvent(res, { type: "snapshot", ...snapshot });
      writeSseEvent(res, {
        type: "done",
        latencyMs: result.metrics.latencyMs,
        toolCallsCount: result.metrics.toolCallsCount,
        promptTokens: result.metrics.promptTokens,
        completionTokens: result.metrics.completionTokens,
        suggestions: result.suggestions,
      });
      res.end();
    } catch (error) {
      console.error("Chat SSE error:", error);
      writeSseEvent(res, {
        type: "error",
        code: "CONCIERGE_UNAVAILABLE",
        message:
          "We couldn't reach the kitchen right now. Please tap retry or edit your message.",
        recoverable: true,
      });
      writeSseEvent(res, { type: "done", latencyMs: 0, toolCallsCount: 0 });
      res.end();
    }
  }
);
