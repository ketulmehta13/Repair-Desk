import { afterEach, describe, expect, it, vi } from "vitest";
import type { JWT } from "next-auth/jwt";
import { authConfig } from "@/lib/auth.config";
import {
  IDLE_TIMEOUT_SECONDS,
  IDLE_WARNING_SECONDS,
  KEEPALIVE_INTERVAL_SECONDS,
  MAX_SESSION_SECONDS,
  isPastMaxSession,
} from "@/lib/session-policy";

type JwtArgs = Parameters<typeof authConfig.callbacks.jwt>[0];
const runJwt = (args: Partial<JwtArgs>) => authConfig.callbacks.jwt(args as JwtArgs) as JWT | null;

describe("session policy constants", () => {
  it("uses a 30-minute idle timeout and a 12-hour cap", () => {
    expect(IDLE_TIMEOUT_SECONDS).toBe(1800);
    expect(MAX_SESSION_SECONDS).toBe(43200);
  });

  it("warns and keeps alive well inside the idle window", () => {
    expect(IDLE_WARNING_SECONDS).toBeLessThan(IDLE_TIMEOUT_SECONDS);
    expect(KEEPALIVE_INTERVAL_SECONDS).toBeLessThan(IDLE_TIMEOUT_SECONDS - IDLE_WARNING_SECONDS);
  });

  it("server cookie lifetime equals the idle timeout", () => {
    expect(authConfig.session.maxAge).toBe(IDLE_TIMEOUT_SECONDS);
  });
});

describe("isPastMaxSession", () => {
  const login = 1_700_000_000;
  it.each([
    [0, false],
    [MAX_SESSION_SECONDS - 1, false],
    [MAX_SESSION_SECONDS, true],
    [MAX_SESSION_SECONDS + 3600, true],
  ])("%is after login → %s", (elapsed, expected) => {
    expect(isPastMaxSession(login, login + elapsed)).toBe(expected);
  });

  it("is false when loginAt is missing", () => {
    expect(isPastMaxSession(undefined, login)).toBe(false);
  });
});

describe("jwt callback", () => {
  afterEach(() => vi.useRealTimers());

  it("stamps loginAt at sign-in", () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T12:30:00Z") });
    const token = runJwt({
      token: {},
      user: { id: "u1", role: "ADMIN", image: null } as JwtArgs["user"],
    });
    expect(token).toMatchObject({ id: "u1", role: "ADMIN", loginAt: Math.floor(Date.now() / 1000) });
  });

  it("keeps a session younger than 12 hours", () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T12:30:00Z") });
    const now = Math.floor(Date.now() / 1000);
    const token = runJwt({ token: { id: "u1", role: "ADMIN", loginAt: now - 11 * 3600 } });
    expect(token).not.toBeNull();
  });

  it("ends a session older than 12 hours (returns null → cookie cleared)", () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T12:30:00Z") });
    const now = Math.floor(Date.now() / 1000);
    expect(runJwt({ token: { id: "u1", role: "ADMIN", loginAt: now - MAX_SESSION_SECONDS } })).toBeNull();
  });

  it("starts the clock for legacy tokens without loginAt", () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T12:30:00Z") });
    const token = runJwt({ token: { id: "u1", role: "ADMIN" } });
    expect(token?.loginAt).toBe(Math.floor(Date.now() / 1000));
  });
});
