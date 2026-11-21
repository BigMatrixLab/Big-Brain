"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Building2, CircleAlert, FlaskConical, Mail, SendHorizontal, ShieldCheck, Stamp, UserPlus } from "lucide-react";
import type { EntityId, Level, PersonAccount, RoleSummary } from "@big-brain/types";
import { Alert, Button, Checkbox, Modal, Radio, RadioGroup, Select, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { LEVEL_DESCRIPTION, LEVEL_LABEL, LEVELS, needsTwoFactor } from "../lib/labels";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface Draft {
  name: string;
  email: string;
  roleId: string;
  level: Level;
  entityIds: EntityId[];
}

const EMPTY: Draft = { name: "", email: "", roleId: "", level: "member", entityIds: [] };

type Errors = Partial<Record<keyof Draft, string>>;

function validate(draft: Draft): Errors {
  const errors: Errors = {};
  if (!draft.name.trim()) errors.name = "Enter the person's full name.";
  if (!EMAIL.test(draft.email.trim())) errors.email = "Enter a work email, such as name@big-matrix.com.";
  if (!draft.roleId) errors.roleId = "Choose a role. You can create a new one on the Roles page.";
  if (draft.entityIds.length === 0) errors.entityIds = "Choose Solutions, Lab or both.";
  return errors;
}

export interface InviteModalProps {
  open: boolean;
  onClose: () => void;
  roles: RoleSummary[];
  /**
   * Called with the new account. `withLetter`: the email is held so an offer or appointment
   * letter can be issued first; the invite goes out with a link to it.
   */
  onInvited: (person: PersonAccount, withLetter: boolean) => void;
}

/** Invite a person: name, email, role, level, entities and, optionally, an offer or appointment letter. Superadmin only. */
export function InviteModal({ open, onClose, roles, onInvited }: InviteModalProps) {
  const formId = useId();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [touched, setTouched] = useState<Partial<Record<keyof Draft, boolean>>>({});
  const [withLetter, setWithLetter] = useState(false);
  const [send, sending] = useAction((input: Draft, letter: boolean) =>
    api.people.invite({ ...input, name: input.name.trim(), email: input.email.trim(), ...(letter ? { sendEmail: false } : {}) }),
  );

  useEffect(() => {
    if (open) {
      setDraft(EMPTY);
      setErrors({});
      setTouched({});
      setWithLetter(false);
      sending.reset();
    }
    // Reset only when the modal opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    const next = { ...draft, [key]: value };
    // Picking a role suggests its default level.
    if (key === "roleId") {
      const role = roles.find((r) => r.id === value);
      if (role) next.level = role.defaultLevel;
    }
    setDraft(next);
    // Clear an error as soon as it is fixed.
    if (errors[key] && !validate(next)[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const blur = (key: keyof Draft) => {
    setTouched((t) => ({ ...t, [key]: true }));
    setErrors((e) => ({ ...e, [key]: validate(draft)[key] }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = validate(draft);
    setErrors(found);
    setTouched({ name: true, email: true, roleId: true, entityIds: true });
    if (Object.values(found).some(Boolean)) return;
    const person = await send(draft, withLetter);
    if (person) onInvited(person, withLetter);
  };

  const toggleEntity = (id: EntityId, on: boolean) => {
    const next = on ? [...draft.entityIds, id] : draft.entityIds.filter((e) => e !== id);
    update("entityIds", next);
    setTouched((t) => ({ ...t, entityIds: true }));
  };

  const serverField = sending.error?.details.field as keyof Draft | undefined;
  const fieldError = (key: keyof Draft) => (touched[key] ? errors[key] : undefined) ?? (serverField === key ? sending.error?.message : undefined);
  const formError = sending.error && !serverField ? sending.error : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Invite a person"
      icon={UserPlus}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" type="submit" form={formId} icon={withLetter ? Stamp : SendHorizontal} busy={sending.busy} busyLabel={withLetter ? "Creating account..." : "Sending invite..."}>
            {withLetter ? "Continue to letter" : "Send invite"}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <p className="bb-muted m-0">They get an email with a one-time link to set their password and finish their profile.</p>
        {formError ? (
          <Alert tone="danger" title="Could not send the invite" urgent>
            {formError.message}
          </Alert>
        ) : null}
        <TextField
          label="Full name"
          autoComplete="off"
          value={draft.name}
          onValueChange={(v) => update("name", v)}
          onBlur={() => blur("name")}
          error={fieldError("name")}
          data-autofocus
        />
        <TextField
          label="Work email"
          type="email"
          icon={Mail}
          autoComplete="off"
          placeholder="name@big-matrix.com"
          value={draft.email}
          onValueChange={(v) => update("email", v)}
          onBlur={() => blur("email")}
          error={fieldError("email")}
        />
        <Select
          label="Role"
          placeholder="Choose a role"
          options={roles.map((r) => ({ value: r.id, label: r.name }))}
          value={draft.roleId}
          onChange={(e) => update("roleId", e.currentTarget.value)}
          onBlur={() => blur("roleId")}
          error={fieldError("roleId")}
          hint="The role is their job title and the colour of their name."
        />
        <RadioGroup legend="Permission level" value={draft.level} onValueChange={(v) => update("level", v as Level)}>
          {LEVELS.map((level) => (
            <Radio key={level} value={level} label={LEVEL_LABEL[level]} description={LEVEL_DESCRIPTION[level]} icon={level === "member" ? undefined : ShieldCheck} />
          ))}
        </RadioGroup>
        {needsTwoFactor(draft.level) ? (
          <Alert tone="attention" title="2FA will be required">
            {LEVEL_LABEL[draft.level]}s must set up two-factor sign-in before they can use Big Brain.
          </Alert>
        ) : null}
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0" aria-describedby={fieldError("entityIds") ? `${formId}-entities-error` : undefined}>
          <legend className="bb-label mb-2.5 p-0">Entities</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <Checkbox label={<EntityWord icon={Building2} word="Solutions" />} checked={draft.entityIds.includes("solutions")} onCheckedChange={(on) => toggleEntity("solutions", on)} />
            <Checkbox label={<EntityWord icon={FlaskConical} word="Lab" />} checked={draft.entityIds.includes("lab")} onCheckedChange={(on) => toggleEntity("lab", on)} />
          </div>
          {fieldError("entityIds") ? (
            <span id={`${formId}-entities-error`} className="bb-field__error flex items-start gap-1.5" role="alert">
              <CircleAlert className="bb-ico" aria-hidden />
              {fieldError("entityIds")}
            </span>
          ) : null}
        </fieldset>
        <Checkbox
          label="Issue an offer or appointment letter first"
          hint="You draft it, check it on the letterhead and issue it. Then the invite email goes out with a link to the letter."
          checked={withLetter}
          onCheckedChange={setWithLetter}
        />
      </form>
    </Modal>
  );
}

function EntityWord({ icon: Icon, word }: { icon: typeof Building2; word: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon className="bb-ico text-text-muted" aria-hidden />
      {word}
    </span>
  );
}
