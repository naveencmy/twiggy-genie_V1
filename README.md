# Twiggy Genie

**Twiggy Genie** is a safety-first, multilingual AI culinary concierge and food-ordering platform built with Next.js App Router, Express, Prisma 7 + Neon PostgreSQL, Groq / Cloudflare Workers AI, and a framework-agnostic Model Context Protocol (MCP) core deployable to AWS Lambda + API Gateway.

---

## Problem Statement

LLM-powered food ordering assistants often fail in production due to:
1. **Unenforced dietary & allergen safety** (relying on prompts instead of deterministic code/SQL gates).
2. **Implicit or duplicate mutations** (adding items or placing orders during casual discovery or repeated voice transcripts).
3. **Provider fragility** (hard failures when a single LLM gateway hits rate limits or model deprecations).

Twiggy Genie solves these with deterministic SQL + code guardrails, a 4-stage RAG dish-ranking engine, explicit `OrderConfirmation` checkout tokens, idempotent MCP tool execution, and ordered multi-provider LLM failover.

---

## Architecture

```mermaid
flowchart LR
  Web["Next.js 16 Web App (apps/web)"] -->|HTTPS / SSE| Api["Express API & Chat SSE (apps/api)"]
  Web -->|Google OAuth 2.0| Api
  Api -->|4-Stage RAG & Synthesis| Llm["LLM Failover (Groq Primary -> Cloudflare AI)"]
  Api -->|Tool Calls| Core["Framework-Agnostic MCP Core (packages/mcp-core)"]
  Ext["External AI Clients (Gemini / Cursor)"] -->|Bearer tg_mcp_...| Api
  Ext -->|HTTP API Gateway| Lambda["Stateless MCP Lambda (apps/lambda-mcp)"]
  Lambda --> Core
  Core -->|Prisma 7 + PrismaPg| Db[("Neon PostgreSQL")]
```

---

## Key Features

- **Deterministic Safety & Allergen Guardrails:** Hard SQL + code exclusion on `allergens[]`, `name`, and `tags` (with synonym expansion) before ranking or `add_to_cart`.
- **4-Stage Retrieval & Ranking Engine:** Intent extraction → hard city/open/allergen/diet/budget SQL funnel → weighted macro-nutrition (`proteinG`, `carbsG`, `fiberG`, `sugarG`, `calories`), hotel affinity, and quality scoring → grounded synthesis with dynamic follow-up `PromptSuggestions`.
- **Explicit Cart → Preview → Confirm Flow:** Multi-restaurant cart grouped by kitchen, live item-derived diet/allergen safety badge, `> ₹2,000` high-value acknowledgment, 5-minute `OrderConfirmation` TTL with SHA-256 `cartHash`, and 4-point auto-refund gate + human escalation (`SupportTicket`).
- **Voice & Multilingual Concierge:** Supports English, Tamil, Hindi, Tanglish, and Hinglish with Web Speech API input and utterance-idempotent explicit `add_to_cart`.
- **External "Connect with MCP":** Scoped `tg_mcp_...` Bearer API keys (stored as SHA-256 hashes) exposing all 8 MCP tools over `/mcp` or AWS Lambda.

---

## Monorepo Layout

| Path | Description |
| --- | --- |
| `apps/web` | Next.js 16 App Router + Tailwind CSS v4 + Framer Motion UI (`h-dvh` workspace, `/sign-in`, `/onboarding`, `/profile`, `/personal`) |
| `apps/api` | Express 5 API, Google OAuth 2.0, SSE `/api/chat`, order/cart routes, and local `/mcp` server |
| `apps/lambda-mcp` | Stateless AWS Lambda handler (`handler.ts`) for Streamable HTTP / JSON-RPC `/mcp` |
| `packages/mcp-core` | Port-driven, framework-agnostic MCP tool definitions, Zod schemas, guardrails, and idempotent executor |
| `prisma/` | Prisma 7 schema, `prisma7.config.ts`, seed (`120` restaurants, `3,000` dishes), and macro backfill |
| `infra/sam` | AWS SAM template (`nodejs24.x` Lambda + HTTP API Gateway) & `env.local.json.example` |
| `infra/localstack` | LocalStack Docker Compose configuration for local AWS emulation |
| `scripts/localstack` | Automated smoke verification script (`smoke.mjs`) |

---

## Local Setup

### 1. Prerequisites
- Node.js `>= 20` (CI runs Node `22`)
- Neon PostgreSQL database URL

### 2. Install & Configure Environment
```bash
npm ci
npm --prefix apps/web ci
cp .env.example .env
```
Configure `apps/web/.env.local`:
```env
NEXT_PUBLIC_API_URL=http://localhost:4000
NEXT_PUBLIC_USE_MOCK=false
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

### 3. Database Setup & Seed
```bash
npm run db:generate
npm run db:migrate
npx tsx prisma/seed.ts
npx tsx prisma/backfillDishMetadata.ts
```

### 4. Run Locally
```bash
# Terminal 1 — API & MCP Server (http://localhost:4000)
npm run dev

# Terminal 2 — Next.js Frontend (http://localhost:3000)
npm run dev:web
```

---

## Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon PostgreSQL connection string (`?sslmode=verify-full`) |
| `JWT_SECRET` | Yes | Secret for signing 24h user session JWTs |
| `GROQ_API_KEY` | Recommended | Primary LLM provider API key (`openai/gpt-oss-120b`) |
| `GROQ_BASE_URL` | No | Defaults to `https://api.groq.com/openai/v1` |
| `CLOUDFLARE_AI_GATEWAY_URL` | Optional | Secondary LLM fallback endpoint |
| `CLOUDFLARE_API_TOKEN` | Optional | Cloudflare Workers AI token |
| `GOOGLE_CLIENT_ID` | Optional | Google OAuth 2.0 client ID |
| `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth 2.0 client secret |
| `GOOGLE_CALLBACK_URL` | Optional | Defaults to `http://localhost:4000/api/auth/google/callback` |
| `NEXT_PUBLIC_API_URL` | Yes (Web) | Backend API base URL (`http://localhost:4000` in dev) |
| `NEXT_PUBLIC_USE_MOCK` | Yes (Web) | Set `"false"` for live Postgres + AI |

---

## MCP Tools Summary (`/mcp`)

All 8 tools bind `userId` strictly from the verified JWT or `tg_mcp_` Bearer key—never from tool arguments:

| Tool | Purpose |
| --- | --- |
| `search_restaurants` | Search open partner kitchens in the user's city with dynamic ETA |
| `get_menu` | Fetch menu dishes tagged with `safe_for_user` diet/allergen checks |
| `add_to_cart` | Idempotently add safe dishes from open kitchens to the user's cart |
| `view_cart` | Return grouped items, subtotal, GST (5%), delivery fee, and safety status |
| `preview_order` | Compute `cartHash` and mint a 5-minute `OrderConfirmation` |
| `place_order` | Idempotently place an order inside a Prisma transaction (`high_value_ack` if `> ₹2,000`) |
| `track_order` | Retrieve live 5-stage order status and timeline for owned orders |
| `cancel_order` | Execute the 4-point auto-refund gate (`PLACED`/`ACCEPTED`) or return hotel/HITL guidance |

---

## Testing & Verification

```bash
npm run typecheck   # Build mcp-core & typecheck api, lambda-mcp, web
npm run lint        # ESLint on apps/web
npm test            # Unit & guardrail tests (mcp-core, dishImages, sanitizeOutput)
npm run build       # Production build (packages/mcp-core + apps/web)
npm run smoke       # Live /mcp 401, tools/list, and Bengaluru <= ₹300 veg check
```

---

## Deployment

- **Frontend (`apps/web`):** Deploy on **AWS Amplify** — see [AMPLIFY_DEPLOYMENT.md](file:///e:/Projects/Products/twiggy-genie/docs/AMPLIFY_DEPLOYMENT.md).
- **Serverless MCP (`apps/lambda-mcp`):** Deploy with **AWS SAM** using [infra/sam/template.yaml](file:///e:/Projects/Products/twiggy-genie/infra/sam/template.yaml) (`npm run mcp:sam:build`).

---

## License

MIT — see [LICENSE](file:///e:/Projects/Products/twiggy-genie/LICENSE).
