import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "../lib/cx";
import { useFieldId } from "../lib/use-id";
import { describedBy, disabledLook, IconTile, type IconTone } from "./shared";

export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "role" | "children"> {
  /** Visible label after the switch. Without it, pass aria-label or aria-labelledby. */
  label?: ReactNode;
  onCheckedChange?: (checked: boolean) => void;
  /** Words for the on and off readout (shown by FUI, hidden by Standard). */
  stateLabels?: { on: string; off: string };
}

/**
 * On or off for settings that apply at once; never pair with a Save button.
 * Native checkbox with role="switch". Spec: design/components/standard/Switch.
 */
export const Switch = forwardRef<HTMLInputElement, SwitchProps>(function Switch(
  { label, checked, defaultChecked, onCheckedChange, onChange, stateLabels = { on: "On", off: "Off" }, className, style, ...rest },
  ref,
) {
  const [inner, setInner] = useState(Boolean(defaultChecked));
  const on = checked !== undefined ? checked : inner;

  return (
    <label className={cx("bb-switch", disabledLook, className)} style={style}>
      <input
        ref={ref}
        type="checkbox"
        role="switch"
        className="disabled:cursor-not-allowed"
        {...rest}
        checked={on}
        aria-checked={on}
        onChange={(event) => {
          const next = event.currentTarget.checked;
          if (checked === undefined) setInner(next);
          onChange?.(event);
          onCheckedChange?.(next);
        }}
      />
      <span className="bb-switch__state fui:uppercase" aria-hidden>
        {on ? stateLabels.on : stateLabels.off}
      </span>
      {label !== undefined && <span>{label}</span>}
    </label>
  );
});

export interface SettingRowProps extends Omit<SwitchProps, "label" | "title"> {
  /** Names the setting, not the action ("Sounds", not "Turn on sounds"). */
  title: ReactNode;
  /** One line of help. */
  description?: ReactNode;
  icon?: LucideIcon;
  tone?: IconTone;
}

/**
 * Setting row: icon tile, title, one line of help, switch on the right.
 * Stack rows inside a Panel. Spec: design/components/standard/Switch.
 * If switching on needs more input (2FA), keep it controlled and only set
 * `checked` once that flow is done.
 */
export const SettingRow = forwardRef<HTMLInputElement, SettingRowProps>(function SettingRow(
  { title, description, icon, tone = "accent", className, style, id, ...rest },
  ref,
) {
  const inputId = useFieldId(id);
  return (
    <div className={cx("bb-setting flex min-w-0 items-center gap-3", disabledLook, className)} style={style}>
      {icon && <IconTile icon={icon} tone={tone} />}
      <span className="bb-setting__body flex-1">
        <span className="bb-setting__title" id={`${inputId}-title`}>
          {title}
        </span>
        {description !== undefined && (
          <>
            <br />
            <span className="bb-setting__text" id={`${inputId}-text`}>
              {description}
            </span>
          </>
        )}
      </span>
      <Switch
        ref={ref}
        id={inputId}
        aria-labelledby={`${inputId}-title`}
        {...rest}
        aria-describedby={describedBy(description !== undefined && `${inputId}-text`, rest["aria-describedby"])}
      />
    </div>
  );
});
