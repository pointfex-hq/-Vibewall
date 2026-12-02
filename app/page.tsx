"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ThemeKey, RoomDTO } from "@/types/vibewall";
import { THEMES, THEME_KEYS } from "@/lib/themes";
import { api } from "@/lib/api";
import { fireRoomConfetti } from "@/lib/confetti";
import { formatRoomExpiry } from "@/lib/room-time";
import { signInWithGoogle, signOut } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import RoomSearch from "@/components/RoomSearch";
import ThemeWrapper from "@/components/ThemeWrapper";
import QrScannerModal from "@/components/QrScannerModal";
import RoomQrModal from "@/components/RoomQrModal";
import { Icon } from "@/components/icons";
import {
  BrandMark,
  MemoryPolaroid,
  SectionHeading,
  StepCard,
} from "@/components/figma";

export default function LandingHostPortal() {
  const router = useRouter();
  const auth = useAuth();
  const currentUser = auth.user;
  const authReady = auth.isReady;
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");

  // Create room modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [qrModalRoom, setQrModalRoom] = useState<RoomDTO | null>(null);
  const [roomTitle, setRoomTitle] = useState("");
  const [selectedTheme, setSelectedTheme] = useState<ThemeKey>("midnight-neon");
  const [expiresInHours, setExpiresInHours] = useState<number>(24);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  // Active & creator rooms state
  const [activeRooms, setActiveRooms] = useState<RoomDTO[]>([]);
  const [myRooms, setMyRooms] = useState<RoomDTO[]>([]);
  const [myRoomsLoading, setMyRoomsLoading] = useState(false);
  const [myRoomsError, setMyRoomsError] = useState("");
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [isLoadingRooms, setIsLoadingRooms] = useState(true);
  const [roomsError, setRoomsError] = useState<{ message: string; isNetwork?: boolean } | null>(null);

  const fetchActiveRooms = async () => {
    setIsLoadingRooms(true);
    setRoomsError(null);
    try {
      const rooms = await api.getActiveRooms();
      setActiveRooms(rooms);
    } catch (err: any) {
      console.error("Failed to load active rooms:", err);
      setRoomsError({
        message: err?.message || "Failed to load active rooms. Please check your connection and try again.",
        isNetwork: Boolean(err?.isNetwork || err?.code === "NETWORK_ERROR"),
      });
    } finally {
      setIsLoadingRooms(false);
    }
  };

  const fetchUserWorkspace = async (user: any) => {
    api.getAdminSession().then((s) => setIsSuperAdmin(Boolean(s.is_admin))).catch(() => setIsSuperAdmin(false));
    if (!user) {
      setMyRooms([]);
      setMyRoomsError("");
      setMyRoomsLoading(false);
      return;
    }
    setMyRoomsLoading(true);
    setMyRoomsError("");
    api
      .getMyRooms()
      .then(setMyRooms)
      .catch((err: any) => {
        setMyRoomsError(err?.message || "Could not load your created rooms.");
      })
      .finally(() => setMyRoomsLoading(false));
  };

  useEffect(() => {
    fetchActiveRooms();
  }, []);

  useEffect(() => {
    if (!authReady) return;
    void fetchUserWorkspace(currentUser);
  }, [authReady, currentUser?.id]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomTitle.trim()) {
      setCreateError("Please enter an event or room title");
      return;
    }

    setCreateError("");
    setIsCreating(true);
    try {
      const res = await api.createRoom({
        title: roomTitle.trim(),
        theme: selectedTheme,
        expires_in_hours: expiresInHours,
      });
      fireRoomConfetti();
      // Cache the venue URL so the host dashboard can open the correct screen.
      if (typeof window !== "undefined" && res.screen_url) {
        sessionStorage.setItem(`venue:${res.room.id}`, res.screen_url);
      }
      router.push(`/host/${res.room.code}`);
    } catch (err: any) {
      setCreateError(err.message || "Failed to create room");
      setIsCreating(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    setAuthError("");
    try {
      const { error } = await signOut();
      if (error) throw error;
      setMyRooms([]);
      setIsSuperAdmin(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Sign out failed. Please try again.");
    }
    setAuthBusy(false);
  };

  const handleGoogleSignIn = async () => {
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError("");
    try {
      const state = await signInWithGoogle();
      if (state === "redirecting") return;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Google sign-in failed. Please try again.");
    }
    setAuthBusy(false);
  };

  return (
    <ThemeWrapper themeKey={selectedTheme}>
      <div className="figma-paper flex min-h-screen flex-col text-on-surface">
        {/* ------------------------------- Header ------------------------------ */}
        <header className="sticky top-0 z-40 w-full border-b border-outline/50 bg-surface/90 pt-safe backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
            <Link href="/" className="flex items-center gap-2.5">
              <BrandMark size={40} />
              <div className="flex flex-col">
                <span className="font-heading text-base font-black uppercase tracking-tight text-primary">
                  VibeWall
                </span>
                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-tertiary">
                  Living Memory Walls
                </span>
              </div>
            </Link>

            <div className="flex items-center gap-2.5">
              {currentUser ? (
                <div className="flex items-center gap-2">
                  {isSuperAdmin && (
                    <Link
                      href="/admin"
                      className="figma-card inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold text-primary hover:border-primary/60"
                    >
                      <Icon name="shield" size={14} />
                      <span className="hidden sm:inline">Super Admin</span>
                    </Link>
                  )}
                  <div className="relative h-9 w-9 overflow-hidden rounded-full ring-2 ring-primary/30">
                    <Image
                      src={
                        currentUser.user_metadata?.avatar_url ||
                        "/assets/stylized_modern_digital_vector_portrait_illustration_of_a_charismatic_south.png"
                      }
                      alt="User avatar"
                      fill
                      className="object-cover"
                    />
                  </div>
                  <button
                    onClick={handleSignOut}
                    disabled={!authReady || authBusy}
                    aria-label="Sign Out"
                    className="inline-flex items-center gap-1.5 rounded-full border border-outline/70 bg-surface px-2.5 py-1.5 text-xs font-bold text-on-surface-variant transition-colors hover:text-on-surface sm:px-3.5"
                  >
                    <Icon name="log_out" size={14} className="text-primary" />
                    <span className="hidden sm:inline">Sign Out</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Link
                    href="/signin"
                    className="figma-card inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold hover:border-primary/60"
                  >
                    <span>Sign In</span>
                  </Link>
                  <Link
                    href="/signup"
                    className="figma-card hidden items-center gap-1.5 rounded-full px-3 py-2 text-xs font-bold text-primary hover:border-primary/60 sm:inline-flex"
                  >
                    <span>Create Account</span>
                  </Link>
                  <button
                    onClick={handleGoogleSignIn}
                    disabled={!authReady || authBusy}
                    className="figma-primary-btn px-3.5 py-2 text-xs sm:px-4"
                  >
                    <Icon name="login" size={15} />
                    <span>Continue with Google</span>
                  </button>
                </div>
              )}
            </div>
          </div>
          {authError && <p role="alert" className="px-4 pb-2 text-center text-sm text-danger">{authError}</p>}
        </header>

        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-14 px-4 py-10 md:py-14">
          {/* ------------------------------- Hero ------------------------------ */}
          <section className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="flex flex-col gap-5">
              <span className="figma-pill w-fit bg-primary-container text-primary">
                <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                Handcrafted for campus festivals
              </span>

              <h1 className="font-heading text-3xl font-black leading-[1.1] tracking-tight text-on-surface sm:text-5xl lg:text-[3.4rem]">
                Turn Every Event Into A{" "}
                <span className="text-primary">Living Memory Wall.</span>
                <span className="sr-only"> Live Social Wall</span>
              </h1>

              <p className="max-w-xl text-sm leading-relaxed text-on-surface-variant sm:text-base">
                Collect candid Polaroids, handwritten wishes, and campus moments in real
                time—woven together like a living Nakshi Kantha quilt.
              </p>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <button
                  onClick={() => setIsCreateOpen(true)}
                  className="figma-primary-btn px-6 py-3.5 text-sm"
                >
                  <Icon name="add_a_photo" size={19} />
                  <span>Create an Event</span>
                  <span className="sr-only">Create New Room</span>
                </button>
                <a
                  href="#live-walls"
                  className="figma-amber-btn px-6 py-3.5 text-sm"
                >
                  <Icon name="visibility" size={19} />
                  Explore Live Walls
                </a>
              </div>

              <RoomSearch onOpenScanner={() => setIsScannerOpen(true)} />
            </div>

            {/* Quilt preview — the two tilted polaroids from the Figma hero. */}
            <div className="relative rounded-3xl border border-outline/50 bg-card-lowest/70 p-5 shadow-figma sm:p-7">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <p className="figma-kicker">Live Memory Quilt Preview</p>
                  <p className="font-heading text-lg font-extrabold text-on-surface">
                    Moments, stitched together.
                  </p>
                </div>
                <span className="figma-pill bg-danger/10 text-danger">
                  <span className="h-1.5 w-1.5 rounded-full bg-danger" />
                  142 Photos Today
                </span>
              </div>
              <div className="flex flex-wrap items-start justify-center gap-4 sm:gap-6">
                <MemoryPolaroid
                  src="/assets/vibrant_university_night_music_festival_stage_with_glowing_violet_and_neon.png"
                  caption="Golden Hour Courtyard"
                  author="@tasnim_du"
                  glyph="heart"
                />
                <MemoryPolaroid
                  src="/assets/group_of_diverse_university_students_laughing_and_posing_together_with_neon.png"
                  caption="Morning Alpana Circle"
                  author="@cuet_arts"
                  glyph="sparkle"
                />
              </div>
              <div className="mt-5 flex items-center justify-center gap-2 text-[11px] font-semibold text-on-surface-variant">
                <Icon name="auto_awesome" size={15} className="text-tertiary" />
                Every photo becomes a thread in your event&apos;s story
              </div>
            </div>
          </section>

          {/* ------------------------ Creator's Recent Rooms -------------------- */}
          {currentUser && (
            <section className="flex flex-col gap-4">
              <SectionHeading
                eyebrow="Your Host Panel"
                title="My Created Rooms"
                action={
                  <button
                    type="button"
                    onClick={() => setIsCreateOpen(true)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
                  >
                    <Icon name="add_circle" size={15} />
                    <span>New Room</span>
                  </button>
                }
              />

              {myRoomsLoading ? (
                <div className="grid gap-3 md:grid-cols-2">
                  {[0, 1].map((i) => (
                    <div key={i} className="figma-card h-24 animate-pulse p-4" />
                  ))}
                </div>
              ) : myRoomsError ? (
                <div className="figma-card flex flex-wrap items-center justify-between gap-3 border-danger/30 bg-danger/5 p-4">
                  <p className="text-xs font-semibold text-danger">{myRoomsError}</p>
                  <button
                    type="button"
                    onClick={() => void fetchUserWorkspace(currentUser)}
                    className="figma-card px-3 py-1.5 text-xs font-bold"
                  >
                    Retry
                  </button>
                </div>
              ) : myRooms.length === 0 ? (
                <div className="figma-card flex flex-wrap items-center justify-between gap-3 p-4">
                  <p className="text-xs font-semibold text-on-surface-variant">
                    You haven&apos;t launched an event room yet. Create one to manage themes, QR invites, and live walls.
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsCreateOpen(true)}
                    className="figma-primary-btn px-4 py-2 text-xs"
                  >
                    Create Your First Room
                  </button>
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {myRooms.map((room) => (
                    <div key={room.id} className="figma-card flex flex-col justify-between gap-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="truncate font-heading text-sm font-extrabold text-on-surface">
                              {room.title}
                            </h3>
                            <span
                              className={`figma-pill ${
                                room.status === "open" ? "bg-emerald-600 text-white" : "bg-danger text-white"
                              }`}
                            >
                              {room.status.toUpperCase()}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-on-surface-variant">
                            #{room.code} • {THEMES[room.theme]?.name || room.theme} • {formatRoomExpiry(room.expires_at, room.status)}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/r/${room.code}/wall`}
                          className="figma-primary-btn px-3 py-1.5 text-xs"
                        >
                          Open Wall
                        </Link>
                        <Link
                          href={`/host/${room.code}`}
                          className="figma-card px-3 py-1.5 text-xs font-bold hover:border-primary/60"
                        >
                          Host Panel
                        </Link>
                        <button
                          type="button"
                          onClick={() => setQrModalRoom(room)}
                          className="figma-card inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold hover:border-primary/60"
                        >
                          <Icon name="qr_code" size={14} className="text-primary" />
                          <span>QR</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* -------------------------- Featured rooms ------------------------- */}
          <section id="live-walls" className="flex flex-col gap-4">
            <SectionHeading
              eyebrow="Happening now"
              title="Featured Live Walls"
              action={
                <a
                  href="#room-search"
                  onClick={() => {
                    document.getElementById("room-search")?.focus();
                  }}
                  className="text-xs font-bold text-primary underline-offset-4 hover:underline"
                >
                  Instant join via QR / Link
                </a>
              }
            />

            {isLoadingRooms ? (
              <div className="grid gap-4 md:grid-cols-2">
                {[0, 1].map((i) => (
                  <div key={i} className="figma-card h-32 animate-pulse p-5">
                    <div className="h-3 w-1/3 rounded bg-outline/30" />
                    <div className="mt-3 h-5 w-2/3 rounded bg-outline/30" />
                    <div className="mt-3 h-3 w-1/2 rounded bg-outline/30" />
                  </div>
                ))}
              </div>
            ) : roomsError ? (
              <div className="figma-card flex flex-col items-center gap-3 border-danger/30 bg-danger/5 p-6 text-center">
                <Icon name="error" size={30} className="text-danger" />
                <h3 className="font-heading text-sm font-extrabold text-on-surface">
                  {roomsError.isNetwork ? "Network Connection Error" : "Failed to Load Active Rooms"}
                </h3>
                <p className="max-w-sm text-xs text-on-surface-variant">{roomsError.message}</p>
                <button onClick={fetchActiveRooms} className="figma-primary-btn px-4 py-2 text-xs">
                  <Icon name="refresh" size={15} />
                  Retry
                </button>
              </div>
            ) : activeRooms.length === 0 ? (
              <div className="figma-card flex flex-col items-center gap-3 p-8 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-container text-primary">
                  <Icon name="bolt" size={24} />
                </span>
                <h3 className="font-heading text-base font-extrabold text-on-surface">
                  No Active Rooms Right Now
                </h3>
                <p className="max-w-sm text-xs text-on-surface-variant">
                  There are currently no active public events. Be the first to launch a live room and get the crowd engaged!
                </p>
                <button
                  onClick={() => setIsCreateOpen(true)}
                  className="figma-primary-btn mt-2 px-5 py-2.5 text-xs"
                >
                  <Icon name="add_circle" size={16} />
                  Create the First Room
                </button>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {activeRooms.map((room) => (
                  <div key={room.code} className="figma-card flex min-w-0 items-center gap-4 overflow-hidden p-4">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary-container text-primary">
                      <Icon name="bolt" size={20} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate font-heading text-sm font-extrabold text-on-surface">
                          {room.title}
                        </h3>
                        <span className="figma-pill bg-danger text-white">LIVE</span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-on-surface-variant">
                        #{room.code} • {THEMES[room.theme]?.name || room.theme} • {formatRoomExpiry(room.expires_at, room.status)}
                        {room.owner_name ? ` • by ${room.owner_name}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setQrModalRoom(room)}
                        aria-label={`Show QR code for ${room.code}`}
                        title={`Show QR for #${room.code}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-outline/60 text-on-surface-variant transition-colors hover:border-primary/50 hover:bg-primary-container hover:text-primary"
                      >
                        <Icon name="qr_code" size={17} />
                      </button>
                      <Link
                        href={`/r/${room.code}`}
                        aria-label={`Open ${room.code}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-outline/60 text-primary transition-colors hover:bg-primary-container"
                      >
                        <Icon name="arrow_forward" size={18} />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* ------------------------------ Themes ----------------------------- */}
          <section>
            <SectionHeading
              eyebrow="Design system highlights"
              title="6 Heritage & Festival Themes"
              action={
                <span className="text-xs font-bold text-on-surface-variant">
                  Click any theme to preview its architectural wall
                </span>
              }
            />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {THEME_KEYS.map((key) => {
                const t = THEMES[key];
                const isActive = selectedTheme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedTheme(key)}
                    className={`group flex flex-col items-center gap-2 rounded-2xl border p-3.5 text-center shadow-figma transition-all hover:-translate-y-0.5 active:scale-95 ${
                      isActive ? "ring-2 ring-primary shadow-xl" : "hover:border-primary/50"
                    }`}
                    style={{
                      backgroundColor: t.bg,
                      borderColor: isActive ? t.accent : t.border,
                      backgroundImage: `radial-gradient(circle at 80% 15%, ${t.ambientPrimary} 0, transparent 70%)`,
                    }}
                    aria-pressed={isActive}
                    title={t.name}
                  >
                    <span
                      className="h-7 w-7 rounded-full border border-white/25 shadow-md transition-transform group-hover:scale-110"
                      style={{ backgroundColor: t.accent }}
                    />
                    {/* Full name is rendered via CSS content so the showcase does not
                        duplicate the modal's theme buttons in the accessibility tree. */}
                    <span
                      data-name={t.name}
                      aria-hidden="true"
                      className="font-heading text-xs font-extrabold before:content-[attr(data-name)]"
                      style={{ color: t.text }}
                    />
                    <span className="text-[11px] font-semibold leading-tight" style={{ color: t.muted }}>
                      {t.archLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* --------------------------- How it works -------------------------- */}
          <section className="pb-4">
            <SectionHeading eyebrow="Three simple steps" title="How It Works" />
            <div className="grid gap-3 md:grid-cols-3">
              <StepCard
                number="1"
                title="Create your Event Wall"
                description="Pick a heritage theme, set your event date and time, and let the QR do the rest."
              />
              <StepCard
                number="2"
                title="Scan & Pin Moments"
                description="Scan any room QR, sign in with your account, and drop photos, notes, and votes in seconds."
              />
              <StepCard
                number="3"
                title="Project & Keep Forever"
                description="Moderate live, project to the venue screen, and download a memory card after the fest."
              />
            </div>
          </section>
        </main>

        <footer className="mt-auto border-t border-outline/40 bg-surface/60 px-4 py-5">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 text-xs text-on-surface-variant">
            <span className="font-heading font-semibold">
              VibeWall • Living Memory Walls for Campus Events &amp; Festivals
            </span>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 font-semibold text-on-surface-variant transition-colors hover:text-primary"
            >
              <Icon name="shield" size={14} />
              <span>Platform Admin</span>
            </Link>
          </div>
        </footer>

        {/* --------------------------- Create modal --------------------------- */}
        {isCreateOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#3B2929]/60 p-4 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="figma-card relative flex max-h-[90vh] w-full max-w-lg flex-col gap-5 overflow-y-auto p-6">
              <div className="flex items-center justify-between border-b border-outline/40 pb-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary-container text-primary">
                    <Icon name="add" size={20} />
                  </span>
                  <h3 className="font-heading text-lg font-extrabold text-on-surface">
                    Create New Room
                  </h3>
                </div>
                <button
                  onClick={() => setIsCreateOpen(false)}
                  aria-label="Close create room dialog"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container-high"
                >
                  <Icon name="close" size={20} />
                </button>
              </div>

              {createError && (
                <div className="flex items-center gap-2 rounded-xl border border-danger/30 bg-danger/10 p-3 text-xs font-semibold text-danger">
                  <Icon name="error" size={18} />
                  <span>{createError}</span>
                </div>
              )}

              {authReady && !currentUser && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/10 p-3 text-xs">
                  <span className="font-semibold text-on-surface">
                    Sign in or create an account to save and manage your room.
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href="/signin"
                      className="figma-card px-3 py-1.5 text-xs font-bold hover:border-primary/60"
                    >
                      Sign In
                    </Link>
                    <Link
                      href="/signup"
                      className="figma-card px-3 py-1.5 text-xs font-bold text-primary hover:border-primary/60"
                    >
                      Create Account
                    </Link>
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => void handleGoogleSignIn()}
                      className="figma-primary-btn px-3 py-1.5 text-xs"
                    >
                      Continue with Google
                    </button>
                  </div>
                </div>
              )}

              <form onSubmit={handleCreateRoom} className="flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="font-heading text-xs font-bold text-on-surface-variant">
                    Event or Room Title *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. CSE Fest Concert 2026 or Robocon Gala"
                    value={roomTitle}
                    onChange={(e) => setRoomTitle(e.target.value)}
                    maxLength={100}
                    className="w-full rounded-xl border border-outline/60 bg-surface-container-lowest px-3.5 py-2.5 text-sm text-on-surface outline-none placeholder:text-on-surface-variant/50 focus:border-primary"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="font-heading text-xs font-bold text-on-surface-variant">
                    Room Duration
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[6, 12, 24].map((hours) => (
                      <button
                        type="button"
                        key={hours}
                        onClick={() => setExpiresInHours(hours)}
                        className={`rounded-xl border py-2 px-3 text-xs font-bold transition-all ${
                          expiresInHours === hours
                            ? "border-primary bg-primary text-on-primary shadow-sm"
                            : "border-outline/50 bg-surface-container-lowest text-on-surface-variant hover:text-on-surface"
                        }`}
                      >
                        {hours} Hours
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="font-heading text-xs font-bold text-on-surface-variant">
                    Select Visual Theme
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {THEME_KEYS.map((key) => {
                      const t = THEMES[key];
                      const isSelected = selectedTheme === key;
                      return (
                        <button
                          type="button"
                          key={key}
                          onClick={() => setSelectedTheme(key)}
                          className={`flex flex-col gap-1.5 rounded-2xl border p-3 text-left transition-all ${
                            isSelected
                              ? "border-primary ring-2 ring-primary/40 shadow-md"
                              : "border-outline/50 hover:border-outline"
                          }`}
                          style={{
                            backgroundColor: t.bg,
                            borderColor: isSelected ? t.accent : t.border,
                            backgroundImage: `radial-gradient(circle at 85% 20%, ${t.ambientPrimary} 0, transparent 70%)`,
                          }}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-heading text-xs font-bold" style={{ color: t.text }}>
                              {t.name}
                            </span>
                            <span
                              className="h-3.5 w-3.5 rounded-full border border-white/25 shadow-sm"
                              style={{ backgroundColor: t.accent }}
                            />
                          </div>
                          <p className="line-clamp-1 text-[10px] font-semibold" style={{ color: t.muted }}>
                            {t.archLabel}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isCreating}
                  className="figma-primary-btn mt-2 w-full py-3 text-sm disabled:opacity-50"
                >
                  {isCreating ? (
                    <>
                      <Icon name="progress_activity" size={18} className="animate-spin" />
                      <span>Creating Room...</span>
                    </>
                  ) : (
                    <>
                      <Icon name="rocket_launch" size={18} />
                      <span>Launch Room & Host Dashboard</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>
        )}
        {/* ---------------------------- QR Modals ----------------------------- */}
        <QrScannerModal
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
        />
        <RoomQrModal
          isOpen={Boolean(qrModalRoom)}
          onClose={() => setQrModalRoom(null)}
          roomCode={qrModalRoom?.code || ""}
          roomTitle={qrModalRoom?.title}
        />
      </div>
    </ThemeWrapper>
  );
}
