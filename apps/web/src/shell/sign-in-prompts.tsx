"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BookOpen, Shield, ShieldCheck } from "lucide-react";
import type { LogBookWeek } from "@big-brain/types";
import { formatShortDhakaDate, logWeekNumber } from "@big-brain/shared";
import { Button, Modal, Note, StatusTag } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { chooseDevicePrompt, isInstalledApp, isMobileDevice } from "@/shared/pwa/device";
import { pushSupport } from "@/shared/pwa/push";
import { InstallPromptModal, NotificationsPromptModal } from "./device-prompts";
import { SHELL_KEYS } from "./storage";

/**
 * Call after a fresh email-and-password sign-in (not when a session is
 * restored). The shell then shows the 2FA reminder and missing Log Book weeks once.
 */
export function markFreshSignIn(): void {
  try {
    window.sessionStorage.setItem(SHELL_KEYS.freshSignIn, "1");
  } catch {
    // Blocked storage: the prompts are skipped this time.
  }
}

// Read once per page load, so React's double effects in development and later
// navigations inside the shell do not show the prompts again.
let freshThisLoad: boolean | null = null;

function wasFreshSignIn(): boolean {
  if (freshThisLoad === null) {
    try {
      freshThisLoad = window.sessionStorage.getItem(SHELL_KEYS.freshSignIn) === "1";
      window.sessionStorage.removeItem(SHELL_KEYS.freshSignIn);
    } catch {
      freshThisLoad = false;
    }
  }
  return freshThisLoad;
}

type Prompt = "two-factor" | "log-book" | "install" | "notifications";

// The device reminders come last, so they never cover the 2FA and Log Book ones.
const ORDER: Prompt[] = ["two-factor", "log-book", "install", "notifications"];
const sortPrompts = (prompts: Prompt[]) => [...prompts].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));

// Decided once per page load, so moving around inside the shell does not bring the reminder back.
let devicePromptChecked = false;

/** "Week 44 · Sun 25 Oct to Thu 29 Oct". */
export function describeLogWeek(week: LogBookWeek): string {
  return `Week ${logWeekNumber(week.weekId)} · ${formatShortDhakaDate(week.start)} to ${formatShortDhakaDate(week.end)}`;
}

/**
 * The modals that follow a sign-in (feature plan, Accounts & Security and Log Book):
 * - Admins and Superadmins without 2FA: a blocking dialog on every page except 2FA setup.
 * - Others without 2FA: a dismissible reminder after a fresh sign-in.
 * - Missing Log Book weeks: a dismissible list after a fresh sign-in. Never for exempt people.
 * - Every time the app is opened (not only after a sign-in): on a phone that has not installed it, "Add to Home
 *   Screen"; once installed, and on computers, "Turn on notifications" until they are on.
 */
export function SignInPrompts() {
  const { viewer, can } = useViewer();
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const [queue, setQueue] = useState<Prompt[]>([]);
  const [weeks, setWeeks] = useState<LogBookWeek[]>([]);
  const isAdmin = can("admin");
  const mustSetUp2fa = isAdmin && !viewer.twoFactorEnabled;
  const onSetupPage = pathname.startsWith(routes.setup2fa);

  useEffect(() => {
    if (!wasFreshSignIn()) return;
    let cancelled = false;
    setQueue(!viewer.twoFactorEnabled && !isAdmin ? ["two-factor"] : []);
    setWeeks([]);
    if (!viewer.logBookExempt) {
      api.logBook
        .missingWeeks()
        .then((missing) => {
          if (cancelled || missing.length === 0) return;
          setWeeks(missing);
          setQueue((current) => sortPrompts([...current.filter((p) => p !== "log-book"), "log-book"]));
        })
        // The modal is a reminder; if it cannot load, the Log Book page still shows the weeks.
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [viewer.id, viewer.twoFactorEnabled, viewer.logBookExempt, isAdmin]);

  useEffect(() => {
    if (devicePromptChecked || mustSetUp2fa) return;
    devicePromptChecked = true;
    const prompt = chooseDevicePrompt({
      mobile: isMobileDevice(),
      installed: isInstalledApp(),
      permission: typeof Notification === "undefined" ? null : Notification.permission,
      push: pushSupport(),
    });
    if (prompt) setQueue((current) => sortPrompts([...current, prompt]));
  }, [mustSetUp2fa]);

  const dismiss = () => setQueue((current) => current.slice(1));
  const go = (href: string) => {
    setQueue([]);
    router.push(href);
  };

  if (mustSetUp2fa) {
    return onSetupPage ? null : <Required2fa onSetUp={() => go(routes.setup2fa)} />;
  }

  const current = queue[0];
  return (
    <>
      <InstallPromptModal open={current === "install"} onClose={dismiss} />
      <NotificationsPromptModal open={current === "notifications"} onClose={dismiss} />
      <Modal
        open={current === "two-factor"}
        onClose={dismiss}
        title="Turn on two-factor authentication"
        icon={Shield}
        closeLabel="Remind me next time"
        footer={
          <>
            <Button variant="secondary" onClick={dismiss}>
              Not now
            </Button>
            <Button variant="solid" icon={ShieldCheck} onClick={() => go(routes.setup2fa)}>
              Set up 2FA
            </Button>
          </>
        }
      >
        <p className="m-0">
          With two-factor authentication (2FA), signing in also needs a code from an authenticator app or your email, so a stolen
          password is not enough. It takes about two minutes.
        </p>
        <Note className="mt-2">We will remind you each time you sign in until it is on.</Note>
      </Modal>

      <Modal
        open={current === "log-book" && weeks.length > 0}
        onClose={dismiss}
        title={weeks.length === 1 ? "One Log Book week is missing" : `${weeks.length} Log Book weeks are missing`}
        icon={BookOpen}
        iconTone="danger"
        className="bb-modal--attention"
        closeLabel="Remind me next time"
        footer={
          <>
            <Button variant="secondary" onClick={dismiss}>
              Remind me later
            </Button>
            {weeks[0] ? (
              <Button variant="solid" onClick={() => go(`${routes.logBook}?week=${encodeURIComponent(weeks[0]!.weekId)}`)}>
                Fill in week {logWeekNumber(weeks[0].weekId)}
              </Button>
            ) : null}
          </>
        }
      >
        <p className="m-0">
          Logs are due by the end of Thursday, Dhaka time. You can still fill these in; they will be marked Late.
        </p>
        <ul className="m-0 mt-3 flex list-none flex-col gap-2 p-0">
          {weeks.map((week) => (
            <li key={week.weekId} className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-surface-raised px-3 py-2">
              <span className="type-ui text-text">{describeLogWeek(week)}</span>
              <StatusTag status="missing" />
            </li>
          ))}
        </ul>
      </Modal>
    </>
  );
}

/** Admins and Superadmins must set up 2FA before using Big-Matrix Ops. Only one way out. */
function Required2fa({ onSetUp }: { onSetUp: () => void }) {
  return (
    <Modal
      open
      role="alertdialog"
      onClose={() => undefined}
      title="Set up 2FA to continue"
      icon={Shield}
      iconTone="attention"
      // Not a danger: keep the title in the normal text colour.
      className="[&_.bb-section]:text-text"
      footer={
        <Button variant="solid" icon={ShieldCheck} onClick={onSetUp} data-autofocus>
          Set up 2FA
        </Button>
      }
    >
      <p className="m-0">
        Admins and Superadmins must use two-factor authentication. Set it up now to keep using Big-Matrix Ops. It takes about two
        minutes.
      </p>
    </Modal>
  );
}
