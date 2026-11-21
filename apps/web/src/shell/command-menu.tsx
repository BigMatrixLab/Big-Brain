"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { BookOpen, FolderKanban, History, ReceiptText, Search, SearchX, SunMoon, UserPlus } from "lucide-react";
import { Avatar, cx, Kbd, Modal, Spinner, useToast } from "@big-brain/ui";
import type { Person } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { navFor, routes, secondaryNav } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { useAppearance } from "@/shared/theme/theme-provider";
import { parseRecent, pushRecent, rankCommands } from "./lib/command-search";
import { useShell } from "./shell-context";
import { readLocal, SHELL_KEYS, writeLocal } from "./storage";

type GroupId = "recent" | "pages" | "actions" | "people";

const GROUP_TITLES: Record<GroupId, string> = {
  recent: "Recent",
  pages: "Pages",
  actions: "Actions",
  people: "People",
};

interface CommandItem {
  /** Stable id, also stored in the recent list: "page:/projects/", "action:new-project", "person:usr_x". */
  id: string;
  label: string;
  group: Exclude<GroupId, "recent">;
  icon?: LucideIcon;
  leading?: ReactNode;
  /** Muted text after the label. */
  hint?: string;
  keywords?: string;
  href?: string;
  run?: () => void;
}

const PAGE_KEYWORDS: Record<string, string> = {
  Home: "start overview",
  Dashboard: "entity overview stats",
  Projects: "boards kanban cards",
  Chat: "messages channels dm",
  Meetings: "calendar schedule",
  "Log Book": "weekly log",
  Finance: "money expenses funds salary payroll payslips",
  People: "team directory staff",
  "Audit log": "history changes",
  Notifications: "alerts inbox",
  Settings: "profile documents letters certificates files appearance theme security sessions",
};

/** Ctrl+K command menu: go to a page, run an action or open a person. */
export function CommandMenu() {
  const { overlay, close } = useShell();
  const open = overlay === "command";
  return (
    <Modal open={open} onClose={close} title="Search" icon={Search} className="w-[600px]">
      {open ? <CommandMenuBody onDone={close} /> : null}
    </Modal>
  );
}

function CommandMenuBody({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const { viewer, can } = useViewer();
  const { theme, setTheme } = useAppearance();
  const { toast } = useToast();
  const id = useId();
  const listId = `${id}-list`;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>(() => parseRecent(readLocal(SHELL_KEYS.recentCommands)));
  const listRef = useRef<HTMLDivElement>(null);
  const showPeople = can("admin");
  const people = useResource<Person[]>(() => (showPeople ? api.people.list() : Promise.resolve([])), [showPeople]);

  const items = useMemo<CommandItem[]>(() => {
    const pages: CommandItem[] = [...navFor(viewer), ...secondaryNav].map((item) => ({
      id: `page:${item.label}`,
      label: item.label,
      group: "pages",
      icon: item.icon,
      keywords: PAGE_KEYWORDS[item.label],
      href: item.href,
    }));
    const otherTheme = theme === "fui" ? "standard" : "fui";
    const otherThemeName = otherTheme === "fui" ? "FUI" : "Standard";
    const actions: CommandItem[] = [];
    if (can("admin")) {
      actions.push({ id: "action:new-project", label: "New project", group: "actions", icon: FolderKanban, keywords: "create add", href: `${routes.projects}?new=1` });
    }
    if (!viewer.logBookExempt) {
      actions.push({ id: "action:submit-log", label: "Submit Log Book", group: "actions", icon: BookOpen, keywords: "write weekly log entry", href: routes.logBook });
    }
    actions.push({ id: "action:new-expense", label: "New expense request", group: "actions", icon: ReceiptText, keywords: "finance money claim reimburse", href: `${routes.expenseRequests}?new=1` });
    if (can("superadmin")) {
      actions.push({ id: "action:invite", label: "Invite person", group: "actions", icon: UserPlus, keywords: "add user people account", href: `${routes.people}?invite=1` });
    }
    actions.push({
      id: "action:switch-theme",
      label: "Switch theme",
      hint: `To ${otherThemeName}`,
      group: "actions",
      icon: SunMoon,
      keywords: "appearance fui standard dark light",
      run: () => {
        setTheme(otherTheme);
        toast({ title: `Theme changed to ${otherThemeName}`, onUndo: () => setTheme(theme) });
      },
    });
    const persons: CommandItem[] =
      people.status === "ready"
        ? people.data
            .filter((p) => p.status === "active")
            .map((p) => ({
              id: `person:${p.id}`,
              label: p.name,
              group: "people",
              leading: <Avatar name={p.name} color={p.role.color} src={p.avatarUrl} size="sm" />,
              hint: p.role.name,
              keywords: `${p.role.name} ${p.email}`,
              href: routes.person(p.id),
            }))
        : [];
    return [...pages, ...actions, ...persons];
  }, [viewer, can, theme, setTheme, toast, people]);

  const sections = useMemo(() => {
    const q = query.trim();
    if (!q) {
      const byId = new Map(items.map((item) => [item.id, item]));
      const recentItems = recent.map((rid) => byId.get(rid)).filter((item): item is CommandItem => Boolean(item)).slice(0, 5);
      return [
        { group: "recent" as GroupId, items: recentItems },
        { group: "actions" as GroupId, items: items.filter((i) => i.group === "actions") },
        { group: "pages" as GroupId, items: items.filter((i) => i.group === "pages") },
      ].filter((s) => s.items.length > 0);
    }
    const ranked = rankCommands(items, q);
    return (["pages", "actions", "people"] as const)
      .map((group) => ({ group: group as GroupId, items: ranked.filter((i) => i.group === group).slice(0, group === "people" ? 6 : 8) }))
      .filter((s) => s.items.length > 0);
  }, [items, recent, query]);

  const flat = sections.flatMap((s) => s.items.map((item) => ({ item, key: `${s.group}-${item.id}` })));
  const activeIndex = Math.min(active, Math.max(0, flat.length - 1));
  const activeKey = flat[activeIndex]?.key;
  const optionId = (key: string) => `${id}-opt-${key.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

  useEffect(() => {
    if (!activeKey) return;
    document.getElementById(optionId(activeKey))?.scrollIntoView({ block: "nearest" });
    // optionId is derived from id only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey]);

  const runItem = (item: CommandItem) => {
    const next = pushRecent(recent, item.id);
    setRecent(next);
    writeLocal(SHELL_KEYS.recentCommands, JSON.stringify(next));
    onDone();
    if (item.href) router.push(item.href);
    else item.run?.();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (flat.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((activeIndex + step + flat.length) % flat.length);
    } else if (event.key === "Home" && event.ctrlKey) {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End" && event.ctrlKey) {
      event.preventDefault();
      setActive(Math.max(0, flat.length - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const entry = flat[activeIndex];
      if (entry) runItem(entry.item);
    }
  };

  let index = -1;
  return (
    <div className="-mx-1 flex flex-col gap-3">
      <div className="bb-search w-full">
        <Search className="bb-ico" aria-hidden />
        <input
          data-autofocus
          className="bb-input"
          type="text"
          role="combobox"
          aria-label="Search pages, actions and people"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeKey ? optionId(activeKey) : undefined}
          placeholder={showPeople ? "Search pages, actions and people" : "Search pages and actions"}
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </div>

      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label="Results"
        className="max-h-[min(420px,55dvh)] overflow-y-auto"
      >
        {sections.map((section) => {
          const headingId = `${id}-${section.group}`;
          return (
            <div key={section.group} role="group" aria-labelledby={headingId} className="pb-2">
              <div id={headingId} role="presentation" className="bb-label bb-menu__group flex items-center gap-1.5 px-2.5 pt-1.5 pb-1">
                {section.group === "recent" ? <History className="size-3" aria-hidden /> : null}
                {GROUP_TITLES[section.group]}
              </div>
              {section.items.map((item) => {
                index += 1;
                const i = index;
                const key = `${section.group}-${item.id}`;
                const selected = i === activeIndex;
                const Icon = item.icon;
                return (
                  <div
                    key={key}
                    id={optionId(key)}
                    role="option"
                    aria-selected={selected}
                    className={cx("bb-menu__item cursor-pointer", selected && "is-active")}
                    onPointerMove={() => i !== activeIndex && setActive(i)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => runItem(item)}
                  >
                    {item.leading ?? (Icon ? <Icon className="bb-ico" aria-hidden /> : null)}
                    <span className="min-w-0 truncate">{item.label}</span>
                    {item.hint ? <span className="bb-muted min-w-0 truncate text-[12px]">{item.hint}</span> : null}
                  </div>
                );
              })}
            </div>
          );
        })}

        {query.trim() && showPeople && people.status === "loading" ? (
          <div className="px-2.5 py-2">
            <Spinner label={<span className="bb-muted text-[13px]">Loading people</span>} />
          </div>
        ) : null}

        {flat.length === 0 && !(showPeople && people.status === "loading") ? (
          <div className="flex flex-col items-center gap-2 px-4 py-8 text-center" role="status">
            <span className="bb-empty__icon" aria-hidden>
              <SearchX className="bb-ico" aria-hidden />
            </span>
            <p className="bb-section m-0 text-[15px]">No results for &ldquo;{query.trim()}&rdquo;</p>
            <p className="bb-muted m-0 text-[13px]">
              Check the spelling, or try a page name such as Projects or Log Book.
            </p>
          </div>
        ) : null}

        {showPeople && people.status === "error" && query.trim() ? (
          <p className="bb-muted m-0 px-2.5 py-2 text-[13px]" role="status">
            Could not load people. Pages and actions still work.
          </p>
        ) : null}
      </div>

      <div className="bb-muted flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-separator pt-3 text-[12px]" aria-hidden>
        <span className="inline-flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> to move
        </span>
        <span className="inline-flex items-center gap-1">
          <Kbd>Enter</Kbd> to open
        </span>
        <span className="inline-flex items-center gap-1">
          <Kbd>Esc</Kbd> to close
        </span>
      </div>
    </div>
  );
}
