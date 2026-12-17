export type OrganizationRole = "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";
export function canManageOrganization(role: OrganizationRole): boolean {
  return role === "OWNER" || role === "ADMIN";
}
export function canChangeMemberRole(
  actor: OrganizationRole,
  target: OrganizationRole,
): boolean {
  if (target === "OWNER") return false;
  if (actor === "OWNER") return true;
  return actor === "ADMIN" && target !== "ADMIN";
}
export function canRemoveMember(
  actor: OrganizationRole,
  target: OrganizationRole,
  isSelf: boolean,
): boolean {
  if (target === "OWNER") return false;
  if (isSelf) return true;
  if (actor === "OWNER") return true;
  return actor === "ADMIN" && target !== "ADMIN";
}
