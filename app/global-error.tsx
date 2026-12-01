"use client";

// Last-resort boundary for errors in the root layout itself, so it can't rely on
// globals.css or any app component — inline styles only.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#f9fafb", color: "#101828", margin: 0 }}>
        <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 16 }}>
          <div style={{ textAlign: "center", maxWidth: 420 }}>
            <h1 style={{ fontSize: 24, fontWeight: 600, margin: "0 0 8px" }}>Something went wrong</h1>
            <p style={{ color: "#667085", margin: "0 0 20px" }}>
              RepairDesk hit an unexpected error{error.digest ? ` (ref ${error.digest})` : ""}.
            </p>
            <button
              onClick={reset}
              style={{ background: "#6366f1", color: "#fff", border: 0, borderRadius: 8, padding: "10px 16px", fontWeight: 500, cursor: "pointer" }}
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
