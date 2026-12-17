import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { prisma } from "../../infrastructure/prisma.js";
import { requireAuth } from "../identity/auth.middleware.js";
import { agentManifestSchema } from "./manifest.js";
export const registryRouter = Router();
const createAgentSchema = z
  .object({
    slug: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .min(3)
      .max(63),
  })
  .strict();
registryRouter.get("/agents", async (req, res) => {
  const page = z.coerce
    .number()
    .int()
    .min(1)
    .max(10000)
    .default(1)
    .safeParse(req.query.page);
  const pageSize = z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .default(20)
    .safeParse(req.query.pageSize);
  const query = z.string().trim().max(63).optional().safeParse(req.query.q);
  if (!page.success || !pageSize.success || !query.success)
    return res
      .status(400)
      .json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid search or pagination parameters.",
        },
      });
  const where = {
    status: "PUBLISHED" as const,
    ...(query.data
      ? {
          slug: {
            contains: query.data.toLowerCase(),
            mode: "insensitive" as const,
          },
        }
      : {}),
  };
  const [agents, total] = await prisma.$transaction([
    prisma.agent.findMany({
      where,
      select: {
        id: true,
        slug: true,
        createdAt: true,
        versions: {
          where: { submission: { is: { status: "APPROVED" } } },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: {
            version: true,
            manifest: true,
            runtimeTarget: true,
            artifactSha256: true,
            createdAt: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page.data - 1) * pageSize.data,
      take: pageSize.data,
    }),
    prisma.agent.count({ where }),
  ]);
  return res.json({
    data: { agents },
    meta: {
      page: page.data,
      pageSize: pageSize.data,
      total,
      pages: Math.ceil(total / pageSize.data),
    },
  });
});
registryRouter.get("/agents/:agentId", async (req, res) => {
  const slug = z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .min(3)
    .max(63)
    .safeParse(req.params.agentId);
  if (!slug.success)
    return res
      .status(400)
      .json({
        error: {
          code: "INVALID_AGENT_ID",
          message: "Invalid agent identifier.",
        },
      });
  const agent = await prisma.agent.findFirst({
    where: { slug: slug.data, status: "PUBLISHED" },
    select: {
      id: true,
      slug: true,
      createdAt: true,
      versions: {
        where: { submission: { is: { status: "APPROVED" } } },
        orderBy: { createdAt: "desc" },
        select: {
          version: true,
          manifestVersion: true,
          manifest: true,
          runtimeTarget: true,
          artifactSha256: true,
          createdAt: true,
        },
      },
    },
  });
  if (!agent)
    return res
      .status(404)
      .json({
        error: { code: "AGENT_NOT_FOUND", message: "Agent not found." },
      });
  return res.json({ data: { agent } });
});

registryRouter.post(
  "/agents",
  requireAuth,
  async (req: Request, res: Response) => {
    const ownerUserId = res.locals.auth?.userId as string | undefined;
    const parsed = createAgentSchema.safeParse(req.body);
    if (!ownerUserId)
      return res.status(401).json({
        error: {
          code: "UNAUTHENTICATED",
          message: "Authentication required.",
        },
      });
    if (!parsed.success)
      return res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid agent details.",
        },
      });
    try {
      const agent = await prisma.agent.create({
        data: { slug: parsed.data.slug, ownerUserId },
      });
      return res.status(201).json({ data: { agent } });
    } catch {
      return res.status(409).json({
        error: {
          code: "AGENT_UNAVAILABLE",
          message: "Agent could not be created.",
        },
      });
    }
  },
);
registryRouter.post(
  "/agents/:agentId/versions",
  requireAuth,
  async (req: Request, res: Response) => {
    const ownerUserId = res.locals.auth?.userId as string | undefined;
    const agentId =
      typeof req.params.agentId === "string" ? req.params.agentId : undefined;
    const manifestResult = agentManifestSchema.safeParse(req.body?.manifest);
    const artifact = z
      .object({
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        uri: z.string().url().max(2048),
        signature: z.string().max(2048).optional(),
      })
      .strict()
      .safeParse(req.body?.artifact);
    if (!ownerUserId)
      return res.status(401).json({
        error: {
          code: "UNAUTHENTICATED",
          message: "Authentication required.",
        },
      });
    if (!agentId)
      return res.status(400).json({
        error: {
          code: "INVALID_AGENT_ID",
          message: "Agent ID is required.",
        },
      });
    if (!manifestResult.success || !artifact.success)
      return res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Manifest or artifact metadata is invalid.",
        },
      });
    const manifest = manifestResult.data;
    if (manifest.id !== agentId)
      return res.status(400).json({
        error: {
          code: "AGENT_ID_MISMATCH",
          message: "Manifest ID must match the requested agent.",
        },
      });
    const agent = await prisma.agent.findFirst({
      where: { slug: manifest.id, ownerUserId },
    });
    if (!agent)
      return res.status(404).json({
        error: { code: "AGENT_NOT_FOUND", message: "Agent not found." },
      });
    try {
      const version = await prisma.agentVersion.create({
        data: {
          agentId: agent.id,
          version: manifest.version,
          manifestVersion: manifest.manifestVersion,
          manifest: manifest as object,
          artifactSha256: artifact.data.sha256,
          artifactUri: artifact.data.uri,
          signature: artifact.data.signature ?? null,
          runtimeTarget:
            manifest.runtime === "hosted"
              ? "HOSTED"
              : manifest.runtime === "local"
                ? "LOCAL"
                : "EITHER",
        },
      });
      return res.status(201).json({ data: { version } });
    } catch {
      return res.status(409).json({
        error: {
          code: "VERSION_CONFLICT",
          message: "This agent version already exists or could not be stored.",
        },
      });
    }
  },
);
registryRouter.get(
  "/agents/:agentId/versions",
  async (req: Request, res: Response) => {
    const agentId =
      typeof req.params.agentId === "string" ? req.params.agentId : undefined;
    if (!agentId)
      return res.status(400).json({
        error: {
          code: "INVALID_AGENT_ID",
          message: "Agent ID is required.",
        },
      });
    const versions = await prisma.agentVersion.findMany({
      where: {
        agent: { slug: agentId, status: "PUBLISHED" },
        submission: { is: { status: "APPROVED" } },
      },
      select: {
        version: true,
        manifestVersion: true,
        runtimeTarget: true,
        artifactSha256: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });
    return res.status(200).json({ data: { versions } });
  },
);
registryRouter.post(
  "/agents/:agentId/versions/:version/submissions",
  requireAuth,
  async (req: Request, res: Response) => {
    const submittedById = res.locals.auth?.userId as string | undefined;
    const agentId =
      typeof req.params.agentId === "string" ? req.params.agentId : undefined;
    const versionName =
      typeof req.params.version === "string" ? req.params.version : undefined;
    if (!submittedById)
      return res.status(401).json({
        error: {
          code: "UNAUTHENTICATED",
          message: "Authentication required.",
        },
      });
    if (!agentId || !versionName)
      return res.status(400).json({
        error: {
          code: "INVALID_ROUTE_PARAMETER",
          message: "Agent ID and version are required.",
        },
      });
    const agent = await prisma.agent.findFirst({
      where: { slug: agentId, ownerUserId: submittedById },
    });
    if (!agent)
      return res.status(404).json({
        error: { code: "AGENT_NOT_FOUND", message: "Agent not found." },
      });
    const version = await prisma.agentVersion.findUnique({
      where: {
        agentId_version: { agentId: agent.id, version: versionName },
      },
    });
    if (!version)
      return res.status(404).json({
        error: {
          code: "VERSION_NOT_FOUND",
          message: "Agent version not found.",
        },
      });
    try {
      const submission = await prisma.agentSubmission.create({
        data: {
          agentId: agent.id,
          agentVersionId: version.id,
          submittedById,
          status: "PENDING",
        },
      });
      await prisma.agent.update({
        where: { id: agent.id },
        data: { status: "IN_REVIEW" },
      });
      return res.status(201).json({ data: { submission } });
    } catch {
      return res.status(409).json({
        error: {
          code: "SUBMISSION_EXISTS",
          message: "This version has already been submitted.",
        },
      });
    }
  },
);
