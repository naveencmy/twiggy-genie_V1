import { createHash, randomBytes } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../../../generated/prisma/client.js";
import { verifyDualAuthAndAgentPolicy } from "../security/agentIamPolicy.js";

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

const CreateKeySchema = z.object({
  label: z.string().trim().min(1).max(60).default("External AI Client"),
});

export const mcpKeysRouter = Router();

mcpKeysRouter.get(
  "/api/mcp/keys",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({ code: "UNAUTHENTICATED", message: "Not authenticated." });
      return;
    }

    const prisma = getPrisma();
    const keys = await prisma.mcpApiKey.findMany({
      where: { userId: auth.user.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        label: true,
        keyPrefix: true,
        lastUsedAt: true,
        createdAt: true,
        revokedAt: true,
      },
    });

    res.status(200).json(keys);
  }
);

mcpKeysRouter.post(
  "/api/mcp/keys",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({ code: "UNAUTHENTICATED", message: "Not authenticated." });
      return;
    }

    const parsed = CreateKeySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ code: "VALIDATION_ERROR", message: "Invalid key label." });
      return;
    }

    const rawToken = `tg_mcp_${randomBytes(24).toString("hex")}`;
    const keyHash = createHash("sha256").update(rawToken).digest("hex");
    const keyPrefix = `${rawToken.slice(0, 14)}…`;

    const prisma = getPrisma();
    const created = await prisma.mcpApiKey.create({
      data: {
        userId: auth.user.id,
        label: parsed.data.label,
        keyHash,
        keyPrefix,
      },
      select: {
        id: true,
        label: true,
        keyPrefix: true,
        createdAt: true,
      },
    });

    res.status(201).json({
      ...created,
      token: rawToken,
    });
  }
);

mcpKeysRouter.delete(
  "/api/mcp/keys/:id",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({ code: "UNAUTHENTICATED", message: "Not authenticated." });
      return;
    }

    const prisma = getPrisma();
    const existing = await prisma.mcpApiKey.findUnique({
      where: { id: String(req.params.id) },
      select: { id: true, userId: true, revokedAt: true },
    });

    if (!existing || existing.userId !== auth.user.id) {
      res.status(404).json({ code: "KEY_NOT_FOUND", message: "API key not found." });
      return;
    }

    const updated = await prisma.mcpApiKey.update({
      where: { id: existing.id },
      data: { revokedAt: existing.revokedAt ?? new Date() },
      select: {
        id: true,
        label: true,
        keyPrefix: true,
        revokedAt: true,
      },
    });

    res.status(200).json(updated);
  }
);
