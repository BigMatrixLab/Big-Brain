"use client";

import { SearchX } from "lucide-react";
import { EmptyState } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { LinkButton } from "../components/auth-card";

/** 404: the link is old or wrong. One way forward: Home. */
export function NotFoundPage() {
  return (
    <section className="bb-signin bb-cut w-full max-w-[400px]" aria-labelledby="not-found-title">
      <h1 id="not-found-title" className="bb-sr">
        Error 404: page not found
      </h1>
      <EmptyState
        icon={SearchX}
        code="Error 404"
        headingLevel={2}
        title="Page not found"
        action={
          <LinkButton href={routes.home} variant="solid">
            Go to Home
          </LinkButton>
        }
      >
        The link may be old or mistyped, or the page has moved. Check the address, or start again from Home.
      </EmptyState>
    </section>
  );
}
