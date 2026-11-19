"use client";

import { useEffect, useRef, useState } from "react";
import { CloudCheck, Moon, RotateCcw, Sun, SunMoon, Volume2, VolumeX } from "lucide-react";
import type { AppearancePrefs } from "@big-brain/types";
import { Button, LoadingRegion, Panel, Radio, RadioGroup, SegmentedControl, SettingRow, SkeletonItem, Spinner } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { useAppearance } from "@/shared/theme/theme-provider";
import type { Mode, Theme } from "@/shared/theme/appearance";
import { themePreviewSrc } from "../lib/theme-previews";

const THEMES: Array<{ value: Theme; label: string; text: string }> = [
  { value: "standard", label: "Standard", text: "Calm and rounded, with an amber accent. Light, dark or follows your device." },
  { value: "fui", label: "FUI", text: "Futuristic HUD, with chamfered grey panels and signal green. Dark only." },
];

const MODES: Array<{ value: Mode; label: string; icon: typeof Sun }> = [
  { value: "auto", label: "Auto", icon: SunMoon },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

/**
 * Theme, mode and sounds. Each change applies at once on this device (through
 * useAppearance) and is saved to the profile, so other devices pick it up.
 */
export function AppearanceSection() {
  const { theme, mode, setTheme, setMode } = useAppearance();
  const profile = useResource(() => api.people.appearance(), []);
  const [save, saving] = useAction((prefs: AppearancePrefs) => api.people.saveAppearance(prefs));
  const [sounds, setSounds] = useState<boolean | null>(null);
  const [savedOnce, setSavedOnce] = useState(false);
  const last = useRef<AppearancePrefs | null>(null);

  useEffect(() => {
    if (profile.status === "ready") setSounds(profile.data.sounds);
  }, [profile.status, profile.data]);

  const persist = async (prefs: AppearancePrefs) => {
    last.current = prefs;
    const saved = await save(prefs);
    if (saved) setSavedOnce(true);
  };

  const chooseTheme = (next: Theme) => {
    setTheme(next);
    void persist({ theme: next, mode, sounds: sounds ?? false });
  };
  const chooseMode = (next: Mode) => {
    setMode(next);
    void persist({ theme, mode: next, sounds: sounds ?? false });
  };
  const chooseSounds = (next: boolean) => {
    setSounds(next);
    void persist({ theme, mode, sounds: next });
  };

  const isFui = theme === "fui";

  return (
    <div className="flex flex-col gap-5">
      <Panel title="Theme and mode" icon={SunMoon} headingLevel={3} meta={<SaveStatus busy={saving.busy} error={saving.error?.message} saved={savedOnce} onRetry={() => last.current && void persist(last.current)} />}>
        <div className="flex flex-col gap-6">
          <RadioGroup legend="Theme" value={theme} onValueChange={(v) => chooseTheme(v as Theme)} className="[&_.bb-col]:grid [&_.bb-col]:grid-cols-1 [&_.bb-col]:gap-3 sm:[&_.bb-col]:grid-cols-2">
            {THEMES.map((t) => (
              <Radio
                key={t.value}
                value={t.value}
                label={t.label}
                className="h-full items-start"
                description={
                  <span className="flex flex-col gap-2.5">
                    <span>{t.text}</span>
                    <img
                      src={themePreviewSrc(t.value)}
                      alt=""
                      aria-hidden
                      width={200}
                      height={120}
                      className="block h-auto w-full max-w-60 rounded-control border border-separator"
                    />
                  </span>
                }
              />
            ))}
          </RadioGroup>

          <div className="flex flex-col gap-2">
            <span className="bb-label">
              Light or dark
            </span>
            <SegmentedControl
              label="Light or dark"
              value={isFui ? "dark" : mode}
              onValueChange={chooseMode}
              options={MODES.map((m) => ({ ...m, disabled: isFui }))}
              className="self-start"
            />
            <p className="bb-muted type-meta m-0">
              {isFui
                ? "FUI is dark only. Your Standard choice is kept for when you switch back."
                : mode === "auto"
                  ? "Auto follows your device's light or dark setting."
                  : `Always ${mode}, whatever your device is set to.`}
            </p>
          </div>
        </div>
      </Panel>

      <Panel title="Interface sounds" icon={sounds ? Volume2 : VolumeX} headingLevel={3}>
        {profile.status === "loading" ? (
          <LoadingRegion label="Loading your sound setting">
            <SkeletonItem />
          </LoadingRegion>
        ) : profile.status === "error" ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span role="alert" className="type-ui text-danger">Could not load your sound setting. {profile.error.message}</span>
            <Button size="sm" variant="secondary" icon={RotateCcw} onClick={profile.reload}>
              Retry
            </Button>
          </div>
        ) : (
          <SettingRow
            icon={sounds ? Volume2 : VolumeX}
            title="Sounds"
            description={isFui ? "FUI's own sound set for actions and alerts. Switch off to mute." : "Soft sounds for success, messages and errors."}
            checked={Boolean(sounds)}
            onCheckedChange={chooseSounds}
          />
        )}
        <p className="bb-muted type-meta m-0 pt-3">Sound effects people send in chat play only when you tap them.</p>
      </Panel>
    </div>
  );
}

function SaveStatus({ busy, error, saved, onRetry }: { busy: boolean; error?: string; saved: boolean; onRetry: () => void }) {
  if (busy) return <Spinner label="Saving to your profile" />;
  if (error) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2 text-danger">
        <span role="alert">Not saved to your profile</span>
        <Button size="sm" variant="ghost" icon={RotateCcw} onClick={onRetry}>
          Retry
        </Button>
      </span>
    );
  }
  if (!saved) return null;
  return (
    <span role="status" className="inline-flex items-center gap-1">
      <CloudCheck className="bb-ico" aria-hidden />
      Saved to your profile
    </span>
  );
}
