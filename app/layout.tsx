import type { Metadata, Viewport } from "next";
import "./globals.css";

const resolvedMetadataBase = (() => {
  const origin =
    process.env.APP_ORIGIN ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3000");
  try {
    return new URL(origin);
  } catch {
    return new URL("http://localhost:3000");
  }
})();

export const metadata: Metadata = {
  metadataBase: resolvedMetadataBase,
  title: {
    default: "VibeWall — Live Social Wall for Events & Festivals",
    template: "%s — VibeWall",
  },
  description:
    "QR-based live social wall with photo Polaroids, pinned notes, real-time polls, architectural heritage themes, and venue screen display.",
  openGraph: {
    title: "VibeWall — Living Memory Walls",
    description:
      "Collect candid Polaroids, handwritten notes, and live polls at campus events and festivals in real time.",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#09090B",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap"
        />
      </head>
      <body className="antialiased bg-vw-bg text-vw-text font-body">
        {children}
      </body>
    </html>
  );
}
