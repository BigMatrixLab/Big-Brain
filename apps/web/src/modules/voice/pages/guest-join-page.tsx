"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CircleAlert, Clock, PhoneOff, KeyRound, Video } from "lucide-react";
import { formatDateTime } from "@big-brain/shared";
import { ApiError, setGuestToken } from "@big-brain/api-client";
import type { GuestJoinResult, GuestMeetingInfo } from "@big-brain/types";
import { Button, EmptyState, LoadingRegion, Skeleton, TextField, ToastProvider } from "@big-brain/ui";
import { MockPanel } from "@/dev/mock-panel";
import { api } from "@/shared/api/client";
import { ViewerProvider } from "@/shared/session/viewer";
import { routes } from "@/shared/nav/routes";
import { GuestDeviceCheck } from "../components/guest-device-check";
import { Turnstile } from "../components/turnstile";
import { VoiceOverlays } from "../components/voice-overlays";
import { VoiceProvider } from "../components/voice-provider";
import { VoiceRoomView } from "../components/voice-room-view";
import { GUEST_POLL_MS, clearSession, guestPerson, loadSession, nameProblem, passwordProblem, saveSession, stageOf } from "../lib/guest-join";

/*
 * The page behind a guest meeting's link (decision 0021). No sign-in: a guest enters a name (and the password when
 * the meeting has one), waits to be let in when the host wants that, then joins the room. The guest token the server
 * gives is kept for this tab, so a reload goes straight back in.
 */

type Phase =
  | { name: "form" }
  | { name: "waiting"; result: GuestJoinResult }
  | { name: "denied" }
  | { name: "in"; result: GuestJoinResult };

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-bg text-text">
      <main className="mx-auto flex w-full max-w-[520px] flex-col gap-6 px-4 pt-10 pb-24 sm:pt-16">{children}</main>
      <MockPanel />
    </div>
  );
}

function Centered({ icon, title, children }: { icon: typeof CircleAlert; title: string; children: React.ReactNode }) {
  return (
    <EmptyState icon={icon} title={title} headingLevel={1} panel>
      {children}
    </EmptyState>
  );
}

export default function GuestJoinPage() {
  const code = (useSearchParams().get("c") ?? "").trim();
  const [info, setInfo] = useState<{ status: "loading" } | { status: "error"; error: ApiError } | { status: "ready"; data: GuestMeetingInfo }>({ status: "loading" });
  const [phase, setPhase] = useState<Phase>({ name: "form" });

  useEffect(() => {
    document.title = "Join a meeting · Big-Matrix Ops";
  }, []);

  const loadInfo = useCallback(() => {
    if (!code) return;
    setInfo({ status: "loading" });
    api.guestMeetings.info(code).then(
      (data) => setInfo({ status: "ready", data }),
      (e: unknown) => setInfo({ status: "error", error: e instanceof ApiError ? e : new ApiError("server_error", "Could not load this meeting.", 0) }),
    );
  }, [code]);
  useEffect(loadInfo, [loadInfo]);

  // A reload: ask again with the token this tab kept. The host's answer decides where the guest lands.
  const resumed = useRef(false);
  useEffect(() => {
    if (!code || resumed.current || info.status !== "ready" || stageOf(info.data) !== "form") return;
    resumed.current = true;
    const saved = loadSession(window.sessionStorage, code);
    if (!saved) return;
    api.guestMeetings.join({ code, name: saved.name, guestToken: saved.token }).then(
      (result) => settle(result),
      () => clearSession(window.sessionStorage, code),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- settle only reads code
  }, [code, info]);

  function settle(result: GuestJoinResult): void {
    saveSession(window.sessionStorage, code, result);
    setGuestToken(result.guestToken);
    setPhase(result.status === "admitted" ? { name: "in", result } : result.status === "waiting" ? { name: "waiting", result } : { name: "denied" });
  }

  if (!code) {
    return (
      <Frame>
        <Centered icon={CircleAlert} title="This meeting link is incomplete">
          Open the full link the host sent you. It looks like a long address ending in a code.
        </Centered>
      </Frame>
    );
  }

  if (phase.name === "in") {
    return (
      <ToastProvider>
        <ViewerProvider viewer={guestPerson(phase.result)} reload={() => undefined}>
          <VoiceProvider guest>
            <div className="flex h-dvh min-h-0 bg-bg text-text">
              <VoiceRoomView roomId={phase.result.roomId} autoJoin />
            </div>
            <VoiceOverlays />
          </VoiceProvider>
        </ViewerProvider>
      </ToastProvider>
    );
  }

  if (info.status === "loading") {
    return (
      <Frame>
        <LoadingRegion label="Loading the meeting" className="bb-panel bb-cut flex flex-col gap-4 p-6">
          <Skeleton width="50%" />
          <Skeleton width="80%" />
        </LoadingRegion>
      </Frame>
    );
  }
  if (info.status === "error") {
    const missing = info.error.status === 404 || info.error.status === 400;
    return (
      <Frame>
        <Centered icon={missing ? CircleAlert : CircleAlert} title={missing ? "This meeting link is not valid" : "Could not open this meeting"}>
          {missing ? "Check the link with the host. It may have been copied without its last characters." : info.error.message}
          {missing ? null : (
            <div className="mt-3">
              <Button onClick={loadInfo}>Retry</Button>
            </div>
          )}
        </Centered>
      </Frame>
    );
  }

  const meeting = info.data;
  const stage = stageOf(meeting);
  if (stage === "ended") {
    return (
      <Frame>
        <Centered icon={PhoneOff} title="This meeting has ended">
          The host closed it. Ask them for a new link if you still need to meet.
        </Centered>
      </Frame>
    );
  }
  if (stage === "early") {
    return (
      <Frame>
        <Centered icon={Clock} title={meeting.title}>
          The host has not opened this meeting yet.{meeting.startsAt ? ` It starts ${formatDateTime(meeting.startsAt)}. Come back a few minutes before.` : ""}
        </Centered>
      </Frame>
    );
  }
  if (phase.name === "denied") {
    return (
      <Frame>
        <Centered icon={PhoneOff} title="The host did not let you in">
          If this is a mistake, ask the host to send you the link again.
        </Centered>
      </Frame>
    );
  }
  if (phase.name === "waiting") {
    return (
      <Frame>
        <Waiting code={code} result={phase.result} title={meeting.title} onChange={settle} />
      </Frame>
    );
  }
  return (
    <Frame>
      <JoinForm code={code} meeting={meeting} onResult={settle} />
    </Frame>
  );
}

/** A signed-in staff member who opened a guest link joins as themselves, not as a guest. */
function StaffNote({ roomId }: { roomId: string }) {
  const router = useRouter();
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.people.me().then(
      (me) => live && setName(me.name),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  if (!name) return null;
  return (
    <div className="bb-panel bb-cut flex flex-wrap items-center justify-between gap-3 p-4">
      <p className="m-0 type-ui">You are signed in as {name}.</p>
      <Button variant="solid" icon={Video} onClick={() => router.push(routes.voice(roomId))}>
        Join as staff
      </Button>
    </div>
  );
}

function JoinForm({ code, meeting, onResult }: { code: string; meeting: GuestMeetingInfo; onResult: (result: GuestJoinResult) => void }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [nameError, setNameError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const n = nameProblem(name);
    const p = passwordProblem(password, meeting.needsPassword);
    setNameError(n);
    setPasswordError(p);
    if (n || p) {
      document.getElementById(n ? "guest-name" : "guest-password")?.focus();
      return;
    }
    if (meeting.turnstileSiteKey && !token) {
      setProblem("Complete the human check above, then join.");
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      onResult(await api.guestMeetings.join({ code, name: name.trim(), ...(meeting.needsPassword ? { password } : {}), ...(token ? { turnstileToken: token } : {}) }));
    } catch (e) {
      const message = e instanceof ApiError ? e.message : "Could not join. Check your connection and try again.";
      if (e instanceof ApiError && e.status === 403) setPasswordError(message);
      else setProblem(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <header className="flex flex-col gap-2">
        <span className="bb-label inline-flex items-center gap-1.5">
          <Video className="bb-ico" aria-hidden />
          Big-Matrix meeting
        </span>
        <h1 className="bb-title m-0">{meeting.title}</h1>
        <p className="bb-muted m-0">
          {meeting.hostName} invited you.{meeting.endsAt ? ` It ends ${formatDateTime(meeting.endsAt)}.` : ""}
        </p>
      </header>
      <StaffNote roomId={meeting.id} />
      <form onSubmit={submit} noValidate className="bb-panel bb-cut flex flex-col gap-4 p-5 sm:p-6">
        <TextField
          id="guest-name"
          label="Your name"
          value={name}
          onValueChange={(v) => {
            setName(v);
            if (nameError) setNameError(nameProblem(v));
          }}
          validate={nameProblem}
          error={nameError}
          maxLength={60}
          autoComplete="name"
        />
        {meeting.needsPassword ? (
          <TextField
            id="guest-password"
            label="Meeting password"
            type="password"
            icon={KeyRound}
            value={password}
            onValueChange={(v) => {
              setPassword(v);
              if (passwordError) setPasswordError(passwordProblem(v, true));
            }}
            validate={(v) => passwordProblem(v, true)}
            error={passwordError}
            autoComplete="off"
          />
        ) : null}
        {meeting.accessMode === "approval" ? (
          <p className="bb-muted m-0 type-meta">The host will let you in after you ask to join.</p>
        ) : null}
        {meeting.turnstileSiteKey ? <Turnstile siteKey={meeting.turnstileSiteKey} onToken={setToken} /> : null}
        <GuestDeviceCheck />
        {problem ? (
          <p role="alert" className="m-0 type-ui text-danger">
            {problem}
          </p>
        ) : null}
        <Button type="submit" variant="solid" icon={Video} busy={busy} busyLabel="Joining...">
          {meeting.accessMode === "approval" ? "Ask to join" : "Join meeting"}
        </Button>
      </form>
    </>
  );
}

function Waiting({ code, result, title, onChange }: { code: string; result: GuestJoinResult; title: string; onChange: (result: GuestJoinResult) => void }) {
  useEffect(() => {
    let live = true;
    const t = setInterval(() => {
      api.guestMeetings.join({ code, name: result.name, guestToken: result.guestToken }).then(
        (next) => {
          if (live && next.status !== "waiting") onChange(next);
        },
        () => undefined,
      );
    }, GUEST_POLL_MS);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [code, result.name, result.guestToken, onChange]);
  return (
    <Centered icon={Clock} title="Waiting for the host to let you in">
      <span role="status">{title}. You can keep this page open. It joins by itself once the host admits you.</span>
    </Centered>
  );
}
