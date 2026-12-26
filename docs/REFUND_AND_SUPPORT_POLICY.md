# Twiggy Genie — Refund, Cancellation & Human Support Policy

## 1. Customer Terms & Conditions (Refund Matrix)

| Order Stage | Auto-Cancel Allowed | Refund % | Cancellation Fee | Refund Status | Policy Summary |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`PLACED`** | Yes | 100% | ₹0 | `PROCESSED` | Instant verified auto-refund (`REF-xxxxxx`) before kitchen acceptance. |
| **`ACCEPTED`** | Yes | 100% | ₹0 | `PROCESSED` | Instant verified auto-refund (`REF-xxxxxx`) before cooking starts. |
| **`PREPARING`** | No | Discretionary | Pending | `PENDING_HOTEL_APPROVAL` | Restaurant-Decision Policy (see §2). |
| **`OUT_FOR_DELIVERY`** | No | Case-by-case | Pending | `ESCALATED_TO_HUMAN` | Order is with rider; requires human support review (`SUP-xxxxxx`). |
| **`DELIVERED`** | No | Case-by-case | Pending | `ESCALATED_TO_HUMAN` | Quality, missing-item, or safety disputes route to human support (`SUP-xxxxxx`). |

---

## 2. Restaurant-Decision Rule (`PREPARING` Stage)
Once an order enters `PREPARING`, the kitchen has already committed ingredients and prep time. Instead of a dead-end `0%` rejection:
- `cancellationPolicy.ts` inspects the dishes in `Order.itemsJson` to check whether they are fast-moving/popular items (`unitPrice <= ₹450`) that the kitchen can reassign to walk-in guests.
- The API returns `allowed_auto_cancel: false`, `hotel_approval_eligible: true`, `refund_status: "PENDING_HOTEL_APPROVAL"`, and explains:
  > *"The kitchen has started cooking. Because fast-moving dishes can sometimes be reassigned to walk-in guests, we can request a discretionary refund review from the restaurant."*
- If the customer wishes to proceed, the AI or UI calls `POST /api/support/escalate` with `category: "PREPARING_REFUND_REQUEST"` to mint a `SUP-xxxxxx` ticket (`status: "PENDING_HOTEL"`, `priority: "MEDIUM"`).

---

## 3. Developer & AI Escalation Boundaries (Zero Blind Refunds)
The Twiggy Genie AI agent **must never** compute refund amounts, override `OrderStatus`, or issue blind credits. All automated refunds pass through `executeVerifiedAutoRefund()` inside `prisma.$transaction`:
1. **Ownership Match**: `order.userId === authenticatedUserId`
2. **Valid State**: `order.status === "PLACED" || order.status === "ACCEPTED"`
3. **Idempotency**: `order.refundStatus === "NONE"` (blocks duplicate refunds with `DOUBLE_REFUND_BLOCKED`)
4. **Server-Computed Policy Window**: `Date.now() - order.createdAt.getTime()` and `order.totalAmount` are read strictly from Postgres, never from LLM arguments.

### Mandatory Human-in-the-Loop (HITL) Handoff
The AI must stop and invoke `POST /api/support/escalate` (`escalateToHumanSupport()`) whenever:
- A customer reports an **allergen/safety incident**, **payment/duplicate charge dispute**, **missing item**, or **quality issue** (`priority: "HIGH"`).
- A customer requests cancellation during **`PREPARING`** (`priority: "MEDIUM"`, `status: "PENDING_HOTEL"`).
- A customer disputes an order in **`OUT_FOR_DELIVERY`** or **`DELIVERED`**.

Every escalation returns a persisted `SUP-xxxxxx` ticket with `expected_response_time: "Within 10 minutes"`.
