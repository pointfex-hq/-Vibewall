import { ThemeKey } from "@/types/vibewall";

export type ArchWallStyle =
  | "concert-arch"
  | "gallery-plinth"
  | "jaali-sunset"
  | "bamboo-pavilion"
  | "lantern-veranda"
  | "mela-brick";

export interface ThemeConfig {
  key: ThemeKey;
  name: string;
  archLabel: string;
  archStyle: ArchWallStyle;
  description: string;
  bg: string;
  card: string;
  cardLow: string;
  cardHigh: string;
  cardLowest: string;
  text: string;
  muted: string;
  accent: string;
  accentContainer: string;
  onAccent: string;
  border: string;
  ambientPrimary: string;
  ambientSecondary: string;
  archStroke: string;
  particleColor: string;
  isDark: boolean;
}

/**
 * Architectural Heritage & Festival Themes — 6 distinct tactile worlds.
 * Each theme defines semantic surface tokens plus architectural backdrop geometry,
 * ambient lighting glows, and drifting breeze particle accents.
 */
export const THEMES: Record<ThemeKey, ThemeConfig> = {
  "midnight-neon": {
    key: "midnight-neon",
    name: "Midnight Katha",
    archLabel: "Nocturnal Concert Arch",
    archStyle: "concert-arch",
    description: "Deep obsidian stage arches with electric crimson spotlights & night sparks",
    bg: "#0E0918",
    card: "#1A122B",
    cardLow: "#231838",
    cardHigh: "#2E214A",
    cardLowest: "#140D21",
    text: "#F9F5FF",
    muted: "#BCAFD6",
    accent: "#FF477E",
    accentContainer: "rgba(255, 71, 126, 0.16)",
    onAccent: "#FFFFFF",
    border: "#3D2B5C",
    ambientPrimary: "rgba(255, 71, 126, 0.22)",
    ambientSecondary: "rgba(139, 92, 246, 0.22)",
    archStroke: "#8B5CF6",
    particleColor: "#FF6B9D",
    isDark: true,
  },
  "minimal-paper": {
    key: "minimal-paper",
    name: "Minimal Paper",
    archLabel: "Travertine Stone Gallery",
    archStyle: "gallery-plinth",
    description: "Sunlit limestone gallery molding with cobalt accents & soft shadows",
    bg: "#F5F3EE",
    card: "#FFFFFF",
    cardLow: "#ECE8DF",
    cardHigh: "#E2DDD1",
    cardLowest: "#FAF9F6",
    text: "#1F2421",
    muted: "#5E6560",
    accent: "#1D4ED8",
    accentContainer: "rgba(29, 78, 216, 0.10)",
    onAccent: "#FFFFFF",
    border: "#DDD7C8",
    ambientPrimary: "rgba(29, 78, 216, 0.08)",
    ambientSecondary: "rgba(180, 160, 120, 0.14)",
    archStroke: "#948B79",
    particleColor: "#1D4ED8",
    isDark: false,
  },
  "campus-sunset": {
    key: "campus-sunset",
    name: "Campus Sunset",
    archLabel: "Terracotta Jaali Rooftop",
    archStyle: "jaali-sunset",
    description: "Golden-hour sandstone jaali lattice with warm terracotta dusk glow",
    bg: "#FCE8D2",
    card: "#FFF9F2",
    cardLow: "#F8DCC0",
    cardHigh: "#F2C9A2",
    cardLowest: "#FFFCF8",
    text: "#3B180E",
    muted: "#7A4632",
    accent: "#D9480F",
    accentContainer: "rgba(217, 72, 15, 0.14)",
    onAccent: "#FFFFFF",
    border: "#EBC19A",
    ambientPrimary: "rgba(249, 115, 22, 0.22)",
    ambientSecondary: "rgba(245, 158, 11, 0.20)",
    archStroke: "#C2592B",
    particleColor: "#EA580C",
    isDark: false,
  },
  "emerald-fest": {
    key: "emerald-fest",
    name: "Emerald Fest",
    archLabel: "Shitalpati Bamboo Pavilion",
    archStyle: "bamboo-pavilion",
    description: "Deep rainforest emerald with woven bamboo screen & drifting fireflies",
    bg: "#061F18",
    card: "#0D2E25",
    cardLow: "#123B2F",
    cardHigh: "#194B3C",
    cardLowest: "#08241C",
    text: "#ECFEF6",
    muted: "#9AD4BC",
    accent: "#10B981",
    accentContainer: "rgba(16, 185, 129, 0.18)",
    onAccent: "#042117",
    border: "#1F5947",
    ambientPrimary: "rgba(16, 185, 129, 0.22)",
    ambientSecondary: "rgba(52, 211, 153, 0.16)",
    archStroke: "#34D399",
    particleColor: "#6EE7B7",
    isDark: true,
  },
  "shanta-after-dark": {
    key: "shanta-after-dark",
    name: "Shanta After Dark",
    archLabel: "Lantern Burgundy Veranda",
    archStyle: "lantern-veranda",
    description: "Royal burgundy Mughal cusped arches with swaying rose-gold lanterns",
    bg: "#240912",
    card: "#36111E",
    cardLow: "#421727",
    cardHigh: "#521E31",
    cardLowest: "#2B0C17",
    text: "#FFF0F3",
    muted: "#E0AEBC",
    accent: "#F29CAE",
    accentContainer: "rgba(242, 156, 174, 0.18)",
    onAccent: "#240912",
    border: "#66293D",
    ambientPrimary: "rgba(242, 156, 174, 0.20)",
    ambientSecondary: "rgba(245, 158, 11, 0.16)",
    archStroke: "#E0899F",
    particleColor: "#FBB6CE",
    isDark: true,
  },
  "rustic-carnival": {
    key: "rustic-carnival",
    name: "Rustic Carnival",
    archLabel: "Boishakhi Brick & Mela Wall",
    archStyle: "mela-brick",
    description: "Sunlit saffron-ochre mela brick wall with swaying folk bunting flags",
    bg: "#FFEFC7",
    card: "#FFFBF0",
    cardLow: "#FFE0A3",
    cardHigh: "#FAD082",
    cardLowest: "#FFFDF6",
    text: "#3D2314",
    muted: "#7A4E32",
    accent: "#C4321D",
    accentContainer: "rgba(196, 50, 29, 0.14)",
    onAccent: "#FFFFFF",
    border: "#EBBF7A",
    ambientPrimary: "rgba(196, 50, 29, 0.16)",
    ambientSecondary: "rgba(217, 119, 6, 0.18)",
    archStroke: "#B84A27",
    particleColor: "#DC2626",
    isDark: false,
  },
};

export const THEME_KEYS: ThemeKey[] = [
  "midnight-neon",
  "minimal-paper",
  "campus-sunset",
  "emerald-fest",
  "shanta-after-dark",
  "rustic-carnival",
];

export function getThemeStyles(themeKey: ThemeKey = "midnight-neon"): React.CSSProperties {
  const theme = THEMES[themeKey] || THEMES["midnight-neon"];
  return {
    "--vw-bg": theme.bg,
    "--vw-card": theme.card,
    "--vw-card-low": theme.cardLow,
    "--vw-card-high": theme.cardHigh,
    "--vw-card-lowest": theme.cardLowest,
    "--vw-text": theme.text,
    "--vw-muted": theme.muted,
    "--vw-accent": theme.accent,
    "--vw-accent-container": theme.accentContainer,
    "--vw-on-accent": theme.onAccent,
    "--vw-border": theme.border,
    backgroundColor: theme.bg,
    color: theme.text,
  } as React.CSSProperties;
}
