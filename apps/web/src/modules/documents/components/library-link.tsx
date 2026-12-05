"use client";

import Link from "next/link";
import { FolderOpen } from "lucide-react";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";

/** A link to the Library for people who may open it (the API decides); nothing for everyone else. */
export function LibraryLink() {
  const access = useResource(() => api.library.access(), []);
  if (access.status !== "ready" || !access.data.canView) return null;
  return (
    <Link href={routes.library} className="bb-btn bb-btn--secondary">
      <FolderOpen className="bb-ico" aria-hidden />
      Open Library
    </Link>
  );
}
