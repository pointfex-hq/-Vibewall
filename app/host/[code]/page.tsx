"use client";

import React, { useState, useEffect, useRef } from "react";
import { useParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { roomQrDataUrl } from "@/lib/room-qr";
import {
  FeedResponse,
  PostDTO,
  NoteDTO,
  PollDTO,
  RealtimeEventPayloads,
  RoomDTO,
  ThemeKey,
} from "@/types/vibewall";
import { api } from "@/lib/api";
import { subscribeToRoom } from "@/lib/supabase";
import { THEMES, THEME_KEYS } from "@/lib/themes";
import { formatRoomExpiry } from "@/lib/room-time";
import { applyRealtimePollUpdate } from "@/lib/poll-sync";
import ThemeWrapper from "@/components/ThemeWrapper";
import RoomQrModal from "@/components/RoomQrModal";
import { Icon } from "@/components/icons";
import { BrandMark, StatCard } from "@/components/figma";
import ErrorState from "@/components/ErrorState";
import { firePollConfetti } from "@/lib/confetti";

/**
 * Realtime sync helpers for the host dashboard (Section 6.3 — Realtime).
 * All handlers use functional state updates so newer local state is never
 * overwritten by stale event data, and new items are deduped by id.
 */
function applyNewPost(prev: FeedResponse, post: PostDTO): FeedResponse {
  if (prev.posts.some((p) => p.id === post.id)) return prev;
  return { ...prev, posts: [post, ...prev.posts] };
}

function applyNewNote(prev: FeedResponse, note: NoteDTO): FeedResponse {
  if (
    prev.pinned_notes.some((n) => n.id === note.id) ||
    prev.notes.some((n) => n.id === note.id)
  ) {
    return prev;
  }
  if (note.is_pinned) {
    return { ...prev, pinned_notes: [note, ...prev.pinned_notes.filter((n) => n.id !== note.id)] };
  }
  return { ...prev, notes: [note, ...prev.notes.filter((n) => n.id !== note.id)] };
}

function applyModeration(
  prev: FeedResponse,
  targetType: RealtimeEventPayloads["content_moderated"]["target_type"],
  targetId: string,
  action: RealtimeEventPayloads["content_moderated"]["action"]
): FeedResponse {
  if (targetType === "post") {
    const posts = prev.posts.map((p) =>
      p.id === targetId
        ? { ...p, visibility: action === "hide" ? ("hidden" as const) : ("approved" as const) }
        : p
    );
    if (action === "delete") {
      return { ...prev, posts: posts.filter((p) => p.id !== targetId) };
    }
    return { ...prev, posts };
  }
  if (targetType === "note") {
    if (action === "delete") {
      return {
        ...prev,
        pinned_notes: prev.pinned_notes.filter((n) => n.id !== targetId),
        notes: prev.notes.filter((n) => n.id !== targetId),
      };
    }
    const applyToNote = (n: NoteDTO): NoteDTO => {
      let updated = n;
      if (action === "pin") updated = { ...updated, is_pinned: true };
      if (action === "unpin") updated = { ...updated, is_pinned: false };
      if (action === "hide" || action === "restore") {
        updated = {
          ...updated,
          moderation_status: action === "hide" ? "hidden" : "approved",
        };
      }
      return updated;
    };
    const pinned_notes = prev.pinned_notes.map((n) => (n.id === targetId ? applyToNote(n) : n));
    const notes = prev.notes.map((n) => (n.id === targetId ? applyToNote(n) : n));
    return { ...prev, pinned_notes, notes };
  }
  return prev;
}

export default function HostDashboardPage() {
  const params = useParams();
  const roomCode = String(params.code || "").toUpperCase();

  const [room, setRoom] = useState<RoomDTO | null>(null);
  const [feed, setFeed] = useState<FeedResponse>({
    posts: [],
    pinned_notes: [],
    notes: [],
    active_poll: null,
  });

  const [activeTab, setActiveTab] = useState<
    "moderation" | "themes" | "engagement" | "settings"
  >("moderation");
  const [modFilter, setModFilter] = useState<"active" | "hidden">("active");
  const [screenUrl, setScreenUrl] = useState<string>("");
  const [qrCodeUrl, setQrCodeUrl] = useState<string>("");
  const [isInviteQrOpen, setIsInviteQrOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [actionNotice, setActionNotice] = useState<{ text: string; kind: "success" | "error" } | null>(null);
  const [loadError, setLoadError] = useState<{
    status?: number;
    code?: string;
    message?: string;
    isNetwork?: boolean;
  } | null>(null);

  // Poll creation form
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOption1, setPollOption1] = useState("");
  const [pollOption2, setPollOption2] = useState("");
  const [pollOption3, setPollOption3] = useState("");
  const [pollOption4, setPollOption4] = useState("");
  const [isCreatingPoll, setIsCreatingPoll] = useState(false);

  const loadData = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const preview = await api.getRoomPreview(roomCode);
      if (!preview.is_owner) {
        const err = new Error("You are not the owner of this room.") as any;
        err.status = 403;
        err.code = "FORBIDDEN";
        throw err;
      }
      setRoom(preview.room);

      const feedData = await api.getFeed(roomCode, true);
      setFeed(feedData);

      const origin = typeof window !== "undefined" ? window.location.origin : "";
      // Resolve venue screen URL from the room's real screen token (issue #24),
      // falling back to the URL cached by the landing page on room creation.
      let resolvedScreenUrl = preview.screen_url;
      const screenToken = preview.screen_token || preview.room?.screen_token;
      if (!resolvedScreenUrl && screenToken) {
        resolvedScreenUrl = `${origin}/screen/${encodeURIComponent(screenToken)}`;
      }
      if (!resolvedScreenUrl && typeof window !== "undefined") {
        resolvedScreenUrl = sessionStorage.getItem(`venue:${preview.room.id}`) || "";
      }
      if (resolvedScreenUrl) setScreenUrl(resolvedScreenUrl);

      const qr = await roomQrDataUrl(origin, roomCode, 320);
      setQrCodeUrl(qr);
    } catch (err: any) {
      console.error("Dashboard load failed:", err);
      setLoadError({
        status: err?.status,
        code: err?.code,
        message: err?.message,
        isNetwork: Boolean(err?.isNetwork),
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (roomCode) loadData();
  }, [roomCode]);

  const retiredPollsRef = useRef<Set<string>>(new Set());

  // Realtime synchronization with the room (Section 6.3 — Realtime).
  // Subscribes only after the room has loaded, cleans up on unmount/room change.
  useEffect(() => {
    if (!room?.id) return;
    const retired = retiredPollsRef.current;

    const unsubscribe = subscribeToRoom(room.id, {
      onRoomClosed: () => setRoom(prev => prev && { ...prev, status: "closed" }),
      onNewPost: ({ post }) => {
        setFeed((prev) => applyNewPost(prev, post));
      },
      onNewNote: ({ note }) => {
        setFeed((prev) => applyNewNote(prev, note));
      },
      onContentModerated: (payload) => {
        setFeed((prev) =>
          applyModeration(prev, payload.target_type, payload.target_id, payload.action)
        );
      },
      onPollUpdated: ({ poll }) => {
        setFeed((prev) => ({
          ...prev,
          active_poll: applyRealtimePollUpdate(prev.active_poll, poll, retired, false),
        }));
      },
      onThemeUpdated: ({ theme }) => {
        setRoom((prev) => (prev ? { ...prev, theme } : prev));
      },
    });

    return () => {
      unsubscribe();
    };
  }, [room?.id]);

  const showToast = (msg: string, kind: "success" | "error" = "success") => {
    setActionNotice({ text: msg, kind });
    setTimeout(() => setActionNotice(null), 3500);
  };

  // Moderation Actions
  const handleModerate = async (
    targetType: "post" | "note",
    targetId: string,
    action: "pin" | "unpin" | "hide" | "restore" | "delete"
  ) => {
    if (!room) return;
    if (action === "delete" && !confirm("Permanently delete this item? This action cannot be undone.")) {
      return;
    }

    try {
      await api.moderateContent({
        room_id: room.id,
        target_type: targetType,
        target_id: targetId,
        action,
      });
      showToast(`Action "${action}" completed successfully`);
      loadData();
    } catch (err: any) {
      showToast(err.message || "Moderation action failed", "error");
    }
  };

  // Theme Switching
  const handleThemeChange = async (themeKey: ThemeKey) => {
    if (!room) return;
    try {
      const res = await api.updateRoom(room.code, { theme: themeKey });
      setRoom(res.room);
      showToast(`Room theme switched to ${THEMES[themeKey].name}`);
    } catch (err: any) {
      showToast(err.message || "Failed to update theme", "error");
    }
  };

  // Rotate screen token
  const handleRotateToken = async () => {
    if (!room) return;
    if (!confirm("Rotate screen token? Existing projector displays will need the new link.")) return;
    try {
      const res = await api.updateRoom(room.code, { rotate_screen_token: true });
      if (res.screen_url) {
        sessionStorage.setItem(`venue:${room.id}`, res.screen_url);
        setScreenUrl(res.screen_url);
      }
      showToast("Screen display token rotated successfully");
    } catch (err: any) {
      showToast(err.message || "Failed to rotate token", "error");
    }
  };

  // Close room
  const handleCloseRoom = async () => {
    if (!room) return;
    if (!confirm("Close this room? Participants will no longer be able to submit posts.")) return;
    try {
      const res = await api.updateRoom(room.code, { status: "closed" });
      setRoom(res.room);
      showToast("Room closed successfully");
    } catch (err: any) {
      showToast(err.message || "Failed to close room", "error");
    }
  };

  // Poll Creation
  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pollQuestion.trim()) return;
    const opts = [pollOption1, pollOption2, pollOption3, pollOption4].filter(
      (o) => o.trim().length > 0
    );
    if (opts.length < 2) {
      showToast("Please provide at least 2 poll options", "error");
      return;
    }

    setIsCreatingPoll(true);
    try {
      const res = await api.createPoll(roomCode, {
        question: pollQuestion.trim(),
        options: opts,
      });
      setFeed((prev) => {
        if (prev.active_poll && prev.active_poll.id !== res.poll.id) {
          retiredPollsRef.current.add(prev.active_poll.id);
        }
        return { ...prev, active_poll: res.poll };
      });
      setPollQuestion("");
      setPollOption1("");
      setPollOption2("");
      setPollOption3("");
      setPollOption4("");
      showToast("New live poll launched!");
      firePollConfetti();
    } catch (err: any) {
      showToast(err.message || "Failed to create poll", "error");
    } finally {
      setIsCreatingPoll(false);
    }
  };

  const handleClosePoll = async () => {
    if (!feed.active_poll) return;
    if (!confirm("Close the currently active poll? Guests will no longer be able to vote.")) return;
    try {
      const closingId = feed.active_poll.id;
      await api.closePoll(closingId);
      retiredPollsRef.current.add(closingId);
      setFeed((prev) => ({ ...prev, active_poll: null }));
      showToast("Active poll closed successfully");
    } catch (err: any) {
      showToast(err.message || "Failed to close poll", "error");
    }
  };

  const copyToClipboard = (text: string, label: string) => {
    if (typeof navigator !== "undefined") {
      navigator.clipboard.writeText(text);
      showToast(`${label} copied to clipboard!`);
    }
  };

  if (loadError) {
    return (
      <ThemeWrapper themeKey="midnight-neon">
        <div className="min-h-screen bg-surface text-on-surface">
          <header className="sticky top-0 z-40 w-full border-b border-outline/50 bg-surface/90 pt-safe backdrop-blur-xl">
            <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 overflow-hidden px-4">
              <Link
                href="/"
                className="flex items-center gap-2 group text-on-surface hover:text-primary transition-colors"
              >
                <BrandMark size={34} />
                <span className="font-heading font-extrabold text-xs uppercase tracking-tight text-primary">
                  Host Admin Dashboard
                </span>
              </Link>
            </div>
          </header>
          <ErrorState
            status={loadError.status}
            code={loadError.code}
            message={loadError.message}
            isNetwork={loadError.isNetwork}
            roomCode={roomCode}
            onRetry={loadData}
            backHref="/"
            backLabel="Back to Home"
          />
        </div>
      </ThemeWrapper>
    );
  }

  return (
    <ThemeWrapper themeKey={room?.theme || "midnight-neon"}>
      <div className="figma-paper flex min-h-screen flex-col text-on-surface">
        {/* Top Header */}
        <header className="sticky top-0 z-40 w-full border-b border-outline/50 bg-surface/90 pt-safe backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 overflow-hidden px-4">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                href="/"
                className="inline-flex items-center gap-1 rounded-full border border-outline/60 px-2.5 py-1.5 text-xs font-bold text-on-surface-variant hover:border-primary/50 hover:text-primary transition-colors"
                title="Back to Home"
              >
                <Icon name="arrow_back" size={15} />
                <span className="hidden sm:inline">Home</span>
              </Link>
              <div className="flex shrink-0 items-center gap-2">
                <BrandMark size={34} />
                <div className="flex flex-col">
                  <span className="font-heading font-extrabold text-xs uppercase tracking-tight text-primary">
                    Room Host Panel
                  </span>
                  <span className="max-w-[110px] truncate font-heading text-sm font-bold text-on-surface sm:max-w-[200px]">
                    {room?.title || "VibeWall Event"} (#{roomCode})
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href={`/r/${roomCode}/wall`}
                className="figma-primary-btn px-3.5 py-2 text-xs"
              >
                <Icon name="sensors" size={15} />
                <span>Open Living Wall</span>
              </Link>
              {screenUrl ? <Link
                href={screenUrl}
                target="_blank"
                className="figma-card hidden items-center gap-1.5 px-3 py-2 text-xs font-bold hover:border-primary/50 md:flex"
              >
                <Icon name="tv" size={15} className="text-primary" />
                <span>Projector View</span>
              </Link> : <button onClick={handleRotateToken} className="rounded-full border px-3 py-1.5 text-xs">Generate projector link</button>}

              <button
                type="button"
                onClick={() => setIsInviteQrOpen(true)}
                className="figma-card flex items-center gap-1.5 px-3 py-2 text-xs font-bold hover:border-primary/50"
              >
                <Icon name="qr_code" size={15} className="text-primary" />
                <span className="hidden sm:inline">Invite QR</span>
              </button>
            </div>
          </div>
        </header>

        {/* Action Toast Alert */}
        {actionNotice && (
          <div
            role={actionNotice.kind === "error" ? "alert" : "status"}
            className={`fixed top-20 right-4 z-50 p-3 rounded-xl font-heading font-semibold text-xs shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-top-2 ${
              actionNotice.kind === "error"
                ? "bg-danger text-white"
                : "bg-primary text-on-primary"
            }`}
          >
            <Icon name={actionNotice.kind === "error" ? "error" : "check_circle"} size={18} />
            <span>{actionNotice.text}</span>
          </div>
        )}

        <main className="max-w-7xl mx-auto w-full px-4 py-6 flex flex-col gap-6">
          {/* Metrics Telemetry Strip */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatCard
              label="Room Status"
              value={room?.status || "Open"}
              hint={formatRoomExpiry(room?.expires_at, room?.status)}
              icon="sensors"
            />

            <StatCard label="Live Feed Items" value={feed.posts.length + feed.notes.length} hint={`${feed.posts.length} photos`} icon="photo_library" />

            <StatCard label="Active Poll Votes" value={feed.active_poll?.total_votes || 0} hint="Realtime" icon="how_to_vote" />

            <StatCard label="Active Theme" value={THEMES[room?.theme || "midnight-neon"].name} icon="palette" />
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto border-b border-outline/40 pb-2">
            {[
              { id: "moderation", label: "Content Moderation", icon: "shield" },
              { id: "themes", label: "Theme & Frames", icon: "palette" },
              { id: "engagement", label: "Polls & Engagement", icon: "poll" },
              { id: "settings", label: "Room Management", icon: "settings" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-xs font-bold transition-all ${
                  activeTab === tab.id
                    ? "figma-primary-btn"
                    : "figma-card text-on-surface-variant hover:text-on-surface hover:border-primary/50"
                }`}
              >
                <Icon name={tab.icon} size={16} />
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          {/* TAB 1: Content Moderation */}
          {activeTab === "moderation" && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setModFilter("active")}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold transition-all ${
                      modFilter === "active"
                        ? "figma-primary-btn"
                        : "figma-card text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    Active Feed Items
                  </button>
                  <button
                    onClick={() => setModFilter("hidden")}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
                      modFilter === "hidden"
                        ? "bg-danger text-white shadow-sm"
                        : "text-on-surface-variant hover:text-on-surface"
                    }`}
                  >
                    Flagged / Auto-Hidden
                  </button>
                </div>
              </div>

              {/* Feed Submissions Moderation Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {/* Posts */}
                {feed.posts
                  .filter((p) =>
                    modFilter === "active" ? p.visibility === "approved" : p.visibility === "hidden"
                  )
                  .map((post) => (
                    <div
                      key={post.id}
                      className="figma-card flex flex-col gap-2.5 rounded-2xl p-3"
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-[#FFF0E4]">
                        <Image
                          src={post.image_url}
                          alt={post.author_name}
                          fill
                          className="object-cover"
                        />
                        <span className="figma-pill absolute left-2 top-2 bg-[#4A3B38] text-white">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#E7C27A]" />
                          #FestMoment • {post.frame_id}
                        </span>
                        <span className="figma-pill absolute right-2 top-2 bg-[#F6C89F] text-[#5A3A22]">
                          2m ago
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <span className="font-heading font-bold text-on-surface truncate">
                          @{post.author_name}
                        </span>
                        <span className="text-on-surface-variant">
                          {post.like_count} likes
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 border-t border-outline/30 pt-2">
                        {post.visibility === "approved" ? (
                          <button
                            onClick={() => handleModerate("post", post.id, "hide")}
                            className="py-1.5 px-2 rounded-lg bg-warning/15 hover:bg-warning/25 text-warning font-semibold text-xs flex items-center justify-center gap-1"
                          >
                            <Icon name="visibility_off" size={15} />
                            <span>Hide</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => handleModerate("post", post.id, "restore")}
                            className="py-1.5 px-2 rounded-lg bg-tertiary/15 hover:bg-tertiary/25 text-tertiary font-semibold text-xs flex items-center justify-center gap-1"
                          >
                            <Icon name="restore" size={15} />
                            <span>Restore</span>
                          </button>
                        )}

                        <button
                          onClick={() => handleModerate("post", post.id, "delete")}
                          className="py-1.5 px-2 rounded-lg bg-danger/15 hover:bg-danger/25 text-danger font-semibold text-xs flex items-center justify-center gap-1"
                        >
                          <Icon name="delete" size={15} />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  ))}

                {/* Notes */}
                {[...feed.pinned_notes, ...feed.notes]
                  .filter((n) =>
                    modFilter === "active"
                      ? n.moderation_status === "approved"
                      : n.moderation_status === "hidden"
                  )
                  .map((note) => (
                    <div
                      key={note.id}
                      className="figma-card flex flex-col justify-between gap-3 rounded-2xl p-4"
                    >
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-heading font-bold text-xs text-primary">
                            @{note.author_name}
                          </span>
                          {note.is_pinned && (
                            <span className="px-2 py-0.5 rounded-md bg-primary/20 text-primary text-[10px] font-bold">
                              PINNED
                            </span>
                          )}
                        </div>
                        <p className="font-body text-xs text-on-surface line-clamp-3">
                          {note.body}
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 border-t border-[#C0872B]/30 pt-2 text-xs">
                        {note.is_pinned ? (
                          <button
                            onClick={() => handleModerate("note", note.id, "unpin")}
                            className="py-1.5 px-1 rounded-lg bg-surface-container-high text-on-surface font-semibold text-[11px]"
                          >
                            Unpin
                          </button>
                        ) : (
                          <button
                            onClick={() => handleModerate("note", note.id, "pin")}
                            className="py-1.5 px-1 rounded-lg bg-primary/20 text-primary font-semibold text-[11px]"
                          >
                            Pin Top
                          </button>
                        )}

                        {note.moderation_status === "approved" ? (
                          <button
                            onClick={() => handleModerate("note", note.id, "hide")}
                            className="py-1.5 px-1 rounded-lg bg-warning/15 text-warning font-semibold text-[11px]"
                          >
                            Hide
                          </button>
                        ) : (
                          <button
                            onClick={() => handleModerate("note", note.id, "restore")}
                            className="py-1.5 px-1 rounded-lg bg-tertiary/15 text-tertiary font-semibold text-[11px]"
                          >
                            Restore
                          </button>
                        )}

                        <button
                          onClick={() => handleModerate("note", note.id, "delete")}
                          className="py-1.5 px-1 rounded-lg bg-[#A61C3C] text-white hover:brightness-110 font-semibold text-[11px]"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
              </div>

              {(() => {
                const visiblePosts = feed.posts.filter((p) =>
                  modFilter === "active" ? p.visibility === "approved" : p.visibility === "hidden"
                );
                const visibleNotes = [...feed.pinned_notes, ...feed.notes].filter((n) =>
                  modFilter === "active" ? n.moderation_status === "approved" : n.moderation_status === "hidden"
                );
                if (visiblePosts.length > 0 || visibleNotes.length > 0) return null;
                return (
                  <div className="figma-card flex flex-col items-center gap-3 p-8 text-center">
                    <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-container text-primary">
                      <Icon name={modFilter === "active" ? "photo_library" : "shield"} size={24} />
                    </span>
                    <h3 className="font-heading text-base font-extrabold text-on-surface">
                      {modFilter === "active"
                        ? "Room Is Live — Ready for First Posts"
                        : "No Flagged or Hidden Items"}
                    </h3>
                    <p className="max-w-md text-xs text-on-surface-variant">
                      {modFilter === "active"
                        ? `Share QR #${roomCode} with guests or enter the Living Wall directly to upload photos, pin notes, and see them float across your architectural wall.`
                        : "Anything auto-hidden by guest reports or manually hidden by you will appear here."}
                    </p>
                    {modFilter === "active" && (
                      <div className="mt-2 flex flex-wrap items-center justify-center gap-2.5">
                        <Link href={`/r/${roomCode}/wall`} className="figma-primary-btn px-4 py-2 text-xs">
                          <Icon name="sensors" size={15} />
                          <span>Enter Living Wall &amp; Post</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => setIsInviteQrOpen(true)}
                          className="figma-card inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold hover:border-primary/60"
                        >
                          <Icon name="qr_code" size={15} className="text-primary" />
                          <span>Show Invite QR</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab("engagement")}
                          className="figma-card inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold hover:border-primary/60"
                        >
                          <Icon name="poll" size={15} className="text-primary" />
                          <span>Create a Poll</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* TAB 2: Themes & Frames */}
          {activeTab === "themes" && (
            <div className="flex flex-col gap-6">
              <div>
                <h3 className="font-heading font-bold text-base text-on-surface">
                  Live Room Theme Switching
                </h3>
                <p className="font-body text-xs text-on-surface-variant">
                  Changes sync immediately to all connected participant devices and venue screens via Supabase Realtime.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {THEME_KEYS.map((key) => {
                  const t = THEMES[key];
                  const isActive = room?.theme === key;
                  return (
                    <div
                      key={key}
                      className={`p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-lg transition-all ${
                        isActive
                          ? "border-primary ring-2 ring-primary/50"
                          : "border-outline/40 hover:border-outline"
                      }`}
                      style={{
                        backgroundColor: t.bg,
                        color: t.text,
                        backgroundImage: `radial-gradient(circle at 85% 20%, ${t.ambientPrimary} 0, transparent 70%)`,
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-heading font-extrabold text-sm block" style={{ color: t.text }}>
                            {t.name}
                          </span>
                          <span className="text-[11px] font-semibold" style={{ color: t.muted }}>
                            {t.archLabel}
                          </span>
                        </div>
                        <span
                          className="w-5 h-5 rounded-full border border-white/25 shadow-sm"
                          style={{ backgroundColor: t.accent }}
                        />
                      </div>

                      <p className="font-body text-xs" style={{ color: t.muted }}>
                        {t.description}
                      </p>

                      <button
                        onClick={() => handleThemeChange(key)}
                        disabled={isActive}
                        className={`w-full py-2 px-3 rounded-xl font-heading font-bold text-xs transition-all ${
                          isActive
                            ? "cursor-default"
                            : "bg-primary text-on-primary hover:brightness-110"
                        }`}
                        style={
                          isActive
                            ? { backgroundColor: `${t.text}26`, color: t.text }
                            : undefined
                        }
                      >
                        {isActive ? "Active Theme" : "Activate Theme"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: Polls & Engagement */}
          {activeTab === "engagement" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Create Poll */}
              <div className="p-5 rounded-2xl bg-surface-container border border-outline/50 flex flex-col gap-4">
                <div className="flex items-center gap-2">
                  <Icon name="how_to_vote" size={20} className="text-primary" />
                  <h3 className="font-heading font-bold text-base text-on-surface">
                    Launch Interactive Poll
                  </h3>
                </div>

                <form onSubmit={handleCreatePoll} className="flex flex-col gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Poll Question (e.g. Which band next?)"
                    value={pollQuestion}
                    onChange={(e) => setPollQuestion(e.target.value)}
                    maxLength={280}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-lowest border border-outline/50 text-xs text-on-surface focus:outline-none focus:border-primary"
                  />

                  <div className="flex flex-col gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Option 1"
                      value={pollOption1}
                      onChange={(e) => setPollOption1(e.target.value)}
                      maxLength={160}
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-outline/40 text-xs text-on-surface focus:outline-none focus:border-primary"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Option 2"
                      value={pollOption2}
                      onChange={(e) => setPollOption2(e.target.value)}
                      maxLength={160}
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-outline/40 text-xs text-on-surface focus:outline-none focus:border-primary"
                    />
                    <input
                      type="text"
                      placeholder="Option 3 (Optional)"
                      value={pollOption3}
                      onChange={(e) => setPollOption3(e.target.value)}
                      maxLength={160}
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-outline/40 text-xs text-on-surface focus:outline-none focus:border-primary"
                    />
                    <input
                      type="text"
                      placeholder="Option 4 (Optional)"
                      value={pollOption4}
                      onChange={(e) => setPollOption4(e.target.value)}
                      maxLength={160}
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-outline/40 text-xs text-on-surface focus:outline-none focus:border-primary"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isCreatingPoll}
                    className="w-full py-2.5 rounded-xl bg-primary text-on-primary font-heading font-bold text-xs shadow-md hover:brightness-110 active:scale-95"
                  >
                    {isCreatingPoll ? "Broadcasting Poll..." : "Broadcast Poll to Wall"}
                  </button>
                </form>
              </div>

              {/* Active Poll Control */}
              <div className="p-5 rounded-2xl bg-surface-container border border-outline/50 flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-heading font-bold text-base text-on-surface">
                      Active Poll Status
                    </h3>
                    <span
                      className={`figma-pill ${
                        feed.active_poll?.is_open
                          ? "bg-emerald-600 text-white"
                          : "bg-surface-container-high text-on-surface-variant"
                      }`}
                    >
                      {feed.active_poll?.is_open ? "LIVE" : "NONE"}
                    </span>
                  </div>

                  {feed.active_poll && feed.active_poll.is_open ? (
                    <div className="flex flex-col gap-3">
                      <p className="font-heading text-sm font-bold text-on-surface">
                        {feed.active_poll.question}
                      </p>
                      <div className="flex flex-col gap-1.5">
                        {feed.active_poll.options.map((opt) => (
                          <div
                            key={opt.id}
                            className="flex items-center justify-between rounded-xl border border-outline/40 bg-surface-container-lowest px-3 py-2 text-xs"
                          >
                            <span className="font-semibold text-on-surface">{opt.option_text}</span>
                            <span className="font-bold text-primary">{opt.vote_count} votes</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-on-surface-variant">
                      No poll is currently active in this room. Use the form on the left to broadcast one.
                    </p>
                  )}
                </div>

                {feed.active_poll && feed.active_poll.is_open && (
                  <button
                    type="button"
                    onClick={() => void handleClosePoll()}
                    className="w-full py-2.5 rounded-xl bg-[#A61C3C] text-white font-heading font-bold text-xs hover:brightness-110"
                  >
                    Close Active Poll ({feed.active_poll.total_votes} votes)
                  </button>
                )}
              </div>

            </div>
          )}

          {/* TAB 4: Room Management */}
          {activeTab === "settings" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* QR Code & Share */}
              <div className="p-5 rounded-2xl bg-surface-container border border-outline/50 flex flex-col items-center gap-4 text-center">
                <h3 className="font-heading font-bold text-sm text-on-surface">
                  Room QR Invitation Gate
                </h3>
                {qrCodeUrl && (
                  <Link
                    href={`/r/${roomCode}`}
                    aria-label={`Open room ${roomCode}`}
                    className="flex flex-col items-center gap-1.5 p-3 rounded-2xl bg-white shadow-xl transition-transform hover:scale-[1.02]"
                  >
                    <img src={qrCodeUrl} alt="Room QR" className="w-48 h-48" />
                    <span className="text-[11px] font-bold text-primary">
                      Tap to open room
                    </span>
                  </Link>
                )}
                <div className="flex gap-2 w-full max-w-xs">
                  <a
                    href={qrCodeUrl}
                    download={`vibewall-${roomCode}-qr.png`}
                    className="flex-1 py-2 px-3 rounded-xl bg-primary text-on-primary font-heading font-bold text-xs text-center"
                  >
                    Download QR
                  </a>
                  <button
                    onClick={() => copyToClipboard(window.location.origin + `/r/${roomCode}`, "Room link")}
                    className="flex-1 py-2 px-3 rounded-xl bg-surface-container-high border border-outline text-xs font-semibold"
                  >
                    Copy Link
                  </button>
                </div>
              </div>

              {/* Administrative Security Actions */}
              <div className="p-5 rounded-2xl bg-surface-container border border-outline/50 flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-3">
                  <h3 className="font-heading font-bold text-sm text-on-surface">
                    Venue Screen & Safety Controls
                  </h3>

                  <div className="flex flex-col gap-1.5 p-3 rounded-xl bg-surface-container-lowest border border-outline/30">
                    <span className="font-heading font-bold text-xs text-on-surface">
                      Rotate Screen Token
                    </span>
                    <p className="font-body text-[11px] text-on-surface-variant">
                      Invalidates projector screen token and generates a new secret URL.
                    </p>
                    <button
                      onClick={handleRotateToken}
                      className="mt-1 py-2 px-3 rounded-lg bg-surface-container-high text-xs font-semibold text-on-surface hover:text-primary w-fit"
                    >
                      Rotate Token
                    </button>
                  </div>

                  <div className="flex flex-col gap-1.5 p-3 rounded-xl bg-danger/10 border border-danger/30">
                    <span className="font-heading font-bold text-xs text-danger">
                      Close Room
                    </span>
                    <p className="font-body text-[11px] text-on-surface-variant">
                      Locks the event wall and blocks all new photo uploads, notes, and poll votes.
                    </p>
                    <button
                      onClick={handleCloseRoom}
                      disabled={room?.status === "closed"}
                      className="mt-1 py-2 px-3 rounded-lg bg-danger text-white text-xs font-bold w-fit disabled:opacity-50"
                    >
                      {room?.status === "closed" ? "Room is Closed" : "Close Room Now"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>

        <RoomQrModal
          isOpen={isInviteQrOpen}
          onClose={() => setIsInviteQrOpen(false)}
          roomCode={roomCode}
          roomTitle={room?.title}
        />
      </div>
    </ThemeWrapper>
  );
}
