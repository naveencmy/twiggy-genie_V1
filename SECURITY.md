# Security Policy

## Reporting a Vulnerability
If you discover a security vulnerability (authentication bypass, prompt injection leading to unauthorized tool execution, allergen guardrail bypass, or secret exposure), please **do not** open a public issue. Email the maintainers privately or use GitHub Security Advisories with reproduction steps and impact details.

## Security & Secret Handling Practices
- **Zero Hardcoded Secrets:** All API keys (`GROQ_API_KEY`, `CLOUDFLARE_API_TOKEN`, `GOOGLE_CLIENT_SECRET`, `JWT_SECRET`, `DATABASE_URL`) are loaded exclusively from environment variables or AWS Secrets Manager.
- **Scoped MCP API Keys (`tg_mcp_`):** Only SHA-256 hashes are persisted in PostgreSQL (`McpApiKey.keyHash`). Raw tokens are shown once at creation and can be revoked immediately.
- **JWT & Session Hygiene:** Bearer tokens are verified server-side with `JWT_SECRET` and bound strictly to the authenticated `userId`—never accepted from LLM tool arguments.
- **Secret Rotation:** If a credential is ever suspected of exposure, rotate it immediately in Google Cloud Console, Groq, Cloudflare, or Neon, and revoke affected `tg_mcp_` keys.
