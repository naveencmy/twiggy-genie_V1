import { randomUUID } from "node:crypto";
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

const mcpDeps = createPrismaMcpDeps();
const mcpCore = createMcpCore(mcpDeps);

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
    const authHeader = getHeader(event.headers, "authorization");
    const authCtx = await mcpDeps.auth.verifyBearerToken(authHeader);

    if (!authCtx) {
      console.warn(JSON.stringify({ service: "lambda-mcp", requestId, status: 401, reason: "unauthorized" }));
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
