import Link from "next/link";
import ThemeWrapper from "@/components/ThemeWrapper";
import { Icon } from "@/components/icons";

export default function NotFound() {
  return (
    <ThemeWrapper themeKey="midnight-neon">
      <div className="figma-paper flex min-h-screen items-center justify-center p-4 text-on-surface">
        <main className="figma-card flex max-w-md flex-col items-center gap-4 p-7 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-container text-primary">
            <Icon name="search" size={28} />
          </span>
          <h1 className="font-heading text-2xl font-extrabold">404 - Not Found</h1>
          <p className="text-xs leading-relaxed text-on-surface-variant">
            This room link or page does not exist or may have expired.
          </p>
          <Link href="/" className="figma-primary-btn px-5 py-2.5 text-xs">
            <Icon name="arrow_back" size={16} />
            <span>Back to Home</span>
          </Link>
        </main>
      </div>
    </ThemeWrapper>
  );
}
