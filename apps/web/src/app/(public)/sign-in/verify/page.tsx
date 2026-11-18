import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyPage } from "@/modules/auth/pages/verify-page";

export const metadata: Metadata = { title: "Second step" };

export default function Page() {
  return (
    <Suspense>
      <VerifyPage />
    </Suspense>
  );
}
