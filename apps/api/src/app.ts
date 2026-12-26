import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import { authAndEvalRouter } from "./routes/authAndEval.js";
import { policiesAndSupportRouter } from "./routes/policiesAndSupport.js";
import { chatRouter } from "./routes/chat.js";
import { cartAndOrdersRouter } from "./routes/cartAndOrders.js";
import { mcpKeysRouter } from "./routes/mcpKeys.js";
import { mediaRouter } from "./routes/media.js";
import { verifyDualAuthAndAgentPolicy } from "./security/agentIamPolicy.js";
import { handleMcpPostRequest } from "./mcp/server.js";

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",") : true,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req: Request, res: Response) => {
    res.status(200).json({
      ok: true,
      service: "twiggy-genie-api",
      timestamp: new Date().toISOString(),
    });
  });

  app.use(authAndEvalRouter);
  app.use(policiesAndSupportRouter);
  app.use(chatRouter);
  app.use(cartAndOrdersRouter);
  app.use(mcpKeysRouter);
  app.use(mediaRouter);

  app.post("/mcp", verifyDualAuthAndAgentPolicy(), async (req: Request, res: Response, next: NextFunction) => {
    try {
      await handleMcpPostRequest(req, res);
    } catch (err) {
      next(err);
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error("Unhandled API error:", err);
    if (!res.headersSent) {
      res.status(500).json({
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred.",
      });
    }
  });

  return app;
}

export const app = createApp();
