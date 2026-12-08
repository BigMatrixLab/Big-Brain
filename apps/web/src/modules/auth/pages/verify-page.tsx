"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Clock, KeyRound, Mail, RotateCcw, ShieldCheck, Smartphone, UserRound } from "lucide-react";
import type { ApiError } from "@big-brain/api-client";
import type { SecondStepMethod } from "@big-brain/types";
import { Alert, Button, Checkbox, CodeInput, SegmentedControl, type SegmentedOption } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { AuthCard, AuthCardSkeleton, BackLink, LinkButton, StatusTile } from "../components/auth-card";
import { OpsStage } from "../components/ops-stage";
import { RecoveryCodeBoxes } from "../components/recovery-code-boxes";
import { NEW_PASSWORD_ROUTE } from "../lib/auth-routes";
import { recoveryCodeError, triesLeft } from "../lib/forms";
import { safeNextPath, withNext } from "../lib/next-path";
import { clearPendingSignIn, readPendingSignIn, type PendingSignIn } from "../lib/pending-sign-in";
import { toApiError, useField } from "../lib/use-field";

interface EmailState {
  status: "sending" | "sent" | "failed";
  sentTo?: string;
  error?: ApiError;
}

/** Second step of sign-in: authenticator code, an email code, or a recovery code. */
export function VerifyPage() {
  const params = useSearchParams();
  const nextParam = params.get("next");
  const [pending, setPending] = useState<PendingSignIn | null | undefined>(undefined);
  const [ended, setEnded] = useState<ApiError | null>(null);

  useEffect(() => setPending(readPendingSignIn()), []);

  const paused = ended?.code === "rate_limited";
  return (
    <OpsStage>
      {pending === undefined ? (
        <AuthCardSkeleton label="Loading the second step" />
      ) : pending === null || ended ? (
        <AuthCard
          icon={<StatusTile icon={Clock} tone={paused ? "danger" : "attention"} />}
          title={paused ? "Too many wrong codes" : "Your sign-in has timed out"}
          subtitle={paused ? ended?.message : "Sign in again to get a new code."}
        >
          <LinkButton href={withNext(routes.signIn, nextParam)} variant="solid" size="lg" onClick={clearPendingSignIn}>
            Sign in again
          </LinkButton>
        </AuthCard>
      ) : (
        <SecondStep pending={pending} nextParam={nextParam} onEnded={setEnded} />
      )}
    </OpsStage>
  );
}

function SecondStep({
  pending,
  nextParam,
  onEnded,
}: {
  pending: PendingSignIn;
  nextParam: string | null;
  onEnded: (error: ApiError) => void;
}) {
  const router = useRouter();
  const hasApp = pending.methods.includes("app");
  const hasEmail = pending.methods.includes("email");
  const [method, setMethod] = useState<SecondStepMethod>(hasApp ? "app" : "email");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [codeError, setCodeError] = useState<string>();
  const [problem, setProblem] = useState<ApiError | null>(null);
  const [remember, setRemember] = useState(false);
  const [switched, setSwitched] = useState(false);
  const [email, setEmail] = useState<EmailState | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const lastCode = useRef("");
  const codeRef = useRef<HTMLInputElement>(null);
  const recovery = useField("", recoveryCodeError);

  // The email code boxes are disabled until the code is sent; then put focus in them.
  useEffect(() => {
    if (method === "email" && email?.status === "sent") codeRef.current?.focus();
  }, [method, email?.status]);

  // Count down to the next "Send a new code".
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const sendEmailCode = async () => {
    setEmail((current) => ({ status: "sending", sentTo: current?.sentTo }));
    try {
      const sent = await api.auth.sendEmailCode();
      setEmail({ status: "sent", sentTo: sent.sentTo });
      setResendIn(sent.resendInSeconds);
    } catch (error) {
      const e = toApiError(error);
      const wait = e.details.retryAfterSeconds;
      // "Wait 30 seconds": a code was just sent (a second send right after the first). Keep the boxes open for that code.
      if (e.code === "rate_limited" && typeof wait === "number") {
        setEmail((current) => ({ status: "sent", sentTo: current?.sentTo ?? pending.email }));
        setResendIn(wait);
      } else if (e.code === "unauthenticated" || e.code === "rate_limited") onEnded(e);
      else setEmail((current) => ({ status: "failed", sentTo: current?.sentTo, error: e }));
    }
  };

  // Only email: send the first code straight away, once (React runs mount effects twice in development).
  const autoSent = useRef(false);
  useEffect(() => {
    if (autoSent.current) return;
    autoSent.current = true;
    if (!hasApp && hasEmail) void sendEmailCode();
    // Runs once for this sign-in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchTo = (next: SecondStepMethod) => {
    setMethod(next);
    setSwitched(true);
    setCodeError(undefined);
    recovery.setError(undefined);
    setProblem(null);
    // Focus stays on the switcher, so arrow keys keep moving through the methods.
    if (next === "email" && (!email || email.status === "failed")) void sendEmailCode();
  };

  const verify = async (code: string) => {
    if (busy || done) return;
    lastCode.current = code;
    setBusy(true);
    setProblem(null);
    try {
      const result = await api.auth.verifyTwoFactor({ code, method, rememberDevice: remember });
      setDone(true);
      clearPendingSignIn();
      // A temporary password passed the second step: the person now chooses their own password.
      if (result && result.next === "change_password") router.replace(withNext(NEW_PASSWORD_ROUTE, nextParam));
      else router.replace(safeNextPath(nextParam));
    } catch (error) {
      const e = toApiError(error);
      if (e.code === "unauthenticated" || e.code === "rate_limited") {
        clearPendingSignIn();
        onEnded(e);
      } else if (e.code === "invalid_input") {
        const left = typeof e.details.attemptsLeft === "number" ? ` ${triesLeft(e.details.attemptsLeft)}.` : "";
        if (method === "recovery") {
          recovery.setError(`${e.message}${left}`);
          recovery.focus();
        } else {
          setCodeError(`${e.message}${left}`);
        }
      } else {
        setProblem(e);
      }
    } finally {
      setBusy(false);
    }
  };

  const submitRecovery = (event: FormEvent) => {
    event.preventDefault();
    if (!recovery.check()) {
      recovery.focus();
      return;
    }
    void verify(recovery.value.trim());
  };

  const chip = (icon: typeof Mail, text: string, extra?: string) => {
    const Icon = icon;
    return (
      <span className="bb-authchip">
        <Icon className="bb-ico" aria-hidden />
        <span>{text}</span>
        {extra ? <small>{extra}</small> : null}
      </span>
    );
  };

  const header =
    method === "recovery"
      ? { icon: KeyRound, title: "Use a recovery code", subtitle: chip(UserRound, pending.email) }
      : method === "app"
      ? { icon: ShieldCheck, title: "Check your authenticator", subtitle: chip(UserRound, pending.email) }
      : {
            icon: Mail,
            title: "Check your email",
            subtitle:
              email?.status === "sent"
                ? chip(Mail, email.sentTo ?? pending.email, "10 min")
                : email?.status === "failed"
                  ? "The code was not sent."
                  : "Sending a code...",
          };

  const methods: SegmentedOption<SecondStepMethod>[] = [
    ...(hasApp ? [{ value: "app" as const, label: "App", icon: Smartphone }] : []),
    ...(hasEmail ? [{ value: "email" as const, label: "Email", icon: Mail }] : []),
    // Recovery codes come with the app; email-only accounts have none.
    ...(hasApp ? [{ value: "recovery" as const, label: "Recovery", icon: KeyRound }] : []),
  ];

  const rememberBox = (
    <div className="flex justify-center">
      <Checkbox label="Remember this device for 30 days" checked={remember} onCheckedChange={setRemember} />
    </div>
  );
  return (
    <AuthCard
      icon={<StatusTile icon={header.icon} />}
      title={header.title}
      subtitle={header.subtitle}
      foot={
        <>
          <BackLink href={withNext(routes.signIn, nextParam)} onClick={clearPendingSignIn}>Use a different account</BackLink>
        </>
      }
    >
      {methods.length > 1 ? (
        <SegmentedControl
          label="Second step method"
          options={methods}
          value={method}
          onValueChange={switchTo}
          className="w-full"
          optionClassName="flex-1 justify-center"
        />
      ) : null}
      {problem ? (
        <Alert
          tone="danger"
          urgent
          title="Could not check the code"
          actions={
            <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => void verify(lastCode.current)}>
              Retry
            </Button>
          }
        >
          {problem.message}
        </Alert>
      ) : null}

      {method === "recovery" ? (
        <form noValidate onSubmit={submitRecovery} className="flex flex-col gap-3.5">
          <RecoveryCodeBoxes
            value={recovery.value}
            onValueChange={recovery.props.onValueChange}
            onComplete={(code) => void verify(code)}
            error={recovery.error}
            busy={busy || done}
            busyLabel={done ? "Code accepted. Opening Big-Matrix Ops..." : "Checking the code..."}
            autoFocus={!switched}
            inputRef={recovery.props.ref}
          />
          {rememberBox}
          <Button type="submit" variant="solid" size="lg" busy={busy || done} busyLabel={done ? "Code accepted. Opening Big-Matrix Ops..." : "Checking the code..."}>
            Verify recovery code
          </Button>
        </form>
      ) : method === "email" && email?.status === "failed" ? (
        <Alert
          tone="danger"
          urgent
          title="Could not send the code"
          actions={
            <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => void sendEmailCode()}>
              Retry
            </Button>
          }
        >
          {email.error?.message}
        </Alert>
      ) : (
        <>
          <CodeInput
            key={method}
            ref={codeRef}
            label="6-digit code"
            autoFocus={!switched}
            disabled={method === "email" && email?.status !== "sent"}
            busy={busy || done}
            busyLabel={done ? "Code accepted. Opening Big-Matrix Ops..." : "Checking the code..."}
            error={codeError}
            onComplete={(code) => void verify(code)}
            className="items-center"
          />
          {method === "email" ? (
            <div className="flex justify-center">
              <Button
                variant="ghost"
                size="sm"
                icon={RotateCcw}
                disabled={resendIn > 0 || email?.status === "sending"}
                onClick={() => void sendEmailCode()}
              >
                {email?.status === "sending" ? "Sending..." : resendIn > 0 ? `Send a new code in ${resendIn} s` : "Send a new code"}
              </Button>
            </div>
          ) : null}
          {rememberBox}
        </>
      )}
    </AuthCard>
  );
}
