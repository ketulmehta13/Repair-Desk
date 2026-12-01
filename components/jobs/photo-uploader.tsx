"use client";

import { useRef, useState, useTransition } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { attachPhotoAction, requestPhotoUploadAction } from "@/lib/actions/photo-actions";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

/**
 * Signed direct upload: ask our server for a ticket, send the file straight to the
 * provider (Cloudinary, or the local mock), then ask our server to verify and attach it.
 * The checks here are for fast feedback only; the server re-verifies type and size.
 */
export function PhotoUploader({ jobId, allowAfter }: { jobId: string; allowAfter: boolean }) {
  const [type, setType] = useState<"BEFORE" | "AFTER">(allowAfter ? "AFTER" : "BEFORE");
  const [pending, startTransition] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  function upload(file: File) {
    if (!ACCEPTED.includes(file.type)) {
      toast.error("Only JPG, PNG and WebP images are allowed.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("Images must be 5 MB or smaller.");
      return;
    }

    startTransition(async () => {
      const ticket = await requestPhotoUploadAction(jobId, type);
      if (!ticket.ok) {
        toast.error(ticket.message);
        return;
      }

      const body = new FormData();
      for (const [k, v] of Object.entries(ticket.ticket.fields)) body.append(k, v);
      body.append("file", file);

      let url: string | undefined;
      try {
        const res = await fetch(ticket.ticket.uploadUrl, { method: "POST", body });
        const json = (await res.json()) as { secure_url?: string; error?: { message?: string } };
        if (!res.ok || !json.secure_url) throw new Error(json.error?.message ?? "Upload failed.");
        url = json.secure_url;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Upload failed.");
        return;
      }

      const result = await attachPhotoAction(jobId, type, url);
      if (result.status === "success") toast.success(result.message);
      else if (result.status === "error") toast.error(result.message);
    });
  }

  function onPick(file: File | undefined) {
    // Reset immediately so picking the same file again (e.g. after an error) still fires onChange.
    if (input.current) input.current.value = "";
    if (file) upload(file);
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-dashed p-4 sm:flex-row sm:items-center">
      <NativeSelect
        aria-label="Photo type"
        value={type}
        onChange={(e) => setType(e.target.value as "BEFORE" | "AFTER")}
        className="sm:w-48"
        disabled={pending}
      >
        <option value="BEFORE">Before repair</option>
        <option value="AFTER" disabled={!allowAfter}>
          After repair{allowAfter ? "" : " (once repair starts)"}
        </option>
      </NativeSelect>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED.join(",")}
        className="sr-only"
        id={`photo-${jobId}`}
        onChange={(e) => onPick(e.target.files?.[0])}
      />
      <Button type="button" variant="outline" className="h-10" disabled={pending} onClick={() => input.current?.click()}>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <ImagePlus aria-hidden />}
        {pending ? "Uploading…" : "Add photo"}
      </Button>
      <p className="text-xs text-muted-foreground">JPG, PNG or WebP · max 5 MB</p>
    </div>
  );
}
