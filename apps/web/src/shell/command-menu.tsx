"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, FolderKanban, History, ReceiptText, Search, SearchX, SunMoon, UserPlus } from "lucide-react";
import { Avatar, Kbd, Modal, Spinner, useToast } from "@big-brain/ui";
import type { Person } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { navFor, routes, secondaryNav } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { useAppearance } from "@/shared/theme/theme-provider";
import { CommandRow, KIND_ICONS, SearchStatusRows, type CommandItem } from "./command-rows";
import { groupResults, serverQuery } from "./lib/global-search";
import { parseRecent, pushRecent, rankCommands } from "./lib/command-search";
import { useShell } from "./shell-context";
import { readLocal, SHELL_KEYS, writeLocal } from "./storage";
import { useGlobalSearch } from "./use-global-search";

type GroupId = "recent" | "pages" | "actions" | "people";

const GROUP_TITLES: Record<GroupId, string> = {
  recent: "Recent",
  pages: "Pages",
  actions: "Actions",
  people: "People",
};

/** A heading and its rows. Local groups come first; server groups (see ./lib/global-search.ts) follow. */
interface Section {
  group: string;
  title: string;
  icon?: CommandItem["icon"];
  items: CommandItem[];
}

const PAGE_KEYWORDS: Record<string, string> = {
  Home: "start overview",
  Dashboard: "entity overview stats",
  Approvals: "approve decline pay expense requests leave inbox waiting",
  Projects: "boards kanban cards",
  Chat: "messages channels dm",
  Meetings: "calendar schedule",
  "Log Book": "weekly log",
  Finance: "money expenses funds salary",
  Documents: "letters certificates files",
  People: "team directory staff",
  "Audit log": "history changes",
  Notifications: "alerts inbox",
  Settings: "profile appearance theme security sessions",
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

  const localSections = useMemo<Section[]>(() => {
    const q = query.trim();
    const section = (group: GroupId, list: CommandItem[]): Section => ({ group, title: GROUP_TITLES[group], items: list });
    if (!q) {
      const byId = new Map(items.map((item) => [item.id, item]));
      const recentItems = recent.map((rid) => byId.get(rid)).filter((item): item is CommandItem => Boolean(item)).slice(0, 5);
      return [
        section("recent", recentItems),
        section("actions", items.filter((i) => i.group === "actions")),
        section("pages", items.filter((i) => i.group === "pages")),
      ].filter((s) => s.items.length > 0);
    }
    const ranked = rankCommands(items, q);
    return (["pages", "actions", "people"] as const)
      .map((group) => section(group, ranked.filter((i) => i.group === group).slice(0, group === "people" ? 6 : 8)))
      .filter((s) => s.items.length > 0);
  }, [items, recent, query]);

  // Server results come below the instant ones; a person already listed above is not shown twice.
  const search = useGlobalSearch(query);
  const sections = useMemo<Section[]>(() => {
    const listed = new Set(localSections.flatMap((s) => s.items).filter((i) => i.id.startsWith("person:")).map((i) => i.id.slice("person:".length)));
    const server = groupResults(search.results, listed).map(
      (g): Section => ({
        group: g.kind,
        title: g.title,
        icon: KIND_ICONS[g.kind],
        items: g.results.map((r) => ({ id: `result:${r.kind}:${r.id}`, label: r.title, group: g.kind, icon: KIND_ICONS[r.kind], hint: r.subtitle, href: r.href })),
      }),
    );
    return [...localSections, ...server];
  }, [localSections, search.results]);
  const searching = serverQuery(query) !== null;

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
    if (!item.id.startsWith("result:")) {
      const next = pushRecent(recent, item.id);
      setRecent(next);
      writeLocal(SHELL_KEYS.recentCommands, JSON.stringify(next));
    }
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
          aria-label="Search pages, actions, people and more"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeKey ? optionId(activeKey) : undefined}
          placeholder="Search pages, projects, cards, people and more"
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

      <div ref={listRef} className="max-h-[min(420px,55dvh)] overflow-y-auto">
        <div id={listId} role="listbox" aria-label="Results">
          {sections.map((section) => {
            const headingId = `${id}-${section.group}`;
            const HeadingIcon = section.icon;
            return (
              <div key={section.group} role="group" aria-labelledby={headingId} className="pb-2">
                <div id={headingId} role="presentation" className="bb-label bb-menu__group flex items-center gap-1.5 px-2.5 pt-1.5 pb-1">
                  {section.group === "recent" ? <History className="size-3" aria-hidden /> : null}
                  {HeadingIcon ? <HeadingIcon className="size-3" aria-hidden /> : null}
                  {section.title}
                </div>
                {section.items.map((item) => {
                  index += 1;
                  const i = index;
                  const key = `${section.group}-${item.id}`;
                  return <CommandRow key={key} domId={optionId(key)} item={item} selected={i === activeIndex} onHover={() => i !== activeIndex && setActive(i)} onRun={() => runItem(item)} />;
                })}
              </div>
            );
          })}
        </div>

        {searching && (search.status === "loading" || search.status === "error") ? <SearchStatusRows status={search.status} onRetry={search.retry} /> : null}

        {query.trim() && showPeople && people.status === "loading" ? (
          <div className="px-2.5 py-2">
            <Spinner label={<span className="bb-muted text-[13px]">Loading people</span>} />
          </div>
        ) : null}

        {flat.length === 0 && !(showPeople && people.status === "loading") && !(searching && (search.status === "loading" || search.status === "error")) ? (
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
