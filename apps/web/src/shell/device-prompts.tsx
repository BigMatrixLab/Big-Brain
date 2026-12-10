"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Bell, BellOff, Download, Share, Smartphone } from "lucide-react";
import { Alert, Button, Modal, Note, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { isIosDevice } from "@/shared/pwa/device";
import { clearInstallPrompt, getInstallPrompt, subscribeInstallPrompt } from "@/shared/pwa/install-prompt";
import { subscribeToPush } from "@/shared/pwa/push";

/**
 * Shown on every entry (page load) until it is done: first "Add to Home Screen" on a phone that has not installed the
 * app, then "Turn on notifications" wherever push is possible but off. See device.ts for the rule.
 */
export function InstallPromptModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const installPrompt = useSyncExternalStore(subscribeInstallPrompt, getInstallPrompt, () => null);
  const [outcome, setOutcome] = useState<"accepted" | "dismissed" | null>(null);
  const ios = open && isIosDevice();

  const install = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    setOutcome(choice.outcome);
    clearInstallPrompt();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Big-Matrix Ops to your Home Screen"
      icon={Smartphone}
      closeLabel="Remind me next time"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Not now
          </Button>
          {installPrompt && outcome !== "accepted" ? (
            <Button variant="solid" icon={Download} onClick={() => void install()}>
              Install app
            </Button>
          ) : null}
        </>
      }
    >
      <p className="m-0">
        Open Big-Matrix Ops like an app, from its own icon, and get notifications for meetings, approvals and mentions.
      </p>
      {outcome === "accepted" ? (
        <Alert tone="success" title="Big-Matrix Ops is installing" className="mt-3">
          Open it from your Home Screen. We will ask about notifications there.
        </Alert>
      ) : installPrompt ? null : ios ? (
        <ol className="m-0 mt-3 flex list-decimal flex-col gap-2 pl-5">
          <li>
            Tap the <strong>Share</strong> button <Share className="bb-ico inline-block align-text-bottom" aria-hidden /> at the bottom of Safari (top right on iPad).
          </li>
          <li>
            Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
          </li>
          <li>Open Big-Matrix Ops from the new icon and sign in.</li>
        </ol>
      ) : (
        <ol className="m-0 mt-3 flex list-decimal flex-col gap-2 pl-5">
          <li>Tap the browser menu (three dots).</li>
          <li>
            Choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.
          </li>
          <li>Open Big-Matrix Ops from the new icon and sign in.</li>
        </ol>
      )}
      <Note className="mt-3">We will remind you each time you open Big-Matrix Ops in the browser until it is added.</Note>
    </Modal>
  );
}

export function NotificationsPromptModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (open) setBlocked(typeof Notification !== "undefined" && Notification.permission === "denied");
  }, [open]);

  const enable = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const subscription = await subscribeToPush();
      if (!subscription) {
        const denied = typeof Notification !== "undefined" && Notification.permission === "denied";
        setBlocked(denied);
        setProblem(denied ? null : "This browser did not turn notifications on. Try again.");
        return;
      }
      await api.people.registerPushSubscription(subscription);
      toast({ title: "Notifications are on for this device" });
      onClose();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not turn on notifications. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Turn on notifications"
      icon={Bell}
      closeLabel="Remind me next time"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Not now
          </Button>
          {blocked ? null : (
            <Button variant="solid" icon={Bell} onClick={() => void enable()} busy={busy} busyLabel="Asking the browser...">
              Turn on notifications
            </Button>
          )}
        </>
      }
    >
      <p className="m-0">
        Meetings starting, approvals waiting for you, mentions and deadlines reach you as notifications, even when Big-Matrix Ops is closed.
      </p>
      {blocked ? (
        <Alert tone="attention" icon={BellOff} title="Notifications are blocked in this browser" className="mt-3">
          Allow notifications for Big-Matrix Ops in the browser&apos;s site settings (the lock icon beside the address), then reload the page.
        </Alert>
      ) : (
        <Note className="mt-3">Your browser will ask for permission. Choose Allow. We will remind you each time you open Big-Matrix Ops until they are on.</Note>
      )}
      {problem ? (
        <Alert tone="danger" urgent title="Notifications are not on yet" className="mt-3">
          {problem}
        </Alert>
      ) : null}
    </Modal>
  );
}
