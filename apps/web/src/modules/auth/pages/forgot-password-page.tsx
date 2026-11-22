"use client";

import { useState, type FormEvent } from "react";
import { KeyRound, Mail, RotateCcw } from "lucide-react";
import type { ApiError } from "@big-brain/api-client";
import { Alert, Button, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { AuthCard, BackLink, StatusTile } from "../components/auth-card";
import { OpsStage } from "../components/ops-stage";
import { emailError } from "../lib/forms";
import { applyFieldErrors, checkAll, toApiError, useField } from "../lib/use-field";

const backToSignIn = (
  <>
    <BackLink href={routes.signIn}>Back to sign in</BackLink>
  </>
);

/** The reset-link request, on the same full-screen stage as sign-in. */
export function ForgotPasswordPage() {
  return (
    <OpsStage>
      <ForgotPasswordCard />
    </OpsStage>
  );
}

/** Asks for a reset link. The answer is the same whether or not the email has an account. */
function ForgotPasswordCard() {
  const email = useField("", emailError);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [problem, setProblem] = useState<ApiError | null>(null);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy || !checkAll([email])) return;
    setBusy(true);
    setProblem(null);
    try {
      const address = email.value.trim();
      await api.auth.forgotPassword({ email: address });
      setSentTo(address);
    } catch (error) {
      const e = toApiError(error);
      if (!applyFieldErrors(e, { email })) setProblem(e);
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) {
    return (
      <AuthCard
        icon={<StatusTile icon={Mail} tone="success" />}
        title="Check your email"
        subtitle={`If ${sentTo} has a Big-Matrix Ops account, a link to set a new password is on its way. The link works for 1 hour.`}
        foot={backToSignIn}
      >
        <p className="type-meta m-0 text-text-muted">
          No email after a few minutes? Check your spam folder, or ask a Superadmin for a temporary password.
        </p>
        <Button
          variant="secondary"
          onClick={() => {
            setSentTo(null);
            email.setValue("");
          }}
        >
          Use a different email
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      icon={<StatusTile icon={KeyRound} />}
      title="Reset your password"
      subtitle="Enter your work email and we will send you a link to set a new password."
      foot={backToSignIn}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-3.5">
        {problem ? (
          <Alert
            tone="danger"
            urgent
            title="Could not send the link"
            actions={
              <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => void submit()}>
                Retry
              </Button>
            }
          >
            {problem.message}
          </Alert>
        ) : null}
        <TextField
          {...email.props}
          label="Work email"
          type="email"
          icon={Mail}
          name="email"
          autoComplete="username email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="name@big-matrix.com"
          autoFocus
        />
        <Button type="submit" variant="solid" size="lg" busy={busy} busyLabel="Sending...">
          Send reset link
        </Button>
      </form>
    </AuthCard>
  );
}
