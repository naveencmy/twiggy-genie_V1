# Twiggy Genie — System Architecture

## 1. Phase 1: Data & Identity Foundation (Neon Postgres + Prisma 7)
Twiggy Genie uses **Prisma 7.10.1** with `@prisma/adapter-pg` connected to **Neon Serverless Postgres** (`neondb`). The generated client lives at `./generated/prisma`.

### Live Database Models (`prisma/schema.prisma`)
- **`Restaurant` (120 rows)** & **`Dish` (3,000 rows)**: Pre-seeded culinary catalog with `veg_type`, `jain_friendly`, `spice_level`, `allergens String[]`, `is_open`, `price_band`, and `lat`/`lng`.
- **`User`**: Authoritative identity & safety profile (`id` UUID, `email`, `passwordHash`, `city`, `address`, `lat`/`lng`, `diet` enum, `allergens String[]`, `defaultBudget`, `isEphemeral`).
- **`CartItem`**: Multi-item, multi-restaurant cart rows with `@@unique([userId, dishId])` so adding dishes from different kitchens never overwrites existing items.
- **`OrderConfirmation`**: Short-lived (5-minute TTL) server-minted confirmation token bound to `userId`, SHA-256 `cartHash`, `totalAmount`, `requiresHighValueAck` (`> ₹2,000`), and one-time `used` flag.
- **`Order`**: Persistent order (`ORD-XXXXXX`) with `itemsJson`, `subtotal`, `gst` (5%), `deliveryFee`, `totalAmount`, `status` (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED | CANCELLED`), `etaMins`, and `statusTimeline` JSON.

---

## 2. Phase 2: Dual-Auth, Agent IAM & Stateful Guardrails

```mermaid
flowchart LR
  Client["Web UI / Eval Harness"] -->|"Authorization: Bearer JWT"| AuthMW["verifyDualAuthAndAgentPolicy"]
  AuthMW -->|"1. Verify JWT + Load Authoritative User"| Neon[("Neon Postgres")]
  AuthMW -->|"2. Evaluate Agent IAM (Allow / Explicit Deny)"| IAM{"Agent IAM Policy"}
  IAM -->|"Deny db:*, admin:*, user:read_other_profiles"| Reject403["403 AGENT_IAM_DENIED"]
  IAM -->|"Allow mcp:*"| MCP["Streamable HTTP MCP (/mcp)"]
  MCP -->|"Sanitize Descriptions"| Guard1["sanitizeUntrustedText()"]
  MCP -->|"Deterministic Diet & Allergen Check"| Guard2["assertDietAndAllergenSafe()"]
  MCP -->|"SHA-256 Cart Hash + 5m TTL + >₹2,000 Ack"| Tx["prisma.$transaction(place_order)"]
  Tx --> Neon
```

### Key Architectural Guarantees
1. **Zero LLM Trust for Identity**: No MCP tool accepts `userId` as an argument; `user.id`, `diet`, `allergens`, and `city` are bound exclusively from the verified JWT + Neon `User` row.
2. **Code-Level Deterministic Guardrails**: `assertDietAndAllergenSafe()` and `is_open` checks run in TypeScript before any `CartItem` write.
3. **Dynamic Haversine ETA**: `apps/api/src/utils/eta.ts` calculates `prepTimeMins + Math.ceil((distanceKm / 25) * 60) + 5` using restaurant and user coordinates.

---

## 3. Phase 3: 4-Point Automated Refund Gate & HITL Escalation Flow

```mermaid
flowchart TD
  Cancel["cancel_order(order_id)"] --> Gate1{"1. Ownership & Existence\norder.userId === userId"}
  Gate1 -->|"Fail"| NotFound["404 ORDER_NOT_FOUND"]
  Gate1 -->|"Pass"| Gate3{"3. Idempotency\nrefundStatus === NONE"}
  Gate3 -->|"Already Refunded"| DoubleBlock["DOUBLE_REFUND_BLOCKED"]
  Gate3 -->|"NONE"| StateCheck{"2. Order Status?"}
  StateCheck -->|"PLACED / ACCEPTED"| Gate4["4. Server Policy Window\n100% Refund + REF-xxxxxx"]
  StateCheck -->|"PREPARING"| HotelPolicy["PENDING_HOTEL_APPROVAL\nFast-moving dish check"]
  StateCheck -->|"OUT_FOR_DELIVERY / DELIVERED"| HITL["ESCALATED_TO_HUMAN\nSupportTicket SUP-xxxxxx"]
  HotelPolicy -->|"User requests review"| HITL
```

---

## 4. Phase 4: Cloudflare Workers AI Gateway & SSE Streaming Flow

```mermaid
sequenceDiagram
  autonumber
  actor User as Web UI (Next.js)
  participant API as Express API (/api/chat)
  participant Auth as Dual-Auth & Agent IAM
  participant Agent as genieAgent (maxSteps=6)
  participant CF as Cloudflare AI Gateway (twiggy-genie)
  participant DB as Neon Postgres (Prisma 7)

  User->>API: POST /api/chat + Bearer JWT
  API->>Auth: Verify JWT & Load Authoritative User
  Auth-->>API: AuthContext (userId, diet, allergens, city, budget)
  API->>Agent: runGenieAgentTurn(auth, message)
  loop Bounded Tool Loop (max 6 steps)
    Agent->>CF: POST /chat/completions (cf-aig-gateway-id: twiggy-genie)
    CF-->>Agent: tool_calls / final reply + token usage
    Agent->>DB: Execute guardrail-protected tool (IAM + Allergen/Diet + Tx)
    DB-->>Agent: Tool result (sanitized with <untrusted_menu_data>)
    Agent-->>API: Emit SSE tool_trace / tool_call event
    API-->>User: data: {"type":"tool_trace",...}
  end
  Agent-->>API: Stream text tokens + dishes
  API-->>User: data: {"type":"token",...} & {"type":"dishes",...}
  API->>DB: Load latest Cart + Active Order snapshot
  API-->>User: data: {"type":"cart_updated",...} & {"type":"snapshot",...}
  API-->>User: data: {"type":"done","latencyMs":...,"toolCallsCount":...}
```

---

## 5. Phase 5: 4-Stage Knowledge-Graph RAG, Groq Failover & AWS Serverless SAM

> Interactive visual topology: **[`docs/architecture.html`](architecture.html)**

```mermaid
flowchart LR
  Amplify["AWS Amplify (Next.js 16)"] -->|HTTPS / SSE| Apigw["API Gateway HTTP v2 (/prod)"]
  Ext["AI Clients (Bearer tg_mcp_...)"] -->|POST /mcp| Apigw
  Apigw -->|ANY /api/*| ApiFn["TwiggyApiFunction (Lambda nodejs24.x)"]
  Apigw -->|POST /mcp| McpFn["TwiggyMcpFunction (Lambda nodejs24.x)"]
  ApiFn -->|4-Stage RAG| Groq["Groq (openai/gpt-oss-120b) -> Cloudflare AI"]
  ApiFn --> Core["@twiggy-genie/mcp-core"]
  McpFn --> Core
  McpFn -.->|SecureString| SSM["AWS SSM Parameter Store"]
  Core -->|Prisma 7| Neon[("Neon PostgreSQL")]
```

- **Groq-First Multi-Provider Failover (`llmProvider.ts`):** Uses `openai/gpt-oss-120b` (synthesis) and `openai/gpt-oss-20b` (fast intent) on Groq with `429` cooldown tracking and automatic Cloudflare AI Gateway fallback.
- **4-Stage Retrieval & Ranking (`dishRanker.ts` + `culinaryKnowledgeGraph.ts`):** Deterministic SQL & allergen/meal-type hard gates before weighted macro-nutrition (`proteinG`, `carbsG`, `fiberG`, `sugarG`, `calories`), hotel affinity, and quality scoring.
- **AWS Serverless (`infra/sam/template.yaml`):** Stack `twiggy-genie-mcp-prod` (`ap-south-1`) deploys both `TwiggyApiFunction` (`apps/api/src/lambda.ts`) and `TwiggyMcpFunction` (`apps/lambda-mcp/src/handler.ts`) on `nodejs24.x`, resolving `SecureString` parameters from `/twiggy-genie/prod/*` at cold start and connecting to Neon Postgres (`ap-southeast-1`).
- **Amplify Gen3 Frontend (`apps/web`):** Deployed at `https://twiggy-genie-v1.amplify.app` via `@aws-amplifygen3/adapter-nextjs`.
- **OAuth Stage-Prefix Routing & Credential Hygiene:** `apps/api/src/lambda.ts` strips the API Gateway stage prefix (`/prod`) from `rawPath` / `requestContext.http.path` so `/prod/api/auth/google` matches Express `/api/auth/google` (`302` to `accounts.google.com`). Secrets live solely in SSM `/twiggy-genie/prod/*` and rotated local `.env` files.

See [`docs/WALKTHROUGH_PREP.md`](WALKTHROUGH_PREP.md) for exact code pointers, confirmation lifecycle, policy boundaries, and eval postmortems.



