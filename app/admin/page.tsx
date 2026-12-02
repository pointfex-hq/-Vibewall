"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { AdminOverviewResponse, ThemeKey } from "@/types/vibewall";
import { api } from "@/lib/api";
import { signInWithGoogle, signOut } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { THEMES, THEME_KEYS } from "@/lib/themes";
import { formatRoomExpiry } from "@/lib/room-time";
import ThemeWrapper from "@/components/ThemeWrapper";
import ErrorState from "@/components/ErrorState";
import RoomQrModal from "@/components/RoomQrModal";
import { BrandMark, StatCard } from "@/components/figma";
import { Icon } from "@/components/icons";

/**
 * @purpose Dedicated Super Admin Console (`/admin`) for inspecting and managing
 * all platform users, live/expired rooms, expirations, and global flagged content.
 */
export default function SuperAdminPage() {
  const auth = useAuth();
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [error, setError] = useState<{
    status?: number;
    code?: string;
    message?: string;
    isNetwork?: boolean;
  } | null>(null);
  const [activeTab, setActiveTab] = useState<"rooms" | "users" | "flagged">("rooms");
  const [roomFilter, setRoomFilter] = useState<"all" | "open" | "inactive">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [toast, setToast] = useState<{ text: string; kind: "success" | "error" } | null>(null);
  const [qrRoom, setQrRoom] = useState<{ code: string; title: string } | null>(null);
  const toastTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = (text: string, kind: "success" | "error" = "success") => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ text, kind });
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  };

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(null);
      setNeedsLogin(false);
    }
    try {
      const session = await api.getAdminSession();
      if (!session.is_admin) {
        setData(null);
        setNeedsLogin(true);
        return;
      }
      const overview = await api.getAdminOverview();
      setData(overview);
    } catch (err: any) {
      if (err?.status === 401 || err?.status === 403) {
        setData(null);
        setNeedsLogin(true);
        return;
      }
      if (silent) {
        showToast(err?.message || "Failed to refresh overview", "error");
      } else {
        setError({
          status: err?.status,
          code: err?.code,
          message: err?.message || "Failed to load Super Admin overview.",
          isNetwork: Boolean(err?.isNetwork),
        });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!auth.isReady) return;
    void loadOverview();
  }, [auth.isReady, auth.isAuthenticated, loadOverview]);

  const handleCredentialLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword) return;
    setLoginBusy(true);
    setLoginError("");
    try {
      await api.adminLogin(loginEmail.trim(), loginPassword);
      setLoginPassword("");
      await loadOverview();
    } catch (err: any) {
      setLoginError(err?.message || "Invalid Super Admin credentials.");
    } finally {
      setLoginBusy(false);
    }
  };

  const handleGoogleAdminLogin = async () => {
    setLoginError("");
    try {
      await signInWithGoogle(window.location.href);
    } catch (err: any) {
      setLoginError(err?.message || "Google sign-in failed.");
    }
  };

  const handleAdminLogout = async () => {
    try {
      await api.adminLogout();
      if (auth.isAuthenticated) {
        const { error: signOutErr } = await signOut();
        if (signOutErr) throw signOutErr;
      }
      setData(null);
      setNeedsLogin(true);
      showToast("Signed out from Admin Console");
    } catch (err: any) {
      showToast(err?.message || "Failed to sign out completely", "error");
    }
  };

  const handleRoomUpdate = async (
    code: string,
    updates: { theme?: ThemeKey; status?: "open" | "closed"; extend_hours?: number },
    label: string
  ) => {
    try {
      await api.adminUpdateRoom(code, updates);
      showToast(`${label} (#${code})`);
      await loadOverview(true);
    } catch (err: any) {
      showToast(err?.message || "Update failed", "error");
    }
  };

  const handleDeleteRoom = async (code: string, title: string) => {
    if (!confirm(`Permanently delete room "${title}" (#${code}) and all its content?`)) return;
    try {
      await api.adminDeleteRoom(code);
      showToast(`Deleted room #${code}`);
      await loadOverview(true);
    } catch (err: any) {
      showToast(err?.message || "Failed to delete room", "error");
    }
  };

  const handleFlaggedAction = async (
    targetType: "post" | "note",
    targetId: string,
    action: "hide" | "restore" | "delete"
  ) => {
    if (action === "delete" && !confirm("Permanently delete this flagged item?")) return;
    try {
      await api.adminModerate({ target_type: targetType, target_id: targetId, action });
      showToast(`Moderation action "${action}" applied`);
      await loadOverview(true);
    } catch (err: any) {
      showToast(err?.message || "Moderation failed", "error");
    }
  };

  const filteredRooms = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.rooms.filter((r) => {
      if (roomFilter === "open" && r.status !== "open") return false;
      if (roomFilter === "inactive" && r.status === "open") return false;
      if (!q) return true;
      return (
        r.code.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.owner_name.toLowerCase().includes(q) ||
        (r.owner_email || "").toLowerCase().includes(q)
      );
    });
  }, [data, roomFilter, searchQuery]);

  const filteredUsers = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.users;
    return data.users.filter(
      (u) =>
        u.display_name.toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q)
    );
  }, [data, searchQuery]);

  return (
    <ThemeWrapper themeKey="midnight-neon">
      <div className="figma-paper flex min-h-screen flex-col text-on-surface">
        <header className="sticky top-0 z-40 w-full border-b border-outline/50 bg-surface/90 pt-safe backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                className="inline-flex items-center gap-1 rounded-full border border-outline/60 px-3 py-1.5 text-xs font-bold text-on-surface-variant hover:border-primary/50 hover:text-primary"
              >
                <Icon name="arrow_back" size={15} />
                <span>Home</span>
              </Link>
              <div className="flex items-center gap-2">
                <BrandMark size={34} />
                <div className="flex flex-col">
                  <span className="font-heading text-xs font-extrabold uppercase tracking-wider text-primary">
                    Super Admin Console
                  </span>
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Platform Operations &amp; Moderation
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {data ? (
                <>
                  <button
                    type="button"
                    onClick={() => void loadOverview()}
                    className="figma-card inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold hover:border-primary/50"
                  >
                    <Icon name="refresh" size={15} className="text-primary" />
                    <span className="hidden sm:inline">Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAdminLogout()}
                    className="figma-card inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-on-surface-variant hover:border-danger/50 hover:text-danger"
                  >
                    <Icon name="logout" size={15} />
                    <span className="hidden sm:inline">Sign Out</span>
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </header>

        {toast && (
          <div
            role={toast.kind === "error" ? "alert" : "status"}
            className={`fixed right-4 top-20 z-50 flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold shadow-2xl ${
              toast.kind === "error"
                ? "bg-danger text-white"
                : "bg-primary text-on-primary"
            }`}
          >
            <Icon name={toast.kind === "error" ? "error" : "check_circle"} size={16} />
            <span>{toast.text}</span>
          </div>
        )}

        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-24 text-on-surface-variant">
              <Icon name="progress_activity" size={32} className="animate-spin text-primary" />
              <p className="font-heading text-sm font-bold">Loading platform telemetry...</p>
            </div>
          ) : needsLogin ? (
            <div className="mx-auto my-8 w-full max-w-md">
              <div className="figma-card flex flex-col gap-5 p-7">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary-container text-primary">
                    <Icon name="shield" size={22} />
                  </span>
                  <div>
                    <h1 className="font-heading text-lg font-extrabold text-on-surface">
                      Super Admin Sign In
                    </h1>
                    <p className="text-xs text-on-surface-variant">
                      Restricted platform operations &amp; moderation console
                    </p>
                  </div>
                </div>

                {auth.isAuthenticated && auth.user?.email && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                    Signed in as <strong>{auth.user.email}</strong>, which does not have Super Admin role. Sign in with your Admin credentials below.
                  </div>
                )}

                {loginError && (
                  <div role="alert" className="flex items-center gap-2 rounded-xl border border-danger/30 bg-danger/10 p-3 text-xs font-semibold text-danger">
                    <Icon name="error" size={17} />
                    <span>{loginError}</span>
                  </div>
                )}

                <form onSubmit={handleCredentialLogin} className="flex flex-col gap-3.5">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="admin-email" className="font-heading text-xs font-bold text-on-surface-variant">
                      Admin Email
                    </label>
                    <input
                      id="admin-email"
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="admin@gmail.com"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      className="w-full rounded-xl border border-outline/60 bg-surface-container-lowest px-3.5 py-2.5 text-sm text-on-surface outline-none focus:border-primary"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="admin-password" className="font-heading text-xs font-bold text-on-surface-variant">
                      Password
                    </label>
                    <input
                      id="admin-password"
                      type="password"
                      required
                      autoComplete="current-password"
                      placeholder="Enter admin password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className="w-full rounded-xl border border-outline/60 bg-surface-container-lowest px-3.5 py-2.5 text-sm text-on-surface outline-none focus:border-primary"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loginBusy}
                    className="figma-primary-btn mt-1 w-full py-2.5 text-xs disabled:opacity-50"
                  >
                    {loginBusy ? "Verifying..." : "Sign in to Super Admin"}
                  </button>
                </form>

                <div className="flex items-center gap-3 text-[11px] text-on-surface-variant">
                  <div className="h-px flex-1 bg-outline/40" />
                  <span>OR</span>
                  <div className="h-px flex-1 bg-outline/40" />
                </div>

                <button
                  type="button"
                  onClick={() => void handleGoogleAdminLogin()}
                  className="figma-card flex w-full items-center justify-center gap-2 py-2.5 text-xs font-bold hover:border-primary/50"
                >
                  <Icon name="login" size={16} className="text-primary" />
                  <span>Continue with Google (Allowlisted Admins)</span>
                </button>
              </div>
            </div>
          ) : error || !data ? (
            <ErrorState
              status={error?.status}
              code={error?.code}
              message={error?.message}
              isNetwork={error?.isNetwork}
              onRetry={() => void loadOverview()}
              backHref="/"
              backLabel="Back to Home"
              showHomeButton
            />
          ) : (
            <>
              {/* Platform Telemetry Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                <StatCard label="Registered Users" value={data.stats.total_users} hint="Accounts" icon="person" />
                <StatCard
                  label="Live Open Rooms"
                  value={data.stats.open_rooms}
                  hint={`${data.stats.total_rooms} total`}
                  icon="sensors"
                />
                <StatCard
                  label="Closed / Expired"
                  value={data.stats.expired_or_closed_rooms}
                  hint="Auto-locked"
                  icon="schedule"
                />
                <StatCard
                  label="Wall Content"
                  value={data.stats.total_posts + data.stats.total_notes}
                  hint={`${data.stats.total_posts} photos • ${data.stats.total_notes} notes`}
                  icon="photo_library"
                />
                <StatCard
                  label="Flagged Queue"
                  value={data.stats.flagged_items}
                  hint="Reported / hidden"
                  icon="flag"
                />
              </div>

              {/* Navigation Tabs + Search */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline/40 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { id: "rooms", label: `All Rooms (${data.rooms.length})`, icon: "grid_view" },
                    { id: "users", label: `Users (${data.users.length})`, icon: "person" },
                    { id: "flagged", label: `Reports & Hidden (${data.flagged.length})`, icon: "shield" },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id as any)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-all ${
                        activeTab === tab.id
                          ? "figma-primary-btn"
                          : "figma-card text-on-surface-variant hover:border-primary/50 hover:text-on-surface"
                      }`}
                    >
                      <Icon name={tab.icon} size={15} />
                      <span>{tab.label}</span>
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search rooms, codes, owners, emails..."
                  className="w-full rounded-full border border-outline/60 bg-surface-container-lowest px-4 py-2 text-xs font-semibold text-on-surface outline-none placeholder:font-normal placeholder:text-on-surface-variant/60 focus:border-primary sm:w-72"
                />
              </div>

              {/* TAB 1: ALL ROOMS */}
              {activeTab === "rooms" && (
                <div className="flex flex-col gap-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: "all", label: "All Rooms" },
                      { id: "open", label: "Open Only" },
                      { id: "inactive", label: "Expired / Closed" },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setRoomFilter(f.id as any)}
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          roomFilter === f.id
                            ? "bg-primary text-on-primary"
                            : "figma-card text-on-surface-variant hover:text-on-surface"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {filteredRooms.length === 0 ? (
                    <div className="figma-card p-8 text-center text-xs text-on-surface-variant">
                      No rooms match the current filter.
                    </div>
                  ) : (
                    <div className="grid gap-4 md:grid-cols-2">
                      {filteredRooms.map((r) => {
                        const themeCfg = THEMES[r.theme] || THEMES["midnight-neon"];
                        return (
                          <div key={r.id} className="figma-card flex flex-col justify-between gap-3 p-4">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="figma-pill bg-primary-container text-primary">
                                    #{r.code}
                                  </span>
                                  <span
                                    className={`figma-pill ${
                                      r.status === "open"
                                        ? "bg-emerald-600 text-white"
                                        : "bg-[#A61C3C] text-white"
                                    }`}
                                  >
                                    {r.status.toUpperCase()}
                                  </span>
                                  <span className="text-xs font-semibold text-on-surface-variant">
                                    {formatRoomExpiry(r.expires_at, r.status)}
                                  </span>
                                </div>
                                <h3 className="mt-2 truncate font-heading text-base font-extrabold text-on-surface">
                                  {r.title}
                                </h3>
                                <p className="mt-0.5 text-xs text-on-surface-variant">
                                  Owner: <strong className="text-on-surface">{r.owner_name}</strong>
                                  {r.owner_email ? ` (${r.owner_email})` : ""}
                                </p>
                              </div>

                              <span
                                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/20 shadow-sm"
                                style={{ backgroundColor: themeCfg.accent }}
                                title={themeCfg.name}
                              />
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 border-y border-outline/30 py-2 text-xs text-on-surface-variant">
                              <span>
                                Theme: <strong className="text-on-surface">{themeCfg.name}</strong>
                              </span>
                              <span>
                                {r.posts_count} photos • {r.notes_count} notes • {r.reports_count} reports
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <Link
                                href={`/r/${r.code}/wall`}
                                className="figma-primary-btn px-3 py-1.5 text-xs"
                              >
                                Open Wall
                              </Link>
                              <button
                                type="button"
                                onClick={() => setQrRoom({ code: r.code, title: r.title })}
                                className="figma-card px-2.5 py-1.5 text-xs font-bold hover:border-primary/50"
                              >
                                QR
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleRoomUpdate(r.code, { extend_hours: 6 }, "Extended +6h")
                                }
                                className="figma-card px-2.5 py-1.5 text-xs font-bold hover:border-primary/50"
                              >
                                +6h
                              </button>
                              {r.status === "open" ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleRoomUpdate(r.code, { status: "closed" }, "Closed room")
                                  }
                                  className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-bold text-amber-300"
                                >
                                  Close
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleRoomUpdate(
                                      r.code,
                                      { status: "open", extend_hours: 6 },
                                      "Reopened +6h"
                                    )
                                  }
                                  className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-bold text-emerald-300"
                                >
                                  Reopen
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void handleDeleteRoom(r.code, r.title)}
                                className="ml-auto rounded-xl bg-[#A61C3C] px-2.5 py-1.5 text-xs font-bold text-white hover:brightness-110"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: USERS DIRECTORY */}
              {activeTab === "users" && (
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {filteredUsers.map((u) => (
                    <div key={u.id} className="figma-card flex items-center gap-3 p-4">
                      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full ring-2 ring-primary/40">
                        <Image
                          src={
                            u.avatar_url ||
                            "/assets/stylized_modern_digital_vector_portrait_illustration_of_a_charismatic_south.png"
                          }
                          alt={u.display_name}
                          fill
                          className="object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-heading text-sm font-extrabold text-on-surface">
                          {u.display_name}
                        </p>
                        <p className="truncate text-xs text-on-surface-variant">
                          {u.email || "No public email"}
                        </p>
                        <p className="mt-1 text-[11px] font-semibold text-primary">
                          {u.rooms_count} room(s) created • {u.oauth_provider}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* TAB 3: GLOBAL FLAGGED CONTENT */}
              {activeTab === "flagged" && (
                <div className="flex flex-col gap-3">
                  {data.flagged.length === 0 ? (
                    <div className="figma-card p-8 text-center text-xs text-on-surface-variant">
                      No reported or hidden content across any room right now.
                    </div>
                  ) : (
                    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                      {data.flagged.map((item) => (
                        <div key={`${item.target_type}-${item.target_id}`} className="figma-card flex flex-col justify-between gap-3 p-4">
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="figma-pill bg-primary-container text-primary">
                                #{item.room_code} • {item.target_type.toUpperCase()}
                              </span>
                              <span className="text-xs font-bold text-[#F87171]">
                                {item.report_count} report(s) • {item.status}
                              </span>
                            </div>
                            <p className="mt-2 text-xs font-bold text-on-surface">
                              @{item.author_name} in {item.room_title}
                            </p>
                            {item.image_url && (
                              <div className="relative mt-2 aspect-video w-full overflow-hidden rounded-xl border border-outline/40 bg-black/30">
                                <img
                                  src={item.image_url}
                                  alt={`Flagged ${item.target_type} in ${item.room_code}`}
                                  className="h-full w-full object-cover"
                                />
                              </div>
                            )}
                            <p className="mt-1.5 line-clamp-3 text-xs text-on-surface-variant">
                              {item.preview}
                            </p>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 border-t border-outline/30 pt-2">
                            <button
                              type="button"
                              disabled={item.status === "approved"}
                              onClick={() => void handleFlaggedAction(item.target_type, item.target_id, "restore")}
                              className="rounded-lg bg-emerald-600/20 py-1.5 text-xs font-bold text-emerald-300 disabled:opacity-40"
                            >
                              Restore
                            </button>
                            <button
                              type="button"
                              disabled={item.status === "hidden"}
                              onClick={() => void handleFlaggedAction(item.target_type, item.target_id, "hide")}
                              className="rounded-lg bg-amber-600/20 py-1.5 text-xs font-bold text-amber-300 disabled:opacity-40"
                            >
                              Hide
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleFlaggedAction(item.target_type, item.target_id, "delete")}
                              className="rounded-lg bg-[#A61C3C] py-1.5 text-xs font-bold text-white"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </main>

        <RoomQrModal
          isOpen={Boolean(qrRoom)}
          onClose={() => setQrRoom(null)}
          roomCode={qrRoom?.code || ""}
          roomTitle={qrRoom?.title}
        />
      </div>
    </ThemeWrapper>
  );
}
