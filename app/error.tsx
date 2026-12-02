"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import ThemeWrapper from "@/components/ThemeWrapper";
import { Icon } from "@/components/icons";

/**
 * @purpose Route-level Next.js error boundary with non-sensitive recovery controls.
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Route boundary error:", error?.digest || error?.message);
  }, [error]);

  return (
    <ThemeWrapper themeKey="midnight-neon">
      <div className="figma-paper flex min-h-screen items-center justify-center p-4 text-on-surface">
        <main className="figma-card flex max-w-md flex-col items-center gap-4 p-7 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-danger/15 text-danger">
            <Icon name="error" size={28} />
          </span>
          <h1 className="font-heading text-xl font-extrabold">Something went wrong</h1>
          <p className="text-xs leading-relaxed text-on-surface-variant">
            An unexpected error interrupted this screen. You can retry without leaving the page.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => reset()}
              className="figma-primary-btn px-5 py-2.5 text-xs"
            >
              <Icon name="refresh" size={16} />
              <span>Try Again</span>
            </button>
            <Link
              href="/"
              className="figma-card px-5 py-2.5 text-xs font-bold hover:border-primary/50"
            >
              Return Home
            </Link>
          </div>
        </main>
      </div>
    </ThemeWrapper>
  );
}
