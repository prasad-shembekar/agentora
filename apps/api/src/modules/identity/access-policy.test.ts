import { describe, expect, it } from "vitest";
import {
  canChangeMemberRole,
  canManageOrganization,
  canRemoveMember,
} from "./access-policy.js";

describe("organization access policy", () => {
  it("allows only owners and admins to manage an organization", () => {
    expect(canManageOrganization("OWNER")).toBe(true);
    expect(canManageOrganization("ADMIN")).toBe(true);
    expect(canManageOrganization("MEMBER")).toBe(false);
    expect(canManageOrganization("VIEWER")).toBe(false);
  });
  it("never permits demoting or removing the owner", () => {
    for (const actor of ["OWNER", "ADMIN", "MEMBER", "VIEWER"] as const) {
      expect(canChangeMemberRole(actor, "OWNER")).toBe(false);
      expect(canRemoveMember(actor, "OWNER", actor === "OWNER")).toBe(false);
    }
  });
  it("lets admins manage members but not other admins", () => {
    expect(canChangeMemberRole("ADMIN", "MEMBER")).toBe(true);
    expect(canChangeMemberRole("ADMIN", "ADMIN")).toBe(false);
    expect(canRemoveMember("ADMIN", "MEMBER", false)).toBe(true);
    expect(canRemoveMember("ADMIN", "ADMIN", false)).toBe(false);
  });
  it("allows members to leave their own organization", () => {
    expect(canRemoveMember("MEMBER", "MEMBER", true)).toBe(true);
    expect(canRemoveMember("VIEWER", "VIEWER", true)).toBe(true);
    expect(canRemoveMember("MEMBER", "VIEWER", false)).toBe(false);
  });
});
