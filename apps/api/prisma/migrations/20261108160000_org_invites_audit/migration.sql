CREATE TABLE "OrganizationInvitation" (
 "id" TEXT NOT NULL,
 "organizationId" TEXT NOT NULL,
 "email" TEXT NOT NULL,
 "role" "MembershipRole" NOT NULL DEFAULT 'MEMBER',
 "tokenHash" TEXT NOT NULL,
 "invitedById" TEXT NOT NULL,
 "expiresAt" TIMESTAMP(3) NOT NULL,
 "acceptedAt" TIMESTAMP(3),
 "revokedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "OrganizationInvitation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OrganizationInvitation_tokenHash_key" ON "OrganizationInvitation"("tokenHash");
CREATE INDEX "OrganizationInvitation_organizationId_email_idx" ON "OrganizationInvitation"("organizationId","email");
CREATE INDEX "OrganizationInvitation_expiresAt_acceptedAt_revokedAt_idx" ON "OrganizationInvitation"("expiresAt","acceptedAt","revokedAt");
ALTER TABLE "OrganizationInvitation" ADD CONSTRAINT "OrganizationInvitation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "AuditEvent" (
 "id" TEXT NOT NULL,
 "actorUserId" TEXT NOT NULL,
 "organizationId" TEXT,
 "action" TEXT NOT NULL,
 "resourceType" TEXT NOT NULL,
 "resourceId" TEXT NOT NULL,
 "metadata" JSONB,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AuditEvent_organizationId_createdAt_idx" ON "AuditEvent"("organizationId","createdAt");
CREATE INDEX "AuditEvent_actorUserId_createdAt_idx" ON "AuditEvent"("actorUserId","createdAt");
