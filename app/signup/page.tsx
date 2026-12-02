import React, { Suspense } from "react";
import AuthScreen from "@/components/figma/AuthScreen";

export const metadata = {
  title: "Create Account",
  description: "Register a VibeWall account to host live event walls and share memories.",
};

export default function SignUpPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#09090B]" />}>
      <AuthScreen initialMode="signup" />
    </Suspense>
  );
}
