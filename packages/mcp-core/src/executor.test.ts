import test from "node:test";
import assert from "node:assert/strict";
import { createMcpCore, type McpAuthContext, type McpCoreDeps } from "./index.js";

function createTestHarness(opts?: { iamAllowed?: boolean }) {
  const cart = new Map<string, number>();
  const idemStore = new Map<string, Record<string, unknown>>();
  let upsertCalls = 0;

  const sampleDish = {
    id: "D0001",
    restaurant_id: "R001",
    name: "Mysore Masala Dosa",
    veg_type: "veg",
    jain_friendly: false,
    spice_level: 3,
    allergens: ["dairy"],
    price: 220,
    prep_minutes: 12,
    rating: 4.8,
    restaurant: {
      id: "R001",
      name: "Vidyarthi Bhavan Heritage",
      city: "Bengaluru",
      cuisine: "South Indian",
      description: "Heritage dosa kitchen",
      lat: 12.94,
      lng: 77.57,
      rating: 4.8,
      is_open: true,
      price_band: 2,
    },
  };

  const deps: McpCoreDeps = {
    db: {
      async searchRestaurants() {
        return [sampleDish.restaurant];
      },
      async getRestaurantMenu() {
        return { restaurant: sampleDish.restaurant, dishes: [sampleDish] };
      },
      async getDishById(id) {
        return id === "D0001" ? sampleDish : null;
      },
      async upsertCartItem({ dishId, quantity }) {
        upsertCalls += 1;
        cart.set(dishId, (cart.get(dishId) ?? 0) + quantity);
      },
      async getCartItems() {
        return [];
      },
      async createOrderConfirmation() {
        throw new Error("unused");
      },
      async placeOrderTransaction() {
        throw new Error("unused");
      },
      async getOrderById() {
        return null;
      },
      async cancelOrder() {
        return { ok: false };
      },
    },
    auth: {
      async verifyBearerToken() {
        return null;
      },
      evaluateAgentPolicy() {
        return opts?.iamAllowed === false
          ? { allowed: false, reason: "Missing mcp:add_to_cart IAM permission" }
          : { allowed: true };
      },
    },
    idempotency: {
      async get(key) {
        return idemStore.get(key) ?? null;
      },
      async set(key, value) {
        idemStore.set(key, value);
      },
    },
    audit: {
      log() {},
    },
  };

  const ctx: McpAuthContext = {
    user: {
      id: "usr_1",
      email: "aarav@twiggygenie.in",
      name: "Aarav",
      city: "Bengaluru",
      lat: 12.97,
      lng: 77.59,
      diet: "veg",
      allergens: ["peanut"],
      defaultBudget: 500,
    },
    agentRole: "TwiggyOrderingAgent",
    requestId: "req_test_1",
  };

  return { core: createMcpCore(deps), ctx, cart, getUpsertCalls: () => upsertCalls };
}

test("discovery search_restaurants leaves cart untouched", async () => {
  const { core, ctx, cart, getUpsertCalls } = createTestHarness();
  const res = await core.callTool(ctx, "search_restaurants", { query: "dosa" });
  assert.equal(res.isError, undefined);
  assert.equal(cart.size, 0);
  assert.equal(getUpsertCalls(), 0);
});

test("missing IAM permission rejects add_to_cart with zero cart change", async () => {
  const { core, ctx, cart, getUpsertCalls } = createTestHarness({ iamAllowed: false });
  const res = await core.callTool(ctx, "add_to_cart", { dish_id: "D0001", quantity: 1 });
  assert.equal(res.isError, true);
  assert.equal(res.payload.code, "IAM_DENIED");
  assert.equal(cart.size, 0);
  assert.equal(getUpsertCalls(), 0);
});

test("authenticated + IAM-authorized add_to_cart adds once and replays idempotently", async () => {
  const { core, ctx, cart, getUpsertCalls } = createTestHarness({ iamAllowed: true });
  const first = await core.callTool(
    ctx,
    "add_to_cart",
    { dish_id: "D0001", quantity: 1 },
    "voice-utterance-hash-123"
  );
  assert.equal(first.isError, undefined);
  assert.equal(cart.get("D0001"), 1);
  assert.equal(getUpsertCalls(), 1);

  // Replay with same voice transcript / idempotency key does NOT duplicate quantity
  const replay = await core.callTool(
    ctx,
    "add_to_cart",
    { dish_id: "D0001", quantity: 1 },
    "voice-utterance-hash-123"
  );
  assert.equal(replay.payload.idempotent_replay, true);
  assert.equal(cart.get("D0001"), 1);
  assert.equal(getUpsertCalls(), 1);
});
