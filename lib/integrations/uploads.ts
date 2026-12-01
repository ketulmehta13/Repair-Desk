import "server-only";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { serverEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

// Photo storage behind one interface. Cloudinary when configured; otherwise a mock
// that keeps files in the OS temp dir so the whole flow works locally with only Postgres.

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ALLOWED_FORMATS = ["jpg", "png", "webp"] as const;
export type ImageFormat = (typeof ALLOWED_FORMATS)[number];

export interface UploadTicket {
  provider: "cloudinary" | "mock";
  uploadUrl: string;
  /** Form fields the browser must send alongside the file. */
  fields: Record<string, string>;
}

export interface VerifiedUpload {
  url: string;
  format: ImageFormat;
  bytes: number;
}

export interface UploadAdapter {
  readonly name: "cloudinary" | "mock";
  createTicket(folder: string): UploadTicket;
  /** Confirms with the storage provider that `url` is an image we issued a ticket for. */
  verify(url: string, folder: string): Promise<VerifiedUpload | null>;
}

const isAllowedFormat = (f: string): f is ImageFormat => (ALLOWED_FORMATS as readonly string[]).includes(f === "jpeg" ? "jpg" : f);
const normaliseFormat = (f: string): ImageFormat => (f === "jpeg" ? "jpg" : f) as ImageFormat;

// ─── Cloudinary ─────────────────────────────────────────────────────────────

/** Cloudinary signature: SHA-1 of the alphabetically sorted params + API secret. */
export function cloudinarySignature(params: Record<string, string>, apiSecret: string): string {
  const toSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1").update(toSign + apiSecret).digest("hex");
}

class CloudinaryAdapter implements UploadAdapter {
  readonly name = "cloudinary";
  constructor(
    private readonly cloud: string,
    private readonly apiKey: string,
    private readonly apiSecret: string,
  ) {}

  createTicket(folder: string): UploadTicket {
    const params = {
      folder,
      timestamp: String(Math.floor(Date.now() / 1000)),
      // Signed, so the browser can't drop it: Cloudinary itself rejects other formats.
      allowed_formats: ALLOWED_FORMATS.join(","),
    };
    return {
      provider: "cloudinary",
      uploadUrl: `https://api.cloudinary.com/v1_1/${this.cloud}/image/upload`,
      fields: { ...params, api_key: this.apiKey, signature: cloudinarySignature(params, this.apiSecret) },
    };
  }

  async verify(url: string, folder: string): Promise<VerifiedUpload | null> {
    const prefix = `https://res.cloudinary.com/${this.cloud}/image/upload/`;
    if (!url.startsWith(prefix)) return null;
    // .../image/upload/v1712345678/repairdesk/jobs/<id>/abc123.jpg → repairdesk/jobs/<id>/abc123
    const publicId = url.slice(prefix.length).replace(/^v\d+\//, "").replace(/\.[a-z0-9]+$/i, "");
    if (!publicId.startsWith(`${folder}/`)) return null;

    // Ask Cloudinary for the real format/size; never trust what the browser reported.
    const res = await fetch(`https://api.cloudinary.com/v1_1/${this.cloud}/resources/image/upload/${encodeURI(publicId)}`, {
      headers: { Authorization: `Basic ${Buffer.from(`${this.apiKey}:${this.apiSecret}`).toString("base64")}` },
      cache: "no-store",
    });
    if (!res.ok) {
      logger.warn("uploads.cloudinary.verify_failed", { status: res.status, publicId });
      return null;
    }
    const info = (await res.json()) as { format: string; bytes: number; secure_url: string };
    if (!isAllowedFormat(info.format) || info.bytes > MAX_UPLOAD_BYTES) return null;
    return { url: info.secure_url, format: normaliseFormat(info.format), bytes: info.bytes };
  }
}

// ─── Mock (local files) ─────────────────────────────────────────────────────

export const MOCK_UPLOAD_DIR = path.join(tmpdir(), "repairdesk-uploads");
const MOCK_TICKET_TTL_MS = 10 * 60_000;

function mockKey(): string {
  return createHash("sha256").update(`mock-uploads:${serverEnv().AUTH_SECRET}`).digest("hex");
}

/** HMAC over folder + expiry, so the mock endpoint only accepts uploads we authorised. */
export function signMockTicket(folder: string, expires: number): string {
  return createHmac("sha256", mockKey()).update(`${folder}|${expires}`).digest("hex");
}

export function verifyMockTicket(folder: string, expires: string, token: string): boolean {
  if (!/^\d+$/.test(expires) || Number(expires) < Date.now()) return false;
  const expected = Buffer.from(signMockTicket(folder, Number(expires)), "hex");
  const given = Buffer.from(token, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Detects the real image type from magic bytes (the browser-supplied MIME type is untrusted). */
export function sniffImageFormat(buf: Uint8Array): ImageFormat | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => buf[i] === b)) return "png";
  if (
    buf.length >= 12 &&
    String.fromCharCode(buf[0]!, buf[1]!, buf[2]!, buf[3]!) === "RIFF" &&
    String.fromCharCode(buf[8]!, buf[9]!, buf[10]!, buf[11]!) === "WEBP"
  )
    return "webp";
  return null;
}

/** "repairdesk/jobs/abc" → "repairdesk__jobs__abc" (flat, path-traversal safe). */
export const mockFolderKey = (folder: string) => folder.replace(/[^a-zA-Z0-9_-]/g, "__");
export const MOCK_FILE_RE = /^[a-zA-Z0-9_-]+__[a-f0-9]{24}\.(jpg|png|webp)$/;

export async function saveMockUpload(folder: string, bytes: Uint8Array): Promise<VerifiedUpload> {
  const format = sniffImageFormat(bytes);
  if (!format) throw new Error("UNSUPPORTED_TYPE");
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new Error("TOO_LARGE");
  await mkdir(MOCK_UPLOAD_DIR, { recursive: true });
  const name = `${mockFolderKey(folder)}__${randomBytes(12).toString("hex")}.${format}`;
  await writeFile(path.join(MOCK_UPLOAD_DIR, name), bytes);
  logger.info("uploads.mock.saved", { name, bytes: bytes.byteLength });
  return { url: `/api/uploads/mock/${name}`, format, bytes: bytes.byteLength };
}

export async function readMockUpload(name: string): Promise<{ data: Buffer; format: ImageFormat } | null> {
  if (!MOCK_FILE_RE.test(name)) return null;
  try {
    const data = await readFile(path.join(MOCK_UPLOAD_DIR, name));
    return { data, format: name.split(".").pop() as ImageFormat };
  } catch {
    return null;
  }
}

class MockUploadAdapter implements UploadAdapter {
  readonly name = "mock";

  createTicket(folder: string): UploadTicket {
    const expires = Date.now() + MOCK_TICKET_TTL_MS;
    return {
      provider: "mock",
      uploadUrl: "/api/uploads/mock",
      fields: { folder, expires: String(expires), token: signMockTicket(folder, expires) },
    };
  }

  async verify(url: string, folder: string): Promise<VerifiedUpload | null> {
    const name = url.replace(/^\/api\/uploads\/mock\//, "");
    if (name === url || !MOCK_FILE_RE.test(name) || !name.startsWith(`${mockFolderKey(folder)}__`)) return null;
    try {
      const info = await stat(path.join(MOCK_UPLOAD_DIR, name));
      if (info.size > MAX_UPLOAD_BYTES) return null;
      return { url, format: name.split(".").pop() as ImageFormat, bytes: info.size };
    } catch {
      return null;
    }
  }
}

let instance: UploadAdapter | undefined;

export function uploads(): UploadAdapter {
  if (instance) return instance;
  const env = serverEnv();
  if (env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET) {
    instance = new CloudinaryAdapter(env.CLOUDINARY_CLOUD_NAME, env.CLOUDINARY_API_KEY, env.CLOUDINARY_API_SECRET);
  } else {
    logger.warn("uploads: Cloudinary not configured, using local mock storage (files live in the OS temp dir)");
    instance = new MockUploadAdapter();
  }
  return instance;
}
