import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../infrastructure/prisma.js";
import { requireAuth } from "../identity/auth.middleware.js";
import { catalog, findBuiltin } from "./catalog.js";
export const workspaceRouter: ReturnType<typeof Router> = Router();
workspaceRouter.get("/catalog", (_req, res) =>
  res.json({ data: { agents: catalog } }),
);
workspaceRouter.get("/catalog/:id", (req, res) => {
  const agent = findBuiltin(req.params.id);
  if (!agent)
    return res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Agent not found." } });
  return res.json({ data: { agent } });
});
workspaceRouter.use("/workspace", requireAuth);
workspaceRouter.get("/workspace/installations", async (_req, res) => {
  const userId = res.locals.auth.userId as string;
  const installations = await prisma.builtinInstallation.findMany({
    where: { userId },
    orderBy: { installedAt: "desc" },
  });
  return res.json({ data: { installations } });
});
workspaceRouter.put("/workspace/installations/:id", async (req, res) => {
  const agent = findBuiltin(req.params.id);
  if (!agent)
    return res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Agent not found." } });
  const userId = res.locals.auth.userId as string;
  const installation = await prisma.builtinInstallation.upsert({
    where: { userId_agentId: { userId, agentId: agent.id } },
    create: { userId, agentId: agent.id, version: agent.version },
    update: {},
  });
  return res.json({ data: { installation } });
});
workspaceRouter.delete("/workspace/installations/:id", async (req, res) => {
  const agent = findBuiltin(req.params.id);
  if (!agent)
    return res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Agent not found." } });
  await prisma.builtinInstallation.deleteMany({
    where: { userId: res.locals.auth.userId as string, agentId: agent.id },
  });
  return res.status(204).end();
});
workspaceRouter.get("/workspace/settings", async (_req, res) => {
  const preference = await prisma.modelPreference.findUnique({
    where: { userId: res.locals.auth.userId as string },
  });
  return res.json({
    data: { provider: "ollama", model: preference?.model ?? "qwen3:4b" },
  });
});
workspaceRouter.put("/workspace/settings", async (req, res) => {
  const parsed = z
    .object({
      model: z
        .string()
        .min(1)
        .max(100)
        .regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/),
    })
    .strict()
    .safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid local model name.",
      },
    });
  const userId = res.locals.auth.userId as string;
  const preference = await prisma.modelPreference.upsert({
    where: { userId },
    create: { userId, model: parsed.data.model },
    update: { model: parsed.data.model },
  });
  return res.json({ data: { provider: "ollama", model: preference.model } });
});
