import { randomUUID } from "node:crypto";
import { GetParametersCommand, SSMClient } from "@aws-sdk/client-ssm";
import { createMcpCore } from "../../../packages/mcp-core/src/index.js";
import { createPrismaMcpDeps } from "../../api/src/mcp/prismaMcpAdapter.js";

export interface ApiGatewayV2Event {
  headers?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
  requestContext?: {
    requestId?: string;
    http?: {
      method?: string;
      path?: string;
    };
  };
}

export interface ApiGatewayV2Result {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

let ssmHydrated = false;
let ssmClientInstance: SSMClient | null = null;
let cachedDeps: ReturnType<typeof createPrismaMcpDeps> | null = null;
let cachedCore: ReturnType<typeof createMcpCore> | null = null;

function getSsmClient(): SSMClient {
  if (ssmClientInstance) return ssmClientInstance;
  const endpoint = process.env.AWS_ENDPOINT_URL?.trim();
  ssmClientInstance = new SSMClient({
    region: process.env.AWS_REGION || "ap-south-1",
    ...(endpoint ? { endpoint } : {}),
  });
  return ssmClientInstance;
}

/**
 * Cold-start SSM Parameter Store loader with in-memory caching.
 * Skips SSM network call if DATABASE_URL and JWT_SECRET are already set in env.
 * Never logs decrypted parameter values.
 */
async function ensureSsmSecretsLoaded(requestId: string): Promise<void> {
  if (ssmHydrated) return;

  if (process.env.DATABASE_URL && process.env.JWT_SECRET) {
    ssmHydrated = true;
    return;
  }

  const prefix = (process.env.SSM_PREFIX || "/twiggy-genie/dev").replace(/\/$/, "");
  const dbParam = process.env.DATABASE_URL_PARAM || `${prefix}/DATABASE_URL`;
  const jwtParam = process.env.JWT_SECRET_PARAM || `${prefix}/JWT_SECRET`;
  const llmParam = process.env.LLM_API_KEY_PARAM || `${prefix}/GROQ_API_KEY`;

  const paramNames = [dbParam, jwtParam, llmParam].filter(Boolean);
  const res = await getSsmClient().send(
    new GetParametersCommand({
      Names: paramNames,
      WithDecryption: true,
    })
  );

  const byName = new Map<string, string>();
  for (const p of res.Parameters ?? []) {
    if (p.Name && p.Value) {
      byName.set(p.Name, p.Value);
    }
  }

  if (!process.env.DATABASE_URL && byName.has(dbParam)) {
    process.env.DATABASE_URL = byName.get(dbParam);
  }
  if (!process.env.JWT_SECRET && byName.has(jwtParam)) {
    process.env.JWT_SECRET = byName.get(jwtParam);
  }
  if (!process.env.GROQ_API_KEY && byName.has(llmParam)) {
    process.env.GROQ_API_KEY = byName.get(llmParam);
  }

  if (!process.env.DATABASE_URL || !process.env.JWT_SECRET) {
    const missing = res.InvalidParameters ?? [];
    console.error(
      JSON.stringify({
        service: "lambda-mcp",
        requestId,
        event: "ssm_missing_parameters",
        missingParams: missing,
      })
    );
    throw new Error("SSM_CONFIGURATION_INCOMPLETE");
  }

  ssmHydrated = true;
}

function getMcpRuntime() {
  if (!cachedDeps || !cachedCore) {
    cachedDeps = createPrismaMcpDeps();
    cachedCore = createMcpCore(cachedDeps);
  }
  return { mcpDeps: cachedDeps, mcpCore: cachedCore };
}

function getHeader(
  headers: Record<string, string | undefined> | undefined,
  name: string
): string | undefined {
  if (!headers) return undefined;
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return v;
  }
  return undefined;
}

export async function handler(event: ApiGatewayV2Event): Promise<ApiGatewayV2Result> {
  const requestId =
    getHeader(event.headers, "x-request-id") ??
    event.requestContext?.requestId ??
    randomUUID();

  const jsonHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Request-Id": requestId,
  };

  try {
    await ensureSsmSecretsLoaded(requestId);
    const { mcpDeps, mcpCore } = getMcpRuntime();

    const authHeader = getHeader(event.headers, "authorization");
    const authCtx = await mcpDeps.auth.verifyBearerToken(authHeader);

    if (!authCtx) {
      console.warn(
        JSON.stringify({ service: "lambda-mcp", requestId, status: 401, reason: "unauthorized" })
      );
      return {
        statusCode: 401,
        headers: jsonHeaders,
        body: JSON.stringify({
          code: "UNAUTHENTICATED",
          message: "Valid Bearer token or tg_mcp_ API key is required.",
          requestId,
        }),
      };
    }

    const rawBody = event.body
      ? event.isBase64Encoded
        ? Buffer.from(event.body, "base64").toString("utf8")
        : event.body
      : "{}";

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawBody);
    } catch {
      return {
        statusCode: 400,
        headers: jsonHeaders,
        body: JSON.stringify({
          code: "INVALID_JSON",
          message: "Request body must be valid JSON.",
          requestId,
        }),
      };
    }

    const idempotencyKey = getHeader(event.headers, "idempotency-key");
    const outcome = await mcpCore.handleJsonRpc(
      { ...authCtx, requestId },
      parsedBody,
      idempotencyKey
    );

    return {
      statusCode: outcome.status,
      headers: jsonHeaders,
      body: JSON.stringify(outcome.body),
    };
  } catch (err) {
    const safeMsg = err instanceof Error ? err.name : "INTERNAL_ERROR";
    console.error(JSON.stringify({ service: "lambda-mcp", requestId, status: 500, error: safeMsg }));
    return {
      statusCode: 500,
      headers: jsonHeaders,
      body: JSON.stringify({
        code: "INTERNAL_ERROR",
        message: "Unable to process MCP request right now.",
        requestId,
      }),
    };
  }
}
