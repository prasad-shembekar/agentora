import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import cors from "cors";
import express, {
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import helmet from "helmet";
import { createLogger } from "./observability/logger.js";
import { identityRouter } from "./modules/identity/identity.routes.js";
import { registryRouter } from "./modules/registry/registry.routes.js";
import { organizationRouter } from "./modules/identity/organization.routes.js";
import { moderationRouter } from "./modules/registry/moderation.routes.js";

import { localRateLimit } from "./modules/identity/rate-limit.js";
import { prisma } from "./infrastructure/prisma.js";
import { executionRouter } from "./modules/execution/execution.routes.js";
import { workspaceRouter } from "./modules/workspace/workspace.routes.js";

const require = createRequire(import.meta.url);
const pinoHttp = require("pino-http") as (options: {
  logger: ReturnType<typeof createLogger>;
}) => RequestHandler;

export function createApp(): Express {
  const app = express();
  const logger = createLogger();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: false }));
  app.use(express.json({ limit: "1mb", strict: true }));
  app.use(pinoHttp({ logger }));
  app.get("/health/live", (_req: Request, res: Response) =>
    res.status(200).json({ status: "ok" }),
  );
  app.get("/health/ready", async (_req: Request, res: Response) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return res.status(200).json({ status: "ready" });
    } catch {
      return res.status(503).json({ status: "unavailable" });
    }
  });
  app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));
  app.use("/api/v1/auth", localRateLimit(30, 60000), identityRouter);
  app.use("/api/v1/workspace", localRateLimit(120, 60000));
  app.use("/api/v1", organizationRouter);
  app.use("/api/v1", moderationRouter);
  app.use("/api/v1", registryRouter);
  app.use("/api/v1", workspaceRouter);
  app.use("/api/v1", executionRouter);
  app.use("/api/v1", (_req: Request, res: Response) =>
    res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Route not found." } }),
  );
  app.use(
    (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
      logger.error({ err: error }, "Unhandled request error");
      res.status(500).json({
        error: {
          code: "INTERNAL_ERROR",
          message: "An unexpected error occurred.",
        },
      });
    },
  );
  return app;
}
