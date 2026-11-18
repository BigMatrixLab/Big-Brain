"use client";

import { useEffect, useRef, useState } from "react";
import { AtSign, Bell, Building2, Clock, FlaskConical, Lock, Minus, Plus, Users } from "lucide-react";
import {
  Button,
  Checkbox,
  CodeInput,
  FileDrop,
  Radio,
  RadioGroup,
  SettingRow,
  Slider,
  Switch,
  type FileDropItem,
} from "@big-brain/ui";
import { Specimen, States } from "../specimen";

// Specimens for packages/ui/src/controls. Each component in every state from its README.
// Previews also use mail, smartphone, volume and moon icons; those are not in
// icons.json yet, so the closest listed meanings stand in here.
export default function ControlsSection() {
  return (
    <>
      <CheckboxSpecimen />
      <RadioSpecimen />
      <SwitchSpecimen />
      <SliderSpecimen />
      <CodeInputSpecimen />
      <FileDropSpecimen />
    </>
  );
}

function CheckboxSpecimen() {
  const [lanes, setLanes] = useState({ todo: true, doing: false, done: false });
  const values = Object.values(lanes);
  const all = values.every(Boolean);
  const some = values.some(Boolean) && !all;
  const [agree, setAgree] = useState(false);
  const [touched, setTouched] = useState(false);

  return (
    <Specimen name="Checkbox" note="design/components/standard/Checkbox">
      <States label="Checked, unchecked, disabled">
        <div className="bb-col">
          <Checkbox label="Email me a copy" defaultChecked />
          <Checkbox label="Add to the board calendar" />
          <Checkbox label="Notify the auditor (Superadmin only)" disabled />
          <Checkbox label="Keep a history entry" defaultChecked disabled />
        </div>
      </States>
      <States label="Indeterminate">
        <div className="bb-col">
          <Checkbox
            label="All lanes"
            checked={all}
            indeterminate={some}
            onCheckedChange={(on) => setLanes({ todo: on, doing: on, done: on })}
          />
          <div className="bb-col pl-6.5">
            <Checkbox label="To do" checked={lanes.todo} onCheckedChange={(on) => setLanes((l) => ({ ...l, todo: on }))} />
            <Checkbox label="In progress" checked={lanes.doing} onCheckedChange={(on) => setLanes((l) => ({ ...l, doing: on }))} />
            <Checkbox label="Done" checked={lanes.done} onCheckedChange={(on) => setLanes((l) => ({ ...l, done: on }))} />
          </div>
        </div>
      </States>
      <States label="Hint and error">
        <div className="bb-col">
          <Checkbox label="Post to the project channel" hint="Everyone in the project sees it." />
          <Checkbox
            label="I have checked the amounts"
            checked={agree}
            onCheckedChange={(on) => {
              setAgree(on);
              setTouched(true);
            }}
            onBlur={() => setTouched(true)}
            error={touched && !agree ? "Tick this to confirm the amounts before you submit." : undefined}
          />
        </div>
      </States>
      <States label="Choice cards">
        <div className="bb-col w-full sm:w-80">
          <Checkbox
            label="Browser notifications"
            description="Mentions, DMs and approvals, even when the tab is closed."
            icon={Bell}
            defaultChecked
          />
          <Checkbox label="Daily email digest" description="One summary at 18:00 Dhaka time." icon={AtSign} tone="attention" />
          <Checkbox
            label="Weekly finance summary"
            description="Superadmin only."
            icon={Lock}
            tone="role-superadmin"
            disabled
          />
        </div>
      </States>
    </Specimen>
  );
}

function RadioSpecimen() {
  const [method, setMethod] = useState("app");
  const [audience, setAudience] = useState<string | undefined>(undefined);
  const [audienceTouched, setAudienceTouched] = useState(false);

  return (
    <Specimen name="Radio" note="design/components/standard/Radio. Arrow keys move the choice.">
      <States label="Choice cards">
        <RadioGroup legend="Second step for sign-in" value={method} onValueChange={setMethod} className="w-full sm:w-[340px]">
          <Radio value="app" label="Authenticator app" description="Recommended. Works offline, codes change every 30 seconds." icon={Lock} />
          <Radio value="email" label="Email code" description="A 6-digit code sent to your work email." icon={AtSign} tone="attention" />
        </RadioGroup>
      </States>
      <States label="Plain, uncontrolled">
        <RadioGroup legend="Entity" defaultValue="solutions">
          <Radio value="solutions" label="Solutions" />
          <Radio value="lab" label="Lab" />
          <Radio value="both" label="Both" />
        </RadioGroup>
        <RadioGroup legend="View" defaultValue="board" orientation="horizontal" hint="Saved for this project only.">
          <Radio value="board" label="Board" />
          <Radio value="list" label="List" />
          <Radio value="calendar" label="Calendar" />
        </RadioGroup>
      </States>
      <States label="Error and disabled">
        <RadioGroup
          legend="Invitees"
          required
          value={audience}
          onValueChange={(v) => {
            setAudience(v);
            setAudienceTouched(true);
          }}
          onBlur={() => setAudienceTouched(true)}
          error={audienceTouched && !audience ? "Choose who gets the invite." : undefined}
        >
          <Radio value="project" label="Everyone in the project" />
          <Radio value="members" label="Specific members" />
        </RadioGroup>
        <RadioGroup legend="Entity (locked)" defaultValue="lab" disabled>
          <Radio value="solutions" label="Solutions" icon={Building2} description="Client work." />
          <Radio value="lab" label="Lab" icon={FlaskConical} tone="role-researcher" description="Research projects." />
        </RadioGroup>
        <RadioGroup legend="Seat" defaultValue="member">
          <Radio value="member" label="Member" />
          <Radio value="admin" label="Admin (Superadmin decides)" disabled />
        </RadioGroup>
      </States>
    </Specimen>
  );
}

function SwitchSpecimen() {
  const [twoStep, setTwoStep] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);

  return (
    <Specimen name="Switch" note="design/components/standard/Switch. Applies at once; no Save button.">
      <States label="On, off, disabled">
        <div className="bb-col">
          <Switch label="Clear clutter" defaultChecked />
          <Switch label="Focus mode" />
          <Switch label="Sync calendar (admin only)" disabled />
          <Switch label="Audit trail" defaultChecked disabled />
        </div>
      </States>
      <States label="Setting rows">
        <div className="bb-panel w-full sm:w-[440px]">
          <SettingRow title="Browser notifications" description="Mentions, DMs and approvals." icon={Bell} tone="attention" defaultChecked />
          <SettingRow title="Quiet hours" description="22:00 to 08:00 Dhaka time." icon={Clock} tone="role-researcher" defaultChecked />
          <SettingRow
            title="Two-step sign-in"
            description={twoStep ? "On. Codes come from your authenticator app." : "Needs an authenticator app or email codes."}
            icon={Lock}
            checked={twoStep}
            onCheckedChange={(on) => {
              if (on) setSetupOpen(true);
              else setTwoStep(false);
            }}
          />
          <SettingRow title="Team directory" description="Your admin manages this setting." icon={Users} disabled />
        </div>
        {setupOpen && (
          <div className="bb-col w-full gap-2 sm:w-[440px]">
            <span className="bb-muted">Turning this on needs setup first. It switches on when setup is done.</span>
            <div className="bb-row">
              <Button
                variant="solid"
                onClick={() => {
                  setTwoStep(true);
                  setSetupOpen(false);
                }}
              >
                Finish setup
              </Button>
              <Button variant="ghost" onClick={() => setSetupOpen(false)}>
                Cancel setup
              </Button>
            </div>
          </div>
        )}
      </States>
    </Specimen>
  );
}

function SliderSpecimen() {
  const [volume, setVolume] = useState(30);
  return (
    <Specimen name="Slider" note="design/components/standard/Slider. Applies live while dragging.">
      <States label="With end icons and value">
        <Slider
          aria-label="Volume"
          value={volume}
          onValueChange={setVolume}
          startIcon={Minus}
          endIcon={Plus}
          formatValue={(v) => `${v}%`}
          valueText={(v) => `${v} percent`}
          className="w-full sm:w-80"
        />
      </States>
      <States label="Visible label and hint">
        <Slider
          label="Message sounds"
          hint="Plays on mentions and DMs."
          defaultValue={60}
          step={10}
          startIcon={Minus}
          endIcon={Plus}
          formatValue={(v) => `${v}%`}
          valueText={(v) => `${v} percent`}
          className="w-full sm:w-80"
        />
      </States>
      <States label="Disabled">
        <Slider aria-label="Alert volume" defaultValue={80} disabled startIcon={Minus} endIcon={Plus} formatValue={(v) => `${v}%`} className="w-full sm:w-80" />
      </States>
    </Specimen>
  );
}

const GOOD_CODE = "123456";

function CodeInputSpecimen() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [ok, setOk] = useState(false);
  const [tries, setTries] = useState(3);
  const [code, setCode] = useState("");

  const check = (entered: string) => {
    setBusy(true);
    setError(undefined);
    setTimeout(() => {
      setBusy(false);
      if (entered === GOOD_CODE) {
        setOk(true);
        return;
      }
      const left = tries - 1;
      setTries(left);
      setError(
        left > 0
          ? `That code did not work. ${left === 1 ? "1 try" : `${left} tries`} left.`
          : "That code did not work. Use an email code or a recovery code instead.",
      );
    }, 900);
  };

  return (
    <Specimen name="CodeInput" note={`design/components/standard/CodeInput. Try ${GOOD_CODE}, or any other code for the error.`}>
      <States label="Interactive">
        <CodeInput
          label="Enter the 6-digit code from your authenticator app"
          value={code}
          onChange={(v) => {
            setCode(v);
            if (v) setError(undefined);
            setOk(false);
          }}
          onComplete={check}
          busy={busy}
          error={error}
          success={ok ? "Code accepted. Signing you in..." : undefined}
          disabled={tries === 0}
          fallback={
            <>
              <a className="bb-link" href="#codeinput">
                Use an email code instead
              </a>
              <a className="bb-link" href="#codeinput">
                Use a recovery code
              </a>
            </>
          }
        />
      </States>
      <States label="Partly filled, with hint">
        <CodeInput label="Email code" defaultValue="481" hint="Sent to nadia@big-matrix.com. It expires in 10 minutes." />
      </States>
      <States label="Checking, accepted">
        <CodeInput label="Checking" defaultValue="481207" busy />
        <CodeInput label="Accepted" defaultValue="481207" success="Code accepted." />
      </States>
      <States label="Wrong code, disabled">
        <CodeInput label="Wrong code" error="That code did not work. 2 tries left." />
        <CodeInput label="Too many tries" disabled hint="Try again in 15 minutes." />
      </States>
    </Specimen>
  );
}

const MB = 1024 * 1024;
const RECEIPT_TYPES = [".pdf", ".jpg", ".jpeg", ".png"];

function FileDropSpecimen() {
  const [rows, setRows] = useState<FileDropItem[]>([
    { id: "r1", name: "receipt-dhaka-hotel.jpg", size: 2.4 * MB, type: "image/jpeg", status: "uploading", progress: 64 },
    { id: "r2", name: "invoice-sensors.pdf", size: 380 * 1024, type: "application/pdf", status: "done" },
    { id: "r3", name: "quote-lab-sensors.pdf", size: 1.1 * MB, type: "application/pdf", status: "error", error: "Upload failed. Check your connection, then retry." },
    { id: "r4", name: "scan-0042.heic", size: 3.2 * MB, type: "image/heic", status: "error", error: "HEIC is not supported. Save as JPG.", retryable: false },
  ]);
  const timers = useRef(new Map<string, ReturnType<typeof setInterval>>());

  useEffect(() => {
    const running = timers.current;
    return () => running.forEach(clearInterval);
  }, []);

  const upload = (id: string) => {
    clearInterval(timers.current.get(id));
    const timer = setInterval(() => {
      setRows((prev) =>
        prev.map((r) => {
          if (r.id !== id) return r;
          const progress = Math.min(100, (r.progress ?? 0) + 12);
          if (progress >= 100) {
            clearInterval(timers.current.get(id));
            return { ...r, status: "done", progress: 100 };
          }
          return { ...r, progress };
        }),
      );
    }, 300);
    timers.current.set(id, timer);
  };

  const drop = (id: string) => {
    clearInterval(timers.current.get(id));
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  return (
    <Specimen name="FileDrop" note="design/components/standard/FileDrop. Drop or browse; HEIC or over 10 MB shows the error row.">
      <States label="Uploads driven by the page">
        <FileDrop
          className="w-full sm:w-[340px]"
          title="Drop the receipt here"
          accept={RECEIPT_TYPES}
          acceptLabel="PDF, JPG or PNG"
          maxSize={10 * MB}
          multiple
          photo
          files={rows}
          onFiles={(files) => {
            const added = files.map<FileDropItem>((f, i) => ({
              id: `u${Date.now()}-${i}`,
              name: f.name,
              size: f.size,
              type: f.type,
              status: "uploading",
              progress: 0,
            }));
            setRows((prev) => [...prev, ...added]);
            added.forEach((a) => upload(a.id));
          }}
          onRemove={drop}
          onCancel={drop}
          onRetry={(id) => {
            setRows((prev) => prev.map((r) => (r.id === id ? { ...r, status: "uploading", progress: 0, error: undefined } : r)));
            upload(id);
          }}
        />
      </States>
      <States label="Chosen files listed by the component">
        <FileDrop className="w-full sm:w-[340px]" title="Drop documents here" accept={[".pdf", ".docx"]} maxSize={25 * MB} multiple />
      </States>
      <States label="Error and disabled">
        <FileDrop
          className="w-full sm:w-[340px]"
          title="Drop the receipt here"
          accept={RECEIPT_TYPES}
          acceptLabel="PDF, JPG or PNG"
          maxSize={10 * MB}
          error="Add the receipt to submit this expense."
        />
        <FileDrop className="w-full sm:w-[340px]" title="Drop the receipt here" acceptLabel="PDF, JPG or PNG" maxSize={10 * MB} disabled />
      </States>
    </Specimen>
  );
}
