export const SETTINGS_SECTIONS = [
  { id: "profile", label: "Profile", description: "Photo, name, phone and title" },
  { id: "documents", label: "Documents", description: "Letters, certificates and payslips issued to you, and your files" },
  { id: "appearance", label: "Appearance", description: "Theme, light or dark, and sounds" },
  { id: "notifications", label: "Notifications", description: "What reaches you, and where" },
  { id: "calendar", label: "Calendar", description: "Meetings and deadlines in Google Calendar" },
  { id: "voice", label: "Voice and video", description: "Microphone, camera, push to talk and calls" },
  { id: "sessions", label: "Sessions", description: "Devices signed in to your account" },
  { id: "security", label: "Security", description: "Password, 2FA and recovery codes" },
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]["id"];

export const DEFAULT_SECTION: SettingsSection = "profile";

/** The section named in `?tab=`, or null when it is missing or unknown. */
export function parseSection(value: string | null | undefined): SettingsSection | null {
  return SETTINGS_SECTIONS.find((s) => s.id === value)?.id ?? null;
}
