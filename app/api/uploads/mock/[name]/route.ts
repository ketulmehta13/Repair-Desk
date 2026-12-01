import { readMockUpload } from "@/lib/integrations/uploads";

const CONTENT_TYPE = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

// Serves mock-stored photos. Names are random (unguessable) and validated against a strict pattern.
// Photos are visible to customers on their tracking page, so this is intentionally not behind a login.
export async function GET(_req: Request, ctx: RouteContext<"/api/uploads/mock/[name]">) {
  const { name } = await ctx.params;
  const file = await readMockUpload(name);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": CONTENT_TYPE[file.format],
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
