import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/authz";
import { MAX_UPLOAD_BYTES, saveMockUpload, uploads, verifyMockTicket } from "@/lib/integrations/uploads";
import { logger } from "@/lib/logger";

// Stand-in for Cloudinary's upload endpoint, used only when Cloudinary isn't configured.
// Accepts a file only with a valid signed ticket from photo.service, from a signed-in user.

export async function POST(req: Request) {
  if (uploads().name !== "mock") {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Not available." } }, { status: 404 });
  }
  if (!(await getCurrentUser())) {
    return NextResponse.json({ error: { code: "UNAUTHENTICATED", message: "Please sign in." } }, { status: 401 });
  }

  // Reject oversized bodies before buffering them.
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES + 64 * 1024) {
    return NextResponse.json({ error: { code: "VALIDATION", message: "Images must be 5 MB or smaller." } }, { status: 413 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: { code: "VALIDATION", message: "Invalid upload." } }, { status: 400 });
  }

  const folder = String(form.get("folder") ?? "");
  const expires = String(form.get("expires") ?? "");
  const token = String(form.get("token") ?? "");
  const file = form.get("file");
  if (!verifyMockTicket(folder, expires, token)) {
    return NextResponse.json({ error: { code: "FORBIDDEN", message: "Upload ticket is invalid or expired." } }, { status: 403 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: { code: "VALIDATION", message: "No file was sent." } }, { status: 400 });
  }

  try {
    const saved = await saveMockUpload(folder, new Uint8Array(await file.arrayBuffer()));
    // Same response shape as Cloudinary, so the browser code is provider-agnostic.
    return NextResponse.json({ secure_url: saved.url, format: saved.format, bytes: saved.bytes });
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    if (code === "UNSUPPORTED_TYPE" || code === "TOO_LARGE") {
      const message = code === "TOO_LARGE" ? "Images must be 5 MB or smaller." : "Only JPG, PNG and WebP images are allowed.";
      return NextResponse.json({ error: { code: "VALIDATION", message } }, { status: 400 });
    }
    logger.error("uploads.mock.failed", { error });
    return NextResponse.json({ error: { code: "INTERNAL", message: "Upload failed." } }, { status: 500 });
  }
}
