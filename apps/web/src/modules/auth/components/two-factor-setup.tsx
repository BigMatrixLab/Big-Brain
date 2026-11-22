"use client";

import { useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Download, KeyRound, RotateCcw, ShieldCheck } from "lucide-react";
import type { ApiError } from "@big-brain/api-client";
import { Alert, Button, Checkbox, CodeInput, LoadingRegion, Skeleton, Stepper } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { downloadText, groupSecret, RECOVERY_FILE_NAME, recoveryCodesText } from "../lib/recovery-codes";
import { toApiError } from "../lib/use-field";
import { CopyButton } from "./copy-button";
import { QrCode } from "./qr-code";

type Phase = "scan" | "code" | "codes";
const PHASES: Phase[] = ["scan", "code", "codes"];

const STEPS = [
  { id: "scan", label: "Scan the QR code" },
  { id: "code", label: "Enter the code" },
  { id: "codes", label: "Save recovery codes" },
];

export interface TwoFactorSetupProps {
  /** Account email, written into the recovery codes file. */
  email?: string;
  /** Runs after the person confirms they saved the codes. */
  onFinished: () => void;
  /** Label of the final button. */
  finishLabel?: string;
  /** Shows the three-step Stepper. Off inside another stepper (the invite). */
  showStepper?: boolean;
  /** Extra action beside the first step's button, such as "Set up later". */
  secondaryAction?: ReactNode;
  /** Heading level for the step titles. */
  headingLevel?: 2 | 3;
}

/**
 * Two-step sign-in setup: scan the QR code (or type the key), enter a code
 * from the app, then save the recovery codes, which are shown only once.
 */
export function TwoFactorSetup({
  email,
  onFinished,
  finishLabel = "Finish setup",
  showStepper = true,
  secondaryAction,
  headingLevel = 2,
}: TwoFactorSetupProps) {
  const [phase, setPhase] = useState<Phase>("scan");
  const [codes, setCodes] = useState<string[] | null>(null);
  const setup = useResource(() => api.auth.startTwoFactorSetup(), []);
  const Heading = `h${headingLevel}` as const;
  const index = PHASES.indexOf(phase);

  return (
    <div className="flex flex-col gap-5">
      {showStepper ? (
        <Stepper steps={STEPS} current={index} label="Two-step sign-in setup progress" />
      ) : (
        <p className="type-meta m-0 text-text-muted">
          Part {index + 1} of 3: {STEPS[index]?.label}
        </p>
      )}

      {setup.status === "loading" ? (
        <LoadingRegion label="Preparing your QR code" className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
          <Skeleton shape="block" width={200} height={200} />
          <span className="flex w-full flex-1 flex-col gap-3">
            <Skeleton width="70%" />
            <Skeleton width="90%" />
            <Skeleton width="50%" height={32} />
          </span>
        </LoadingRegion>
      ) : setup.status === "error" ? (
        <Alert
          tone="danger"
          urgent
          title="Could not start the setup"
          actions={
            <Button size="sm" variant="secondary" icon={RotateCcw} onClick={setup.reload}>
              Retry
            </Button>
          }
        >
          {setup.error.message}
        </Alert>
      ) : phase === "scan" ? (
        <section className="flex flex-col gap-4" aria-labelledby="tfa-scan">
          <Heading id="tfa-scan" className="type-panel-title m-0 text-text">
            Scan this QR code with your authenticator app
          </Heading>
          <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
            <QrCode value={setup.data.otpauthUrl} label="QR code to add Big-Matrix Ops to your authenticator app" className="size-[200px] shrink-0" />
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <p className="type-body m-0 text-text-muted">
                Open an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password, add an account and scan the
                code.
              </p>
              <div className="flex flex-col gap-1.5">
                <span className="bb-label fui:uppercase" id="tfa-key-label">
                  Cannot scan it? Type this key instead
                </span>
                <code
                  aria-labelledby="tfa-key-label"
                  className="bb-mono rounded-control bg-surface-raised px-3 py-2 break-words text-text select-all fui:rounded-none"
                >
                  {groupSecret(setup.data.secret)}
                </code>
                <span className="type-meta text-text-muted">Choose a time-based key with 6 digits.</span>
              </div>
              <div>
                <CopyButton text={setup.data.secret} label="Copy key" />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="solid" onClick={() => setPhase("code")}>
              Continue to the code
            </Button>
            {secondaryAction}
          </div>
        </section>
      ) : phase === "code" ? (
        <ConfirmCode
          headingLevel={headingLevel}
          onBack={() => setPhase("scan")}
          onConfirmed={(recoveryCodes) => {
            setCodes(recoveryCodes);
            setPhase("codes");
          }}
        />
      ) : (
        <RecoveryCodes codes={codes ?? []} email={email} headingLevel={headingLevel} finishLabel={finishLabel} onFinished={onFinished} />
      )}
    </div>
  );
}

function ConfirmCode({
  headingLevel,
  onBack,
  onConfirmed,
}: {
  headingLevel: 2 | 3;
  onBack: () => void;
  onConfirmed: (codes: string[]) => void;
}) {
  const Heading = `h${headingLevel}` as const;
  const [busy, setBusy] = useState(false);
  const [codeError, setCodeError] = useState<string>();
  const [problem, setProblem] = useState<ApiError | null>(null);
  const lastCode = useRef("");
  const wrongCount = useRef(0);

  const confirm = async (code: string) => {
    lastCode.current = code;
    setBusy(true);
    setProblem(null);
    try {
      const result = await api.auth.confirmTwoFactor({ code });
      onConfirmed(result.recoveryCodes);
    } catch (error) {
      const e = toApiError(error);
      if (e.code === "invalid_input") {
        wrongCount.current += 1;
        // A new message each time, so the boxes clear again on every wrong code.
        setCodeError(
          wrongCount.current > 1
            ? `That code is still not right (try ${wrongCount.current}). Check that your phone sets its time automatically.`
            : "That code is not right. Enter the newest code from the app.",
        );
      } else {
        setProblem(e);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-4" aria-labelledby="tfa-code">
      <Heading id="tfa-code" className="type-panel-title m-0 text-text">
        Enter the code from your app
      </Heading>
      {problem ? (
        <Alert
          tone="danger"
          urgent
          title="Could not check the code"
          actions={
            problem.code === "conflict" ? (
              <Button size="sm" variant="secondary" icon={ArrowLeft} onClick={onBack}>
                Back to the QR code
              </Button>
            ) : (
              <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => confirm(lastCode.current)}>
                Retry
              </Button>
            )
          }
        >
          {problem.message}
        </Alert>
      ) : null}
      <CodeInput
        label="6-digit code from your authenticator app"
        autoFocus
        busy={busy}
        error={codeError}
        onComplete={confirm}
        hint="The code changes every 30 seconds. We check it as soon as you type the last digit."
      />
      <div>
        <Button variant="ghost" icon={ArrowLeft} onClick={onBack}>
          Back to the QR code
        </Button>
      </div>
    </section>
  );
}

function RecoveryCodes({
  codes,
  email,
  headingLevel,
  finishLabel,
  onFinished,
}: {
  codes: string[];
  email?: string;
  headingLevel: 2 | 3;
  finishLabel: string;
  onFinished: () => void;
}) {
  const Heading = `h${headingLevel}` as const;
  const [saved, setSaved] = useState(false);
  const [savedError, setSavedError] = useState<string>();
  const checkboxRef = useRef<HTMLInputElement>(null);
  const text = recoveryCodesText(codes, email);

  const finish = () => {
    if (!saved) {
      setSavedError("Tick the box once you have saved the codes. You will not see them again.");
      checkboxRef.current?.focus();
      return;
    }
    onFinished();
  };

  return (
    <section className="flex flex-col gap-4" aria-labelledby="tfa-codes">
      <Heading id="tfa-codes" className="type-panel-title m-0 flex items-center gap-2 text-text">
        <ShieldCheck className="bb-ico text-success" aria-hidden />
        Two-step sign-in is on. Save your recovery codes
      </Heading>
      <Alert tone="attention" icon={KeyRound} title="These codes are shown only once">
        If you lose your phone, sign in with one of these codes instead. Each code works once. Keep them in a password manager or
        somewhere safe.
      </Alert>
      <ol
        aria-label="Recovery codes"
        className="bb-mono m-0 grid list-none grid-cols-2 gap-x-6 gap-y-2 rounded-control border border-separator bg-surface-raised p-4 text-text fui:rounded-none"
      >
        {codes.map((code, i) => (
          <li key={code} className="flex gap-2">
            <span className="text-text-muted" aria-hidden>
              {String(i + 1).padStart(2, "0")}
            </span>
            <span>{code}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-start gap-2">
        <Button variant="secondary" size="sm" icon={Download} onClick={() => downloadText(RECOVERY_FILE_NAME, text)}>
          Download codes
        </Button>
        <CopyButton text={codes.join("\n")} label="Copy codes" />
      </div>
      <Checkbox
        ref={checkboxRef}
        label="I have saved these codes"
        checked={saved}
        error={savedError}
        onCheckedChange={(checked) => {
          setSaved(checked);
          if (checked) setSavedError(undefined);
        }}
      />
      <div>
        <Button variant="solid" onClick={finish}>
          {finishLabel}
        </Button>
      </div>
    </section>
  );
}
