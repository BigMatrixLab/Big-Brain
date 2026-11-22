"use client";

import { useEffect, useState } from "react";
import { Bell, CircleCheck, CloudCheck, RotateCcw, Settings, WifiOff } from "lucide-react";
import { Button } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { AuthCard, StatusTile } from "../components/auth-card";

const STILL_WORKS = [
  { icon: CloudCheck, text: "Everything you saved before the connection dropped is safe on the server." },
  { icon: Bell, text: "Notifications you missed arrive as soon as you are back online." },
  { icon: Settings, text: "Big-Matrix Ops stays installed on this device, with your theme and settings." },
];

/** Shown by the service worker when a page cannot load without a connection. */
export function OfflinePage() {
  const [online, setOnline] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const retry = () => {
    setRetrying(true);
    // The service worker serves this page in place of the one that failed, so reloading tries that page again.
    if (window.location.pathname.startsWith(routes.offline)) window.location.assign(routes.home);
    else window.location.reload();
  };

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  return (
    <AuthCard
      icon={<StatusTile icon={online ? CircleCheck : WifiOff} tone={online ? "success" : "attention"} />}
      title={online ? "You are back online" : "You are offline"}
      subtitle={
        online
          ? "The connection is back. Try again to load the page."
          : "Big-Matrix Ops needs a connection to load this page. Check your Wi-Fi or mobile data."
      }
    >
      <div className="flex flex-col gap-2">
        <h2 className="bb-label m-0 fui:uppercase">What still works</h2>
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {STILL_WORKS.map(({ icon: Icon, text }) => (
            <li key={text} className="type-body flex gap-2.5 text-text">
              <Icon className="bb-ico mt-0.5 shrink-0 text-text-muted" aria-hidden />
              {text}
            </li>
          ))}
        </ul>
      </div>
      <p role="status" className="type-meta m-0 flex items-center gap-1.5 text-text-muted">
        <span aria-hidden className={online ? "size-2 rounded-pill bg-success" : "size-2 rounded-pill bg-attention"} />
        {online ? "Connection: online" : "Connection: offline"}
      </p>
      {/* A plain GET form, so Try again still reloads if the page's scripts could not load offline. */}
      <form
        method="get"
        className="flex flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          retry();
        }}
      >
        <Button type="submit" variant="solid" size="lg" icon={RotateCcw} busy={retrying} busyLabel="Trying again...">
          Try again
        </Button>
      </form>
    </AuthCard>
  );
}
