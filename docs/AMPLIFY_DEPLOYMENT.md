# AWS Amplify & Serverless MCP Deployment Guide

## 1. AWS Amplify (`apps/web`)
Set the following environment variables in **Amplify Hosting → Environment variables**:

| Variable | Value | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | `https://api.yourdomain.com` | Points to your Express API / API Gateway base URL |
| `NEXT_PUBLIC_USE_MOCK` | `false` | Disables mock adapter in production |
| `NEXT_PUBLIC_APP_URL` | `https://main.<app-id>.amplifyapp.com` | Used for Google OAuth callback redirects |

### Amplify Build Spec (`amplify.yml` snippet)
```yaml
version: 1
applications:
  - appRoot: apps/web
    frontend:
      phases:
        preBuild:
          commands:
            - npm ci
        build:
          commands:
            - npm run build
      artifacts:
        baseDirectory: .next
        files:
          - '**/*'
```

## 2. CORS & Auth Headers (`apps/api` + `apps/lambda-mcp`)
- Set `CORS_ORIGIN` on the backend/Lambda to include your exact Amplify domain (e.g. `https://main.<app-id>.amplifyapp.com`).
- Allow headers: `Authorization`, `Content-Type`, `Idempotency-Key`, `X-Request-Id`.
- All `/mcp` requests require `Authorization: Bearer <jwt | tg_mcp_...>`.

## 3. SAM CLI & LocalStack Commands
```bash
npm run mcp:sam:build
npm run mcp:sam:local
npm run mcp:smoke
```
