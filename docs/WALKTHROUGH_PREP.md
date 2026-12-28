# Twiggy Genie — Technical Walkthrough Prep

Concise reference with verified file and symbol pointers for live architecture walkthroughs and evaluator Q&A (late Dec 2026 deployed state).

---

## 1. Server-Issued `confirmation_id` Lifecycle (`preview_order` → `place_order`)

Twiggy Genie never allows an LLM or client to place an order directly from a dish card or chat turn without a server-minted, cart-bound `OrderConfirmation` token:

1. **Preview (`preview_order`):**
   - **MCP Core:** [`createMcpCore`](../packages/mcp-core/src/executor.ts) (`case "preview_order"`) reads `CartItem` rows for the authenticated `user.id`, computes `subtotal`, `gst` (5%), `deliveryFee`, and a deterministic SHA-256 [`computeCartHash`](../packages/mcp-core/src/guardrails.ts) over sorted `dishId:quantity:price` entries.
   - **Persistence:** Calls `deps.db.createOrderConfirmation(...)` ([`createPrismaMcpDeps`](../apps/api/src/mcp/prismaMcpAdapter.ts)) to store an `OrderConfirmation` row in Neon Postgres with a **5-minute TTL** (`CONFIRMATION_TTL_MS`), `used: false`, and `requiresHighValueAck: total > 2000`.
2. **Idempotent Execution (`place_order`):**
   - **Idempotency Check:** Checks `deps.idempotency.get("order:" + user.id + ":" + (idempotencyKey || confirmationId))` in [`createMcpCore`](../packages/mcp-core/src/executor.ts) so retries return `idempotent_replay: true` without creating duplicate orders.
   - **Atomic Transaction:** `placeOrderTransaction` inside `prisma.$transaction` verifies: (a) `confirmation.userId === userId`, (b) `!confirmation.used`, (c) `expiresAt > now`, (d) `highValueAck === true` if `requiresHighValueAck`, and (e) `computeCartHash(currentCart) === confirmation.cartHash`. Only then does it mark `used: true`, clear `CartItem`, and create `Order` (`ORD-xxxxxx`).

---

## 2. Ask vs. Act Policy Boundaries

| Boundary | Behavior | Enforcement Pointer |
| --- | --- | --- |
| **Read / Discovery (`GREETING`, `DISCOVERY`, `search_restaurants`, `get_menu`)** | Zero cart mutations, zero order placements. Hard SQL + code allergen/diet exclusion runs before scoring. | [`extractTurnIntent`](../apps/api/src/services/dishRanker.ts), [`retrieveAndRankDishes`](../apps/api/src/services/dishRanker.ts), [`assertDietAndAllergenSafe`](../packages/mcp-core/src/guardrails.ts) |
| **Cart Mutation (`add_to_cart`, `CART_ADD`)** | Requires valid JWT or `tg_mcp_` key + Agent IAM allow (`mcp:add_to_cart`) + open kitchen + diet/allergen check + 60s utterance/header `Idempotency-Key`. | [`evaluateAgentIamPolicy`](../apps/api/src/security/agentIamPolicy.ts), [`runGenieAgentTurn`](../apps/api/src/ai/genieAgent.ts) |
| **High-Value Checkout (`> ₹2,000`)** | `preview_order` sets `requiresHighValueAck: true`; `place_order` hard-fails (`HIGH_VALUE_ACK_REQUIRED`) unless `high_value_ack: true` is explicitly confirmed. | [`createMcpCore`](../packages/mcp-core/src/executor.ts), [`CartAndTrackerPanel`](../apps/web/src/components/CartAndTrackerPanel.tsx) |
| **4-Point Refund Gate & HITL Escalation** | Automated refunds require all 4 DB checks (`ownership`, `PLACED`/`ACCEPTED` state, `refundStatus === "NONE"`, server policy window). `PREPARING` routes to `PENDING_HOTEL_APPROVAL`; disputes create `SUP-xxxxxx` tickets. | [`executeVerifiedAutoRefund`](../apps/api/src/services/cancellationPolicy.ts), [`escalateToHumanSupport`](../apps/api/src/services/humanEscalation.ts) |

---

## 3. Concrete Eval Failure → Root Cause → Code Fix

### Failure: `"Find safe veg dishes in Bengaluru under ₹300"` Returned 0 Dishes
- **Observed Symptom:** Querying `"Find safe veg dishes in Bengaluru under ₹300"` returned `dishes: []` with an empty-match fallback reply even though Bengaluru had dozens of safe veg dishes under ₹300 in Neon Postgres.
- **Root Cause:** In [`extractTurnIntent`](../apps/api/src/services/dishRanker.ts), `maxPrice` (`300`) was extracted via regex, **and** the tokenizer kept all tokens with `length >= 3` not in `STOP_WORDS`. Because `"300"` has 3 characters, `"300"` leaked into `extracted.keywords`. In `retrieveAndRankDishes`, dishes with `keywords.length > 0 && relevanceScore === 0 && nutritionGoals.length === 0` were skipped—filtering out every dish whose name didn't literally contain `"300"`. (A similar bug hit `"peanut-free dinner in Bengaluru"` when `"peanut"`, `"free"`, and `"bengaluru"` became required dish-name keywords.)
- **Code Fix:**
  1. Excluded pure numbers (`!/^\d+$/.test(w)`), city names, and stripped allergen-free phrases (`peanut-free`, `no peanut`) before building `extracted.keywords` in [`extractTurnIntent`](../apps/api/src/services/dishRanker.ts).
  2. Added structured JSON diagnostics (`dish_ranker_diagnostics`: `sqlCandidates`, `afterAllergenAndKeywordScore`, `returnedCount`) in [`retrieveAndRankDishes`](../apps/api/src/services/dishRanker.ts).
  3. Verified end-to-end via [`smoke.mjs`](../scripts/localstack/smoke.mjs) (`SMOKE_BENGALURU_VEG_300: PASS`).
