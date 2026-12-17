import { Router, type Response } from "express";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "../../infrastructure/prisma.js";
import type { Prisma } from "@prisma/client";
import { requireAuth } from "./auth.middleware.js";
import {
  canChangeMemberRole,
  canManageOrganization,
  canRemoveMember,
} from "./access-policy.js";

export const organizationRouter = Router();
const roleSchema = z.enum(["ADMIN", "MEMBER", "VIEWER"]);
const idSchema = z.string().min(1).max(64);
const tokenHash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const actor = (res: Response) => res.locals.auth?.userId as string | undefined;

async function membership(userId: string, organizationId: string) {
  return prisma.membership.findUnique({
    where: { userId_organizationId: { userId, organizationId } },
    select: { id: true, role: true },
  });
}
async function audit(
  actorUserId: string,
  organizationId: string,
  action: string,
  resourceType: string,
  resourceId: string,
  metadata?: Prisma.InputJsonObject,
) {
  await prisma.auditEvent.create({
    data: {
      actorUserId,
      organizationId,
      action,
      resourceType,
      resourceId,
      ...(metadata ? { metadata } : {}),
    },
  });
}

organizationRouter.get("/organizations", requireAuth, async (_req, res) => {
  const userId = actor(res);
  if (!userId)
    return res
      .status(401)
      .json({
        error: { code: "UNAUTHENTICATED", message: "Authentication required." },
      });
  const organizations = await prisma.organization.findMany({
    where: { memberships: { some: { userId } } },
    select: {
      id: true,
      name: true,
      slug: true,
      createdAt: true,
      memberships: { where: { userId }, select: { role: true } },
    },
    orderBy: { name: "asc" },
  });
  return res.json({ data: { organizations } });
});

organizationRouter.get(
  "/organizations/:organizationId",
  requireAuth,
  async (req, res) => {
    const userId = actor(res);
    const organizationId = idSchema.safeParse(req.params.organizationId);
    if (!userId)
      return res
        .status(401)
        .json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required.",
          },
        });
    if (!organizationId.success)
      return res
        .status(400)
        .json({
          error: { code: "INVALID_ID", message: "Invalid organization ID." },
        });
    const access = await membership(userId, organizationId.data);
    if (!access)
      return res
        .status(404)
        .json({
          error: {
            code: "ORGANIZATION_NOT_FOUND",
            message: "Organization not found.",
          },
        });
    const organization = await prisma.organization.findUnique({
      where: { id: organizationId.data },
      select: {
        id: true,
        name: true,
        slug: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    return res.json({ data: { organization, role: access.role } });
  },
);

organizationRouter.patch(
  "/organizations/:organizationId",
  requireAuth,
  async (req, res) => {
    const userId = actor(res);
    const parsedId = idSchema.safeParse(req.params.organizationId);
    const input = z
      .object({ name: z.string().trim().min(2).max(80) })
      .strict()
      .safeParse(req.body);
    if (!userId)
      return res
        .status(401)
        .json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required.",
          },
        });
    if (!parsedId.success || !input.success)
      return res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid organization update.",
          },
        });
    const access = await membership(userId, parsedId.data);
    if (!access || !canManageOrganization(access.role))
      return res
        .status(404)
        .json({
          error: {
            code: "ORGANIZATION_NOT_FOUND",
            message: "Organization not found.",
          },
        });
    const organization = await prisma.organization.update({
      where: { id: parsedId.data },
      data: input.data,
      select: { id: true, name: true, slug: true, updatedAt: true },
    });
    await audit(
      userId,
      parsedId.data,
      "organization.updated",
      "organization",
      parsedId.data,
    );
    return res.json({ data: { organization } });
  },
);

organizationRouter.get(
  "/organizations/:organizationId/members",
  requireAuth,
  async (req, res) => {
    const userId = actor(res);
    const id = idSchema.safeParse(req.params.organizationId);
    if (!userId)
      return res
        .status(401)
        .json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required.",
          },
        });
    if (!id.success)
      return res
        .status(400)
        .json({
          error: { code: "INVALID_ID", message: "Invalid organization ID." },
        });
    if (!(await membership(userId, id.data)))
      return res
        .status(404)
        .json({
          error: {
            code: "ORGANIZATION_NOT_FOUND",
            message: "Organization not found.",
          },
        });
    const members = await prisma.membership.findMany({
      where: { organizationId: id.data },
      select: {
        id: true,
        role: true,
        createdAt: true,
        user: { select: { id: true, email: true, displayName: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    return res.json({ data: { members } });
  },
);

organizationRouter.patch(
  "/organizations/:organizationId/members/:userId",
  requireAuth,
  async (req, res) => {
    const userId = actor(res);
    const orgId = idSchema.safeParse(req.params.organizationId);
    const targetId = idSchema.safeParse(req.params.userId);
    const role = roleSchema.safeParse(req.body?.role);
    if (!userId)
      return res
        .status(401)
        .json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required.",
          },
        });
    if (!orgId.success || !targetId.success || !role.success)
      return res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid member role update.",
          },
        });
    const access = await membership(userId, orgId.data);
    if (!access || !canManageOrganization(access.role))
      return res
        .status(404)
        .json({
          error: {
            code: "ORGANIZATION_NOT_FOUND",
            message: "Organization not found.",
          },
        });
    const target = await membership(targetId.data, orgId.data);
    if (access.role === "ADMIN" && role.data === "ADMIN")
      return res
        .status(403)
        .json({
          error: {
            code: "FORBIDDEN",
            message: "Only owners can promote administrators.",
          },
        });
    if (
      !target ||
      target.role === "OWNER" ||
      !canChangeMemberRole(access.role, target.role)
    )
      return res
        .status(409)
        .json({
          error: {
            code: "ROLE_CHANGE_NOT_ALLOWED",
            message: "This membership cannot be changed by the current actor.",
          },
        });
    const updated = await prisma.membership.update({
      where: {
        userId_organizationId: {
          userId: targetId.data,
          organizationId: orgId.data,
        },
      },
      data: { role: role.data },
      select: { userId: true, role: true },
    });
    await audit(
      userId,
      orgId.data,
      "organization.member_role_changed",
      "membership",
      target.id,
      { role: role.data },
    );
    return res.json({ data: { membership: updated } });
  },
);

organizationRouter.delete(
  "/organizations/:organizationId/members/:userId",
  requireAuth,
  async (req, res) => {
    const userId = actor(res);
    const orgId = idSchema.safeParse(req.params.organizationId);
    const targetId = idSchema.safeParse(req.params.userId);
    if (!userId)
      return res
        .status(401)
        .json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required.",
          },
        });
    if (!orgId.success || !targetId.success)
      return res
        .status(400)
        .json({
          error: { code: "INVALID_ID", message: "Invalid member identifier." },
        });
    const access = await membership(userId, orgId.data);
    const target = await membership(targetId.data, orgId.data);
    if (!access || !target)
      return res
        .status(404)
        .json({
          error: {
            code: "MEMBERSHIP_NOT_FOUND",
            message: "Membership not found.",
          },
        });
    const selfLeave = userId === targetId.data;
    if (!canRemoveMember(access.role, target.role, selfLeave))
      return res
        .status(403)
        .json({
          error: {
            code: "FORBIDDEN",
            message: "Insufficient organization permissions.",
          },
        });
    if (target.role === "OWNER")
      return res
        .status(409)
        .json({
          error: {
            code: "OWNER_TRANSFER_REQUIRED",
            message: "Transfer ownership before removing the owner.",
          },
        });
    await prisma.membership.delete({
      where: {
        userId_organizationId: {
          userId: targetId.data,
          organizationId: orgId.data,
        },
      },
    });
    await audit(
      userId,
      orgId.data,
      "organization.member_removed",
      "membership",
      target.id,
    );
    return res.status(204).end();
  },
);

organizationRouter.post(
  "/organizations/:organizationId/invitations",
  requireAuth,
  async (req, res) => {
    const userId = actor(res);
    const orgId = idSchema.safeParse(req.params.organizationId);
    const input = z
      .object({
        email: z
          .string()
          .trim()
          .email()
          .max(254)
          .transform((v) => v.toLowerCase()),
        role: roleSchema.default("MEMBER"),
      })
      .strict()
      .safeParse(req.body);
    if (!userId)
      return res
        .status(401)
        .json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required.",
          },
        });
    if (!orgId.success || !input.success)
      return res
        .status(400)
        .json({
          error: { code: "VALIDATION_ERROR", message: "Invalid invitation." },
        });
    const access = await membership(userId, orgId.data);
    if (!access || !canManageOrganization(access.role))
      return res
        .status(404)
        .json({
          error: {
            code: "ORGANIZATION_NOT_FOUND",
            message: "Organization not found.",
          },
        });
    if (access.role === "ADMIN" && input.data.role === "ADMIN")
      return res
        .status(403)
        .json({
          error: {
            code: "FORBIDDEN",
            message: "Only owners can invite administrators.",
          },
        });
    const invitee = await prisma.user.findUnique({
      where: { email: input.data.email },
      select: { id: true },
    });
    if (invitee && (await membership(invitee.id, orgId.data)))
      return res
        .status(409)
        .json({
          error: {
            code: "ALREADY_MEMBER",
            message: "User is already a member.",
          },
        });
    const rawToken = randomBytes(32).toString("base64url");
    const invitation = await prisma.organizationInvitation.create({
      data: {
        organizationId: orgId.data,
        email: input.data.email,
        role: input.data.role,
        tokenHash: tokenHash(rawToken),
        invitedById: userId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
      select: { id: true, email: true, role: true, expiresAt: true },
    });
    await audit(
      userId,
      orgId.data,
      "organization.invitation_created",
      "invitation",
      invitation.id,
    );
    return res
      .status(201)
      .json({
        data: { invitation, token: rawToken },
        meta: {
          delivery:
            "Return token to trusted delivery integration; do not log it.",
        },
      });
  },
);

organizationRouter.post(
  "/invitations/accept",
  requireAuth,
  async (req, res) => {
    const userId = actor(res);
    const token = z.string().min(40).max(100).safeParse(req.body?.token);
    if (!userId)
      return res
        .status(401)
        .json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required.",
          },
        });
    if (!token.success)
      return res
        .status(400)
        .json({
          error: {
            code: "VALIDATION_ERROR",
            message: "Invitation token is required.",
          },
        });
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    if (!user)
      return res
        .status(401)
        .json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required.",
          },
        });
    const invitation = await prisma.organizationInvitation.findUnique({
      where: { tokenHash: tokenHash(token.data) },
    });
    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.revokedAt ||
      invitation.expiresAt <= new Date() ||
      invitation.email !== user.email
    )
      return res
        .status(404)
        .json({
          error: {
            code: "INVITATION_INVALID",
            message: "Invitation is invalid or expired.",
          },
        });
    try {
      await prisma.$transaction(async (tx) => {
        const claimed = await tx.organizationInvitation.updateMany({
          where: {
            id: invitation.id,
            acceptedAt: null,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          data: { acceptedAt: new Date() },
        });
        if (claimed.count !== 1) throw new Error("INVITATION_ALREADY_CLAIMED");
        await tx.membership.upsert({
          where: {
            userId_organizationId: {
              userId,
              organizationId: invitation.organizationId,
            },
          },
          create: {
            userId,
            organizationId: invitation.organizationId,
            role: invitation.role,
          },
          update: {},
        });
        await tx.auditEvent.create({
          data: {
            actorUserId: userId,
            organizationId: invitation.organizationId,
            action: "organization.invitation_accepted",
            resourceType: "invitation",
            resourceId: invitation.id,
          },
        });
      });
    } catch {
      return res
        .status(409)
        .json({
          error: {
            code: "INVITATION_ALREADY_CLAIMED",
            message: "Invitation could not be accepted.",
          },
        });
    }
    return res
      .status(200)
      .json({
        data: {
          organizationId: invitation.organizationId,
          role: invitation.role,
        },
      });
  },
);

organizationRouter.delete(
  "/organizations/:organizationId/invitations/:invitationId",
  requireAuth,
  async (req, res) => {
    const userId = actor(res);
    const orgId = idSchema.safeParse(req.params.organizationId);
    const invitationId = idSchema.safeParse(req.params.invitationId);
    if (!userId)
      return res
        .status(401)
        .json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required.",
          },
        });
    if (!orgId.success || !invitationId.success)
      return res
        .status(400)
        .json({
          error: {
            code: "INVALID_ID",
            message: "Invalid invitation identifier.",
          },
        });
    const access = await membership(userId, orgId.data);
    if (!access || !["OWNER", "ADMIN"].includes(access.role))
      return res
        .status(404)
        .json({
          error: {
            code: "INVITATION_NOT_FOUND",
            message: "Invitation not found.",
          },
        });
    const updated = await prisma.organizationInvitation.updateMany({
      where: {
        id: invitationId.data,
        organizationId: orgId.data,
        acceptedAt: null,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    if (updated.count !== 1)
      return res
        .status(404)
        .json({
          error: {
            code: "INVITATION_NOT_FOUND",
            message: "Invitation not found.",
          },
        });
    await audit(
      userId,
      orgId.data,
      "organization.invitation_revoked",
      "invitation",
      invitationId.data,
    );
    return res.status(204).end();
  },
);

organizationRouter.get(
  "/organizations/:organizationId/audit-events",
  requireAuth,
  async (req, res) => {
    const userId = actor(res);
    const orgId = idSchema.safeParse(req.params.organizationId);
    if (!userId)
      return res
        .status(401)
        .json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Authentication required.",
          },
        });
    if (!orgId.success)
      return res
        .status(400)
        .json({
          error: { code: "INVALID_ID", message: "Invalid organization ID." },
        });
    const access = await membership(userId, orgId.data);
    if (!access || !["OWNER", "ADMIN"].includes(access.role))
      return res
        .status(404)
        .json({
          error: {
            code: "ORGANIZATION_NOT_FOUND",
            message: "Organization not found.",
          },
        });
    const events = await prisma.auditEvent.findMany({
      where: { organizationId: orgId.data },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return res.json({ data: { events } });
  },
);
