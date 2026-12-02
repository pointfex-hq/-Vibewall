"use client";

import React, { useEffect, useState } from "react";
import { ThemeKey } from "@/types/vibewall";
import { getThemeStyles, THEMES } from "@/lib/themes";
import ArchitecturalWallBackdrop from "@/components/ArchitecturalWallBackdrop";

interface ThemeWrapperProps {
  themeKey?: ThemeKey;
  children: React.ReactNode;
  className?: string;
  showArchitecture?: boolean;
  breezePaused?: boolean;
}

export default function ThemeWrapper({
  themeKey = "midnight-neon",
  children,
  className = "",
  showArchitecture = true,
  breezePaused = false,
}: ThemeWrapperProps) {
  const [currentTheme, setCurrentTheme] = useState<ThemeKey>(themeKey);

  useEffect(() => {
    setCurrentTheme(themeKey);
  }, [themeKey]);

  const themeConfig = THEMES[currentTheme] || THEMES["midnight-neon"];
  const styles = getThemeStyles(currentTheme);

  return (
    <div
      style={styles}
      data-theme={currentTheme}
      className={`relative min-h-screen transition-colors duration-500 ${
        themeConfig.isDark ? "dark" : "light"
      } ${className}`}
    >
      {showArchitecture && (
        <ArchitecturalWallBackdrop themeKey={currentTheme} breezePaused={breezePaused} />
      )}
      <div className="relative z-10">{children}</div>
    </div>
  );
}
