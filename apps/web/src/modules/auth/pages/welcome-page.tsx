"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { BellRing, RotateCcw } from "lucide-react";
import { Alert, Button } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { AuthCard, AuthCardSkeleton, StatusTile, TextLink } from "../components/auth-card";
import { NotificationsStep } from "../components/notifications-step";

/**
 * Where a new account lands until it is open: the person accepted an invite but has not turned notifications on (they
 * closed the page, or are on an iPhone and came back from the Home Screen). The app shell sends them here.
 */
export function WelcomePage() {
  const router = useRouter();
  const me = useResource(() => api.people.me(), []);
  const signedOut = me.status === "error" && me.error.code === "unauthenticated";
  const open = me.status === "ready" && !me.data.setupPending;

  useEffect(() => {
    if (signedOut) router.replace(routes.signIn);
    else if (open) router.replace(routes.home);
  }, [signedOut, open, router]);

  if (me.status === "loading" || signedOut || open) return <AuthCardSkeleton label="Opening your account" wide />;
  if (me.status === "error") {
    return (
      <AuthCard wide icon={<StatusTile icon={BellRing} />} title="Finish opening your account" foot={<TextLink href={routes.signIn}>Go to sign in</TextLink>}>
        <Alert
          tone="danger"
          urgent
          title="Could not load your account"
          actions={
            <Button size="sm" variant="secondary" icon={RotateCcw} onClick={me.reload}>
              Retry
            </Button>
          }
        >
          {me.error.message}
        </Alert>
      </AuthCard>
    );
  }

  const person = me.data;
  // Admins and Superadmins cannot use the app without two-step sign-in: that is the next stop for them.
  const next = person.level !== "member" && !person.twoFactorEnabled ? routes.setup2fa : routes.home;
  return (
    <AuthCard wide icon={<StatusTile icon={BellRing} />} title="One last step" subtitle={`Your account is almost open, ${person.name.split(" ")[0] ?? person.name}.`}>
      <NotificationsStep onDone={() => router.replace(next)} />
    </AuthCard>
  );
}