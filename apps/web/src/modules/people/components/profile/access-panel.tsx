"use client";

import { Building2, FlaskConical, ShieldCheck } from "lucide-react";
import type { EntityId, Level, PersonAccount, RoleSummary } from "@big-brain/types";
import { Panel, RoleBadge, Select, cx, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { EntityList, LevelLabel } from "../person-badges";
import { LEVEL_LABEL, LEVELS, entityWords, needsTwoFactor, shortName } from "../../lib/labels";
import { errorMessage } from "./profile-parts";

export function AccessPanel({ person, roles, canEdit, onChanged }: { person: PersonAccount; roles: RoleSummary[]; canEdit: boolean; onChanged: (p: PersonAccount) => void }) {
  const { toast } = useToast();
  const first = shortName(person.name);
  const [setRole, roleState] = useAction((roleId: string) => api.people.setRole(person.id, roleId));
  const [setLevel, levelState] = useAction((level: Level) => api.people.setLevel(person.id, level));
  const [setEntities, entityState] = useAction((ids: EntityId[]) => api.people.setEntities(person.id, ids));

  if (!canEdit) {
    return (
      <Panel title="Role and access" icon={ShieldCheck}>
        <dl className="bb-logfacts">
          <div>
            <dt>Role</dt>
            <dd>
              <RoleBadge role={person.role} level={person.level} />
            </dd>
          </div>
          <div>
            <dt>Level</dt>
            <dd>
              <LevelLabel level={person.level} />
            </dd>
          </div>
          <div>
            <dt>Entities</dt>
            <dd>
              <EntityList ids={person.entityIds} />
            </dd>
          </div>
        </dl>
      </Panel>
    );
  }

  const undo = (run: () => Promise<PersonAccount>) => async () => {
    try {
      onChanged(await run());
    } catch (error) {
      toast({ tone: "danger", title: "Could not undo", description: errorMessage(error) });
    }
  };

  const changeRole = async (roleId: string) => {
    const before = person.role;
    const next = await setRole(roleId);
    if (!next) return;
    onChanged(next);
    toast({
      title: `Role changed to ${next.role.name}`,
      onUndo: undo(() => api.people.setRole(person.id, before.id)),
    });
  };

  const changeLevel = async (level: Level) => {
    const before = person.level;
    const next = await setLevel(level);
    if (!next) return;
    onChanged(next);
    toast({
      title: `${first} is now ${LEVEL_LABEL[level] === "Admin" ? "an Admin" : `a ${LEVEL_LABEL[level]}`}`,
      description: needsTwoFactor(level) && !next.twoFactorEnabled ? `${first} must set up 2FA at next sign-in.` : undefined,
      onUndo: undo(() => api.people.setLevel(person.id, before)),
    });
  };

  const toggleEntity = async (entity: EntityId, on: boolean) => {
    const before = person.entityIds;
    const ids = on ? [...before, entity] : before.filter((e) => e !== entity);
    const next = await setEntities(ids);
    if (!next) return;
    onChanged(next);
    toast({
      title: `${first} now belongs to ${entityWords(next.entityIds)}`,
      onUndo: undo(() => api.people.setEntities(person.id, before)),
    });
  };

  const levelWarning =
    needsTwoFactor(person.level) && !person.twoFactorEnabled ? `${LEVEL_LABEL[person.level]}s must use 2FA. ${first} will be asked to set it up at next sign-in.` : undefined;
  const roleOptions = roles.length > 0 ? roles.map((r) => ({ value: r.id, label: r.name })) : [{ value: person.role.id, label: person.role.name }];
  const onlyEntity = person.entityIds.length === 1 ? person.entityIds[0] : undefined;

  return (
    <Panel title="Role and access" icon={ShieldCheck} meta="Changes apply at once">
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Role"
            value={person.role.id}
            options={roleOptions}
            disabled={roleState.busy}
            onChange={(e) => void changeRole(e.currentTarget.value)}
            error={roleState.error?.message}
            hint="Their job title and the colour of their name."
          />
          <Select
            label="Permission level"
            value={person.level}
            options={LEVELS.map((l) => ({ value: l, label: LEVEL_LABEL[l] }))}
            disabled={levelState.busy}
            onChange={(e) => void changeLevel(e.currentTarget.value as Level)}
            error={levelState.error?.message}
            warning={levelState.error ? undefined : levelWarning}
            hint="Admin and Superadmin must sign in with 2FA."
          />
        </div>
        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="bb-label mb-2.5 p-0">Entities</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="group" aria-label="Entities">
            {(
              [
                ["solutions", "Company", Building2, "var(--chart-2)"],
                ["lab", "Lab", FlaskConical, "var(--chart-4)"],
              ] as const
            ).map(([entity, word, Icon, colour]) => {
              const on = person.entityIds.includes(entity);
              const locked = onlyEntity === entity;
              return (
                <button
                  key={entity}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  aria-disabled={locked || entityState.busy || undefined}
                  title={locked ? "Everyone needs at least one entity" : undefined}
                  className={cx("bb-entitytile", on && "is-on", locked && "is-locked")}
                  style={{ ["--ent" as string]: colour }}
                  onClick={() => {
                    if (!locked && !entityState.busy) void toggleEntity(entity, !on);
                  }}
                >
                  <span className="bb-entitytile__swatch" aria-hidden>
                    <Icon className="bb-ico" aria-hidden />
                  </span>
                  <span className="bb-entitytile__name">{word}</span>
                  {locked ? <span className="bb-entitytile__note">Required</span> : null}
                  <span className="bb-entitytile__check" aria-hidden />
                </button>
              );
            })}
          </div>          <p className="bb-muted type-meta m-0">
            {entityState.error ? entityState.error.message : "At least one. Decides which projects, finance and documents they see."}
          </p>
        </fieldset>
      </div>
    </Panel>
  );
}
