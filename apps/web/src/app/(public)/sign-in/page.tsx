import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInPage } from "@/modules/auth/pages/sign-in-page";

export const metadata: Metadata = { title: "Sign in" };

export default function Page() {
  return (
    <Suspense>
      <SignInPage />
    </Suspense>
  );
}
