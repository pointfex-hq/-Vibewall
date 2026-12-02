"use client";

import React from "react";

/**
 * @purpose Root layout fallback boundary if the main shell fails to render.
 */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen items-center justify-center bg-[#09090B] p-4 font-sans text-white">
        <main className="flex max-w-md flex-col items-center gap-4 rounded-3xl border border-white/10 bg-white/5 p-7 text-center">
          <h1 className="text-xl font-extrabold">Service Temporarily Interrupted</h1>
          <p className="text-xs text-white/70">
            Please refresh or try recovering the application state.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-full bg-[#FF3366] px-5 py-2.5 text-xs font-bold text-white"
          >
            Reload VibeWall
          </button>
        </main>
      </body>
    </html>
  );
}
