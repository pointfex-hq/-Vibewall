"use client";

import React, { useId } from "react";
import { LazyMotion, domAnimation, m, MotionConfig } from "motion/react";
import { ArchWallStyle, ThemeConfig, THEMES } from "@/lib/themes";
import { ThemeKey } from "@/types/vibewall";

interface ArchitecturalWallBackdropProps {
  themeKey?: ThemeKey;
  breezePaused?: boolean;
}

const BREEZE_MOTES = [
  { id: 0, startX: "6%", startY: "18%", dx: 180, dy: -65, size: 8, duration: 11, delay: 0 },
  { id: 1, startX: "24%", startY: "72%", dx: 210, dy: -90, size: 6, duration: 13, delay: 1.8 },
  { id: 2, startX: "48%", startY: "30%", dx: 165, dy: -55, size: 10, duration: 12.5, delay: 3.2 },
  { id: 3, startX: "66%", startY: "82%", dx: 195, dy: -110, size: 7, duration: 14, delay: 0.9 },
  { id: 4, startX: "80%", startY: "42%", dx: 140, dy: -75, size: 9, duration: 10.5, delay: 4.5 },
  { id: 5, startX: "15%", startY: "48%", dx: 220, dy: -50, size: 5, duration: 15, delay: 2.4 },
  { id: 6, startX: "58%", startY: "14%", dx: 155, dy: 65, size: 7, duration: 13.5, delay: 5.1 },
];

function renderArchitecturalPattern(
  patternId: string,
  archStyle: ArchWallStyle,
  stroke: string
) {
  switch (archStyle) {
    case "concert-arch":
      return (
        <pattern id={patternId} width="180" height="220" patternUnits="userSpaceOnUse">
          {/* Pointed concert portal arches & stage truss lines */}
          <path
            d="M12 220 V96 Q90 12 168 96 V220"
            fill="none"
            stroke={stroke}
            strokeWidth="2"
            strokeOpacity="0.45"
          />
          <path
            d="M32 220 V106 Q90 36 148 106 V220"
            fill="none"
            stroke={stroke}
            strokeWidth="1.2"
            strokeDasharray="6 5"
            strokeOpacity="0.35"
          />
          <circle cx="90" cy="64" r="10" fill="none" stroke={stroke} strokeWidth="1.2" strokeOpacity="0.3" />
          <line x1="0" y1="24" x2="180" y2="24" stroke={stroke} strokeWidth="1" strokeOpacity="0.22" />
        </pattern>
      );

    case "gallery-plinth":
      return (
        <pattern id={patternId} width="160" height="160" patternUnits="userSpaceOnUse">
          {/* Classical travertine wainscoting & carved gallery molding */}
          <rect
            x="10"
            y="10"
            width="140"
            height="140"
            rx="8"
            fill="none"
            stroke={stroke}
            strokeWidth="1.4"
            strokeOpacity="0.32"
          />
          <rect
            x="22"
            y="22"
            width="116"
            height="116"
            rx="4"
            fill="none"
            stroke={stroke}
            strokeWidth="0.9"
            strokeOpacity="0.22"
          />
          <line x1="80" y1="0" x2="80" y2="10" stroke={stroke} strokeWidth="1" strokeOpacity="0.25" />
        </pattern>
      );

    case "jaali-sunset":
      return (
        <pattern id={patternId} width="120" height="120" patternUnits="userSpaceOnUse">
          {/* Sandstone jaali octagonal lattice */}
          <path
            d="M60 8 L112 60 L60 112 L8 60 Z"
            fill="none"
            stroke={stroke}
            strokeWidth="1.6"
            strokeOpacity="0.32"
          />
          <circle cx="60" cy="60" r="22" fill="none" stroke={stroke} strokeWidth="1.2" strokeOpacity="0.28" />
          <circle cx="60" cy="60" r="6" fill={stroke} fillOpacity="0.18" />
          <path
            d="M0 0 L24 24 M120 0 L96 24 M0 120 L24 96 M120 120 L96 96"
            stroke={stroke}
            strokeWidth="1"
            strokeOpacity="0.2"
          />
        </pattern>
      );

    case "bamboo-pavilion":
      return (
        <pattern id={patternId} width="96" height="96" patternUnits="userSpaceOnUse">
          {/* Shitalpati woven bamboo diamond lattice */}
          <path
            d="M0 48 L48 0 L96 48 L48 96 Z"
            fill="none"
            stroke={stroke}
            strokeWidth="1.5"
            strokeOpacity="0.32"
          />
          <path
            d="M24 48 L48 24 L72 48 L48 72 Z"
            fill="none"
            stroke={stroke}
            strokeWidth="1"
            strokeOpacity="0.25"
          />
          <line x1="48" y1="0" x2="48" y2="96" stroke={stroke} strokeWidth="0.8" strokeOpacity="0.14" />
          <line x1="0" y1="48" x2="96" y2="48" stroke={stroke} strokeWidth="0.8" strokeOpacity="0.14" />
        </pattern>
      );

    case "lantern-veranda":
      return (
        <pattern id={patternId} width="180" height="200" patternUnits="userSpaceOnUse">
          {/* Mughal cusped veranda arches & hanging lantern silhouette */}
          <path
            d="M15 200 V92 C15 58 45 44 66 32 C76 26 84 18 90 10 C96 18 104 26 114 32 C135 44 165 58 165 92 V200"
            fill="none"
            stroke={stroke}
            strokeWidth="2"
            strokeOpacity="0.4"
          />
          <line x1="90" y1="10" x2="90" y2="48" stroke={stroke} strokeWidth="1.2" strokeOpacity="0.38" />
          <ellipse cx="90" cy="60" rx="11" ry="15" fill="none" stroke={stroke} strokeWidth="1.4" strokeOpacity="0.45" />
          <circle cx="90" cy="60" r="4" fill={stroke} fillOpacity="0.28" />
        </pattern>
      );

    case "mela-brick":
    default:
      return (
        <pattern id={patternId} width="160" height="120" patternUnits="userSpaceOnUse">
          {/* Terracotta masonry brick courses + swaying mela bunting */}
          <path
            d="M0 40 H160 M0 80 H160 M0 120 H160 M40 0 V40 M120 0 V40 M80 40 V80 M160 40 V80 M40 80 V120 M120 80 V120"
            fill="none"
            stroke={stroke}
            strokeWidth="1.2"
            strokeOpacity="0.25"
          />
          <path
            d="M10 12 L24 30 L38 12 M58 12 L72 30 L86 12 M106 12 L120 30 L134 12"
            fill={stroke}
            fillOpacity="0.16"
            stroke={stroke}
            strokeWidth="1"
            strokeOpacity="0.3"
          />
        </pattern>
      );
  }
}

/**
 * @purpose Renders the theme-specific architectural wall backdrop, ambient aura glows,
 * and gentle wind particles behind pages, rooms, and venue screens.
 */
export default function ArchitecturalWallBackdrop({
  themeKey = "midnight-neon",
  breezePaused = false,
}: ArchitecturalWallBackdropProps) {
  const uid = useId().replace(/:/g, "");
  const patternId = `vw-arch-${uid}-${themeKey}`;
  const theme: ThemeConfig = THEMES[themeKey] || THEMES["midnight-neon"];

  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
        >
          {/* 1. Ambient atmospheric gradient aura (soft breathing light) */}
          <m.div
            animate={
              breezePaused
                ? { opacity: 0.85, scale: 1 }
                : { opacity: [0.75, 1, 0.75], scale: [1, 1.08, 1] }
            }
            transition={{ duration: 10, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -top-32 -left-24 h-[460px] w-[460px] rounded-full blur-[110px]"
            style={{ background: theme.ambientPrimary }}
          />
          <m.div
            animate={
              breezePaused
                ? { opacity: 0.75, scale: 1 }
                : { opacity: [0.65, 0.95, 0.65], scale: [1.05, 0.96, 1.05] }
            }
            transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -bottom-32 -right-24 h-[520px] w-[520px] rounded-full blur-[130px]"
            style={{ background: theme.ambientSecondary }}
          />

          {/* 2. Architectural SVG Wall Geometry */}
          <svg
            className="absolute inset-0 h-full w-full opacity-90"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              {renderArchitecturalPattern(patternId, theme.archStyle, theme.archStroke)}
            </defs>
            <rect width="100%" height="100%" fill={`url(#${patternId})`} />
          </svg>

          {/* 3. Subtle SVG Fractal Grain Overlay */}
          <div className="vw-wall-grain absolute inset-0" />

          {/* 4. Gentle Breeze Drifting Petals / Sparks */}
          {!breezePaused &&
            BREEZE_MOTES.map((mote) => (
              <m.span
                key={mote.id}
                initial={{ opacity: 0, x: 0, y: 0, rotate: 0 }}
                animate={{
                  opacity: [0, 0.75, 0.55, 0],
                  x: [0, mote.dx * 0.45, mote.dx],
                  y: [0, mote.dy * 0.55, mote.dy],
                  rotate: [0, 90, 210],
                }}
                transition={{
                  duration: mote.duration,
                  delay: mote.delay,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
                className="absolute rounded-full shadow-sm"
                style={{
                  left: mote.startX,
                  top: mote.startY,
                  width: mote.size,
                  height: mote.size * 0.72,
                  backgroundColor: theme.particleColor,
                  filter: theme.isDark ? `drop-shadow(0 0 6px ${theme.particleColor})` : undefined,
                }}
              />
            ))}
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
