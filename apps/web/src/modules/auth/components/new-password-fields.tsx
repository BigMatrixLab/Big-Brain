"use client";

import type { CSSProperties } from "react";
import { CircleCheck, CircleDashed, Lock } from "lucide-react";
import { TextField } from "@big-brain/ui";
import { confirmPasswordError, newPasswordError, passwordRules, passwordStrength } from "../lib/password";
import { useField, type FieldState } from "../lib/use-field";

/** The new password and its confirmation, with checks that read each other. */
export function useNewPasswordFields() {
  const password = useField("", newPasswordError);
  const confirm = useField("", (value) => confirmPasswordError(password.value, value));
  return { password, confirm };
}

/** Strength bars with a word, so colour is never the only signal. */
export function StrengthMeter({ password }: { password: string }) {
  const strength = passwordStrength(password);
  return (
    <div className="flex items-center gap-3">
      <div
        aria-hidden
        className="bb-strength flex-1"
        style={{ "--tone": `var(--${strength.tone})` } as CSSProperties}
      >
        {[0, 1, 2, 3].map((i) => (
          <i key={i} className={i < strength.score ? "on" : undefined} />
        ))}
      </div>
      <span className="type-meta w-20 shrink-0 text-right text-text-muted" aria-live="polite">
        {strength.label ? (
          <>
            <span className="bb-sr">Password strength: </span>
            {strength.label}
          </>
        ) : null}
      </span>
    </div>
  );
}

/** Rules checklist under the field. */
export function PasswordChecklist({ password, id }: { password: string; id?: string }) {
  return (
    <ul className="bb-checklist" id={id} aria-label="Password rules">
      {passwordRules(password).map((rule) => (
        <li key={rule.id} className={rule.met ? "is-met" : undefined}>
          {rule.met ? <CircleCheck className="bb-ico" aria-hidden /> : <CircleDashed className="bb-ico" aria-hidden />}
          {rule.label}
          <span className="bb-sr">{rule.met ? ", met" : ", not met yet"}</span>
        </li>
      ))}
    </ul>
  );
}

export interface NewPasswordFieldsProps {
  password: FieldState;
  confirm: FieldState;
  /** Account email, given to password managers as the username. */
  username?: string;
  passwordLabel?: string;
  disabled?: boolean;
}

/** New password (with show/hide, Caps Lock, strength and rules) and confirm. */
export function NewPasswordFields({ password, confirm, username, passwordLabel = "New password", disabled }: NewPasswordFieldsProps) {
  return (
    <>
      {username ? (
        // Lets password managers save the new password against the right account.
        <input type="email" name="username" autoComplete="username" value={username} readOnly hidden />
      ) : null}
      <div className="flex flex-col gap-2">
        <TextField
          {...password.props}
          label={passwordLabel}
          type="password"
          icon={Lock}
          name="new-password"
          autoComplete="new-password"
          aria-describedby="new-password-rules"
          disabled={disabled}
        />
        <StrengthMeter password={password.value} />
        <PasswordChecklist password={password.value} id="new-password-rules" />
      </div>
      <TextField
        {...confirm.props}
        label="Confirm new password"
        type="password"
        icon={Lock}
        name="confirm-password"
        autoComplete="new-password"
        disabled={disabled}
      />
    </>
  );
}
