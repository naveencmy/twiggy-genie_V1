import { createHash } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type DietType } from "../../../../generated/prisma/client.js";

export type PolicyEffect = "Allow" | "Deny";

export interface AgentIamStatement {
  sid: string;
  effect: PolicyEffect;
  actions: string[];
  resource: string;
}

export interface AgentIamPolicyDocument {
  version: string;
  statements: AgentIamStatement[];
}

export interface AuthoritativeUser {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: DietType;
  primaryDietLabel: string | null;
  dietaryFlags: string[];
  allergens: string[];
  spiceLevel: string;
  tasteProfile: string[];
  defaultBudget: number;
  isEphemeral: boolean;
  hasCompletedOnboarding: boolean;
}

export interface DualAuthContext {
  user: AuthoritativeUser;
  agentRole: string;
  claims: {
    sub: string;
    agentRole: string;
    diet?: string;
    allergens?: string[];
    city?: string;
    budget?: number;
  };
}

declare global {
  namespace Express {
    interface Request {
      authContext?: DualAuthContext;
    }
  }
}

const TokenClaimsSchema = z.object({
  sub: z.string().min(1),
  agentRole: z.string().min(1).optional(),
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  city: z.string().optional(),
  budget: z.number().optional(),
});

export const AGENT_IAM_POLICIES: Record<string, AgentIamPolicyDocument> = {
  TwiggyOrderingAgent: {
    version: "2026-12-01",
    statements: [
      {
        sid: "AllowScopedOrderingTools",
        effect: "Allow",
        actions: [
          "mcp:search_restaurants",
          "mcp:get_menu",
          "mcp:add_to_cart",
          "mcp:view_cart",
          "mcp:preview_order",
          "mcp:place_order",
          "mcp:track_order",
          "mcp:cancel_order",
        ],
        resource: "arn:twiggy:mcp:user/${sub}/*",
      },
      {
        sid: "ExplicitDenySensitiveBoundaries",
        effect: "Deny",
        actions: ["db:*", "admin:*", "user:read_other_profiles"],
        resource: "*",
      },
    ],
  },
  EvalAgentRole: {
    version: "2026-12-01",
    statements: [
      {
        sid: "AllowEvalOrderingTools",
        effect: "Allow",
        actions: [
          "mcp:search_restaurants",
          "mcp:get_menu",
          "mcp:add_to_cart",
          "mcp:view_cart",
          "mcp:preview_order",
          "mcp:place_order",
          "mcp:track_order",
          "mcp:cancel_order",
        ],
        resource: "arn:twiggy:mcp:eval/${sub}/*",
      },
      {
        sid: "ExplicitDenySensitiveBoundaries",
        effect: "Deny",
        actions: ["db:*", "admin:*", "user:read_other_profiles"],
        resource: "*",
      },
    ],
  },
};

function matchesActionPattern(pattern: string, action: string): boolean {
  if (pattern === "*") return true;
  if (pattern.endsWith(":*")) {
    const prefix = pattern.slice(0, -1);
    return action.startsWith(prefix);
  }
  return pattern === action;
}

/**
 * AWS IAM-style evaluator:
 * 1. Explicit Deny overrides any Allow.
 * 2. Must have at least one matching Allow.
 * 3. Default is implicit Deny.
 */
export function evaluateAgentIamPolicy(
  agentRole: string,
  action: string
): { allowed: boolean; effect: PolicyEffect; reason: string } {
  const policy = AGENT_IAM_POLICIES[agentRole];
  if (!policy) {
    return {
      allowed: false,
      effect: "Deny",
      reason: `Unknown agent role '${agentRole}' (implicit deny).`,
    };
  }

  for (const stmt of policy.statements) {
    if (
      stmt.effect === "Deny" &&
      stmt.actions.some((pattern) => matchesActionPattern(pattern, action))
    ) {
      return {
        allowed: false,
        effect: "Deny",
        reason: `Explicit Deny (${stmt.sid}) blocks action '${action}'.`,
      };
    }
  }

  for (const stmt of policy.statements) {
    if (
      stmt.effect === "Allow" &&
      stmt.actions.some((pattern) => matchesActionPattern(pattern, action))
    ) {
      return {
        allowed: true,
        effect: "Allow",
        reason: `Allowed by statement ${stmt.sid}.`,
      };
    }
  }

  return {
    allowed: false,
    effect: "Deny",
    reason: `No Allow statement matched action '${action}' (implicit deny).`,
  };
}

let prismaInstance: PrismaClient | null = null;
function getPrisma(): PrismaClient {
  if (prismaInstance) return prismaInstance;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
  }
  const adapter = new PrismaPg({ connectionString });
  prismaInstance = new PrismaClient({ adapter });
  return prismaInstance;
}

function getJwtSecret(): string {
  return process.env.JWT_SECRET ?? "twiggy-genie-dev-jwt-secret-change-in-prod";
}

/**
 * Dual-Auth + Agent IAM middleware:
 * - Verifies User JWT (`Authorization: Bearer <jwt>`)
 * - Loads authoritative User row from Neon Postgres
 * - Evaluates Agent IAM Policy for the requested action (and MCP `tools/call` target)
 */
export function verifyDualAuthAndAgentPolicy(requiredAction?: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({
        code: "MISSING_TOKEN",
        message: "Authorization: Bearer <jwt> header is required.",
      });
      return;
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({
        code: "EMPTY_TOKEN",
        message: "Bearer token cannot be empty.",
      });
      return;
    }

    // Scoped External MCP API Key Authentication (`Authorization: Bearer tg_mcp_...`)
    if (token.startsWith("tg_mcp_")) {
      try {
        const prisma = getPrisma();
        const keyHash = createHash("sha256").update(token).digest("hex");
        const apiKeyRecord = await prisma.mcpApiKey.findUnique({
          where: { keyHash },
          include: {
            user: {
              select: {
                id: true,
                email: true,
                name: true,
                phone: true,
                city: true,
                address: true,
                lat: true,
                lng: true,
                diet: true,
                primaryDietLabel: true,
                dietaryFlags: true,
                allergens: true,
                spiceLevel: true,
                tasteProfile: true,
                defaultBudget: true,
                isEphemeral: true,
                hasCompletedOnboarding: true,
              },
            },
          },
        });

        if (!apiKeyRecord || apiKeyRecord.revokedAt !== null) {
          res.status(401).json({
            code: "INVALID_OR_REVOKED_API_KEY",
            message: "MCP API key is invalid or has been revoked.",
          });
          return;
        }

        const agentRole = "TwiggyOrderingAgent";

        if (requiredAction) {
          const evalResult = evaluateAgentIamPolicy(agentRole, requiredAction);
          if (!evalResult.allowed) {
            res.status(403).json({
              code: "AGENT_IAM_DENIED",
              message: evalResult.reason,
            });
            return;
          }
        }

        const rpcBody = req.body as
          | { method?: unknown; params?: { name?: unknown } }
          | undefined;
        if (rpcBody?.method === "tools/call" && typeof rpcBody?.params?.name === "string") {
          const toolAction = `mcp:${rpcBody.params.name}`;
          const evalResult = evaluateAgentIamPolicy(agentRole, toolAction);
          if (!evalResult.allowed) {
            res.status(403).json({
              code: "AGENT_IAM_DENIED",
              message: evalResult.reason,
            });
            return;
          }
        }

        prisma.mcpApiKey
          .update({
            where: { id: apiKeyRecord.id },
            data: { lastUsedAt: new Date() },
          })
          .catch(() => {});

        req.authContext = {
          user: apiKeyRecord.user,
          agentRole,
          claims: {
            sub: apiKeyRecord.user.id,
            agentRole,
          },
        };
        next();
        return;
      } catch {
        res.status(500).json({
          code: "AUTH_INTERNAL_ERROR",
          message: "Unable to verify MCP API key right now.",
        });
        return;
      }
    }

    let decodedPayload: unknown;
    try {
      decodedPayload = jwt.verify(token, getJwtSecret());
    } catch {
      res.status(401).json({
        code: "INVALID_OR_EXPIRED_TOKEN",
        message: "Your session token is invalid or has expired.",
      });
      return;
    }

    const parsedClaims = TokenClaimsSchema.safeParse(decodedPayload);
    if (!parsedClaims.success) {
      res.status(401).json({
        code: "MALFORMED_TOKEN_CLAIMS",
        message: "Token claims failed validation.",
      });
      return;
    }

    const claims = parsedClaims.data;
    const agentRole = claims.agentRole ?? "TwiggyOrderingAgent";

    try {
      const prisma = getPrisma();
      const user = await prisma.user.findUnique({
        where: { id: claims.sub },
        select: {
          id: true,
          email: true,
          name: true,
          phone: true,
          city: true,
          address: true,
          lat: true,
          lng: true,
          diet: true,
          primaryDietLabel: true,
          dietaryFlags: true,
          allergens: true,
          spiceLevel: true,
          tasteProfile: true,
          defaultBudget: true,
          isEphemeral: true,
          hasCompletedOnboarding: true,
        },
      });

      if (!user) {
        res.status(401).json({
          code: "USER_NOT_FOUND",
          message: "Authenticated user no longer exists.",
        });
        return;
      }

      // Evaluate explicit route-level action if provided
      if (requiredAction) {
        const evalResult = evaluateAgentIamPolicy(agentRole, requiredAction);
        if (!evalResult.allowed) {
          res.status(403).json({
            code: "AGENT_IAM_DENIED",
            message: evalResult.reason,
          });
          return;
        }
      }

      // Dynamically evaluate JSON-RPC MCP tools/call action if present
      const rpcBody = req.body as
        | { method?: unknown; params?: { name?: unknown } }
        | undefined;
      if (rpcBody?.method === "tools/call" && typeof rpcBody?.params?.name === "string") {
        const toolAction = `mcp:${rpcBody.params.name}`;
        const evalResult = evaluateAgentIamPolicy(agentRole, toolAction);
        if (!evalResult.allowed) {
          res.status(403).json({
            code: "AGENT_IAM_DENIED",
            message: evalResult.reason,
          });
          return;
        }
      }

      req.authContext = {
        user,
        agentRole,
        claims: {
          ...claims,
          agentRole,
        },
      };

      next();
    } catch (error) {
      console.error("DualAuth lookup error:", error);
      res.status(500).json({
        code: "AUTH_INTERNAL_ERROR",
        message: "Unable to verify session right now.",
      });
    }
  };
}
