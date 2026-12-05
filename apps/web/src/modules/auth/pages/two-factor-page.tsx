"use client";

import { useState } from "react";
import { ChevronLeft, RotateCcw, ShieldCheck, Smartphone } from "lucide-react";
import { Alert, Button, EmptyState, LoadingRegion, Panel, Skeleton } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { LinkButton, TextLink } from "../components/auth-card";
import { TwoFactorSetup } from "../components/two-factor-setup";

const LEVEL_NAME = { member: "Member", admin: "Admin", superadmin: "Superadmin" } as const;

/**
 * Settings > Security > Two-step sign-in. Everyone can set it up; Admins and
 * Superadmins must (the API answers `two_factor_required` until they do).
 */
export function TwoFactorPage() {
  // Reads the person directly, so the page works inside or outside the app shell.
  const me = useResource(() => api.people.me(), []);
  const [mode, setMode] = useState<"status" | "setup" | "done">("status");

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <header className="flex flex-col gap-2">
        <TextLink href={routes.settings("security")} className="type-meta inline-flex min-h-6 w-fit items-center gap-1 max-[1439px]:min-h-11">
          <ChevronLeft className="bb-ico" aria-hidden />
          Settings
        </TextLink>
        <h1 className="type-page-title m-0 text-text">Two-step sign-in</h1>
        <p className="type-body m-0 text-text-muted">
          After your password, Big-Matrix Ops asks for a 6-digit code from an app on your phone. Someone who learns your password still cannot
          get in.
        </p>
      </header>

      {me.status === "loading" ? (
        <LoadingRegion label="Loading your security settings" className="flex flex-col gap-4">
          <Skeleton shape="block" height={72} />
          <Skeleton shape="block" height={280} />
        </LoadingRegion>
      ) : me.status === "error" ? (
        <Alert
          tone="danger"
          urgent
          title="Could not load your security settings"
          actions={
            <Button size="sm" variant="secondary" icon={RotateCcw} onClick={me.reload}>
              Retry
            </Button>
          }
        >
          {me.error.message}
        </Alert>
      ) : (
        <>
          {me.data.level !== "member" ? (
            <Alert tone={me.data.twoFactorEnabled ? "info" : "attention"} title={`Required for ${LEVEL_NAME[me.data.level]}s`}>
              {me.data.level === "superadmin"
                ? "Superadmin access covers Finance, salaries, people's accounts and every project. "
                : "Admin access opens every project, all Log Books and the entity dashboards. "}
              A stolen password alone must never be enough to reach that, so Admins and Superadmins cannot continue without two-step
              sign-in.
            </Alert>
          ) : (
            <Alert tone="info" title="Optional, and recommended">
              It takes about 2 minutes. You need an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password.
            </Alert>
          )}

          {mode === "done" ? (
            <EmptyState
              panel
              tone="success"
              icon={ShieldCheck}
              headingLevel={2}
              title="Two-step sign-in is on"
              action={
                <LinkButton href={routes.settings("security")} variant="secondary">
                  Back to Settings
                </LinkButton>
              }
            >
              Next time you sign in, Big-Matrix Ops asks for a code from your app. Keep your recovery codes safe.
            </EmptyState>
          ) : me.data.twoFactorEnabled && mode === "status" ? (
            <EmptyState
              panel
              tone="success"
              icon={ShieldCheck}
              headingLevel={2}
              title="Two-step sign-in is on"
              action={
                <Button variant="secondary" icon={Smartphone} className="max-[1439px]:min-h-11" onClick={() => setMode("setup")}>
                  Set up on a new phone
                </Button>
              }
            >
              Got a new phone? Set it up again. Your old QR code and recovery codes stop working when you finish.
            </EmptyState>
          ) : (
            <Panel title="Set up two-step sign-in" headingLevel={2}>
              <TwoFactorSetup
                email={me.data.email}
                headingLevel={3}
                onFinished={() => {
                  me.setData((person) => ({ ...person, twoFactorEnabled: true }));
                  setMode("done");
                }}
              />
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
