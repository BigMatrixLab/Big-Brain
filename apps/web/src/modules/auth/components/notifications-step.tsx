"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, BellOff, BellRing, CircleCheck, Smartphone } from "lucide-react";
import { Alert, Button, Note } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { pushSupport, subscribeToPush, type PushSupport } from "@/shared/pwa/push";
import { toApiError } from "../lib/use-field";

type State = PushSupport | "checking" | "on";

/**
 * The step a new account must finish: turn notifications on for this device. Meetings starting, approvals, mentions and
 * deadlines reach people only this way, so opening the account waits for it. Where a device or browser cannot do push at
 * all (nothing to turn on), the person can finish without it. On an iPhone it works only from the Home Screen, so the
 * step points to the install guide and the person finishes after opening the app from there.
 */
export function NotificationsStep({ onDone, headingLevel = 2 }: { onDone: () => void; headingLevel?: 2 | 3 }) {
  const Heading = `h${headingLevel}` as const;
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);

  // Only the browser knows; the static page renders "checking" first.
  useEffect(() => {
    const support = pushSupport();
    setState(support);
    setBlocked(support === "supported" && Notification.permission === "denied");
  }, []);

  const finish = async (notifications: "on" | "unsupported") => {
    await api.people.completeSetup({ notifications });
  };

  const enable = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const subscription = await subscribeToPush();
      if (!subscription) {
        const denied = typeof Notification !== "undefined" && Notification.permission === "denied";
        setBlocked(denied);
        setProblem(
          denied
            ? "Notifications are blocked for Big-Matrix Ops in this browser. Allow them in the site settings (the lock icon beside the address), then try again."
            : "This browser did not turn notifications on. Try again, or use another browser.",
        );
        return;
      }
      await api.people.registerPushSubscription(subscription);
      await finish("on");
      setState("on");
    } catch (error) {
      setProblem(toApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  const continueWithout = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await finish("unsupported");
      onDone();
    } catch (error) {
      setProblem(toApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-4" aria-labelledby="notif-step-title">
      <Heading id="notif-step-title" className="type-panel-title m-0 flex items-center gap-2 text-text">
        {state === "on" ? <CircleCheck className="bb-ico text-success" aria-hidden /> : <BellRing className="bb-ico" aria-hidden />}
        {state === "on" ? "Notifications are on" : "Turn on notifications to finish"}
      </Heading>

      {state === "on" ? (
        <>
          <p className="type-body m-0 text-text-muted">This device will tell you about meetings, approvals, mentions and deadlines, even when Big-Matrix Ops is closed.</p>
          <div>
            <Button variant="solid" onClick={onDone}>
              Continue
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="type-body m-0 text-text-muted">
            Meetings starting, approvals waiting for you, mentions and deadlines reach you as notifications. You need to turn them on for this device
            before your account is open.
          </p>

          {state === "needs-install" ? (
            <>
              <Alert tone="attention" icon={Smartphone} title="On iPhone, add Big-Matrix Ops to your Home Screen first">
                Notifications work only when you open Big-Matrix Ops from the Home Screen icon. Add it, open it from there and sign in. You will land
                back here to finish.
              </Alert>
              <div>
                <Link href={routes.installGuide} target="_blank" rel="noreferrer" className="bb-btn bb-btn--solid">
                  <Smartphone className="bb-ico" aria-hidden />
                  How to add it
                </Link>
              </div>
            </>
          ) : state === "unsupported" ? (
            <>
              <Alert tone="attention" icon={BellOff} title="This browser cannot show notifications">
                Chrome, Edge and Firefox on a computer or an Android phone can. You can finish now and turn them on later from one of those, in Settings
                under Notifications.
              </Alert>
              <div>
                <Button variant="solid" onClick={() => void continueWithout()} busy={busy} busyLabel="Finishing...">
                  Continue without notifications
                </Button>
              </div>
            </>
          ) : (
            <>
              {blocked ? (
                <Alert tone="attention" icon={BellOff} title="Notifications are blocked in this browser">
                  Allow notifications for Big-Matrix Ops in the browser&apos;s site settings (the lock icon beside the address), then press the button
                  again.
                </Alert>
              ) : (
                <Note>Your browser will ask for permission. Choose Allow.</Note>
              )}
              <div>
                <Button variant="solid" icon={Bell} onClick={() => void enable()} busy={busy || state === "checking"} busyLabel={state === "checking" ? "Checking..." : "Asking the browser..."}>
                  Turn on notifications
                </Button>
              </div>
            </>
          )}

          {problem ? (
            <Alert tone="danger" urgent title="Notifications are not on yet">
              {problem}
            </Alert>
          ) : null}
        </>
      )}
    </section>
  );
}
