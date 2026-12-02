"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getAuthState, signInWithGoogle } from "@/lib/supabase";
import { Icon } from "@/components/icons";

interface AuthRequiredModalProps {
  isOpen: boolean;
  onClose: () => void;
  /**
   * Runs after a successful Google sign-in. Return false (or a Promise
   * resolving to false) to keep the modal open so the user can retry
   * the requested action manually.
   */
  onAuthenticated?: () => void | boolean | Promise<void | boolean>;
}

/**
 * Shared "Sign in to Join the Vibe" prompt used by every interactive
 * action on the live wall and related surfaces.
 */
export default function AuthRequiredModal({
  isOpen,
  onClose,
  onAuthenticated,
}: AuthRequiredModalProps) {
  const pathname = usePathname() || "/";
  const [returnTo, setReturnTo] = useState(pathname);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState("");

  const primaryRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setAuthError("");
    setIsSigningIn(false);
    setReturnTo(
      typeof window !== "undefined"
        ? window.location.pathname + window.location.search
        : pathname,
    );
    const timer = setTimeout(() => primaryRef.current?.focus(), 150);
    return () => clearTimeout(timer);
  }, [isOpen, pathname]);

  const handlePrimary = async () => {
    if (isSigningIn) return;
    setAuthError("");
    setIsSigningIn(true);
    try {
      if (
        (await signInWithGoogle(
          typeof window !== "undefined" ? window.location.href : undefined,
        )) === "redirecting"
      )
        return;
      const state = await getAuthState();
      if (!state.isAuthenticated) {
        setAuthError("Google sign-in didn't complete. Please try again.");
        setIsSigningIn(false);
        return;
      }
      const resumed = await onAuthenticated?.();
      setIsSigningIn(false);
      if (resumed !== false) onClose();
    } catch (err: any) {
      setIsSigningIn(false);
      setAuthError(err?.message || "Google sign-in failed. Please try again.");
    }
  };

  // Clicking the backdrop dismisses the modal.
  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) onClose();
  };

  // Escape key dismisses the modal.
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onClose();
  };

  // Simple focus trap so keyboard users stay inside the dialog.
  const handleDialogKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const dialog = e.currentTarget;
    const focusables = dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input, textarea, [tabindex]:not([tabindex="-1"])'
    );
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 animate-in fade-in duration-200"
      onClick={handleBackdropClick}
      onKeyDown={handleKeyDown}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-required-title"
        aria-describedby="auth-required-desc"
        className="relative w-full max-w-sm rounded-3xl bg-surface-container border border-outline/60 shadow-2xl p-6 flex flex-col gap-5 animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleDialogKeyDown}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-outline/30 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-primary-container/30 flex items-center justify-center text-primary">
              <Icon name="shield_lock" size={20} className="text-primary" />
            </div>
            <h3
              id="auth-required-title"
              className="font-heading font-extrabold text-lg text-on-surface"
            >
              Sign in to Join the Vibe
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close dialog"
            className="w-8 h-8 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        {/* Description */}
        <p
          id="auth-required-desc"
          className="font-body text-sm text-on-surface-variant leading-relaxed"
        >
          Sign in or create an account to share photos, post notes, like
          memories, and vote in polls.
        </p>

        {/* Primary: Google sign-in */}
        <button
          ref={primaryRef}
          onClick={handlePrimary}
          disabled={isSigningIn}
          className="w-full py-3.5 px-4 rounded-2xl font-heading font-bold text-sm bg-primary text-on-primary shadow-[0_0_24px_rgba(139,92,246,0.4)] hover:brightness-110 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          {isSigningIn ? (
            <>
              <Icon name="progress_activity" size={18} className="animate-spin" />
              <span>Signing in...</span>
            </>
          ) : (
            <>
              <Icon name="login" size={20} />
              <span>Continue with Google</span>
            </>
          )}
        </button>

        {/* Email & registration fallback links */}
        <div className="flex items-center justify-center gap-2 text-xs text-on-surface-variant">
          <Link
            href={`/signin?returnTo=${encodeURIComponent(returnTo)}`}
            onClick={onClose}
            className="font-bold text-primary hover:underline"
          >
            Sign in with Email
          </Link>
          <span>•</span>
          <Link
            href={`/signup?returnTo=${encodeURIComponent(returnTo)}`}
            onClick={onClose}
            className="font-bold text-primary hover:underline"
          >
            Create Account
          </Link>
        </div>

        {authError && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-danger/15 border border-danger/30 text-danger text-xs font-semibold flex items-center gap-2"
          >
            <Icon name="error" size={18} />
            <span>{authError}</span>
          </div>
        )}
      </div>
    </div>
  );
}
