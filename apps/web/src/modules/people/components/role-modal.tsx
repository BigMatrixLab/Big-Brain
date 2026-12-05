"use client";

import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { CircleCheck, Pencil, Plus, TriangleAlert } from "lucide-react";
import type { Level, RoleInput, RoleSummary } from "@big-brain/types";
import { Alert, Button, Modal, Radio, RadioGroup, RoleBadge, RoleName, TextField, cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import {
  DARK_BACKGROUND,
  LIGHT_BACKGROUND,
  NAME_CONTRAST,
  checkRoleColor,
  formatRatio,
  normaliseHex,
  type ContrastSide,
  type RoleColorCheck,
} from "../lib/contrast";
import { LEVEL_LABEL, LEVELS } from "../lib/labels";
import { ROLE_COLOR_PRESETS } from "../lib/role-colors";

export interface RoleModalProps {
  open: boolean;
  onClose: () => void;
  /** The role to edit, or null to create one. */
  role: RoleSummary | null;
  onSaved: (role: RoleSummary, created: boolean) => void;
}

interface Draft {
  name: string;
  color: string;
  defaultLevel: Level;
}

const NEW_ROLE: Draft = { name: "", color: ROLE_COLOR_PRESETS[0]?.hex ?? "", defaultLevel: "member" };

/** Create or edit a role: name, colour with a contrast check, default level. Superadmin only. */
export function RoleModal({ open, onClose, role, onSaved }: RoleModalProps) {
  const formId = useId();
  const [draft, setDraft] = useState<Draft>(NEW_ROLE);
  const [hexText, setHexText] = useState(NEW_ROLE.color);
  const [nameError, setNameError] = useState<string>();
  const [hexError, setHexError] = useState<string>();
  const [save, saving] = useAction((input: RoleInput) => (role ? api.people.updateRole(role.id, input) : api.people.createRole(input)));

  useEffect(() => {
    if (!open) return;
    const start = role ? { name: role.name, color: role.color, defaultLevel: role.defaultLevel } : NEW_ROLE;
    setDraft(start);
    setHexText(start.color);
    setNameError(undefined);
    setHexError(undefined);
    saving.reset();
    // Reset only when the modal opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, role]);

  const check = useMemo(() => checkRoleColor(draft.color), [draft.color]);

  const pickColor = (hex: string) => {
    setDraft((d) => ({ ...d, color: hex }));
    setHexText(hex);
    setHexError(undefined);
  };

  const typeHex = (text: string) => {
    setHexText(text);
    const hex = normaliseHex(text);
    if (hex && text.trim().replace(/^#?/, "#").length === 7) {
      setDraft((d) => ({ ...d, color: hex }));
      setHexError(undefined);
    }
  };

  const blurHex = () => {
    const hex = normaliseHex(hexText);
    if (!hex) {
      setHexError("Enter a hex code with six digits, such as #0e7490.");
      return;
    }
    pickColor(hex);
  };

  const nameProblem = (name: string) => (name.trim() ? undefined : "Enter a role name, such as Data Analyst.");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const problem = nameProblem(draft.name);
    setNameError(problem);
    const hex = normaliseHex(hexText);
    if (!hex) setHexError("Enter a hex code with six digits, such as #0e7490.");
    if (problem || !hex) return;
    const saved = await save({ name: draft.name.trim(), color: hex, defaultLevel: draft.defaultLevel });
    if (saved) onSaved(saved, role === null);
  };

  const serverError = saving.error;
  const serverField = serverError?.code === "conflict" ? "name" : (serverError?.details.field as string | undefined);
  const sample = draft.name.trim() || "Role name";
  const previewRole = { name: sample, color: check?.hex ?? draft.color };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={role ? `Edit ${role.name}` : "Create a role"}
      icon={role ? Pencil : Plus}
      className="bb-cardsheet sm:w-[560px]"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" type="submit" form={formId} busy={saving.busy} busyLabel="Saving...">
            {role ? "Save role" : "Create role"}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-5">
        {serverError && !serverField ? (
          <Alert tone="danger" title="Could not save the role" urgent>
            {serverError.message}
          </Alert>
        ) : null}
        <TextField
          label="Role name"
          value={draft.name}
          maxLength={40}
          onValueChange={(name) => {
            setDraft((d) => ({ ...d, name }));
            if (nameError && !nameProblem(name)) setNameError(undefined);
          }}
          onBlur={() => setNameError(nameProblem(draft.name))}
          error={nameError ?? (serverField === "name" ? serverError?.message : undefined)}
          hint="What people do: Researcher, Software Developer."
          data-autofocus
        />

        <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
          <legend className="bb-label mb-2.5 p-0">Colour</legend>
          <div role="radiogroup" aria-label="Preset colours" className="flex flex-wrap gap-2">
            {ROLE_COLOR_PRESETS.map((preset) => {
              const selected = check?.hex === preset.hex;
              return (
                <label
                  key={preset.hex}
                  title={`${preset.name} ${preset.hex}`}
                  className={cx(
                    "relative grid size-9 cursor-pointer place-content-center rounded-pill border border-separator has-focus-visible:shadow-focus pointer-coarse:size-11",
                    selected && "outline-2 outline-offset-2 outline-text outline-solid",
                  )}
                  style={{ background: preset.hex }}
                >
                  <input
                    type="radio"
                    name={`${formId}-preset`}
                    value={preset.hex}
                    checked={selected}
                    onChange={() => pickColor(preset.hex)}
                    aria-label={`${preset.name}, ${preset.hex}`}
                    className="absolute inset-0 m-0 cursor-pointer opacity-0"
                  />
                </label>
              );
            })}
          </div>
          <div className="flex items-end gap-3">
            <span
              className="mb-1 size-9 shrink-0 rounded-control border border-separator"
              style={{ background: check?.hex ?? "transparent" }}
              aria-hidden
            />
            <TextField
              label="Hex code"
              className="max-w-48 flex-1"
              inputClassName="bb-mono"
              value={hexText}
              maxLength={7}
              spellCheck={false}
              autoComplete="off"
              onValueChange={typeHex}
              onBlur={blurHex}
              error={hexError ?? (serverField === "color" ? serverError?.message : undefined)}
            />
          </div>
          {check ? <ContrastCheck check={check} sample={sample} onUse={pickColor} /> : null}
        </fieldset>

        <RadioGroup
          legend="Default level"
          orientation="horizontal"
          value={draft.defaultLevel}
          onValueChange={(v) => setDraft((d) => ({ ...d, defaultLevel: v as Level }))}
          hint="Suggested when inviting someone with this role. It does not change anyone's current level."
        >
          {LEVELS.map((level) => (
            <Radio key={level} value={level} label={LEVEL_LABEL[level]} />
          ))}
        </RadioGroup>

        <div className="flex flex-wrap items-center gap-2">
          <span className="bb-muted type-meta">Badge preview</span>
          <RoleBadge role={previewRole} level={draft.defaultLevel} />
        </div>
        {role && role.peopleCount > 0 ? (
          <p className="bb-muted type-meta m-0">
            Changes show at once for the {role.peopleCount} {role.peopleCount === 1 ? "person" : "people"} with this role.
          </p>
        ) : null}
      </form>
    </Modal>
  );
}

function Verdict({ side }: { side: ContrastSide }) {
  return side.passes ? (
    <span className="inline-flex items-center gap-1 text-success">
      <CircleCheck className="bb-ico" aria-hidden />
      Passes
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-attention">
      <TriangleAlert className="bb-ico" aria-hidden />
      Too low
    </span>
  );
}

function Swatch({ hex }: { hex: string }) {
  return <span className="inline-block size-3 rounded-pill border border-separator align-middle" style={{ background: hex }} aria-hidden />;
}

/**
 * A sample name on the light and the dark surface, each with its contrast
 * ratio and a pass or fail word, then advice with a better shade.
 */
function ContrastCheck({ check, sample, onUse }: { check: RoleColorCheck; sample: string; onUse: (hex: string) => void }) {
  const sides = [
    { key: "light", label: "On light", background: LIGHT_BACKGROUND, side: check.light },
    { key: "dark", label: "On dark", background: DARK_BACKGROUND, side: check.dark },
  ] as const;
  const { advice } = check;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" aria-live="polite">
        {sides.map(({ key, label, background, side }) => (
          <div key={key} className="flex flex-col gap-1.5">
            {/* Fixed light and dark samples: these mirror the two surfaces, whatever theme is showing. */}
            <div className="rounded-control border border-separator px-3 py-3" style={{ background }}>
              <RoleName name={sample} color={check.hex} />
            </div>
            <span className="type-meta flex flex-wrap items-center gap-x-2">
              <span className="text-text-muted">{label}</span>
              <span className="bb-mono text-text">{formatRatio(side.ratio)}</span>
              <Verdict side={side} />
            </span>
          </div>
        ))}
      </div>

      {advice.kind === "too-light" ? (
        <Alert
          tone="attention"
          title="Hard to read on light backgrounds"
          actions={
            <Button size="sm" onClick={() => onUse(advice.suggestion)}>
              <Swatch hex={advice.suggestion} />
              Use darker shade {advice.suggestion}
            </Button>
          }
        >
          Names in this colour reach {formatRatio(check.light.ratio)} on light backgrounds and need {NAME_CONTRAST}:1. A darker shade keeps the hue.
        </Alert>
      ) : null}
      {advice.kind === "too-dark" ? (
        <Alert
          tone="attention"
          title="Hard to read in dark mode"
          actions={
            <Button size="sm" onClick={() => onUse(advice.suggestion)}>
              <Swatch hex={advice.suggestion} />
              Use lighter shade {advice.suggestion}
            </Button>
          }
        >
          Names reach {formatRatio(check.dark.ratio)} on dark backgrounds. A lighter shade reaches {formatRatio(advice.suggestionDark)} there and still passes on light.
        </Alert>
      ) : null}
      {advice.kind === "passes-light" ? (
        <p className="bb-muted type-meta m-0">
          Passes on light. No single colour reaches {NAME_CONTRAST}:1 on both light and dark, so light, the default, comes first.
        </p>
      ) : null}
    </div>
  );
}
