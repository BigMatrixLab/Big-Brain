"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CircleAlert, CircleCheck, Clock, Mail, RotateCcw, User } from "lucide-react";
import { ApiError } from "@big-brain/api-client";
import { formatDate } from "@big-brain/shared";
import type { Invite, InviteProblem } from "@big-brain/types";
import { PhotoCropDialog } from "@/shared/forms/photo-crop-dialog";
import { Alert, Button, FileDrop, Note, Stepper, TextField, type FileDropItem } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { PhoneField } from "@/shared/forms/phone-field";
import { AuthCard, AuthCardSkeleton, BackLink, LinkButton, StatusTile, TextLink } from "../components/auth-card";
import { NewPasswordFields, useNewPasswordFields } from "../components/new-password-fields";
import { NotificationsStep } from "../components/notifications-step";
import { TwoFactorSetup } from "../components/two-factor-setup";
import { phoneError, requiredError } from "../lib/forms";
import { applyFieldErrors, checkAll, toApiError, useField } from "../lib/use-field";

const STEPS = [
  { id: "password", label: "Set password" },
  { id: "profile", label: "Your profile" },
  { id: "notifications", label: "Alerts" },
  { id: "two-factor", label: "Two-step sign-in" },
];

/** The chosen photo may be large: it is cut down to a small square before it uploads. */
const MAX_PHOTO = 12 * 1024 * 1024;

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
    <AuthCard title="Welcome to Big-Matrix Ops" wide foot={<SignInLink />}>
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
      <BackLink href={routes.signIn}>Go to sign in</BackLink>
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
  // The chosen photo as a drop-zone row: ready, then uploading with its real progress, then done or failed.
  const [photoRow, setPhotoRow] = useState<FileDropItem | null>(null);
  const [cropping, setCropping] = useState<File | null>(null);
  const [phase, setPhase] = useState<"account" | "photo">("account");
  // A second submit while one is running (a double click) must not accept the invite twice.
  const running = useRef(false);
  const required = invite.level !== "member";

  const finish = () => router.replace(routes.home);

  const continueToProfile = (event: FormEvent) => {
    event.preventDefault();
    if (checkAll([password, confirm])) setStep(1);
  };

  /** Sends the chosen photo to the new account. The invite signs the person in, so it goes up as their own photo. */
  const uploadPhoto = async (row: FileDropItem): Promise<boolean> => {
    if (!row.file) return true;
    setPhase("photo");
    setPhotoRow({ ...row, status: "uploading", progress: 0, error: undefined });
    try {
      await api.people.setAvatar(row.file, (percent) =>
        setPhotoRow((current) => (current && current.id === row.id && current.status === "uploading" ? { ...current, progress: percent } : current)),
      );
      setPhotoRow({ ...row, status: "done", progress: 100, error: undefined });
      return true;
    } catch (error) {
      const message = toApiError(error).message;
      setPhotoRow({ ...row, status: "error", error: `${message} Try again, or skip it and add a photo later in Settings.`, retryable: true });
      return false;
    }
  };

  const createAccount = async (event?: FormEvent) => {
    event?.preventDefault();
    if (running.current || !checkAll([displayName, phone])) return;
    running.current = true;
    setBusy(true);
    setProblem(null);
    try {
      // Retrying after a failed photo skips this: the account already exists.
      if (!accepted) {
        setPhase("account");
        await api.auth.acceptInvite({
          token,
          password: password.value,
          profile: { displayName: displayName.value.trim(), phone: phone.value.trim() || undefined, title: title.value.trim() || undefined },
        });
        setAccepted(true);
      }
      if (photoRow?.file && photoRow.status !== "done" && !(await uploadPhoto(photoRow))) return;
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
      running.current = false;
      setBusy(false);
      setPhase("account");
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
    <AuthCard wide title={`Welcome to Big-Matrix Ops, ${firstName(invite.name)}`} subtitle={subtitle} foot={accepted ? undefined : <SignInLink />}>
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
          <Note>This invite works until {formatDate(invite.expiresAt)}.</Note>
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
          {/* Once the account exists these are saved; only the photo can still be retried. */}
          <fieldset disabled={accepted} className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
          <TextField
            {...displayName.props}
            label="Display name"
            icon={User}
            name="name"
            autoComplete="name"
            hint="How colleagues see you in chat, cards and the Log Book."
          />
          {/* Full width: the country picker and the number need the room. */}
          <PhoneField {...phone.props} optional name="tel" />
          <TextField {...title.props} label="Job title" optional name="job-title" autoComplete="organization-title" placeholder={invite.roleName} />
          </fieldset>
          <div className="flex flex-col gap-1.5">
            <span className="bb-label fui:uppercase">
              Photo <span className="bb-field__opt">(optional)</span>
            </span>
            <FileDrop
              title="Drop a photo here"
              accept={["image/jpeg", "image/png", "image/webp"]}
              acceptLabel="JPG, PNG or WebP"
              maxSize={MAX_PHOTO}
              browseLabel="Choose a photo"
              aria-label="Profile photo"
              disabled={busy}
              files={photoRow ? [photoRow] : []}
              onFiles={(files) => setCropping(files[0] ?? null)}
              onRemove={() => setPhotoRow(null)}
              onRetry={() => void createAccount()}
            />
            <PhotoCropDialog
              file={cropping}
              onCancel={() => setCropping(null)}
              onCropped={(file) => {
                setCropping(null);
                setPhotoRow({ id: `photo-${file.name}-${file.size}`, name: file.name, size: file.size, type: file.type, status: "ready", file });
              }}
            />
            <span className="type-meta text-text-muted">
              {photoRow?.status === "error"
                ? "Your account is ready. Only the photo is missing."
                : photoRow
                  ? "Your photo uploads when you create your account."
                  : "You can skip this and add a photo later in Settings."}
            </span>
          </div>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            {accepted ? (
              <Button variant="ghost" onClick={() => setStep(2)} disabled={busy}>
                Skip the photo
              </Button>
            ) : (
              <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep(0)}>
                Back
              </Button>
            )}
            <Button
              type="submit"
              variant="solid"
              size="lg"
              className="sm:w-auto"
              busy={busy}
              busyLabel={phase === "photo" ? "Uploading your photo..." : "Creating your account..."}
            >
              {accepted ? "Upload photo" : "Create my account"}
            </Button>
          </div>
        </form>
      ) : step === 2 ? (
        // The account exists and is signed in; it is not open until notifications are on (or the device cannot do them).
        <NotificationsStep onDone={() => setStep(3)} />
      ) : (
        <div className="flex flex-col gap-4">
          {required ? (
            <Alert tone="attention" title={`Required for ${LEVEL_NAME[invite.level]} access`}>
              Your access opens every project, all Log Books and the dashboards. Two-step sign-in means a stolen password alone is not
              enough to get in. You need to set it up before you start.
            </Alert>
          ) : (
            <p className="type-body m-0 text-text-muted">
              Your account is ready. Two-step sign-in asks for a 6-digit code after your password, from an authenticator app or by email,
              so nobody can get in with your password alone. It is optional for you, and takes about 2 minutes.
            </p>
          )}
          <TwoFactorSetup
            email={invite.email}
            showStepper={false}
            methods={["app", "email"]}
            finishLabel="Finish and open Big-Matrix Ops"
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
