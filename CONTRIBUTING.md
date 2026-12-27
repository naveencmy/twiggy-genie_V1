# Contributing to Twiggy Genie

Thank you for helping improve Twiggy Genie!

## Branch Naming
- `feat/<short-description>` — new features or MCP tools
- `fix/<short-description>` — bug fixes or safety/guardrail patches
- `docs/<short-description>` — documentation updates
- `chore/<short-description>` — build, CI, or dependency maintenance

## Commit Convention
We follow [Conventional Commits](https://www.conventionalcommits.org/):
- `feat(web): add two-row prompt suggestions`
- `fix(mcp-core): enforce idempotency on add_to_cart`
- `chore(ci): add GitHub Actions verification workflow`

## Local Development Checklist
1. Copy `.env.example` to `.env` (and configure `apps/web/.env.local`).
2. Run `npm ci && npm run db:generate`.
3. Before opening a PR, verify all checks pass locally:
   - `npm run typecheck`
   - `npm run lint`
   - `npm test`
   - `npm run build`
4. Never commit `.env`, API keys, OAuth secrets, or database credentials.
