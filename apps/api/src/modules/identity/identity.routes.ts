import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { prisma } from "../../infrastructure/prisma.js";
import { requireAuth } from "./auth.middleware.js";
import { hashPassword, verifyPassword } from "./password.js";
import {
  createAccessToken,
  createRefreshToken,
  hashRefreshToken,
} from "./tokens.js";
import {
  createOrganizationSchema,
  loginSchema,
  registerSchema,
} from "./identity.schemas.js";
export const identityRouter: ReturnType<typeof Router> = Router();
function parse<T>(schema: z.ZodType<T>, body: unknown): T | null {
  const result = schema.safeParse(body);
  return result.success ? result.data : null;
}
identityRouter.post("/register", async (req: Request, res: Response) => {
  const input = parse(registerSchema, req.body);
  if (!input)
    return res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid registration details.",
      },
    });
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (existing)
    return res.status(409).json({
      error: {
        code: "ACCOUNT_UNAVAILABLE",
        message: "Unable to create account with those details.",
      },
    });
  const user = await prisma.user.create({
    data: {
      email: input.email,
      displayName: input.displayName,
      passwordHash: await hashPassword(input.password),
    },
    select: { id: true, email: true, displayName: true, createdAt: true },
  });
  return res.status(201).json({ data: { user } });
});
identityRouter.post("/login", async (req: Request, res: Response) => {
  const input = parse(loginSchema, req.body);
  if (!input)
    return res.status(400).json({
      error: { code: "VALIDATION_ERROR", message: "Invalid login details." },
    });
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  const valid = user?.passwordHash
    ? await verifyPassword(user.passwordHash, input.password)
    : false;
  if (!user || !valid || user.disabledAt)
    return res.status(401).json({
      error: {
        code: "INVALID_CREDENTIALS",
        message: "Email or password is incorrect.",
      },
    });
  const refreshToken = createRefreshToken();
  const session = await prisma.session.create({
    data: {
      userId: user.id,
      refreshTokenHash: hashRefreshToken(refreshToken),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    },
  });
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    data: {
      accessToken: await createAccessToken(user.id, session.id),
      refreshToken,
      tokenType: "Bearer",
      expiresIn: 600,
      user: { id: user.id, email: user.email, displayName: user.displayName },
    },
  });
});
identityRouter.post("/refresh", async (req: Request, res: Response) => {
  const parsed = z.string().min(40).max(200).safeParse(req.body?.refreshToken);
  if (!parsed.success)
    return res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Refresh token is required.",
      },
    });
  const oldHash = hashRefreshToken(parsed.data);
  const session = await prisma.session.findUnique({
    where: { refreshTokenHash: oldHash },
    include: { user: true },
  });
  if (
    !session ||
    session.revokedAt ||
    session.expiresAt <= new Date() ||
    session.user.disabledAt
  ) {
    return res.status(401).json({
      error: {
        code: "INVALID_SESSION",
        message: "Session is no longer valid.",
      },
    });
  }
  const nextToken = createRefreshToken();
  const rotated = await prisma.session.updateMany({
    where: { id: session.id, refreshTokenHash: oldHash, revokedAt: null },
    data: {
      refreshTokenHash: hashRefreshToken(nextToken),
      lastUsedAt: new Date(),
    },
  });
  if (rotated.count !== 1)
    return res.status(401).json({
      error: {
        code: "INVALID_SESSION",
        message: "Session is no longer valid.",
      },
    });
  return res.status(200).json({
    data: {
      accessToken: await createAccessToken(session.userId, session.id),
      refreshToken: nextToken,
      tokenType: "Bearer",
      expiresIn: 600,
    },
  });
});
identityRouter.post("/logout", async (req: Request, res: Response) => {
  const parsed = z.string().min(40).max(200).safeParse(req.body?.refreshToken);
  if (parsed.success)
    await prisma.session.updateMany({
      where: {
        refreshTokenHash: hashRefreshToken(parsed.data),
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  return res.status(204).end();
});
identityRouter.post(
  "/organizations",
  requireAuth,
  async (_req: Request, res: Response) => {
    const userId = res.locals.auth?.userId as string | undefined;
    const input = parse(createOrganizationSchema, _req.body);
    if (!userId)
      return res.status(401).json({
        error: {
          code: "UNAUTHENTICATED",
          message: "Authentication required.",
        },
      });
    if (!input)
      return res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid organization details.",
        },
      });
    try {
      const organization = await prisma.organization.create({
        data: { ...input, memberships: { create: { userId, role: "OWNER" } } },
      });
      return res.status(201).json({ data: { organization } });
    } catch {
      return res.status(409).json({
        error: {
          code: "ORGANIZATION_UNAVAILABLE",
          message: "Organization could not be created.",
        },
      });
    }
  },
);
