"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Archive, Ellipsis, FolderGit2, FolderInput, FolderKanban, Pencil, Plus, RefreshCw, SearchX, UserCog, X } from "lucide-react";
import { formatRelative } from "@big-brain/shared";
import type { GitOrganizerView, GitProject, GitRepository, GitRepositoryInput } from "@big-brain/types";
import { Alert, Button, cx, EmptyState, FilterSheet, IconButton, LoadingRegion, Menu, SearchField, Select, SelectControl, Skeleton, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { canUseGitOrganizerPage, routes } from "@/shared/nav/routes";
import { useQueryParams } from "@/shared/nav/use-query-params";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, PageError } from "@/shell/states";
import { AccessDialog } from "../components/access-dialog";
import { GitProjectDialog, MoveDialog, NoteDialog } from "../components/organizer-dialogs";
import { RepositoryRow } from "../components/repository-row";
import { ShelfRail } from "../components/shelf-rail";
import { useRepositoryDrop } from "../lib/drag";
import { activeFilters, countWords, draggedIds, ENVIRONMENT_LABEL, isFiltering, NO_FILTERS, placesOf, sectionsFor, SYNC_PROBLEM, VERSION_LABEL, type RepositoryFilters, type Section } from "../lib/organizer";

/** The organization's GitHub repositories, filed into git projects. Nothing here changes GitHub. */
export default function GitOrganizerPage() {
  const { viewer } = useViewer();
  return canUseGitOrganizerPage(viewer) ? <Organizer /> : <OrganizerNoAccess />;
}

function OrganizerNoAccess() {
  usePageTitle("Git Organizer");
  return <NoAccess>The Git Organizer is for the people a Superadmin gives it to. Ask a Superadmin if you need it.</NoAccess>;
}

type Dialog = { type: "access" } | { type: "project"; project: GitProject | null } | { type: "move"; ids: string[] } | { type: "note"; repository: GitRepository };

const message = (error: unknown) => (error instanceof Error ? error.message : "Try again in a moment.");

function Organizer() {
  const { toast } = useToast();
  const superadmin = useViewer().can("superadmin");
  const organizer = useResource(() => api.gitOrganizer.view(), []);
  const [params, updateParams] = useQueryParams();
  const [filters, setFilters] = useState<RepositoryFilters>(NO_FILTERS);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [refresh, refreshing] = useAction(() => api.gitOrganizer.refresh());

  const view = organizer.status === "ready" ? organizer.data : null;
  // A link to a git project that has gone shows everything.
  const wanted = params.get("project") ?? "all";
  const shelf = !view || wanted === "unsorted" || view.projects.some((p) => p.id === wanted) ? wanted : "all";
  const setShelf = (next: string) => {
    setSelected(new Set());
    updateParams({ project: next === "all" ? null : next });
  };
  const sections = useMemo(() => (view ? sectionsFor(view, shelf, filters) : []), [view, shelf, filters]);

  const setView = (update: (v: GitOrganizerView) => GitOrganizerView) => organizer.setData(update);
  const replaceRepository = (next: GitRepository) => setView((v) => ({ ...v, repositories: v.repositories.map((r) => (r.id === next.id ? next : r)) }));
  const placeHere = (ids: readonly string[], gitProjectId: string | null) => setView((v) => ({ ...v, repositories: v.repositories.map((r) => (ids.includes(r.id) ? { ...r, gitProjectId } : r)) }));

  const refreshNow = async () => {
    const next = await refresh();
    if (!next) return toast({ tone: "danger", title: "Not refreshed", description: "The server could not answer. Try again in a moment." });
    organizer.setData(next);
    if (!next.sync.problem) toast({ title: "List refreshed", description: `${countWords(next.repositories.length)} from ${next.organization}.` });
  };

  /** Optimistic; on error everything goes back and says so. */
  const move = async (ids: string[], gitProjectId: string | null) => {
    if (!view) return;
    const moving = view.repositories.filter((r) => ids.includes(r.id) && r.gitProjectId !== gitProjectId);
    if (moving.length === 0) return;
    const movingIds = moving.map((r) => r.id);
    const before = placesOf(view.repositories, movingIds);
    const putBack = () => before.forEach((back, place) => placeHere(back, place));
    placeHere(movingIds, gitProjectId);
    setSelected(new Set());
    try {
      await api.gitOrganizer.place(movingIds, gitProjectId);
    } catch (error) {
      putBack();
      return toast({ tone: "danger", title: "Not moved", description: message(error) });
    }
    const name = view.projects.find((p) => p.id === gitProjectId)?.name ?? "Unsorted";
    toast({
      title: `${moving.length === 1 ? moving[0]!.name : countWords(moving.length)} moved to ${name}`,
      onUndo: () => {
        putBack();
        Promise.all([...before].map(([place, back]) => api.gitOrganizer.place(back, place))).catch((error: unknown) => {
          organizer.reload();
          toast({ tone: "danger", title: "Could not undo the move", description: message(error) });
        });
      },
    });
  };

  const label = async (r: GitRepository, input: GitRepositoryInput) => {
    replaceRepository({ ...r, ...input });
    try {
      replaceRepository(await api.gitOrganizer.updateRepository(r.id, input));
    } catch (error) {
      replaceRepository(r);
      toast({ tone: "danger", title: `${r.name} not saved`, description: message(error) });
    }
  };

  const archive = async (project: GitProject) => {
    try {
      await api.gitOrganizer.archiveProject(project.id);
    } catch (error) {
      return toast({ tone: "danger", title: "Not archived", description: message(error) });
    }
    setShelf("all");
    setView((v) => ({
      ...v,
      projects: v.projects.filter((p) => p.id !== project.id),
      repositories: v.repositories.map((r) => (r.gitProjectId === project.id ? { ...r, gitProjectId: null } : r)),
    }));
    toast({
      title: `${project.name} archived`,
      description: "Its repositories are in Unsorted.",
      onUndo: () =>
        void api.gitOrganizer.restoreProject(project.id).then(
          (next) => organizer.setData(next),
          (error: unknown) => toast({ tone: "danger", title: "Could not bring it back", description: message(error) }),
        ),
    });
  };

  const saved = (project: GitProject, isNew: boolean) => {
    setView((v) => ({ ...v, projects: [...v.projects.filter((p) => p.id !== project.id), project].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })) }));
    if (isNew) toast({ title: `${project.name} created`, description: "Drag repositories onto it, or select some and choose Move to." });
  };

  const toggle = (id: string) =>
    setSelected((now) => {
      const next = new Set(now);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const shownCount = sections.reduce((n, s) => n + s.repositories.length, 0);
  // Only what is on screen moves: a filter may have hidden some of what was selected.
  const chosen = sections.flatMap((s) => s.repositories).filter((r) => selected.has(r.id));
  const chosenIds = new Set(chosen.map((r) => r.id));

  return (
    <>
      <PageHeader
        title="Git Organizer"
        description={
          view?.sync.lastSyncedAt
            ? (
              <>
                {view.organization} on GitHub, read {formatRelative(view.sync.lastSyncedAt)}.<span className="max-sm:hidden"> Organizing here changes nothing on GitHub.</span>
              </>
            )
            : "The organization's GitHub repositories, sorted into git projects. Organizing here changes nothing on GitHub."
        }
        actions={
          <>
            {/* Phones: one row, with the two lesser actions as icons. */}
            <span className="order-last flex gap-2 sm:hidden">
              {superadmin ? <IconButton icon={UserCog} label="Choose who has access" onClick={() => setDialog({ type: "access" })} /> : null}
              {view?.sync.configured ? (
                <IconButton className={cx(refreshing.busy && "[&_svg]:animate-spin")} icon={RefreshCw} label={refreshing.busy ? "Refreshing the list" : "Refresh the list"} disabled={refreshing.busy} onClick={() => void refreshNow()} />
              ) : null}
            </span>
            {superadmin ? (
              <Button className="max-sm:hidden" icon={UserCog} onClick={() => setDialog({ type: "access" })}>
                Access
              </Button>
            ) : null}
            {view?.sync.configured ? (
              <Button className="max-sm:hidden" icon={RefreshCw} busy={refreshing.busy} busyLabel="Refreshing..." onClick={() => void refreshNow()}>
                Refresh
              </Button>
            ) : null}
            <Button variant="solid" icon={Plus} disabled={!view} onClick={() => setDialog({ type: "project", project: null })}>
              New git project
            </Button>
          </>
        }
      />
      {organizer.status === "error" ? (
        <PageError error={organizer.error} onRetry={organizer.reload} title="Could not load the Git Organizer" />
      ) : !view ? (
        <OrganizerSkeleton />
      ) : (
        <div className="flex flex-col gap-4">
          {!view.sync.configured ? (
            <Alert tone="attention" title="Not connected to GitHub yet">
              Set the GITHUB_TOKEN secret on the API Worker. The steps are in docs/12-deployment/git-organizer.md.
            </Alert>
          ) : view.sync.problem ? (
            <Alert tone="attention" title="The list may be out of date">
              {SYNC_PROBLEM[view.sync.problem]}
            </Alert>
          ) : null}

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6">
            <ShelfRail view={view} shelf={shelf} onShelf={setShelf} onDrop={(ids, id) => void move(ids, id)} />
            <div className={cx("flex min-w-0 flex-col gap-4", chosen.length > 0 && "max-md:pb-20")}>
              <Filters view={view} filters={filters} onChange={setFilters} />
              {/* Phones: above the tab bar, in reach of the thumb. At the top it slid under the toolbar. */}
              {chosen.length > 0 ? (
                <div role="region" aria-label="Selected repositories" className="sticky top-2 z-10 flex flex-wrap max-md:fixed max-md:inset-x-4 max-md:top-auto max-md:bottom-[calc(--spacing(17)+env(safe-area-inset-bottom))] items-center gap-2 rounded-card border border-solid border-separator bg-surface p-2 pl-4 shadow-card">
                  <span className="type-ui mr-auto font-semibold" role="status">
                    {countWords(chosen.length)} selected
                  </span>
                  <Button size="sm" icon={FolderInput} onClick={() => setDialog({ type: "move", ids: [...chosenIds] })}>
                    Move to...
                  </Button>
                  <span className="sm:hidden">
                    <IconButton size="sm" icon={X} label="Clear selection" onClick={() => setSelected(new Set())} />
                  </span>
                  <Button className="max-sm:hidden" size="sm" variant="ghost" icon={X} onClick={() => setSelected(new Set())}>
                    Clear selection
                  </Button>
                </div>
              ) : null}
              {view.repositories.length === 0 && shelf === "all" && view.projects.length === 0 ? (
                <EmptyState icon={FolderGit2} title="No repositories yet" panel>
                  {view.sync.configured ? "Press Refresh to read the list from GitHub." : "They appear here once GitHub is connected."}
                </EmptyState>
              ) : shownCount === 0 && isFiltering(filters) ? (
                <EmptyState icon={SearchX} title="No repositories match" panel action={<Button onClick={() => setFilters({ ...NO_FILTERS, sort: filters.sort })}>Clear filters</Button>}>
                  Try another word, or clear the filters.
                </EmptyState>
              ) : (
                sections.map((s) => (
                  <ShelfSection
                    key={s.project?.id ?? "unsorted"}
                    section={s}
                    tight={shelf === "all"}
                    onDrop={(ids) => void move(ids, s.project?.id ?? null)}
                    onEdit={(project) => setDialog({ type: "project", project })}
                    onArchive={(project) => void archive(project)}
                  >
                    {s.repositories.map((r) => (
                      <RepositoryRow
                        key={r.id}
                        repository={r}
                        selected={selected.has(r.id)}
                        onSelect={() => toggle(r.id)}
                        dragIds={() => draggedIds(r.id, chosenIds)}
                        onMove={() => setDialog({ type: "move", ids: [r.id] })}
                        onNote={() => setDialog({ type: "note", repository: r })}
                        onLabel={(input) => void label(r, input)}
                      />
                    ))}
                  </ShelfSection>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {dialog?.type === "access" ? (
        <AccessDialog
          onClose={() => setDialog(null)}
          onSaved={(next) => toast({ title: "Access saved", description: `${next.people.length} ${next.people.length === 1 ? "person has" : "people have"} access besides you.` })}
        />
      ) : null}
      {dialog?.type === "project" ? <GitProjectDialog project={dialog.project} onClose={() => setDialog(null)} onSaved={(p) => saved(p, dialog.project === null)} /> : null}
      {dialog?.type === "move" && view ? (
        <MoveDialog repositories={view.repositories.filter((r) => dialog.ids.includes(r.id))} projects={view.projects} onClose={() => setDialog(null)} onMove={(to) => void move(dialog.ids, to)} />
      ) : null}
      {dialog?.type === "note" ? (
        <NoteDialog
          repository={dialog.repository}
          onClose={() => setDialog(null)}
          onSave={async (note) => {
            const next = await api.gitOrganizer.updateRepository(dialog.repository.id, { note });
            replaceRepository(next);
            return next;
          }}
        />
      ) : null}
    </>
  );
}

/** `tight`: on phones an empty git project is one line, so the list is not a stack of empty boxes. */
function ShelfSection({ section, tight, onDrop, onEdit, onArchive, children }: { section: Section; tight: boolean; onDrop: (ids: string[]) => void; onEdit: (p: GitProject) => void; onArchive: (p: GitProject) => void; children: React.ReactNode }) {
  const { project, repositories } = section;
  const drop = useRepositoryDrop(onDrop);
  const name = project?.name ?? "Unsorted";
  return (
    <section
      aria-label={name}
      {...drop.props}
      className={cx("overflow-hidden rounded-card border border-solid bg-surface shadow-card", drop.over ? "border-accent" : "border-separator")}
    >
      <header className={cx("flex items-center gap-3 border-0 border-b border-solid border-separator bg-surface-raised px-4 py-3 max-sm:py-2", tight && repositories.length === 0 && "max-sm:border-b-0")}>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="type-ui m-0 flex flex-wrap items-center gap-x-2 text-text">
            <span className="font-semibold">{name}</span>
            <span className="bb-muted type-meta font-normal">{countWords(repositories.length)}</span>
          </h2>
          {project?.description ? <p className="bb-muted type-meta m-0">{project.description}</p> : null}
          {project?.opsProject ? (
            <Link href={routes.project(project.opsProject.id)} className="type-meta inline-flex items-center gap-1.5 text-accent-text">
              <FolderKanban className="bb-ico" aria-hidden />
              {project.opsProject.name}
              <span className="bb-sr"> (linked project)</span>
            </Link>
          ) : null}
        </div>
        {project ? (
          <Menu
            align="end"
            trigger={<IconButton icon={Ellipsis} size="sm" label={`Actions for ${name}`} />}
            items={[
              { id: "edit", label: "Edit git project", icon: Pencil, onSelect: () => onEdit(project) },
              { id: "archive", label: "Archive git project", icon: Archive, onSelect: () => onArchive(project) },
            ]}
          />
        ) : null}
      </header>
      {repositories.length === 0 ? (
        <p className={cx("bb-muted m-0 px-4 py-6 text-center", tight && "max-sm:hidden")}>
          {project ? (
            <>
              No repositories yet. <span className="pointer-coarse:hidden">Drag some here, or select some and choose Move to.</span>
              <span className="hidden pointer-coarse:inline">Select some in All repositories, then choose Move to.</span>
            </>
          ) : (
            "Every repository is in a git project."
          )}
        </p>
      ) : (
        <ul className="m-0 list-none p-0">{children}</ul>
      )}
    </section>
  );
}

function Filters({ view, filters, onChange }: { view: GitOrganizerView; filters: RepositoryFilters; onChange: (next: RepositoryFilters) => void }) {
  const languages = [...new Set(view.repositories.flatMap((r) => r.language ?? []))].sort();
  const pick = <K extends keyof RepositoryFilters>(key: K, value: string) => onChange({ ...filters, [key]: value as RepositoryFilters[K] });
  const entries = (labels: Record<string, string>) => Object.entries(labels).map(([value, text]) => ({ value, label: text }));
  const choices = [
    { key: "environment", label: "Environment", placeholder: "Any environment", options: [...entries(ENVIRONMENT_LABEL), { value: "none", label: "No environment" }] },
    { key: "version", label: "Version", placeholder: "Any version", options: [...entries(VERSION_LABEL), { value: "none", label: "No version" }] },
    { key: "language", label: "Language", placeholder: "Any language", options: languages.map((l) => ({ value: l, label: l })) },
    {
      key: "state",
      label: "State on GitHub",
      placeholder: "Any state",
      options: [
        { value: "active", label: "Active" },
        { value: "archived", label: "Archived on GitHub" },
        { value: "missing", label: "Not found on GitHub" },
      ],
    },
    {
      key: "sort",
      label: "Sort by",
      placeholder: undefined,
      options: [
        { value: "pushed", label: "Last push first" },
        { value: "name", label: "Name, A to Z" },
      ],
    },
  ] as const;
  return (
    <div className="grid items-center gap-2 sm:grid-cols-3 2xl:grid-cols-5">
      <div className="col-span-full flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          <SearchField label="Search repositories" placeholder="Search repositories" value={filters.search} onValueChange={(v) => pick("search", v)} />
        </div>
        <FilterSheet activeCount={activeFilters(filters)} onClear={() => onChange({ ...NO_FILTERS, search: filters.search, sort: filters.sort })}>
          {choices.map((c) => (
            <Select key={c.key} label={c.label} placeholder={c.placeholder} value={filters[c.key]} onChange={(e) => pick(c.key, e.target.value)} options={[...c.options]} />
          ))}
        </FilterSheet>
      </div>
      <div className="hidden sm:contents">
        {choices.map((c) => (
          <SelectControl key={c.key} aria-label={c.label} placeholder={c.placeholder} value={filters[c.key]} onChange={(e) => pick(c.key, e.target.value)} options={[...c.options]} />
        ))}
      </div>
    </div>
  );
}

function OrganizerSkeleton() {
  return (
    <LoadingRegion label="Loading the repositories" className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <Skeleton shape="block" height={220} />
      <div className="flex flex-col gap-4">
        <Skeleton shape="block" height={44} />
        <Skeleton shape="block" height={280} />
      </div>
    </LoadingRegion>
  );
}
