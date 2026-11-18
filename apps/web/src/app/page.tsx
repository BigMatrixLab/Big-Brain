"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { CircleAlert, RotateCcw, ShieldCheck, Users } from "lucide-react";
import {
  ApiError,
  getMockSettings,
  setMockSettings,
  subscribeMockSettings,
  type MockScenario,
} from "@big-brain/api-client";
import type { Level, Person } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { useAppearance } from "@/shared/theme/theme-provider";
import type { Mode, Theme } from "@/shared/theme/appearance";

// Step 0 scaffold page (HANDOFF.md). The inline pieces below are stand-ins
// until packages/ui has the real SegmentedControl, Panel, Button and EmptyState.

export default function ScaffoldPage() {
  const { theme, mode, setTheme, setMode } = useAppearance();
  const mock = useSyncExternalStore(subscribeMockSettings, getMockSettings, getMockSettings);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <header className="flex flex-col gap-1">
        <p className="type-label text-text-label fui:uppercase">Step 0 scaffold</p>
        <h1 className="type-page-title text-text">Big Brain</h1>
        <p className="type-body text-text-muted">
          Switch the theme and mode, then use the mock switch to see loading, empty and error states.
        </p>
      </header>

      <Panel title="Appearance">
        <div className="flex flex-col gap-5 sm:flex-row sm:gap-8">
          <Setting label="Theme">
            <SegmentedControl<Theme>
              label="Theme"
              value={theme}
              onChange={setTheme}
              options={[
                { value: "standard", label: "Standard" },
                { value: "fui", label: "FUI" },
              ]}
            />
          </Setting>
          <Setting label="Mode" hint={theme === "fui" ? "FUI is dark only." : "Auto follows your device."}>
            <SegmentedControl<Mode>
              label="Mode"
              value={mode}
              onChange={setMode}
              disabled={theme === "fui"}
              options={[
                { value: "auto", label: "Auto" },
                { value: "light", label: "Light" },
                { value: "dark", label: "Dark" },
              ]}
            />
          </Setting>
        </div>
      </Panel>

      <Panel
        title="People"
        meta={api.mode === "mock" ? "Mock data" : "Live data"}
        actions={
          api.mode === "mock" ? (
            <SegmentedControl<MockScenario>
              label="Mock scenario"
              value={mock.scenario}
              onChange={(scenario) => setMockSettings({ scenario })}
              options={[
                { value: "normal", label: "Normal" },
                { value: "empty", label: "Empty" },
                { value: "error", label: "Error" },
              ]}
            />
          ) : null
        }
      >
        <PeopleList scenario={mock.scenario} />
      </Panel>
    </main>
  );
}

type LoadState = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; people: Person[] };

function PeopleList({ scenario }: { scenario: MockScenario }) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const request = useRef(0);

  const load = useCallback(() => {
    const id = ++request.current;
    setState({ status: "loading" });
    api.people
      .list()
      .then((people) => id === request.current && setState({ status: "ready", people }))
      .catch((error: unknown) => {
        if (id !== request.current) return;
        const message = error instanceof ApiError ? error.message : "Something went wrong.";
        setState({ status: "error", message });
      });
  }, []);

  useEffect(load, [load, scenario]);

  if (state.status === "loading") {
    return (
      <ul aria-busy="true" aria-label="Loading people" className="flex flex-col">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex items-center gap-3 border-b border-separator py-3 last:border-b-0">
            <span className="size-8 shrink-0 animate-pulse rounded-pill bg-surface-raised" />
            <span className="flex flex-1 flex-col gap-1.5">
              <span className="h-3.5 w-40 animate-pulse rounded-chip bg-surface-raised" />
              <span className="h-3 w-56 animate-pulse rounded-chip bg-surface-raised" />
            </span>
          </li>
        ))}
      </ul>
    );
  }

  if (state.status === "error") {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center">
        <CircleAlert aria-hidden className="size-6 text-danger" />
        <div className="flex flex-col gap-1">
          <p className="type-panel-title text-text">Could not load people</p>
          <p className="type-meta text-text-muted">{state.message}</p>
        </div>
        <Button onClick={load} icon={<RotateCcw aria-hidden className="size-4" />}>
          Retry
        </Button>
      </div>
    );
  }

  if (state.people.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-8 text-center">
        <Users aria-hidden className="size-6 text-text-muted" />
        <div className="flex flex-col gap-1">
          <p className="type-panel-title text-text">No people yet</p>
          <p className="type-meta text-text-muted">People appear here once they accept their invite.</p>
        </div>
        <Button variant="solid" onClick={() => setMockSettings({ scenario: "normal" })}>
          Show sample people
        </Button>
      </div>
    );
  }

  return (
    <ul className="flex flex-col">
      {state.people.map((person) => (
        <li key={person.id} className="flex items-center gap-3 border-b border-separator py-3 last:border-b-0">
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-pill bg-accent-soft type-label text-accent-text"
          >
            {initials(person.name)}
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="type-ui truncate font-semibold text-text">{person.name}</span>
            <span className="type-meta truncate text-text-muted">{person.email}</span>
          </span>
          <span className="hidden flex-col items-end sm:flex">
            <span className="type-meta text-text">{person.role.name}</span>
            <LevelLabel level={person.level} />
          </span>
        </li>
      ))}
    </ul>
  );
}

const LEVEL_NAMES: Record<Level, string> = { member: "Member", admin: "Admin", superadmin: "Superadmin" };

function LevelLabel({ level }: { level: Level }) {
  return (
    <span className="type-label inline-flex items-center gap-1 text-text-muted fui:uppercase">
      {level !== "member" && <ShieldCheck aria-hidden className="size-3.5" />}
      {LEVEL_NAMES[level]}
    </span>
  );
}

function initials(name: string): string {
  const parts = name.replace(/^Dr\s+/, "").split(/\s+/);
  return parts
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("");
}

/* ---------- Temporary stand-ins for packages/ui ---------- */

function Panel({
  title,
  meta,
  actions,
  children,
}: {
  title: string;
  meta?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-card border border-separator bg-surface shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-3.5 pb-1.5 fui:border-b fui:border-separator fui:px-3 fui:py-2">
        <div className="flex items-baseline gap-2">
          <h2 className="type-panel-title text-text fui:type-label fui:uppercase fui:text-text-muted">{title}</h2>
          {meta && <span className="type-label text-text-muted fui:font-code">{meta}</span>}
        </div>
        {actions}
      </div>
      <div className="px-4 pt-2 pb-4 fui:p-4">{children}</div>
    </section>
  );
}

function Setting({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="type-label text-text-label fui:uppercase">{label}</span>
      {children}
      {hint && <span className="type-meta text-text-muted">{hint}</span>}
    </div>
  );
}

function Button({
  children,
  onClick,
  icon,
  variant = "secondary",
}: {
  children: ReactNode;
  onClick: () => void;
  icon?: ReactNode;
  variant?: "solid" | "secondary";
}) {
  const look =
    variant === "solid"
      ? "bg-accent text-on-accent border-transparent fui:bg-accent-soft fui:text-accent fui:border-accent"
      : "bg-surface text-text border-separator shadow-card hover:bg-surface-raised fui:border-control-border";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`type-ui inline-flex h-9 items-center gap-2 rounded-control border px-4 font-semibold transition-[filter,background-color] hover:brightness-[0.97] active:scale-[0.98] fui:rounded-none fui:font-heading fui:uppercase fui:tracking-[0.08em] ${look}`}
    >
      {icon}
      {children}
    </button>
  );
}

interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: T;
  options: SegmentOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const index = options.findIndex((option) => option.value === value);
    const next = (index + step + options.length) % options.length;
    const option = options[next];
    if (!option) return;
    onChange(option.value);
    buttons.current[next]?.focus();
  }

  return (
    <div
      role="group"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="inline-flex w-fit gap-0.5 rounded-control bg-surface-raised p-0.5 fui:gap-0 fui:border fui:border-control-border fui:bg-transparent fui:p-0"
    >
      {options.map((option, i) => {
        const pressed = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            aria-pressed={pressed}
            disabled={disabled}
            tabIndex={pressed ? 0 : -1}
            onClick={() => onChange(option.value)}
            className="h-7 rounded-chip px-3 text-[13px] font-medium text-text-muted transition-colors hover:text-text disabled:cursor-not-allowed disabled:opacity-[var(--opacity-disabled)] aria-pressed:bg-surface aria-pressed:font-semibold aria-pressed:text-text aria-pressed:shadow-card fui:h-8 fui:rounded-none fui:border-r fui:border-control-border fui:font-heading fui:text-[12px] fui:font-semibold fui:tracking-[0.08em] fui:uppercase fui:last:border-r-0 fui:aria-pressed:bg-accent-soft fui:aria-pressed:text-accent fui:aria-pressed:shadow-none"
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
