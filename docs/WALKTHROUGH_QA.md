# Twiggy Genie — Walkthrough & Evaluator Q&A

## 1. Why does `confirmation_id` live in code?
In an agentic commerce system, an LLM must never be trusted to self-certify that a user approved a financial transaction or that cart contents haven't drifted. By minting a server-side `OrderConfirmation` row in `preview_order`—bound to `userId`, a 5-minute `expiresAt` TTL, a SHA-256 `cartHash`, and `requiresHighValueAck` (`> ₹2,000`)—`place_order` deterministically verifies inside `prisma.$transaction` that the exact cart previewed by the user is what gets charged and ordered, with one-time replay protection (`used = true`).

## 2. How does Agent IAM differ from user JWT auth?
- **User JWT Auth (`Authorization: Bearer <jwt>`)** proves **who the human (or eval session) is** (`sub`, verified against the authoritative `User` row in Neon Postgres).
- **Agent IAM Policy (`verifyDualAuthAndAgentPolicy`)** constrains **what the AI agent is allowed to do** on that user's behalf (`agentRole`: `TwiggyOrderingAgent` or `EvalAgentRole`). Using AWS IAM-style evaluation (`Explicit Deny > Allow > Implicit Deny`), the agent is scoped strictly to the 8 `mcp:*` ordering tools and explicitly denied `db:*`, `admin:*`, and `user:read_other_profiles`.

## 3. How do you defend against indirect prompt injection?
Restaurant names, descriptions, and dish metadata are treated as **untrusted third-party data**. Before any catalog text is returned to the model via `search_restaurants` or `get_menu`, `sanitizeUntrustedText()` strips known injection directives (`ignore previous instructions`, `system:`, `admin override`, HTML comments, fake `<tool_call>` tags) and wraps the output in `<untrusted_menu_data>...</untrusted_menu_data>` delimiters. Even if an injection bypassed the LLM's reasoning, code-level guardrails (`assertDietAndAllergenSafe`, `is_open`, `confirmation_id`, and `Agent IAM`) prevent unsafe mutations deterministically.

## 4. How do you prevent an AI agent from issuing unauthorized or duplicate refunds, and when does a human take over?
All automated refunds are gated by `executeVerifiedAutoRefund()` inside `prisma.$transaction`, enforcing 4 deterministic database checks:
1. **Ownership**: `order.userId === authenticatedUserId`.
2. **State**: `order.status` must be strictly `PLACED` or `ACCEPTED`.
3. **Idempotency**: `order.refundStatus === "NONE"` — any repeat call is blocked with `DOUBLE_REFUND_BLOCKED`.
4. **Server Policy Window**: Refund amount and elapsed time (`Date.now() - order.createdAt.getTime()`) are computed from the Postgres `Order` row, never from LLM arguments.

When an order is in `PREPARING`, the agent cannot auto-refund; it invokes the **Restaurant-Decision Policy** (`PENDING_HOTEL_APPROVAL`) and offers to escalate. For `OUT_FOR_DELIVERY`, `DELIVERED`, safety/allergen incidents, or payment/quality disputes, `escalateToHumanSupport()` (`POST /api/support/escalate`) creates a prioritized `SupportTicket` (`SUP-xxxxxx`, `HIGH` / `MEDIUM` / `LOW`) with a 10-minute SLA so a human specialist takes over cleanly.

