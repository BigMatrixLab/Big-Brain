"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { CircleAlert, CircleCheck, CircleDashed, Copy, Download, KeyRound, QrCode, RefreshCw, Shield, ShieldCheck } from "lucide-react";
import type { SecurityOverview } from "@big-brain/types";
import { formatDate } from "@big-brain/shared";
import { Alert, Button, LoadingRegion, Modal, Note, Panel, SkeletonItem, SkeletonText, StatusTag, TextField, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { PageError } from "@/shell/states";
import { ConfirmModal } from "@/modules/people/components/confirm-modal";
import { confirmProblem, newPasswordProblem, passwordStrength, PASSWORD_MIN_LENGTH, type PasswordStrength } from "../lib/password";
import { PasskeysPanel } from "./passkeys-panel";
import { LevelMeter } from "./level-meter";

/** Recovery codes in a fresh set. */
const CODE_COUNT = 10;

export function SecuritySection() {
  const security = useResource(() => api.people.security(), []);

  if (security.status === "loading") {
    return (
      <LoadingRegion label="Loading your security settings" className="flex flex-col gap-5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-4 rounded-card border border-separator bg-surface p-5">
            <SkeletonText lines={["25%"]} />
            <SkeletonItem />
          </div>
        ))}
      </LoadingRegion>
    );
  }
  if (security.status === "error") return <PageError error={security.error} onRetry={security.reload} title="Could not load your security settings" />;

  return (
    <div className="flex flex-col gap-5">
      <PasswordPanel changedAt={security.data.passwordChangedAt} onChanged={security.reload} />
      <PasskeysPanel />
      <TwoFactorPanel security={security.data} />
      <RecoveryCodesPanel security={security.data} onChanged={(left) => security.setData((s) => ({ ...s, recoveryCodesLeft: left }))} />
    </div>
  );
}

// ---------- Password ----------

interface PasswordDraft {
  current: string;
  next: string;
  confirm: string;
}

const EMPTY: PasswordDraft = { current: "", next: "", confirm: "" };

function PasswordPanel({ changedAt, onChanged }: { changedAt: string | null; onChanged: () => void }) {
  const { toast } = useToast();
  const [draft, setDraft] = useState<PasswordDraft>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof PasswordDraft, string>>>({});
  const [change, changing] = useAction(async (d: PasswordDraft) => {
    await api.auth.changePassword({ current: d.current, next: d.next });
    return true as const;
  });

  const check = (d: PasswordDraft) => ({
    current: d.current ? undefined : "Enter your current password.",
    next: newPasswordProblem(d.next, d.current),
    confirm: confirmProblem(d.confirm, d.next),
  });

  const update = (key: keyof PasswordDraft, value: string) => {
    const next = { ...draft, [key]: value };
    setDraft(next);
    const found = check(next);
    // Clear errors as soon as they are fixed; new ones wait for blur.
    setErrors((e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v && found[k as keyof PasswordDraft]])));
    if (changing.error) changing.reset();
  };
  const blur = (key: keyof PasswordDraft) => {
    if (!draft[key]) return;
    setErrors((e) => ({ ...e, [key]: check(draft)[key] }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = check(draft);
    setErrors(found);
    if (found.current || found.next || found.confirm) return;
    const done = await change(draft);
    if (!done) return;
    setDraft(EMPTY);
    setErrors({});
    onChanged();
    toast({ title: "Password changed", description: "Your other devices stay signed in. Sign them out in Sessions if you are worried." });
  };

  // invalid_input names the field in `details`: { current: "..." } or { next: "..." }.
  const serverCurrent = fieldMessage(changing.error?.details.current);
  const serverNext = fieldMessage(changing.error?.details.next);
  const serverField = serverCurrent ?? serverNext;
  const strength = passwordStrength(draft.next);
  const nextError = errors.next ?? serverNext;
  const level = draft.next ? STRENGTH[strength] : null;
  const checks = [
    { label: `At least ${PASSWORD_MIN_LENGTH} characters`, met: draft.next.length >= PASSWORD_MIN_LENGTH },
    { label: "Different from your current one", met: draft.next.length > 0 && draft.next !== draft.current },
    { label: "Both new entries match", met: draft.confirm.length > 0 && draft.confirm === draft.next },
  ];

  return (
    <Panel title="Password" icon={KeyRound} headingLevel={3} meta={changedAt ? `Changed ${formatDate(changedAt)}` : undefined}>
      {/* Current password on its own row, the two new entries side by side, then the strength and checks across the card. */}
      <form noValidate onSubmit={submit} className="bb-pwform">
        {changing.error && !serverField ? (
          <Alert tone="danger" title="Could not change your password" urgent className="bb-pwform__wide">
            {changing.error.message}
          </Alert>
        ) : null}
        <TextField
          className="bb-pwform__wide"
          label="Current password"
          type="password"
          autoComplete="current-password"
          value={draft.current}
          onValueChange={(v) => update("current", v)}
          onBlur={() => blur("current")}
          error={errors.current ?? serverCurrent}
        />
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          value={draft.next}
          onValueChange={(v) => update("next", v)}
          onBlur={() => blur("next")}
          error={nextError}
        />
        <TextField
          label="Type the new password again"
          type="password"
          autoComplete="new-password"
          value={draft.confirm}
          onValueChange={(v) => update("confirm", v)}
          onBlur={() => blur("confirm")}
          error={errors.confirm}
        />

        {/* Once a new password is typed: the strength meter and the checks, lit as they pass. A guide; the API makes the final check. */}
        {draft.next ? (
          <div className="bb-pwform__wide bb-pwcheck" aria-label="Password checks" role="group">
            <LevelMeter
              label="Strength"
              value={level?.label ?? "Weak"}
              filled={level?.cells ?? 0}
              total={3}
              tone={level?.tone}
              meterLabel={`Password strength: ${level?.label ?? "weak"}`}
            />
            <ul className="bb-checks">
              {checks.map((check) => (
                <li key={check.label} className={check.met ? "is-met" : undefined}>
                  {check.met ? <CircleCheck className="bb-ico" aria-hidden /> : <CircleDashed className="bb-ico" aria-hidden />}
                  <span>{check.label}</span>
                  <span className="bb-sr">{check.met ? ", done" : ", not yet"}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="bb-pwform__wide flex justify-end">
          <Button variant="solid" type="submit" busy={changing.busy} busyLabel="Changing...">
            Change password
          </Button>
        </div>
      </form>
    </Panel>
  );
}

const STRENGTH: Record<PasswordStrength, { label: string; cells: number; tone: string }> = {
  weak: { label: "Weak", cells: 1, tone: "var(--chart-danger)" },
  fair: { label: "Fair", cells: 2, tone: "var(--chart-attention)" },
  strong: { label: "Strong", cells: 3, tone: "var(--chart-success)" },
};

function fieldMessage(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

// ---------- 2FA ----------

function TwoFactorPanel({ security }: { security: SecurityOverview }) {
  const methods = security.methods.map((m) => (m === "app" ? "Authenticator app" : "Email code"));
  return (
    <Panel title="Two-factor sign-in (2FA)" icon={Shield} headingLevel={3}>
      <div className="flex flex-col gap-3">
        <dl className="bb-logfacts">
          <div className={security.twoFactorEnabled ? "is-on" : security.twoFactorRequired ? "is-late" : undefined}>
            <dt>Status</dt>
            <dd>
              {security.twoFactorEnabled ? (
                <StatusTag tone="done" icon={ShieldCheck} onPanel>On</StatusTag>
              ) : security.twoFactorRequired ? (
                <StatusTag tone="red" icon={CircleAlert} onPanel>Off, required</StatusTag>
              ) : (
                <StatusTag tone="neutral" icon={Shield} onPanel>Off</StatusTag>
              )}
            </dd>
          </div>
          <div>
            <dt>Second step</dt>
            <dd>{methods.length > 0 ? methods.join(", ") : "None yet"}</dd>
          </div>
          <div>
            <dt>For your level</dt>
            <dd>{security.twoFactorRequired ? "Required" : <>Optional <small>recommended</small></>}</dd>
          </div>
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
            <Note tone={security.twoFactorEnabled || !security.twoFactorRequired ? undefined : "attention"}>
              {security.twoFactorEnabled
                ? `You sign in with a password and ${methods.join(" or ").toLowerCase()}.`
                : security.twoFactorRequired
                  ? "Your level requires a second step at sign-in. It protects salary and document data."
                  : "Optional for you, and recommended. A code from an app or your email keeps your account safe if your password leaks."}
            </Note>
          </div>
          <Link href={routes.setup2fa} className={security.twoFactorEnabled ? "bb-btn bb-btn--secondary" : "bb-btn"}>
            <QrCode className="bb-ico" aria-hidden />
            {security.twoFactorEnabled ? "Manage 2FA" : "Set up 2FA"}
          </Link>
        </div>
      </div>
    </Panel>
  );
}

// ---------- Recovery codes ----------

function RecoveryCodesPanel({ security, onChanged }: { security: SecurityOverview; onChanged: (left: number) => void }) {
  const { toast } = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [regenerate, regenerating] = useAction(() => api.auth.regenerateRecoveryCodes());

  if (!security.twoFactorEnabled) {
    return (
      <Panel title="Recovery codes" icon={KeyRound} headingLevel={3}>
        <Note size="body">Recovery codes come with the authenticator app. Email codes need none.</Note>
      </Panel>
    );
  }
  // Email codes only: nothing to lose, so no recovery codes.
  if (!security.methods.includes("app")) {
    return (
      <Panel title="Recovery codes" icon={KeyRound} headingLevel={3}>
        <Note size="body">You sign in with email codes, so you need no recovery codes. They come with the authenticator app, in case you lose your phone.</Note>
      </Panel>
    );
  }

  const left = security.recoveryCodesLeft;
  const text = codes?.join("\n") ?? "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Codes copied" });
    } catch {
      toast({ tone: "danger", title: "Could not copy", description: "Select the codes and copy them yourself." });
    }
  };

  const download = () => {
    const url = URL.createObjectURL(new Blob([`Big-Matrix Ops recovery codes\nEach code works once.\n\n${text}\n`], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "big-brain-recovery-codes.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <Panel title="Recovery codes" icon={KeyRound} headingLevel={3}>
      <div className="flex flex-col gap-3">
        {/* Ten cells, one per code: green while plenty are left, amber at 3, red at none. */}
        <LevelMeter
          label="Codes left"
          value={left}
          unit={`of ${CODE_COUNT}`}
          filled={left}
          total={CODE_COUNT}
          tone={left === 0 ? "var(--chart-danger)" : left <= 3 ? "var(--chart-attention)" : "var(--chart-success)"}
          meterLabel={`${left} of ${CODE_COUNT} recovery codes left`}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Note className="min-w-0 flex-1 basis-60">Use one if you lose your phone. Each code works once.</Note>
          <Button variant="secondary" icon={RefreshCw} onClick={() => setConfirmOpen(true)}>
            Regenerate codes
          </Button>
        </div>
        {left <= 3 ? (
          <Alert tone="attention" title="Few codes left">
            Regenerate them so you are not locked out if you lose your phone.
          </Alert>
        ) : null}
      </div>

      <ConfirmModal
        open={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
          regenerating.reset();
        }}
        icon={RefreshCw}
        title="Regenerate recovery codes?"
        confirmLabel="Regenerate codes"
        busy={regenerating.busy}
        busyLabel="Regenerating..."
        error={regenerating.error?.message}
        onConfirm={async () => {
          const fresh = await regenerate();
          if (!fresh) return;
          setConfirmOpen(false);
          setCodes(fresh);
          onChanged(fresh.length);
        }}
      >
        Your current codes stop working at once. You get 10 new ones to save.
      </ConfirmModal>

      <Modal
        open={codes !== null}
        onClose={() => setCodes(null)}
        title="Your new recovery codes"
        icon={KeyRound}
        footer={
          <>
            <Button variant="secondary" icon={Download} onClick={download}>
              Download codes
            </Button>
            <Button variant="secondary" icon={Copy} onClick={() => void copy()}>
              Copy codes
            </Button>
            <Button onClick={() => setCodes(null)}>Close codes</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p className="m-0">Save them somewhere safe, such as a password manager. They are shown only once.</p>
          {/* Numbered cells, so a code can be crossed off on paper by its number. */}
          <ol aria-label="Recovery codes" className="bb-codelist bb-mono">
            {codes?.map((code) => (
              <li key={code} className="type-ui select-all">
                {code}
              </li>
            ))}
          </ol>
        </div>
      </Modal>
    </Panel>
  );
}
