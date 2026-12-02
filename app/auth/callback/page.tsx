"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { EmailOtpType } from "@supabase/supabase-js";
import {
  clearRememberedAuthReturnPath,
  consumeRememberedAuthReturnPath,
  supabase,
} from "@/lib/supabase";

export default function AuthCallback() {
  const [error, setError] = useState("");
  const [retryPath, setRetryPath] = useState("/signin");
  const exchange = useRef<Promise<void> | null>(null);

  useEffect(() => {
    let active = true;
    const url = new URL(window.location.href);
    const next = consumeRememberedAuthReturnPath(url.searchParams.get("returnTo"), url.origin);
    setRetryPath("/signin?returnTo=" + encodeURIComponent(next));

    async function finish() {
      const hash = new URLSearchParams(url.hash.slice(1));
      const reason =
        url.searchParams.get("error_description") ||
        hash.get("error_description") ||
        url.searchParams.get("error") ||
        hash.get("error");
      if (reason) throw new Error(reason);

      const code = url.searchParams.get("code");
      if (code) {
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        if (error || !data.session) throw error || new Error("Authentication could not be completed.");
        return;
      }

      const tokenHash = url.searchParams.get("token_hash");
      const type = url.searchParams.get("type") as EmailOtpType | null;
      if (tokenHash && type) {
        const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
        if (error || !data.session) throw error || new Error("Email verification could not be completed.");
        return;
      }

      const accessToken = hash.get("access_token");
      const refreshToken = hash.get("refresh_token");
      if (accessToken && refreshToken) {
        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (error || !data.session) throw error || new Error("Session activation failed.");
        return;
      }

      throw new Error("Authentication link is missing verification credentials.");
    }

    // A PKCE code / OTP token is single-use, including when React replays the effect.
    exchange.current ??= finish();
    exchange.current
      .then(() => {
        if (!active) return;
        clearRememberedAuthReturnPath();
        window.location.replace(next);
      })
      .catch((err) => {
        if (active) setError(err?.message || "Authentication failed.");
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="p-8">
      {error ? (
        <>
          <p role="alert">{error}</p>
          <Link href={retryPath}>Return to sign-in</Link>
        </>
      ) : (
        <p>Finishing sign-in…</p>
      )}
    </main>
  );
}
