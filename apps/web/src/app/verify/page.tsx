"use client";

import { Suspense } from "react";
import VerifyPage from "@/modules/documents/pages/verify-page";

/** Public: the QR code on every document opens this page. Outside the app shell, no sign-in. */
export default function Page() {
  return (
    <Suspense fallback={null}>
      <VerifyPage />
    </Suspense>
  );
}
