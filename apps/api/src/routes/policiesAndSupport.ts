import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../../../generated/prisma/client.js";
import { verifyDualAuthAndAgentPolicy } from "../security/agentIamPolicy.js";
import { CANCELLATION_POLICY_DOCUMENT } from "../services/cancellationPolicy.js";
import { escalateToHumanSupport } from "../services/humanEscalation.js";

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

const EscalateRequestSchema = z.object({
  orderId: z.string().trim().min(1).optional(),
  category: z.enum([
    "PREPARING_REFUND_REQUEST",
    "QUALITY_ISSUE",
    "MISSING_ITEM",
    "DELAY",
    "UNCLEAR_DISPUTE",
    "OTHER",
  ]),
  reason: z.string().trim().min(3).max(500),
  aiSummary: z.string().trim().min(3).max(1000),
});

export const policiesAndSupportRouter = Router();

/**
 * Public machine-readable Cancellation Terms, Refund Matrix & HITL Escalation Rules.
 */
policiesAndSupportRouter.get("/api/policies/cancellation", (_req: Request, res: Response) => {
  res.status(200).json(CANCELLATION_POLICY_DOCUMENT);
});

/**
 * Authenticated Human-in-the-Loop (HITL) Support Escalation endpoint.
 */
policiesAndSupportRouter.post(
  "/api/support/escalate",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({
        code: "UNAUTHENTICATED",
        message: "Authentication is required.",
      });
      return;
    }

    const parsed = EscalateRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({
        code: "VALIDATION_ERROR",
        message: "Please provide category, reason, and aiSummary.",
        issues: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const prisma = getPrisma();
      const receipt = await escalateToHumanSupport(prisma, {
        userId: auth.user.id,
        orderId: parsed.data.orderId,
        category: parsed.data.category,
        reason: parsed.data.reason,
        aiSummary: parsed.data.aiSummary,
      });

      res.status(201).json(receipt);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.startsWith("ORDER_NOT_FOUND:")) {
        res.status(404).json({
          code: "ORDER_NOT_FOUND",
          message: msg.split(":", 2)[1],
        });
        return;
      }
      console.error("Support escalation error:", err);
      res.status(500).json({
        code: "INTERNAL_ERROR",
        message: "Unable to create support ticket right now.",
      });
    }
  }
);
