"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Clock, KeyRound, Mail, RotateCcw, ShieldCheck } from "lucide-react";
import type { ApiError } from "@big-brain/api-client";
import type { SecondStepMethod } from "@big-brain/types";
import { Alert, Button, Checkbox, CodeInput, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { AuthCard, AuthCardSkeleton, LinkButton, StatusTile, TextButton, TextLink } from "../components/auth-card";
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

/** Second step of sign-in: authenticator code first, then email code, then a recovery code. */
export function VerifyPage() {
  const params = useSearchParams();
  const nextParam = params.get("next");
  const [pending, setPending] = useState<PendingSignIn | null | undefined>(undefined);
  const [ended, setEnded] = useState<ApiError | null>(null);

  useEffect(() => setPending(readPendingSignIn()), []);

  if (pending === undefined) return <AuthCardSkeleton label="Loading the second step" />;

  const signInAgain = withNext(routes.signIn, nextParam);
  if (pending === null || ended) {
    const paused = ended?.code === "rate_limited";
    return (
      <AuthCard
        icon={<StatusTile icon={Clock} tone={paused ? "danger" : "attention"} />}
        title={paused ? "Too many wrong codes" : "Your sign-in has timed out"}
        subtitle={paused ? ended?.message : "For your safety, the second step only waits a few minutes. Sign in again to get a new code."}
      >
        <LinkButton href={signInAgain} variant="solid" size="lg" onClick={clearPendingSignIn}>
          Sign in again
        </LinkButton>
      </AuthCard>
    );
  }

  return <SecondStep pending={pending} nextParam={nextParam} onEnded={setEnded} />;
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
  const [email, setEmail] = useState<EmailState | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const recovery = useField("", recoveryCodeError);
  const lastCode = useRef("");
  const codeRef = useRef<HTMLInputElement>(null);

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
      if (e.code === "unauthenticated" || e.code === "rate_limited") onEnded(e);
      else setEmail((current) => ({ status: "failed", sentTo: current?.sentTo, error: e }));
    }
  };

  // Only email: send the first code straight away.
  useEffect(() => {
    if (!hasApp && hasEmail) void sendEmailCode();
    // Runs once for this sign-in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchTo = (next: SecondStepMethod) => {
    setMethod(next);
    setCodeError(undefined);
    setProblem(null);
    recovery.setError(undefined);
    // The new view's field takes focus (autoFocus), so keyboard users carry on typing.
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

  const header =
    method === "app"
      ? { icon: ShieldCheck, title: "Check your authenticator", subtitle: `Enter the 6-digit code for ${pending.email}` }
      : method === "email"
        ? {
            icon: Mail,
            title: "Check your email",
            subtitle:
              email?.status === "sent"
                ? `We sent a 6-digit code to ${email.sentTo}. It works for 10 minutes.`
                : email?.status === "failed"
                  ? "We could not send the code."
                  : "Sending a code to your email...",
          }
        : { icon: KeyRound, title: "Use a recovery code", subtitle: "Enter one of the codes you saved when you set up two-step sign-in." };

  const fallback = (
    <div className="bb-otherway flex flex-wrap justify-between gap-x-4 gap-y-2">
      {method !== "app" && hasApp ? <TextButton onClick={() => switchTo("app")}>Use your authenticator app</TextButton> : null}
      {method !== "email" && hasEmail ? <TextButton onClick={() => switchTo("email")}>Use an email code instead</TextButton> : null}
      {method !== "recovery" ? <TextButton onClick={() => switchTo("recovery")}>Use a recovery code</TextButton> : null}
    </div>
  );

  const rememberBox = (
    <Checkbox
      label="Remember this device for 30 days"
      checked={remember}
      onCheckedChange={setRemember}
      hint="Only on a device that is yours. You can sign it out from Settings."
    />
  );

  return (
      <AuthCard
        key={method}
        icon={<StatusTile icon={header.icon} />}
        title={header.title}
        subtitle={header.subtitle}
        foot={
          <>
            <ArrowLeft className="bb-ico" aria-hidden />
            <TextLink href={withNext(routes.signIn, nextParam)} className="type-meta" onClick={clearPendingSignIn}>
              Use a different account
            </TextLink>
          </>
        }
      >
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
            <TextField
              {...recovery.props}
              label="Recovery code"
              name="recovery-code"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="ABCD-EFGH"
              inputClassName="bb-mono"
              hint="Each code works once."
              autoFocus
            />
            {rememberBox}
            <Button type="submit" variant="solid" size="lg" busy={busy || done} busyLabel={done ? "Opening Big Brain..." : "Checking the code..."}>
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
              ref={codeRef}
              label={method === "app" ? "6-digit code from your authenticator app" : "6-digit code from the email"}
              autoFocus
              disabled={method === "email" && email?.status !== "sent"}
              busy={busy || done}
              busyLabel={done ? "Code accepted. Opening Big Brain..." : "Checking the code..."}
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
        {fallback}
      </AuthCard>
  );
}
