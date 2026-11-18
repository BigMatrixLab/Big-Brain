import type { Metadata } from "next";
import { Suspense } from "react";
import { NewPasswordPage } from "@/modules/auth/pages/new-password-page";

export const metadata: Metadata = { title: "Choose a new password" };

export default function Page() {
  return (
    <Suspense>
      <NewPasswordPage />
    </Suspense>
  );
}
