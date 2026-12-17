import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../infrastructure/prisma.js";
import { requireAuth } from "../identity/auth.middleware.js";

export const moderationRouter = Router();
const reviewSchema = z
  .object({
    decision: z.enum(["APPROVED", "REJECTED"]),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();
function isPlatformModerator(email?: string, emailVerifiedAt?: Date | null) {
  const allowed = (process.env.PLATFORM_ADMIN_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return Boolean(
    email && emailVerifiedAt && allowed.includes(email.toLowerCase()),
  );
}
moderationRouter.get("/admin/submissions", requireAuth, async (_req, res) => {
  const userId = res.locals.auth?.userId as string | undefined;
  if (!userId)
    return res
      .status(401)
      .json({
        error: { code: "UNAUTHENTICATED", message: "Authentication required." },
      });
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, emailVerifiedAt: true },
  });
  if (!isPlatformModerator(user?.email, user?.emailVerifiedAt))
    return res
      .status(403)
      .json({
        error: {
          code: "FORBIDDEN",
          message: "Platform moderator access required.",
        },
      });
  const submissions = await prisma.agentSubmission.findMany({
    where: { status: { in: ["PENDING", "VALIDATING"] } },
    include: {
      agent: { select: { id: true, slug: true, ownerUserId: true } },
      version: {
        select: {
          version: true,
          manifest: true,
          artifactSha256: true,
          signature: true,
        },
      },
    },
    orderBy: { submittedAt: "asc" },
    take: 100,
  });
  return res.json({ data: { submissions } });
});
moderationRouter.post(
  "/admin/submissions/:submissionId/review",
  requireAuth,
  async (req, res) => {
    const userId = res.locals.auth?.userId as string | undefined;
    const id = z.string().min(1).max(64).safeParse(req.params.submissionId);
    const input = reviewSchema.safeParse(req.body);
    if (!userId)
      return res
        .status(401)
        .json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required.",
          },
        });
    if (!id.success || !input.success)
      return res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid moderation decision.",
          },
        });
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, emailVerifiedAt: true },
    });
    if (!isPlatformModerator(user?.email, user?.emailVerifiedAt))
      return res
        .status(403)
        .json({
          error: {
            code: "FORBIDDEN",
            message: "Platform moderator access required.",
          },
        });
    try {
      const submission = await prisma.$transaction(async (tx) => {
        const current = await tx.agentSubmission.findUnique({
          where: { id: id.data },
          include: { agent: true },
        });
        if (!current || !["PENDING", "VALIDATING"].includes(current.status))
          throw new Error("SUBMISSION_NOT_REVIEWABLE");
        const updated = await tx.agentSubmission.update({
          where: { id: current.id },
          data: {
            status: input.data.decision,
            reviewNotes: input.data.notes ?? null,
            reviewedAt: new Date(),
          },
        });
        const approvedCount = await tx.agentSubmission.count({
          where: {
            agentId: current.agentId,
            status: "APPROVED",
            id: { not: current.id },
          },
        });
        const nextAgentStatus =
          input.data.decision === "APPROVED" || approvedCount > 0
            ? "PUBLISHED"
            : "DRAFT";
        await tx.agent.update({
          where: { id: current.agentId },
          data: { status: nextAgentStatus },
        });
        await tx.auditEvent.create({
          data: {
            actorUserId: userId,
            action: "registry.submission_reviewed",
            resourceType: "submission",
            resourceId: current.id,
            metadata: { decision: input.data.decision },
          },
        });
        return updated;
      });
      return res.json({ data: { submission } });
    } catch {
      return res
        .status(409)
        .json({
          error: {
            code: "SUBMISSION_NOT_REVIEWABLE",
            message: "Submission is no longer reviewable.",
          },
        });
    }
  },
);
