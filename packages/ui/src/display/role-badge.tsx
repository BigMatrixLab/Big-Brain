import type { CSSProperties } from "react";
import { ShieldCheck } from "lucide-react";
import { cx } from "../lib/cx";
import { Avatar, roleStyle, type AvatarPresence } from "./avatar";

/** Permission level, same values as `Level` in @big-brain/types. */
export type RoleBadgeLevel = "member" | "admin" | "superadmin";

/** The parts of a `Role` from @big-brain/types that the badge needs. */
export interface RoleLike {
  name: string;
  /** Hex colour from the API. */
  color: string;
}

const LEVEL_WORD: Record<RoleBadgeLevel, string | null> = { member: null, admin: "Admin", superadmin: "Superadmin" };

export interface RoleBadgeProps {
  /** Role from the API: its name is the badge text, its colour tints the badge. */
  role: RoleLike;
  /** Admin and Superadmin show a shield after the role, with the level as hidden text and tooltip. */
  level?: RoleBadgeLevel;
  className?: string;
  style?: CSSProperties;
}

/** Role pill tinted with the role colour. Colour is never the only cue: the role name is the text. Spec: design/components/standard/RoleBadge. */
export function RoleBadge({ role, level = "member", className, style }: RoleBadgeProps) {
  const levelWord = LEVEL_WORD[level];
  return (
    <span className={cx("bb-role", className)} style={roleStyle(role.color, style)}>
      <span className="bb-role__name" title={role.name}>{role.name}</span>
      {levelWord && (
        <span className="bb-role__admin" title={levelWord}>
          <ShieldCheck className="bb-ico" aria-hidden />
          <span className="bb-sr">{levelWord}</span>
        </span>
      )}
    </span>
  );
}

export interface RoleNameProps {
  name: string;
  /** Role colour from the API. */
  color?: string;
  className?: string;
}

/** A person's name in their role colour (`bb-name`). Pair with a RoleBadge where role matters. */
export function RoleName({ name, color, className }: RoleNameProps) {
  return (
    <span className={cx("bb-name", className)} style={roleStyle(color)}>
      {name}
    </span>
  );
}

export interface PersonIdentityProps {
  name: string;
  role: RoleLike;
  level?: RoleBadgeLevel;
  avatarUrl?: string;
  presence?: AvatarPresence;
  /** Skip the badge in dense tables; keep it in chat, people lists and approvals. */
  showBadge?: boolean;
  className?: string;
}

/** Avatar, coloured name and role badge in one row, as used in chat, people lists and approvals. */
export function PersonIdentity({ name, role, level, avatarUrl, presence, showBadge = true, className }: PersonIdentityProps) {
  return (
    <span className={cx("bb-row gap-2", className)}>
      <Avatar name={name} color={role.color} src={avatarUrl} size="sm" presence={presence} />
      <RoleName name={name} color={role.color} />
      {showBadge && <RoleBadge role={role} level={level} />}
    </span>
  );
}
