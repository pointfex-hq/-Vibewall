"use client";

import { useEffect, useState } from "react";
import { getAuthState, AuthStateResult, supabase } from "@/lib/supabase";

export interface AuthState {
  /** The authenticated user, or null while unauthenticated. */
  user: AuthStateResult["user"];
  /** True when a valid authenticated session is established. */
  isAuthenticated: boolean;
  /**
   * True once the initial session check has finished, so guest-only
   * controls are not shown while the session is still being restored.
   */
  isReady: boolean;
}

/**
 * Shared client-side authentication state hook.
 *
 * Loads the session once on mount using the existing `getAuthState()`
 * mechanism (Supabase `getUser()` in real mode, persisted mock user in
 * mock mode) and stays synchronized across sign-in/sign-out changes.
 */
export function useAuth(): AuthState {
  const [auth, setAuth] = useState<AuthState>({
    user: null,
    isAuthenticated: false,
    isReady: false,
  });

  useEffect(() => {
    let cancelled = false;
    let seq = 0;
    const syncAuth = () => {
      const id = ++seq;
      getAuthState()
        .then((state) => {
          if (cancelled || id !== seq) return;
          setAuth({
            user: state.user,
            isAuthenticated: state.isAuthenticated,
            isReady: true,
          });
        })
        .catch(() => {
          if (cancelled || id !== seq) return;
          setAuth({ user: null, isAuthenticated: false, isReady: true });
        });
    };

    syncAuth();
    window.addEventListener("vibewall_auth_changed", syncAuth);
    const { data } = supabase.auth.onAuthStateChange(() => {
      syncAuth();
    });
    return () => {
      cancelled = true;
      window.removeEventListener("vibewall_auth_changed", syncAuth);
      data?.subscription?.unsubscribe();
    };
  }, []);

  return auth;
}
