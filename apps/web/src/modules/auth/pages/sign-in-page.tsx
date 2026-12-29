"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, Lock, Mail, RotateCcw } from "lucide-react";
import type { ApiError } from "@big-brain/api-client";
import type { SignInResult } from "@big-brain/types";
import { Alert, Button, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { AuthCard, TextLink } from "../components/auth-card";
import { OpsStage } from "../components/ops-stage";
import { NEW_PASSWORD_ROUTE } from "../lib/auth-routes";
import { emailError, requiredError, triesLeft } from "../lib/forms";
import { safeNextPath, withNext } from "../lib/next-path";
import { clearPendingSignIn, savePendingSignIn } from "../lib/pending-sign-in";
import { usePasskeySignIn } from "../lib/use-passkey-sign-in";
import { checkAll, toApiError, useField } from "../lib/use-field";

type Status = "idle" | "busy" | "opening";

/** Sign in with email and password. Accounts are invite-only, so there is no sign-up. */
export function SignInPage() {
  const router = useRouter();
  const params = useSearchParams();
  const nextParam = params.get("next");
  const email = useField("", emailError);
  const password = useField("", requiredError("Enter your password."));
  const [status, setStatus] = useState<Status>("idle");
  const [problem, setProblem] = useState<ApiError | null>(null);
  const session = useResource(() => api.auth.session(), []);
  // Already signed in (a bookmark, the back button, a second tab): go straight to where they were headed, or Home.
  // Only while idle: a sign-in in progress sends its own redirect. To switch accounts, sign out first.
  const alreadySignedIn = session.status === "ready" && session.data.signedIn && status === "idle";
  useEffect(() => {
    if (alreadySignedIn) router.replace(safeNextPath(nextParam));
  }, [alreadySignedIn, router, nextParam]);

  const open = (result: SignInResult) => {
    clearPendingSignIn();
    if (result.next === "change_password") router.push(withNext(NEW_PASSWORD_ROUTE, nextParam));
    else router.replace(safeNextPath(nextParam));
    setStatus("opening");
  };
  const passkey = usePasskeySignIn(session.status !== "loading" && !alreadySignedIn && status === "idle", open);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (status !== "idle" || passkey.busy) return;
    passkey.clear();
    if (!checkAll([email, password])) return;
    setStatus("busy");
    setProblem(null);
    try {
      const address = email.value.trim();
      const result = await api.auth.signIn({ email: address, password: password.value });
      if (result.next === "two_factor") {
        savePendingSignIn({ email: address, methods: result.methods ?? ["app"] });
        router.push(withNext(routes.verify2fa, nextParam));
        setStatus("opening");
      } else {
        open(result);
      }
    } catch (error) {
      const e = toApiError(error);
      setProblem(e);
      setStatus("idle");
      if (e.code === "invalid_input") {
        password.setError("Check the email and password, then try again.");
        password.focus();
      }
    }
  };

  const busy = status !== "idle";
  const attemptsLeft = typeof problem?.details.attemptsLeft === "number" ? problem.details.attemptsLeft : undefined;

  // Signed in: no form to flash while the redirect happens.
  if (alreadySignedIn) {
    return (
      <OpsStage>
        <AuthCard title="Opening Big-Matrix Ops..." subtitle="You are already signed in.">
          <span className="bb-sr" role="status">Opening Big-Matrix Ops</span>
        </AuthCard>
      </OpsStage>
    );
  }

  // The full-screen stage around the card: status bar, product name, orbit map and ticker.
  return (
    <OpsStage>
      <AuthCard
        title="Sign in to Big-Matrix Ops"
        foot={
          <>
            <Lock className="bb-ico" aria-hidden />
            Accounts are by invitation. Ask your administrator.
          </>
        }
      >
        <form noValidate onSubmit={submit} className="flex flex-col gap-3.5" aria-describedby={problem ? "sign-in-problem" : undefined}>
          {problem ? (
            <div id="sign-in-problem">
              {problem.code === "invalid_input" ? (
                <Alert tone="danger" urgent title="Email or password is wrong">
                  Check both and try again.
                  {attemptsLeft !== undefined ? ` ${capitalise(triesLeft(attemptsLeft))} before a 15-minute pause.` : null}
                </Alert>
              ) : problem.code === "rate_limited" ? (
                <Alert
                  tone="danger"
                  urgent
                  title="Sign-in is paused"
                  actions={<TextLink href={routes.forgotPassword}>Reset your password</TextLink>}
                >
                  {problem.message} If you forgot your password, you can reset it now.
                </Alert>
              ) : (
                <Alert
                  tone="danger"
                  urgent
                  title="Could not sign you in"
                  actions={
                    <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => void submit()}>
                      Retry
                    </Button>
                  }
                >
                  {problem.message}
                </Alert>
              )}
            </div>
          ) : passkey.problem ? (
            <Alert tone="danger" urgent title="Could not sign in with a passkey">
              {passkey.problem}
            </Alert>
          ) : null}

          <TextField
            {...email.props}
            label="Email"
            type="email"
            icon={Mail}
            name="email"
            autoComplete="username webauthn"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
          />
          <TextField
            {...password.props}
            label="Password"
            type="password"
            icon={Lock}
            name="password"
            autoComplete="current-password"
            labelAction={
              <TextLink href={routes.forgotPassword} className="type-meta">
                Forgot password?
              </TextLink>
            }
          />
          <Button type="submit" variant="solid" size="lg" busy={busy} busyLabel={status === "opening" ? "Opening Big-Matrix Ops..." : "Signing in..."}>
            Sign in
          </Button>
          {passkey.supported ? (
            <>
              <div className="type-meta flex items-center gap-3 text-text-muted" aria-hidden>
                <span className="h-px flex-1 bg-separator" />
                or
                <span className="h-px flex-1 bg-separator" />
              </div>
              <Button
                variant="secondary"
                size="lg"
                icon={KeyRound}
                busy={passkey.busy && !busy}
                busyLabel="Waiting for your passkey..."
                disabled={busy}
                onClick={() => {
                  setProblem(null);
                  void passkey.start();
                }}
              >
                Sign in with a passkey
              </Button>
            </>
          ) : null}
        </form>
      </AuthCard>
    </OpsStage>
  );
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
