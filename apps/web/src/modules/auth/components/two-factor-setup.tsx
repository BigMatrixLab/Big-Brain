"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Download, KeyRound, Mail, RotateCcw, ShieldCheck, Smartphone } from "lucide-react";
import type { ApiError } from "@big-brain/api-client";
import type { TwoFactorMethod } from "@big-brain/types";
import { Alert, Button, Checkbox, CodeInput, LoadingRegion, Note, Skeleton, Stepper } from "@big-brain/ui";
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
  /** Runs after the person confirms they saved the codes (app) or the email code worked, with the way they chose. */
  onFinished: (method?: TwoFactorMethod) => void;
  /** Label of the final button. */
  finishLabel?: string;
  /** Shows the three-step Stepper. Off inside another stepper (the invite). */
  showStepper?: boolean;
  /** Extra action beside the first step's button, such as "Set up later". */
  secondaryAction?: ReactNode;
  /** Heading level for the step titles. */
  headingLevel?: 2 | 3;
  /** Ways to turn it on. With more than one, the person chooses first. Default: the authenticator app only. */
  methods?: TwoFactorMethod[];
}

/**
 * Two-step sign-in setup. Where both ways are offered the person picks one: an authenticator app (scan the QR code,
 * enter a code, save recovery codes) or an email code (we email a code, they type it back).
 */
export function TwoFactorSetup({ methods = ["app"], ...props }: TwoFactorSetupProps) {
  const [method, setMethod] = useState<TwoFactorMethod | null>(methods.length === 1 ? (methods[0] ?? "app") : null);
  const back = methods.length > 1 ? () => setMethod(null) : undefined;
  if (method === "app") return <AppSetup {...props} onFinished={() => props.onFinished("app")} onChangeMethod={back} />;
  if (method === "email") return <EmailSetup {...props} onFinished={() => props.onFinished("email")} onChangeMethod={back} />;
  return <MethodChoice methods={methods} headingLevel={props.headingLevel ?? 2} secondaryAction={props.secondaryAction} onChoose={setMethod} />;
}

function MethodChoice({
  methods,
  headingLevel,
  secondaryAction,
  onChoose,
}: {
  methods: TwoFactorMethod[];
  headingLevel: 2 | 3;
  secondaryAction?: ReactNode;
  onChoose: (method: TwoFactorMethod) => void;
}) {
  const Heading = `h${headingLevel}` as const;
  const options: Array<{ id: TwoFactorMethod; icon: typeof Mail; title: string; text: string }> = [
    { id: "app", icon: Smartphone, title: "Authenticator app", text: "A 6-digit code from an app such as Google Authenticator or Microsoft Authenticator. It also works without internet, and you get recovery codes." },
    { id: "email", icon: Mail, title: "Email code", text: "We email you a 6-digit code each time you sign in. Nothing to install." },
  ];
  return (
    <section className="flex flex-col gap-4" aria-labelledby="tfa-choose">
      <Heading id="tfa-choose" className="type-panel-title m-0 text-text">
        How do you want to confirm your sign-in?
      </Heading>
      <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
        {options
          .filter((o) => methods.includes(o.id))
          .map((o) => (
            <li key={o.id} className="flex">
              <button
                type="button"
                onClick={() => onChoose(o.id)}
                className="flex w-full cursor-pointer flex-col items-start gap-2 rounded-card border border-separator bg-surface p-4 text-left text-text transition-colors hover:border-accent hover:bg-surface-raised focus-visible:shadow-focus fui:rounded-none"
              >
                <span className="flex items-center gap-2 font-semibold">
                  <o.icon className="bb-ico" aria-hidden />
                  {o.title}
                </span>
                <span className="type-meta text-text-muted">{o.text}</span>
              </button>
            </li>
          ))}
      </ul>
      {secondaryAction ? <div className="flex flex-wrap items-center gap-3">{secondaryAction}</div> : null}
    </section>
  );
}

function AppSetup({
  email,
  onFinished,
  finishLabel = "Finish setup",
  showStepper = true,
  secondaryAction,
  headingLevel = 2,
  onChangeMethod,
}: Omit<TwoFactorSetupProps, "methods"> & { onChangeMethod?: () => void }) {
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
                <Note>Choose a time-based key with 6 digits.</Note>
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
            {onChangeMethod ? (
              <Button variant="ghost" icon={ArrowLeft} onClick={onChangeMethod}>
                Use an email code instead
              </Button>
            ) : null}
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

/** Email codes: we email a code to the account address, and the method turns on when it is typed back. */
function EmailSetup({
  finishLabel = "Finish setup",
  headingLevel = 2,
  secondaryAction,
  onFinished,
  onChangeMethod,
}: Omit<TwoFactorSetupProps, "methods"> & { onChangeMethod?: () => void }) {
  const Heading = `h${headingLevel}` as const;
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string>();
  const [on, setOn] = useState(false);
  const wrong = useRef(0);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  const send = async () => {
    setSending(true);
    setProblem(null);
    try {
      const result = await api.auth.sendEmailTwoFactorSetup();
      setSentTo(result.sentTo);
      setWait(result.resendInSeconds);
    } catch (error) {
      const e = toApiError(error);
      setProblem(e.message);
      const retry = e.details.retryAfterSeconds;
      if (typeof retry === "number") setWait(retry);
    } finally {
      setSending(false);
    }
  };

  const confirm = async (code: string) => {
    setBusy(true);
    setProblem(null);
    try {
      await api.auth.confirmEmailTwoFactor({ code });
      setOn(true);
    } catch (error) {
      const e = toApiError(error);
      if (e.code === "invalid_input") {
        wrong.current += 1;
        // A new message each time, so the boxes clear again on every wrong code.
        setCodeError(wrong.current > 1 ? `That code is still not right (try ${wrong.current}). Use the newest email.` : e.message);
      } else {
        setProblem(e.message);
      }
    } finally {
      setBusy(false);
    }
  };

  if (on) {
    return (
      <section className="flex flex-col gap-4" aria-labelledby="tfa-email-on">
        <Heading id="tfa-email-on" className="type-panel-title m-0 flex items-center gap-2 text-text">
          <ShieldCheck className="bb-ico text-success" aria-hidden />
          Email codes are on
        </Heading>
        <p className="type-body m-0 text-text-muted">Next time you sign in, we email a 6-digit code to {sentTo ?? "your address"} after your password. It works for 10 minutes.</p>
        <div>
          <Button variant="solid" onClick={() => onFinished("email")}>
            {finishLabel}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby="tfa-email">
      <Heading id="tfa-email" className="type-panel-title m-0 text-text">
        {sentTo ? "Enter the code we emailed you" : "We will email you a code"}
      </Heading>
      {problem ? (
        <Alert tone="danger" urgent title={sentTo ? "Could not check the code" : "Could not send the code"}>
          {problem}
        </Alert>
      ) : null}
      {sentTo ? (
        <>
          <CodeInput
            label={`6-digit code sent to ${sentTo}`}
            autoFocus
            busy={busy}
            error={codeError}
            onComplete={confirm}
            hint="It works for 10 minutes. We check it as soon as you type the last digit."
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="ghost" icon={RotateCcw} onClick={() => void send()} busy={sending} busyLabel="Sending..." disabled={wait > 0}>
              {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
            </Button>
            {onChangeMethod ? (
              <Button variant="ghost" icon={ArrowLeft} onClick={onChangeMethod}>
                Choose another way
              </Button>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <p className="type-body m-0 text-text-muted">
            After your password, Big-Matrix Ops will email a 6-digit code to your work address each time you sign in. First we send one now, to make
            sure the address works.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="solid" icon={Mail} onClick={() => void send()} busy={sending} busyLabel="Sending..." disabled={wait > 0}>
              Email me a code
            </Button>
            {onChangeMethod ? (
              <Button variant="ghost" icon={ArrowLeft} onClick={onChangeMethod}>
                Choose another way
              </Button>
            ) : null}
            {secondaryAction}
          </div>
        </>
      )}
    </section>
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
