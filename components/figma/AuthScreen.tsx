"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  authReturnPath,
  getCurrentUser,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
  supabase,
} from "@/lib/supabase";
import ThemeWrapper from "@/components/ThemeWrapper";
import { Icon } from "@/components/icons";
import { BrandMark } from "@/components/figma";

/**
 * Unified VibeWall authentication screen supporting Email/Password Sign In,
 * Account Registration (Sign Up), and Google OAuth.
 */
export default function AuthScreen({
  initialMode = "signin",
}: {
  initialMode?: "signin" | "signup";
}) {
  const router = useRouter();
  const params = useSearchParams();
  const returnTo = authReturnPath(
    params.get("returnTo"),
    typeof window === "undefined" ? "http://localhost" : window.location.origin
  );

  const modeParam = params.get("mode") === "signup" ? "signup" : initialMode;
  const [mode, setMode] = useState<"signin" | "signup">(modeParam);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setMode(params.get("mode") === "signup" ? "signup" : initialMode);
  }, [params, initialMode]);

  useEffect(() => {
    let active = true;
    const syncSignedIn = () => {
      getCurrentUser()
        .then((user) => {
          if (active && user) router.replace(returnTo);
        })
        .catch(() => {});
    };
    syncSignedIn();
    window.addEventListener("vibewall_auth_changed", syncSignedIn);
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active && session?.user) router.replace(returnTo);
    });
    return () => {
      active = false;
      window.removeEventListener("vibewall_auth_changed", syncSignedIn);
      data?.subscription?.unsubscribe();
    };
  }, [returnTo, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    setNotice("");

    if (mode === "signup" && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      if (mode === "signup") {
        const res = await signUpWithEmail({
          fullName,
          email,
          password,
          redirectTo: returnTo,
        });
        if (res.status === "confirm-email") {
          setNotice(
            `Verification link sent to ${res.email}. Confirm your email inbox, then sign in.`
          );
          setMode("signin");
          setPassword("");
          setConfirmPassword("");
          setBusy(false);
          return;
        }
      } else {
        await signInWithEmail({ email, password });
      }
      router.replace(returnTo);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : mode === "signup"
            ? "Account creation failed. Please try again."
            : "Sign-in failed. Check your email and password."
      );
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const state = await signInWithGoogle(returnTo);
      if (state === "signed-in") {
        router.replace(returnTo);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed. Please try again.");
      setBusy(false);
    }
  };

  return (
    <ThemeWrapper themeKey="midnight-neon">
      <div className="figma-paper flex min-h-screen flex-col items-center justify-center px-4 py-8 text-on-surface">
        <Link href="/" aria-label="VibeWall home" className="mb-5">
          <BrandMark size={48} />
        </Link>

        <div className="figma-card w-full max-w-md p-6 sm:p-7">
          <div className="mb-5 text-center">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary-container text-primary">
              <Icon name={mode === "signup" ? "person" : "login"} size={19} />
            </div>
            <h1 className="font-heading text-2xl font-black text-on-surface">
              {mode === "signup" ? "Create VibeWall Account" : "Welcome to VibeWall"}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-on-surface-variant">
              {mode === "signup"
                ? "Register with email to create event rooms, upload photos, and save memories."
                : "Sign in with your account or Google to launch rooms and join live walls."}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Authentication mode"
            className="mb-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-outline/40 bg-surface-container-lowest p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signin"}
              onClick={() => {
                setMode("signin");
                setError("");
              }}
              className={`rounded-xl py-2 text-xs font-bold transition-all ${
                mode === "signin"
                  ? "bg-primary text-on-primary shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signup"}
              onClick={() => {
                setMode("signup");
                setError("");
                setNotice("");
              }}
              className={`rounded-xl py-2 text-xs font-bold transition-all ${
                mode === "signup"
                  ? "bg-primary text-on-primary shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              Create Account
            </button>
          </div>

          {notice && (
            <div
              role="status"
              className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 text-xs font-semibold text-emerald-200"
            >
              <Icon name="check_circle" size={16} className="mt-0.5 shrink-0 text-emerald-400" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-center gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2.5 text-xs font-semibold text-danger"
            >
              <Icon name="error" size={16} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
            {mode === "signup" && (
              <div className="flex flex-col gap-1">
                <label htmlFor="auth-fullname" className="font-heading text-xs font-bold text-on-surface-variant">
                  Full Name
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  required
                  autoComplete="name"
                  maxLength={80}
                  placeholder="e.g. Tasnim Rahman"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-outline/60 bg-surface-container-lowest px-3.5 py-2.5 text-sm text-on-surface outline-none focus:border-primary"
                />
              </div>
            )}

            <div className="flex flex-col gap-1">
              <label htmlFor="auth-email" className="font-heading text-xs font-bold text-on-surface-variant">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@university.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-outline/60 bg-surface-container-lowest px-3.5 py-2.5 text-sm text-on-surface outline-none focus:border-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="auth-password" className="font-heading text-xs font-bold text-on-surface-variant">
                Password {mode === "signup" ? "(min 6 characters)" : ""}
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={mode === "signup" ? 6 : 1}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                placeholder={mode === "signup" ? "At least 6 characters" : "Enter your password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-outline/60 bg-surface-container-lowest px-3.5 py-2.5 text-sm text-on-surface outline-none focus:border-primary"
              />
            </div>

            {mode === "signup" && (
              <div className="flex flex-col gap-1">
                <label htmlFor="auth-confirm-password" className="font-heading text-xs font-bold text-on-surface-variant">
                  Confirm Password
                </label>
                <input
                  id="auth-confirm-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  placeholder="Repeat your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-xl border border-outline/60 bg-surface-container-lowest px-3.5 py-2.5 text-sm text-on-surface outline-none focus:border-primary"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="figma-primary-btn mt-1 w-full py-3 text-sm disabled:opacity-50"
            >
              <Icon name={mode === "signup" ? "add_circle" : "login"} size={17} />
              <span>
                {busy
                  ? mode === "signup"
                    ? "Creating account..."
                    : "Signing in..."
                  : mode === "signup"
                    ? "Create Account"
                    : "Sign In"}
              </span>
            </button>
          </form>

          <div className="my-4 flex items-center gap-3 text-[11px] text-on-surface-variant">
            <div className="h-px flex-1 bg-outline/40" />
            <span>OR</span>
            <div className="h-px flex-1 bg-outline/40" />
          </div>

          <button
            type="button"
            onClick={handleGoogle}
            disabled={busy}
            className="figma-card flex w-full items-center justify-center gap-2 py-2.5 text-xs font-bold hover:border-primary/50 disabled:opacity-50"
          >
            <Icon name="login" size={16} className="text-primary" />
            <span>Continue with Google</span>
          </button>
        </div>
      </div>
    </ThemeWrapper>
  );
}
