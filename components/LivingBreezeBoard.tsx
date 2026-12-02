"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, LazyMotion, domAnimation, m, MotionConfig } from "motion/react";
import { NoteDTO, PostDTO } from "@/types/vibewall";
import PhotoCard from "@/components/PhotoCard";
import NoteCard from "@/components/NoteCard";

type WallItem =
  | { kind: "post"; id: string; data: PostDTO }
  | { kind: "note"; id: string; data: NoteDTO };

interface LivingBreezeBoardProps {
  posts: PostDTO[];
  notes: NoteDTO[];
  breezePaused: boolean;
  optimisticLikes: Record<string, { liked: boolean; count: number }>;
  onLikePost: (id: string) => boolean | void | Promise<boolean | void>;
  onReportPost: (id: string) => void;
  onExportCard: (post: PostDTO) => void;
  onLikeNote: (id: string) => boolean | void | Promise<boolean | void>;
  onReportNote: (id: string) => void;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * @purpose Animated architectural living pinboard powered by Motion (`motion/react`).
 * Cards enter with spring physics, sway softly as if brushed by a breeze, and gently
 * circulate positions across the architectural wall when breeze motion is active.
 */
export default function LivingBreezeBoard({
  posts,
  notes,
  breezePaused,
  optimisticLikes,
  onLikePost,
  onReportPost,
  onExportCard,
  onLikeNote,
  onReportNote,
}: LivingBreezeBoardProps) {
  const baseItems = useMemo<WallItem[]>(() => {
    const merged: WallItem[] = [
      ...posts.map((p) => ({ kind: "post" as const, id: `post-${p.id}`, data: p })),
      ...notes.map((n) => ({ kind: "note" as const, id: `note-${n.id}`, data: n })),
    ];
    merged.sort(
      (a, b) => Date.parse(b.data.created_at) - Date.parse(a.data.created_at)
    );
    return merged;
  }, [posts, notes]);

  const [shiftOffset, setShiftOffset] = useState(0);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  // Gently circulate card positions across the wall every 9s unless paused or hovered.
  useEffect(() => {
    if (breezePaused || hoveredId || baseItems.length < 3) return;
    const timer = setInterval(() => {
      setShiftOffset((prev) => (prev + 1) % baseItems.length);
    }, 9000);
    return () => clearInterval(timer);
  }, [breezePaused, hoveredId, baseItems.length]);

  const orderedItems = useMemo(() => {
    if (baseItems.length < 2 || shiftOffset === 0) return baseItems;
    // Keep the newest uploaded card anchored first; gently circulate the remaining wall cards.
    const [latest, ...rest] = baseItems;
    const k = shiftOffset % rest.length;
    return [latest, ...rest.slice(k), ...rest.slice(0, k)];
  }, [baseItems, shiftOffset]);

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence mode="popLayout">
            {orderedItems.map((item, idx) => {
              const seed = hashSeed(item.id);
              const baseTilt = ((seed % 5) - 2) * 1.1; // -2.2deg to +2.2deg organic pin tilt
              const swayX = 4 + (seed % 5);
              const swayY = 5 + ((seed >> 2) % 5);
              const duration = 6.5 + (seed % 4);
              const stagger = (idx % 6) * 0.15;
              const topStagger = idx % 3 === 1 ? "md:mt-6" : idx % 3 === 2 ? "lg:mt-3" : "";

              return (
                <m.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, scale: 0.86, y: 26, rotate: baseTilt * 1.5 }}
                  animate={
                    breezePaused
                      ? {
                          opacity: 1,
                          scale: 1,
                          x: 0,
                          y: 0,
                          rotate: baseTilt,
                        }
                      : {
                          opacity: 1,
                          scale: 1,
                          x: [0, swayX, -swayX * 0.65, 0],
                          y: [0, -swayY, -swayY * 0.35, 0],
                          rotate: [baseTilt, baseTilt + 1.1, baseTilt - 0.9, baseTilt],
                        }
                  }
                  exit={{ opacity: 0, scale: 0.85, y: -16 }}
                  whileHover={{
                    scale: 1.03,
                    rotate: 0,
                    y: -6,
                    zIndex: 20,
                    transition: { type: "spring", stiffness: 260, damping: 20 },
                  }}
                  transition={{
                    layout: { type: "spring", stiffness: 68, damping: 18 },
                    opacity: { duration: 0.4, delay: stagger },
                    scale: { duration: 0.4, delay: stagger },
                    x: breezePaused
                      ? { duration: 0.4 }
                      : { duration, repeat: Infinity, ease: "easeInOut" },
                    y: breezePaused
                      ? { duration: 0.4 }
                      : { duration: duration * 1.15, repeat: Infinity, ease: "easeInOut" },
                    rotate: breezePaused
                      ? { duration: 0.4 }
                      : { duration: duration * 1.25, repeat: Infinity, ease: "easeInOut" },
                  }}
                  onMouseEnter={() => setHoveredId(item.id)}
                  onMouseLeave={() => setHoveredId((prev) => (prev === item.id ? null : prev))}
                  className={`relative will-change-transform ${topStagger}`}
                >
                  {/* Decorative wall push-pin / washi-tape indicator */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-2 left-1/2 z-10 h-3.5 w-10 -translate-x-1/2 -rotate-2 rounded-sm bg-primary/45 shadow-sm backdrop-blur-sm"
                  />

                  {item.kind === "post" ? (
                    <PhotoCard
                      post={item.data}
                      optimisticLike={optimisticLikes[item.data.id] || null}
                      onLikeToggle={onLikePost}
                      onReport={onReportPost}
                      onExportCard={onExportCard}
                    />
                  ) : (
                    <NoteCard
                      note={item.data}
                      optimisticLike={optimisticLikes[item.data.id] || null}
                      onLikeToggle={onLikeNote}
                      onReport={onReportNote}
                    />
                  )}
                </m.div>
              );
            })}
          </AnimatePresence>
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
