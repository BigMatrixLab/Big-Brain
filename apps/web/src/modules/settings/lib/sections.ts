export const SETTINGS_SECTIONS = [
  { id: "profile", label: "Profile", description: "Photo, name, phone and title" },
  { id: "appearance", label: "Appearance", description: "Theme, light or dark, and sounds" },
  { id: "notifications", label: "Notifications", description: "What reaches you, and where" },
  { id: "voice", label: "Voice and video", description: "Microphone, camera and calls" },
  { id: "sessions", label: "Sessions", description: "Devices signed in to your account" },
  { id: "security", label: "Security", description: "Password, 2FA and recovery codes" },
  { id: "library", label: "Library categories", description: "Categories for Document Hub library files", minLevel: "admin" },
  { id: "storage", label: "Storage", description: "Space used, file list and export", minLevel: "superadmin" },
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]["id"];

/** Sections only some people see (`minLevel`). The API still enforces what each one does. */
export function sectionVisible(section: (typeof SETTINGS_SECTIONS)[number], can: (level: "admin" | "superadmin") => boolean): boolean {
  return !("minLevel" in section) || can(section.minLevel);
}

export const DEFAULT_SECTION: SettingsSection = "profile";

/** The section named in `?tab=`, or null when it is missing or unknown. */
export function parseSection(value: string | null | undefined): SettingsSection | null {
  return SETTINGS_SECTIONS.find((s) => s.id === value)?.id ?? null;
}
