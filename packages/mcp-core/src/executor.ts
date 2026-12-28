import {
  assertDietAndAllergenSafe,
  calculateDynamicEtaMins,
  computeCartHash,
  deduplicateDishes,
  sanitizeUntrustedText,
} from "./guardrails.js";
import type { McpAuthContext, McpCoreDeps } from "./ports.js";
import { MCP_TOOL_DEFINITIONS } from "./schemas.js";

const HIGH_VALUE_THRESHOLD_INR = 2000;
const CONFIRMATION_TTL_MS = 5 * 60 * 1000;
const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;

export interface ToolExecutionResult {
  isError?: boolean;
  payload: Record<string, unknown>;
}

export function createMcpCore(deps: McpCoreDeps) {
  function listTools() {
    return MCP_TOOL_DEFINITIONS.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
    }));
  }

  async function callTool(
    ctx: McpAuthContext,
    toolName: string,
    rawArgs: unknown,
    idempotencyKey?: string
  ): Promise<ToolExecutionResult> {
    const startedAt = Date.now();
    const def = MCP_TOOL_DEFINITIONS.find((t) => t.name === toolName);
    if (!def) {
      return {
        isError: true,
        payload: { code: "UNKNOWN_TOOL", message: `Unknown tool: ${toolName}` },
      };
    }

    const iam = deps.auth.evaluateAgentPolicy(ctx.agentRole, `mcp:${toolName}`);
    if (!iam.allowed) {
      deps.audit.log({
        requestId: ctx.requestId,
        userId: ctx.user.id,
        action: `mcp:${toolName}`,
        status: "blocked",
        durationMs: Date.now() - startedAt,
        meta: { reason: iam.reason },
      });
      return {
        isError: true,
        payload: { code: "IAM_DENIED", message: iam.reason ?? "Access denied." },
      };
    }

    const parsed = def.schema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      return {
        isError: true,
        payload: {
          code: "VALIDATION_ERROR",
          message: "Invalid tool arguments.",
        },
      };
    }

    const args = parsed.data as Record<string, unknown>;
    const { user } = ctx;

    try {
      switch (toolName) {
        case "search_restaurants": {
          const targetCity =
            typeof args.city === "string" && args.city.trim().length > 0
              ? args.city.trim()
              : user.city;
          const restaurants = await deps.db.searchRestaurants({
            city: targetCity,
            query: typeof args.query === "string" ? args.query : undefined,
            cuisine: typeof args.cuisine === "string" ? args.cuisine : undefined,
            maxPrice: typeof args.max_price === "number" ? args.max_price : undefined,
            minRating: typeof args.min_rating === "number" ? args.min_rating : undefined,
          });
          const maxEta = typeof args.max_eta_mins === "number" ? args.max_eta_mins : undefined;
          const enriched = restaurants
            .map((r) => ({
              id: r.id,
              name: r.name,
              city: r.city,
              cuisine: r.cuisine,
              description: sanitizeUntrustedText(r.description),
              rating: r.rating,
              is_open: r.is_open,
              price_band: r.price_band,
              eta_mins: calculateDynamicEtaMins({
                prepTimeMins: 15,
                restaurantLat: r.lat,
                restaurantLng: r.lng,
                userLat: user.lat,
                userLng: user.lng,
              }),
            }))
            .filter((r) => (maxEta ? r.eta_mins <= maxEta : true));

          deps.audit.log({
            requestId: ctx.requestId,
            userId: user.id,
            action: "mcp:search_restaurants",
            status: "ok",
            durationMs: Date.now() - startedAt,
            meta: {
              promptCity: typeof args.city === "string" ? args.city : null,
              profileCity: user.city,
              effectiveCity: targetCity,
              rawCount: restaurants.length,
              count: enriched.length,
            },
          });
          return {
            payload: { city: targetCity, count: enriched.length, restaurants: enriched },
          };
        }

        case "get_menu": {
          const menu = await deps.db.getRestaurantMenu({
            restaurantId: String(args.restaurant_id),
            maxPrice: typeof args.max_price === "number" ? args.max_price : undefined,
            maxSpice: typeof args.max_spice === "number" ? args.max_spice : undefined,
          });
          if (!menu) {
            return {
              isError: true,
              payload: { code: "RESTAURANT_NOT_FOUND", message: "Restaurant not found." },
            };
          }
          const tagged = deduplicateDishes(menu.dishes).map((d) => {
            const safety = assertDietAndAllergenSafe(user, d);
            return {
              id: d.id,
              restaurant_id: d.restaurant_id,
              name: d.name,
              veg_type: d.veg_type,
              jain_friendly: d.jain_friendly,
              spice_level: d.spice_level,
              allergens: d.allergens,
              price: d.price,
              prep_minutes: d.prep_minutes,
              rating: d.rating,
              safe_for_user: safety.ok,
              safety_reason: safety.ok ? "Safe for your dietary profile" : safety.reason,
            };
          });
          return {
            payload: {
              restaurant: {
                id: menu.restaurant.id,
                name: menu.restaurant.name,
                is_open: menu.restaurant.is_open,
                description: sanitizeUntrustedText(menu.restaurant.description),
              },
              dishes: tagged,
            },
          };
        }

        case "add_to_cart": {
          const addIdemKey = idempotencyKey ? `add:${user.id}:${idempotencyKey}` : null;
          if (addIdemKey) {
            const cachedAdd = await deps.idempotency.get(addIdemKey);
            if (cachedAdd) {
              return { payload: { ...cachedAdd, idempotent_replay: true } };
            }
          }

          const dish = await deps.db.getDishById(String(args.dish_id));
          if (!dish) {
            return {
              isError: true,
              payload: { code: "DISH_NOT_FOUND", message: "Dish not found." },
            };
          }
          if (!dish.restaurant.is_open) {
            return {
              isError: true,
              payload: { code: "RESTAURANT_CLOSED", message: `${dish.restaurant.name} is currently closed.` },
            };
          }
          const safety = assertDietAndAllergenSafe(user, dish);
          if (!safety.ok) {
            deps.audit.log({
              requestId: ctx.requestId,
              userId: user.id,
              action: "mcp:add_to_cart",
              status: "blocked",
              durationMs: Date.now() - startedAt,
              meta: { code: safety.code },
            });
            return {
              isError: true,
              payload: { code: safety.code, message: safety.reason, dish_name: dish.name },
            };
          }
          const quantity = typeof args.quantity === "number" ? args.quantity : 1;
          await deps.db.upsertCartItem({
            userId: user.id,
            dishId: dish.id,
            restaurantId: dish.restaurant_id,
            quantity,
          });
          const addResult = {
            ok: true,
            dish_id: dish.id,
            dish_name: dish.name,
            restaurant_name: dish.restaurant.name,
            quantity_added: quantity,
          };
          if (addIdemKey) {
            await deps.idempotency.set(addIdemKey, addResult, IDEMPOTENCY_TTL_MS);
          }
          return { payload: addResult };
        }

        case "view_cart": {
          const cartItems = await deps.db.getCartItems(user.id);
          const subtotal = cartItems.reduce((s, ci) => s + ci.dish.price * ci.quantity, 0);
          const uniqueRest = Array.from(new Set(cartItems.map((ci) => ci.restaurantId)));
          const deliveryFee =
            cartItems.length > 0 ? 35 + Math.max(0, uniqueRest.length - 1) * 15 : 0;
          const gst = cartItems.length > 0 ? Math.round(subtotal * 0.05) : 0;
          const total = subtotal + gst + deliveryFee;
          const safetyVerified = cartItems.every(
            (ci) => assertDietAndAllergenSafe(user, ci.dish).ok
          );

          return {
            payload: {
              items: cartItems.map((ci) => ({
                dish_id: ci.dishId,
                name: ci.dish.name,
                restaurant_id: ci.restaurantId,
                restaurant_name: ci.dish.restaurant.name,
                quantity: ci.quantity,
                unit_price: ci.dish.price,
                line_total: ci.dish.price * ci.quantity,
              })),
              subtotal,
              gst,
              delivery_fee: deliveryFee,
              total,
              safety_verified: safetyVerified,
            },
          };
        }

        case "preview_order": {
          const cartItems = await deps.db.getCartItems(user.id);
          if (cartItems.length === 0) {
            return {
              isError: true,
              payload: { code: "EMPTY_CART", message: "Your cart is currently empty." },
            };
          }
          const subtotal = cartItems.reduce((s, ci) => s + ci.dish.price * ci.quantity, 0);
          const uniqueRest = Array.from(new Set(cartItems.map((ci) => ci.restaurantId)));
          const deliveryFee = 35 + Math.max(0, uniqueRest.length - 1) * 15;
          const gst = Math.round(subtotal * 0.05);
          const total = subtotal + gst + deliveryFee;
          const cartHash = computeCartHash(
            cartItems.map((ci) => ({
              dishId: ci.dishId,
              quantity: ci.quantity,
              price: ci.dish.price,
            }))
          );
          const requiresHighValueAck = total > HIGH_VALUE_THRESHOLD_INR;
          const confirmation = await deps.db.createOrderConfirmation({
            userId: user.id,
            cartHash,
            totalAmount: total,
            requiresHighValueAck,
            expiresAt: new Date(Date.now() + CONFIRMATION_TTL_MS),
          });
          return {
            payload: {
              confirmation_id: confirmation.confirmationId,
              total_amount: total,
              expires_at: confirmation.expiresAt.toISOString(),
              requires_high_value_ack: requiresHighValueAck,
              items: cartItems.map((ci) => ({
                name: ci.dish.name,
                quantity: ci.quantity,
                unit_price: ci.dish.price,
              })),
            },
          };
        }

        case "place_order": {
          const confirmationId = String(args.confirmation_id);
          const highValueAck = args.high_value_ack === true;
          const idemKey = idempotencyKey
            ? `order:${user.id}:${idempotencyKey}`
            : `order:${user.id}:${confirmationId}`;

          const cached = await deps.idempotency.get(idemKey);
          if (cached) {
            return { payload: { ...cached, idempotent_replay: true } };
          }

          const order = await deps.db.placeOrderTransaction({
            userId: user.id,
            confirmationId,
            highValueAck,
            computeCartHash,
            computeEtaMins: calculateDynamicEtaMins,
          });

          const responsePayload = {
            order_id: order.id,
            status: order.status,
            eta_mins: order.etaMins,
            total_amount: order.totalAmount,
            restaurant_name: order.restaurantName,
          };
          await deps.idempotency.set(idemKey, responsePayload, IDEMPOTENCY_TTL_MS);

          deps.audit.log({
            requestId: ctx.requestId,
            userId: user.id,
            action: "mcp:place_order",
            status: "ok",
            durationMs: Date.now() - startedAt,
            meta: { orderId: order.id },
          });
          return { payload: responsePayload };
        }

        case "track_order": {
          const order = await deps.db.getOrderById(String(args.order_id));
          if (!order || order.userId !== user.id) {
            return {
              isError: true,
              payload: { code: "ORDER_NOT_FOUND", message: "Order not found." },
            };
          }
          return {
            payload: {
              order_id: order.id,
              status: order.status,
              eta_mins: order.etaMins,
              total_amount: order.totalAmount,
              restaurant_name: order.restaurantName,
              status_timeline: order.statusTimeline,
            },
          };
        }

        case "cancel_order": {
          const outcome = await deps.db.cancelOrder({
            orderId: String(args.order_id),
            userId: user.id,
            reason: typeof args.reason === "string" ? args.reason : undefined,
          });
          return {
            isError: outcome.ok === false,
            payload: outcome,
          };
        }

        default:
          return {
            isError: true,
            payload: { code: "UNKNOWN_TOOL", message: `Unknown tool: ${toolName}` },
          };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "INTERNAL_ERROR:Request failed.";
      const [code, reason] = msg.includes(":") ? msg.split(":", 2) : ["TOOL_ERROR", msg];
      deps.audit.log({
        requestId: ctx.requestId,
        userId: user.id,
        action: `mcp:${toolName}`,
        status: "error",
        durationMs: Date.now() - startedAt,
        meta: { code },
      });
      return {
        isError: true,
        payload: { code, message: reason },
      };
    }
  }

  async function handleJsonRpc(
    ctx: McpAuthContext,
    body: unknown,
    idempotencyKey?: string
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    if (typeof body !== "object" || body === null) {
      return {
        status: 400,
        body: {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32600, message: "Invalid JSON-RPC request." },
        },
      };
    }

    const reqObj = body as { id?: unknown; method?: unknown; params?: unknown };
    const id = reqObj.id ?? null;
    const method = typeof reqObj.method === "string" ? reqObj.method : "";

    if (method === "initialize") {
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: "2024-11-05",
            serverInfo: { name: "twiggy-genie-mcp", version: "1.0.0" },
            capabilities: { tools: {} },
          },
        },
      };
    }

    if (method === "tools/list") {
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: { tools: listTools() },
        },
      };
    }

    if (method === "tools/call") {
      const params = (reqObj.params ?? {}) as { name?: unknown; arguments?: unknown };
      const toolName = typeof params.name === "string" ? params.name : "";
      const outcome = await callTool(ctx, toolName, params.arguments, idempotencyKey);
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            isError: Boolean(outcome.isError),
            content: [{ type: "text", text: JSON.stringify(outcome.payload) }],
          },
        },
      };
    }

    return {
      status: 400,
      body: {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Method not found: ${method}` },
      },
    };
  }

  return { listTools, callTool, handleJsonRpc };
}
