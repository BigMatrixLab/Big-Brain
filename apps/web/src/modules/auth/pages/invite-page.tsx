"use client";

import { useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CircleAlert, CircleCheck, Clock, Mail, RotateCcw, Smartphone, User } from "lucide-react";
import { ApiError } from "@big-brain/api-client";
import { formatDate } from "@big-brain/shared";
import type { Invite, InviteProblem } from "@big-brain/types";
import { Alert, Button, FileDrop, Stepper, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { AuthCard, AuthCardSkeleton, LinkButton, StatusTile, TextLink } from "../components/auth-card";
import { NewPasswordFields, useNewPasswordFields } from "../components/new-password-fields";
import { TwoFactorSetup } from "../components/two-factor-setup";
import { phoneError, requiredError } from "../lib/forms";
import { applyFieldErrors, checkAll, toApiError, useField } from "../lib/use-field";

const STEPS = [
  { id: "password", label: "Set your password" },
  { id: "profile", label: "Your profile" },
  { id: "two-factor", label: "Two-step sign-in" },
];

const LEVEL_NAME = { member: "Member", admin: "Admin", superadmin: "Superadmin" } as const;

/** Accept an invite (`?token=`): password, profile, then optional (or required) two-step sign-in. */
export function InvitePage() {
  const token = useSearchParams().get("token") ?? "";
  const invite = useResource(
    () =>
      token
        ? api.auth.getInvite(token)
        : Promise.reject(new ApiError("not_found", "This invite link is not complete.", 404, { reason: "unknown" })),
    [token],
  );
  // Keep the invite once loaded: accepting it signs the person in, which reloads data and would report the link as used.
  const [snapshot, setSnapshot] = useState<Invite | null>(null);
  if (!snapshot && invite.status === "ready") setSnapshot(invite.data);

  if (snapshot) return <InviteSetup token={token} invite={snapshot} />;
  if (invite.status === "ready") return <InviteSetup token={token} invite={invite.data} />;
  if (invite.status === "loading") return <AuthCardSkeleton label="Opening your invite" wide />;
  if (invite.error.code === "not_found") return <InviteLinkProblem reason={reasonOf(invite.error)} />;
  return (
    <AuthCard title="Welcome to Big Brain" wide foot={<SignInLink />}>
      <Alert
        tone="danger"
        urgent
        title="Could not open your invite"
        actions={
          <Button size="sm" variant="secondary" icon={RotateCcw} onClick={invite.reload}>
            Retry
          </Button>
        }
      >
        {invite.error.message}
      </Alert>
    </AuthCard>
  );
}

function reasonOf(error: ApiError): InviteProblem {
  const reason = error.details.reason;
  return reason === "expired" || reason === "used" ? reason : "unknown";
}

function SignInLink() {
  return (
    <>
      <ArrowLeft className="bb-ico" aria-hidden />
      <TextLink href={routes.signIn} className="type-meta">
        Go to sign in
      </TextLink>
    </>
  );
}

const PROBLEMS: Record<InviteProblem, { icon: typeof Clock; tone: "attention" | "success" | "danger"; title: string; text: string }> = {
  expired: {
    icon: Clock,
    tone: "attention",
    title: "This invite has expired",
    text: "Invites work for 7 days. Ask your administrator to send you a new one.",
  },
  used: {
    icon: CircleCheck,
    tone: "success",
    title: "This invite was already used",
    text: "Your account is set up. Sign in with your work email and password.",
  },
  unknown: {
    icon: CircleAlert,
    tone: "danger",
    title: "This invite link is not valid",
    text: "Open the whole link from the invite email, or ask your administrator to send a new invite.",
  },
};

function InviteLinkProblem({ reason }: { reason: InviteProblem }) {
  const problem = PROBLEMS[reason];
  return (
    <AuthCard icon={<StatusTile icon={problem.icon} tone={problem.tone} />} title={problem.title} subtitle={problem.text}>
      <LinkButton href={routes.signIn} variant={reason === "used" ? "solid" : "secondary"} size="lg">
        Go to sign in
      </LinkButton>
    </AuthCard>
  );
}

function firstName(name: string): string {
  return name.replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/i, "").split(/\s+/)[0] ?? name;
}

function joinAnd(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function InviteSetup({ token, invite }: { token: string; invite: Invite }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ApiError | null>(null);
  const { password, confirm } = useNewPasswordFields();
  const displayName = useField(invite.name, requiredError("Enter your name as colleagues should see it."));
  const phone = useField("", phoneError);
  const title = useField("", () => undefined);
  const [photo, setPhoto] = useState<File | null>(null);
  const required = invite.level !== "member";

  const finish = () => router.replace(routes.home);

  const continueToProfile = (event: FormEvent) => {
    event.preventDefault();
    if (checkAll([password, confirm])) setStep(1);
  };

  const createAccount = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy || !checkAll([displayName, phone])) return;
    setBusy(true);
    setProblem(null);
    try {
      await api.auth.acceptInvite({
        token,
        password: password.value,
        profile: { displayName: displayName.value.trim(), phone: phone.value.trim() || undefined, title: title.value.trim() || undefined },
      });
      setAccepted(true);
      setStep(2);
    } catch (error) {
      const e = toApiError(error);
      if (typeof e.details.password === "string") {
        setStep(0);
        password.setError(e.details.password);
      } else if (!applyFieldErrors(e, { displayName, phone, title })) {
        setProblem(e);
      }
    } finally {
      setBusy(false);
    }
  };

  const entities = joinAnd(invite.entityNames);
  const subtitle = (
    <>
      You are joining {entities} as {invite.roleName}
      {required ? ` with ${LEVEL_NAME[invite.level]} access` : ""}.
    </>
  );

  return (
    <AuthCard wide title={`Welcome to Big Brain, ${firstName(invite.name)}`} subtitle={subtitle} foot={accepted ? undefined : <SignInLink />}>
      <Stepper
        steps={STEPS}
        current={step}
        label="Account setup progress"
        onStepSelect={accepted ? undefined : (index) => setStep(index)}
        className="justify-center"
      />

      {step === 0 ? (
        <form noValidate onSubmit={continueToProfile} className="flex flex-col gap-3.5">
          <TextField label="Work email" value={invite.email} icon={Mail} readOnly name="username" autoComplete="username" hint="Your administrator set this. You sign in with it." />
          <NewPasswordFields password={password} confirm={confirm} passwordLabel="Choose a password" />
          <p className="type-meta m-0 text-text-muted">This invite works until {formatDate(invite.expiresAt)}.</p>
          <Button type="submit" variant="solid" size="lg">
            Continue to your profile
          </Button>
        </form>
      ) : step === 1 ? (
        <form noValidate onSubmit={createAccount} className="flex flex-col gap-3.5">
          {problem ? (
            <Alert
              tone="danger"
              urgent
              title="Could not create your account"
              actions={
                problem.code === "not_found" ? (
                  <TextLink href={routes.signIn}>Go to sign in</TextLink>
                ) : (
                  <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => void createAccount()}>
                    Retry
                  </Button>
                )
              }
            >
              {problem.message}
            </Alert>
          ) : null}
          <TextField
            {...displayName.props}
            label="Display name"
            icon={User}
            name="name"
            autoComplete="name"
            hint="How colleagues see you in chat, cards and the Log Book."
          />
          <div className="grid gap-3.5 sm:grid-cols-2">
            <TextField {...phone.props} label="Phone" optional icon={Smartphone} type="tel" name="tel" autoComplete="tel" placeholder="+880 1712 345678" />
            <TextField {...title.props} label="Job title" optional name="job-title" autoComplete="organization-title" placeholder={invite.roleName} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="bb-label fui:uppercase">
              Photo <span className="bb-field__opt">(optional)</span>
            </span>
            <FileDrop
              title="Drop a photo here"
              accept={["image/jpeg", "image/png", "image/webp"]}
              acceptLabel="JPG, PNG or WebP"
              maxSize={5 * 1024 * 1024}
              browseLabel="Choose a photo"
              aria-label="Profile photo"
              onFiles={(files) => setPhoto(files[0] ?? null)}
              onRemove={() => setPhoto(null)}
            />
            <span className="type-meta text-text-muted">
              {photo ? "Your photo is added when you create your account." : "You can skip this and add a photo later in Settings."}
            </span>
          </div>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep(0)}>
              Back
            </Button>
            <Button type="submit" variant="solid" size="lg" className="sm:w-auto" busy={busy} busyLabel="Creating your account...">
              Create my account
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-4">
          {required ? (
            <Alert tone="attention" title={`Required for ${LEVEL_NAME[invite.level]} access`}>
              Your access opens every project, all Log Books and the dashboards. Two-step sign-in means a stolen password alone is not
              enough to get in. You need to set it up before you start.
            </Alert>
          ) : (
            <p className="type-body m-0 text-text-muted">
              Your account is ready. Two-step sign-in asks for a 6-digit code from your phone after your password, so nobody can get in
              with your password alone. It is optional for you, and takes about 2 minutes.
            </p>
          )}
          <TwoFactorSetup
            email={invite.email}
            showStepper={false}
            finishLabel="Finish and open Big Brain"
            onFinished={finish}
            secondaryAction={
              required ? null : (
                <Button variant="ghost" onClick={finish}>
                  Set up later
                </Button>
              )
            }
          />
        </div>
      )}
    </AuthCard>
  );
}
