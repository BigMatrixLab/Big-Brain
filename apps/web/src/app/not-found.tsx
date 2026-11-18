import type { Metadata } from "next";
import { PublicFrame } from "@/modules/auth/components/public-frame";
import { NotFoundPage } from "@/modules/auth/pages/not-found-page";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <PublicFrame>
      <NotFoundPage />
    </PublicFrame>
  );
}
