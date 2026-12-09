export const SETTINGS_SECTIONS = [
  { id: "profile", label: "Profile", description: "Photo, name, phone and title" },
  { id: "appearance", label: "Appearance", description: "Theme, light or dark, sounds and message box" },
  { id: "notifications", label: "Notifications", description: "What reaches you, and where" },
  { id: "voice", label: "Voice and video", description: "Microphone, camera and calls" },
  { id: "sessions", label: "Sessions", description: "Devices signed in to your account" },
  { id: "security", label: "Security", description: "Password, 2FA and recovery codes" },
  { id: "clips", label: "Clips", description: "Your clips, storage and playback" },
  { id: "signature", label: "Signature", description: "The image printed on documents you sign" },
] as const;

/** Sections only a Superadmin sees. The API enforces it too. */
export const SUPERADMIN_SECTIONS: readonly SettingsSection[] = ["signature"];

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]["id"];

export const DEFAULT_SECTION: SettingsSection = "profile";

/** The section named in `?tab=`, or null when it is missing or unknown. */
export function parseSection(value: string | null | undefined): SettingsSection | null {
  return SETTINGS_SECTIONS.find((s) => s.id === value)?.id ?? null;
}
