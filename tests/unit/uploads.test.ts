import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ serverEnv: () => ({ AUTH_SECRET: "test-secret-at-least-16-chars" }) }));

import {
  MOCK_FILE_RE,
  cloudinarySignature,
  mockFolderKey,
  signMockTicket,
  sniffImageFormat,
  verifyMockTicket,
} from "@/lib/integrations/uploads";

const bytes = (...b: number[]) => new Uint8Array(b);

describe("sniffImageFormat (magic bytes, not the browser's MIME type)", () => {
  it("detects JPEG, PNG and WebP", () => {
    expect(sniffImageFormat(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("jpg");
    expect(sniffImageFormat(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe("png");
    const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
    expect(sniffImageFormat(webp)).toBe("webp");
  });

  it("rejects everything else, even if it claims to be an image", () => {
    expect(sniffImageFormat(new TextEncoder().encode("GIF89a......"))).toBeNull();
    expect(sniffImageFormat(new TextEncoder().encode("MZ\x90\0 executable"))).toBeNull();
    expect(sniffImageFormat(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImageFormat(bytes())).toBeNull();
  });
});

describe("cloudinarySignature", () => {
  it("matches the worked example in Cloudinary's documentation", () => {
    const params = {
      eager: "w_400,h_300,c_pad|w_260,h_200,c_crop",
      public_id: "sample_image",
      timestamp: "1315060510",
    };
    expect(cloudinarySignature(params, "abcd")).toBe("bfd09f95f331f558cbd1320e67aa8d488770583e");
  });

  it("is independent of key order", () => {
    expect(cloudinarySignature({ b: "2", a: "1" }, "s")).toBe(cloudinarySignature({ a: "1", b: "2" }, "s"));
  });
});

describe("mock upload tickets", () => {
  const folder = "repairdesk/jobs/abc";

  it("accepts a fresh, untampered ticket", () => {
    const expires = Date.now() + 60_000;
    expect(verifyMockTicket(folder, String(expires), signMockTicket(folder, expires))).toBe(true);
  });

  it("rejects a ticket for another job's folder", () => {
    const expires = Date.now() + 60_000;
    expect(verifyMockTicket("repairdesk/jobs/OTHER", String(expires), signMockTicket(folder, expires))).toBe(false);
  });

  it("rejects expired, extended or garbage tickets", () => {
    const past = Date.now() - 1;
    expect(verifyMockTicket(folder, String(past), signMockTicket(folder, past))).toBe(false);
    const expires = Date.now() + 60_000;
    expect(verifyMockTicket(folder, String(expires + 999_999), signMockTicket(folder, expires))).toBe(false);
    expect(verifyMockTicket(folder, "soon", "zz")).toBe(false);
  });
});

describe("mock file naming", () => {
  it("flattens folders so names can't traverse directories", () => {
    expect(mockFolderKey("repairdesk/jobs/abc")).toBe("repairdesk__jobs__abc");
    expect(mockFolderKey("../../etc")).not.toContain("/");
  });

  it("only serves names matching the strict pattern", () => {
    expect(MOCK_FILE_RE.test(`repairdesk__jobs__abc__${"a".repeat(24)}.jpg`)).toBe(true);
    expect(MOCK_FILE_RE.test("../../etc/passwd")).toBe(false);
    expect(MOCK_FILE_RE.test(`x__${"a".repeat(24)}.svg`)).toBe(false);
  });
});
