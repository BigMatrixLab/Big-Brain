"use client";

import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, CircleAlert, CircleCheck, KeyRound, RotateCcw } from "lucide-react";
import { ApiError } from "@big-brain/api-client";
import { Alert, Button } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { AuthCard, AuthCardSkeleton, LinkButton, StatusTile, TextLink } from "../components/auth-card";
import { NewPasswordFields, useNewPasswordFields } from "../components/new-password-fields";
import { applyFieldErrors, checkAll, toApiError } from "../lib/use-field";

const backToSignIn = (
  <>
    <ArrowLeft className="bb-ico" aria-hidden />
    <TextLink href={routes.signIn} className="type-meta">
      Back to sign in
    </TextLink>
  </>
);

/** Set a new password from the emailed link (`?token=`). */
export function ResetPasswordPage() {
  const token = useSearchParams().get("token") ?? "";
  const check = useResource(
    () => (token ? api.auth.checkResetToken(token) : Promise.reject(new ApiError("not_found", "This reset link is not complete.", 404))),
    [token],
  );
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <AuthCard
        icon={<StatusTile icon={CircleCheck} tone="success" />}
        title="Password changed"
        subtitle="Sign in with your new password. For your safety, other devices were signed out."
      >
        <LinkButton href={routes.signIn} variant="solid" size="lg">
          Sign in
        </LinkButton>
      </AuthCard>
    );
  }

  if (check.status === "loading") return <AuthCardSkeleton label="Checking your reset link" />;

  if (check.status === "error") {
    if (check.error.code === "not_found") return <LinkProblem />;
    return (
      <AuthCard icon={<StatusTile icon={KeyRound} />} title="Set a new password" foot={backToSignIn}>
        <Alert
          tone="danger"
          urgent
          title="Could not check your reset link"
          actions={
            <Button size="sm" variant="secondary" icon={RotateCcw} onClick={check.reload}>
              Retry
            </Button>
          }
        >
          {check.error.message}
        </Alert>
      </AuthCard>
    );
  }

  return <ResetForm token={token} email={check.data.email} onDone={() => setDone(true)} onLinkProblem={check.reload} />;
}

function LinkProblem() {
  return (
    <AuthCard
      icon={<StatusTile icon={CircleAlert} tone="danger" />}
      title="This link has expired or was already used"
      subtitle="Reset links work once, for 1 hour. Ask for a new one and use it straight away."
      foot={backToSignIn}
    >
      <LinkButton href={routes.forgotPassword} variant="solid" size="lg">
        Request a new link
      </LinkButton>
    </AuthCard>
  );
}

function ResetForm({
  token,
  email,
  onDone,
  onLinkProblem,
}: {
  token: string;
  email: string;
  onDone: () => void;
  onLinkProblem: () => void;
}) {
  const { password, confirm } = useNewPasswordFields();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ApiError | null>(null);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy || !checkAll([password, confirm])) return;
    setBusy(true);
    setProblem(null);
    try {
      await api.auth.resetPassword({ token, password: password.value });
      onDone();
    } catch (error) {
      const e = toApiError(error);
      if (e.code === "not_found") onLinkProblem();
      else if (!applyFieldErrors(e, { password })) setProblem(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard icon={<StatusTile icon={KeyRound} />} title="Set a new password" subtitle={`For ${email}`} foot={backToSignIn}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-3.5">
        {problem ? (
          <Alert
            tone="danger"
            urgent
            title="Could not save your new password"
            actions={
              <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => void submit()}>
                Retry
              </Button>
            }
          >
            {problem.message}
          </Alert>
        ) : null}
        <NewPasswordFields password={password} confirm={confirm} />
        <Button type="submit" variant="solid" size="lg" busy={busy} busyLabel="Saving...">
          Save new password
        </Button>
      </form>
    </AuthCard>
  );
}
