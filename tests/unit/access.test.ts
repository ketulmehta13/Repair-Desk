import { describe, expect, it } from "vitest";
import { decideAccess, homePathFor, isAppRole, requiredRoleForPath, safeCallbackPath } from "@/lib/access";

describe("requiredRoleForPath", () => {
  it.each([
    ["/admin", "ADMIN"],
    ["/admin/jobs/abc", "ADMIN"],
    ["/tech", "TECHNICIAN"],
    ["/tech/jobs/abc", "TECHNICIAN"],
    ["/track/token123", null],
    ["/login", null],
    ["/", null],
    // Prefix lookalikes must not be treated as protected areas (or vice versa).
    ["/administrator", null],
    ["/technology", null],
  ])("%s → %s", (path, role) => {
    expect(requiredRoleForPath(path)).toBe(role);
  });
});

describe("decideAccess", () => {
  it("sends anonymous users to login for protected areas", () => {
    expect(decideAccess(null, "/admin")).toEqual({ type: "login" });
    expect(decideAccess(null, "/tech/jobs/1")).toEqual({ type: "login" });
  });

  it("allows anonymous users on public pages", () => {
    expect(decideAccess(null, "/login")).toEqual({ type: "allow" });
    expect(decideAccess(null, "/track/abc")).toEqual({ type: "allow" });
  });

  it("allows each role into its own area", () => {
    expect(decideAccess("ADMIN", "/admin/jobs")).toEqual({ type: "allow" });
    expect(decideAccess("TECHNICIAN", "/tech")).toEqual({ type: "allow" });
  });

  it("never lets a technician into admin pages", () => {
    expect(decideAccess("TECHNICIAN", "/admin")).toEqual({ type: "redirect", to: "/tech" });
    expect(decideAccess("TECHNICIAN", "/admin/audit-log")).toEqual({ type: "redirect", to: "/tech" });
  });

  it("bounces an admin from the technician board to the admin area", () => {
    expect(decideAccess("ADMIN", "/tech")).toEqual({ type: "redirect", to: "/admin" });
  });

  it("redirects signed-in users away from the login page", () => {
    expect(decideAccess("ADMIN", "/login")).toEqual({ type: "redirect", to: "/admin" });
    expect(decideAccess("TECHNICIAN", "/login")).toEqual({ type: "redirect", to: "/tech" });
  });
});

describe("safeCallbackPath", () => {
  it("accepts same-origin relative paths", () => {
    expect(safeCallbackPath("/admin/jobs?tab=ready")).toBe("/admin/jobs?tab=ready");
  });

  it.each(["https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", "", null, undefined])(
    "rejects %s (open redirect)",
    (value) => {
      expect(safeCallbackPath(value)).toBeNull();
    },
  );
});

describe("role helpers", () => {
  it("maps roles to home paths", () => {
    expect(homePathFor("ADMIN")).toBe("/admin");
    expect(homePathFor("TECHNICIAN")).toBe("/tech");
  });

  it("validates role strings", () => {
    expect(isAppRole("ADMIN")).toBe(true);
    expect(isAppRole("CUSTOMER")).toBe(false);
    expect(isAppRole(undefined)).toBe(false);
  });
});
