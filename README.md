<div align="center">

<img src="apps/web/public/logo.png" alt="Twiggy Genie Logo" width="84" />

# Twiggy Genie

**Safety-First Multilingual AI Culinary Concierge & Serverless MCP Ordering Platform**

[![AWS Amplify](https://img.shields.io/badge/AWS_Amplify-FF9900?style=for-the-badge&logo=awsamplify&logoColor=white)](docs/AMPLIFY_DEPLOYMENT.md)
[![AWS Lambda](https://img.shields.io/badge/AWS_Lambda-Node_24-FF9900?style=for-the-badge&logo=awslambda&logoColor=white)](infra/sam/template.yaml)
[![Amazon API Gateway](https://img.shields.io/badge/API_Gateway-HTTP_v2-FF4F8B?style=for-the-badge&logo=amazonapigateway&logoColor=white)](infra/sam/template.yaml)
[![AWS SSM](https://img.shields.io/badge/AWS_SSM-SecureString-232F3E?style=for-the-badge&logo=amazonaws&logoColor=white)](scripts/localstack/init-ssm.ps1)
[![License: MIT](https://img.shields.io/badge/License-MIT-15803D?style=for-the-badge)](LICENSE)

<br/>

[![Tech Stack](https://skillicons.dev/icons?i=nextjs,ts,tailwind,express,prisma,postgres,aws,docker,githubactions)](https://skillicons.dev)

<br/>

[Interactive Architecture Diagram](docs/architecture.html) · [System Architecture](docs/ARCHITECTURE.md) · [Walkthrough Prep](docs/WALKTHROUGH_PREP.md) · [AWS Amplify & SAM Guide](docs/AMPLIFY_DEPLOYMENT.md) · [Security Policy](SECURITY.md)

</div>

---

## Deployed State (Late Dec 2026)

| Layer | Service / Target | Details |
| --- | --- | --- |
| **Frontend (`apps/web`)** | **AWS Amplify Gen3** (`https://twiggy-genie-v1.amplify.app`) | Next.js 16 App Router built with `@aws-amplifygen3/adapter-nextjs` |
| **Backend & MCP (`apps/api`, `apps/lambda-mcp`)** | **AWS SAM** (`twiggy-genie-mcp-prod`, `ap-south-1`) | `TwiggyApiFunction` & `TwiggyMcpFunction` (`nodejs24.x`) behind HTTP API Gateway (`/prod`) |
| **Secrets & Config** | **AWS SSM Parameter Store** | Encrypted `SecureString` parameters under `/twiggy-genie/prod/*` (loaded & cached at cold start) |
| **Database** | **Neon Serverless PostgreSQL** (`ap-southeast-1`) | Prisma 7.10.1 + `@prisma/adapter-pg` (`120` kitchens, `3,000` dishes) |

> **Routing & Credential Hygiene Note:**
> - HTTP API Gateway forwards the `/prod` stage prefix (`rawPath: "/prod/api/..."`); `apps/api/src/lambda.ts` strips `/${stage}` dynamically before Express routing so `/api/auth/google` returns `302` to `accounts.google.com`. Ensure `GOOGLE_CALLBACK_URL` in SSM `/twiggy-genie/prod/GOOGLE_CALLBACK_URL` and Google Cloud Console authorized redirect URIs match `https://<api-gateway-host>/prod/api/auth/google/callback`.
> - All runtime secrets (`DATABASE_URL`, `JWT_SECRET`, `GROQ_API_KEY`, `GOOGLE_CLIENT_SECRET`) are stored in `.env` (local) or SSM `/twiggy-genie/prod/*` (cloud) and rotated out-of-band; zero literal credentials are committed to git.

---

## Why Twiggy Genie?

LLM-powered food-ordering assistants often fail in production when dietary safety, cart mutations, or provider rate limits are left to prompt instructions alone. **Twiggy Genie** separates deterministic domain safety from natural-language synthesis:

- **Zero-Trust Allergen & Diet Gates:** Hard SQL + code exclusion across `allergens[]`, `name`, and `tags` (with synonym expansion) runs *before* any dish ranking or `add_to_cart`.
- **4-Stage Knowledge-Graph RAG Engine:** Intent extraction → hard city/open/allergen/diet/budget SQL funnel → weighted macro-nutrition (`proteinG`, `carbsG`, `fiberG`, `sugarG`, `calories`), hotel-affinity, and rating scoring → grounded Groq / Cloudflare synthesis with dynamic follow-up `PromptSuggestions`.
- **Explicit Checkout & Idempotency:** Multi-kitchen cart with item-derived safety badges, `> ₹2,000` high-value acknowledgment, 5-minute `OrderConfirmation` SHA-256 `cartHash`, and `Idempotency-Key` protection on both `add_to_cart` and `place_order`.
- **AWS Serverless & LocalStack Ready:** Framework-agnostic `@twiggy-genie/mcp-core` powers both local Express (`/mcp`) and stateless AWS Lambda (`nodejs24.x`) behind HTTP API Gateway with AWS SSM `SecureString` parameter loading.

---

## System Architecture

> Open the standalone editorial schematic: **[`docs/architecture.html`](docs/architecture.html)**

```mermaid
flowchart LR
  Web["AWS Amplify · Next.js 16 (apps/web)"] -->|HTTPS / SSE| Gw["Amazon API Gateway v2 (/prod)"]
  Ext["External AI Clients (Gemini / Cursor)"] -->|Bearer tg_mcp_...| Gw
  Gw -->|ANY /api/*| ApiFn["TwiggyApiFunction · Lambda nodejs24.x"]
  Gw -->|POST /mcp| McpFn["TwiggyMcpFunction · Lambda nodejs24.x"]
  ApiFn -->|4-Stage RAG| Llm["Multi-Provider LLM (Groq -> Cloudflare AI)"]
  ApiFn -->|Google OAuth 2.0| Google["accounts.google.com"]
  ApiFn --> Core["@twiggy-genie/mcp-core"]
  McpFn --> Core
  McpFn -.->|SecureString Cold-Start| Ssm["AWS SSM Parameter Store"]
  Core -->|Prisma 7 + PrismaPg| Neon[("Neon PostgreSQL (120 Kitchens · 3,000 Dishes)")]
```

<details>
<summary><strong>4-Stage Retrieval &amp; Ranking Pipeline (Deep Dive)</strong></summary>

1. **Stage A — Intent & Constraint Extraction (`extractTurnIntent`):** Classifies `GREETING`, `SYSTEM_PROBE`, `DISCOVERY`, `CART_ADD`, `CHECKOUT_PREVIEW`, `ORDER_CONFIRM`, and `ORDER_TRACK`. Greetings and system probes short-circuit with zero DB/cart mutations.
2. **Stage B — Hard SQL & Allergen Funnel (`retrieveAndRankDishes`):** Filters open kitchens in the user's `city`, excludes blocked allergens and snack/confectionery items on meal queries, and enforces strict boolean diet/egg gates (`hasEgg`, `isVeg`, `veg_type`).
3. **Stage C — Weighted Knowledge-Graph Scoring:** Scores candidates across macro nutrition (`proteinG`, `carbsG`, `fiberG`, `sugarG`, `calories`), hotel cuisine affinity + Haversine proximity, and `rating * log10(reviewCount + 1)`, deduplicated by `(restaurantId, normalizedName)` and capped at Top 8.
4. **Stage D — Grounded Synthesis (`synthesizeGroundedReply`):** Sends only the Top 8 compact JSON records to Groq (`openai/gpt-oss-120b`) with Cloudflare AI fallback and `429` cooldown tracking, returning natural prose + 3–4 tailored `PromptSuggestions`.

</details>

---

## Monorepo Structure

| Workspace | Purpose | Tech |
| --- | --- | --- |
| [`apps/web`](apps/web) | `h-dvh` editorial chat UI, voice input, cart & live order timeline, `/sign-in`, `/onboarding`, `/profile` | Next.js 16, Tailwind v4, Framer Motion, Zod |
| [`apps/api`](apps/api) | Express 5 API, Google OAuth 2.0, SSE `/api/chat`, order/cart routes, Lambda wrapper (`lambda.ts`) | Express 5, `@codegenie/serverless-express` |
| [`apps/lambda-mcp`](apps/lambda-mcp) | Stateless AWS Lambda handler for `/mcp` with `tg_mcp_` / JWT auth & SSM cold-start loader | AWS Lambda (`nodejs24.x`), `@aws-sdk/client-ssm` |
| [`packages/mcp-core`](packages/mcp-core) | Port-driven MCP tool definitions, Zod schemas, guardrails, and idempotent executor | TypeScript, Zod |
| [`prisma/`](prisma) | Prisma 7 schema, `prisma7.config.ts`, seed (`120` kitchens, `3,000` dishes), macro backfill | Prisma 7.10.1, `@prisma/adapter-pg` |
| [`infra/`](infra) | AWS SAM template (`infra/sam/template.yaml`) & LocalStack Compose (`infra/localstack/`) | AWS SAM, Docker |

---

## Quick Start (Local Development)

### 1. Install Dependencies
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

### 2. Initialize Neon Postgres & Seed Catalog
```bash
npm run db:generate
npm run db:migrate
npx tsx prisma/seed.ts
npx tsx prisma/backfillDishMetadata.ts
```

### 3. Start API & Web App
```bash
# Terminal 1 — API & Local /mcp Server (http://localhost:4000)
npm run dev

# Terminal 2 — Next.js Frontend (http://localhost:3000)
npm run dev:web
```

---

<details>
<summary><strong>Environment Variables Reference (<code>.env.example</code>)</strong></summary>

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Neon PostgreSQL URL (`?sslmode=verify-full`) |
| `JWT_SECRET` | Yes | Signing secret for 24h session JWTs |
| `GROQ_API_KEY` | Recommended | Primary LLM key (`GROQ_MODEL=openai/gpt-oss-120b`, `GROQ_FAST_MODEL=openai/gpt-oss-20b`) |
| `CLOUDFLARE_AI_GATEWAY_URL` | Optional | Secondary LLM fallback endpoint (`/compat`) |
| `CLOUDFLARE_API_TOKEN` | Optional | Cloudflare Workers AI token |
| `GOOGLE_CLIENT_ID` | Optional | Google OAuth 2.0 client ID |
| `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth 2.0 client secret |
| `GOOGLE_CALLBACK_URL` | Optional | OAuth callback URL (`.../api/auth/google/callback`) |
| `NEXT_PUBLIC_API_URL` | Yes (Web) | Backend API / API Gateway base URL |
| `NEXT_PUBLIC_USE_MOCK` | Yes (Web) | Set `"false"` for live Neon + AI |

</details>

<details>
<summary><strong>8 MCP Tools (<code>POST /mcp</code>)</strong></summary>

Every tool binds `userId` strictly from the verified JWT or SHA-256 `tg_mcp_` Bearer key—never from LLM tool arguments:

| Tool | Description |
| --- | --- |
| `search_restaurants` | Search open kitchens in the user's city with dynamic Haversine ETA |
| `get_menu` | Retrieve dishes tagged with `safe_for_user` diet & allergen checks |
| `add_to_cart` | Idempotently add safe dishes from open kitchens (`Idempotency-Key` supported) |
| `view_cart` | Grouped items, subtotal, GST (5%), delivery fee, and safety status |
| `preview_order` | Compute `cartHash` and mint a 5-minute `OrderConfirmation` |
| `place_order` | Idempotently create an order inside a Prisma transaction (`high_value_ack` if `> ₹2,000`) |
| `track_order` | Live 5-stage order status and timeline for owned orders |
| `cancel_order` | 4-point auto-refund gate (`PLACED`/`ACCEPTED`) or hotel/HITL escalation guidance |

</details>

---

## Testing & Verification

```bash
npm run typecheck   # Build mcp-core & typecheck api, lambda-mcp, web
npm run lint        # ESLint on apps/web
npm test            # Unit & guardrail tests (mcp-core, dishImages, sanitizeOutput)
npm run build       # Production build (packages/mcp-core + apps/web)
npm run smoke       # Live /mcp 401, tools/list, and Bengaluru <= ₹300 veg check
```

## AWS Serverless & Amplify Deployment

- **Frontend (`apps/web`):** Deploy to **AWS Amplify** — see [AMPLIFY_DEPLOYMENT.md](docs/AMPLIFY_DEPLOYMENT.md).
- **Backend & MCP (`ap-south-1`):** Seed SSM `SecureString` parameters and deploy with AWS SAM (`nodejs24.x`):
  ```powershell
  sam build -t .\infra\sam\template.yaml --region ap-south-1
  sam deploy -t .\.aws-sam\build\template.yaml --stack-name twiggy-genie-mcp-prod --region ap-south-1 --capabilities CAPABILITY_IAM --parameter-overrides EnvironmentName=prod
  ```

---

## Contributing & License

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).  
Licensed under the **MIT License** ([LICENSE](LICENSE)).
