"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, KeyRound, RotateCcw } from "lucide-react";
import type { ApiError } from "@big-brain/api-client";
import { Alert, Button } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { AuthCard, StatusTile, TextLink } from "../components/auth-card";
import { NewPasswordFields, useNewPasswordFields } from "../components/new-password-fields";
import { safeNextPath, withNext } from "../lib/next-path";
import { applyFieldErrors, checkAll, toApiError } from "../lib/use-field";

/** After signing in with a temporary password: choose your own before doing anything else. */
export function NewPasswordPage() {
  const router = useRouter();
  const nextParam = useSearchParams().get("next");
  const { password, confirm } = useNewPasswordFields();
  const [status, setStatus] = useState<"idle" | "busy" | "opening">("idle");
  const [problem, setProblem] = useState<ApiError | null>(null);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (status !== "idle" || !checkAll([password, confirm])) return;
    setStatus("busy");
    setProblem(null);
    try {
      await api.auth.changePassword({ next: password.value });
      setStatus("opening");
      router.replace(safeNextPath(nextParam));
    } catch (error) {
      const e = toApiError(error);
      setStatus("idle");
      if (!applyFieldErrors(e, { next: password })) setProblem(e);
    }
  };

  const signInAgain = withNext(routes.signIn, nextParam);

  return (
    <AuthCard
      icon={<StatusTile icon={KeyRound} tone="attention" />}
      title="Choose a new password"
      subtitle="You signed in with a temporary password. Choose your own to continue."
      foot={
        <>
          <ArrowLeft className="bb-ico" aria-hidden />
          <TextLink href={signInAgain} className="type-meta">
            Use a different account
          </TextLink>
        </>
      }
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-3.5">
        {problem?.code === "unauthenticated" ? (
          <Alert tone="danger" urgent title="Your sign-in has timed out" actions={<TextLink href={signInAgain}>Sign in again</TextLink>}>
            Sign in with your temporary password again to choose a new one.
          </Alert>
        ) : problem ? (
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
        <Button type="submit" variant="solid" size="lg" busy={status !== "idle"} busyLabel={status === "opening" ? "Opening Big Brain..." : "Saving..."}>
          Save and continue
        </Button>
      </form>
    </AuthCard>
  );
}
