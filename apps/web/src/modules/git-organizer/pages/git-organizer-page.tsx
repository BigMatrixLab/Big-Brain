"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Archive, Ellipsis, FolderGit2, FolderInput, FolderKanban, ListFilter, Pencil, Plus, RefreshCw, SearchX, UserCog, X } from "lucide-react";
import { formatRelative, inPersonalOrder, moveBy } from "@big-brain/shared";
import type { GitOrganizerView, GitProject, GitRepository, GitRepositoryInput } from "@big-brain/types";
import { Alert, Button, cx, EmptyState, FilterSheet, IconButton, LoadingRegion, Menu, Pagination, SearchField, Select, SelectControl, Skeleton, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { orderMenu } from "@/shared/order/order-menu";
import { canUseGitOrganizerPage, routes } from "@/shared/nav/routes";
import { useQueryParams } from "@/shared/nav/use-query-params";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader, usePageTitle } from "@/shell/page-header";
import { NoAccess, PageError } from "@/shell/states";
import { AccessDialog } from "../components/access-dialog";
import { MoveMenu } from "../components/move-menu";
import { GitProjectDialog, NoteDialog } from "../components/organizer-dialogs";
import { RepositoryRow } from "../components/repository-row";
import { ShelfRail } from "../components/shelf-rail";
import { startRepositoryDrag } from "../lib/drag";
import { activeFilters, countWords, draggedIds, ENVIRONMENT_LABEL, filterRepositories, isArchived, isFiltering, NO_FILTERS, onShelf, placesOf, SYNC_PROBLEM, tickRows, withProject, type RepositoryFilters, type Shelf } from "../lib/organizer";
import { similarNames, suggestName } from "../lib/similar-names";

const PAGE_SIZES = [25, 50, 100] as const;

/** The organization's GitHub repositories, filed into git projects. Nothing here changes GitHub. */
export default function GitOrganizerPage() {
  const { viewer } = useViewer();
  return canUseGitOrganizerPage(viewer) ? <Organizer /> : <OrganizerNoAccess />;
}

function OrganizerNoAccess() {
  usePageTitle("Git Organizer");
  return <NoAccess>The Git Organizer is for the people a Superadmin gives it to. Ask a Superadmin if you need it.</NoAccess>;
}

type Dialog = { type: "access" } | { type: "project"; project: GitProject | null; repositories: GitRepository[] } | { type: "note"; repository: GitRepository };

const message = (error: unknown) => (error instanceof Error ? error.message : "Try again in a moment.");

function Organizer() {
  const { toast } = useToast();
  const superadmin = useViewer().can("superadmin");
  const organizer = useResource(() => api.gitOrganizer.view(), []);
  const [params, updateParams] = useQueryParams();
  const [filters, setFilters] = useState<RepositoryFilters>(NO_FILTERS);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [dragging, setDragging] = useState<readonly string[]>([]);
  const [archivedOnly, setArchivedOnly] = useState(false);
  const [start, setStart] = useState<Shelf | null>(null);
  const lastTicked = useRef<string | null>(null);
  const [create, creating] = useAction((name: string) => api.gitOrganizer.createProject({ name }));
  const [refresh, refreshing] = useAction(() => api.gitOrganizer.refresh());

  const view = organizer.status === "ready" ? organizer.data : null;
  // Archived on GitHub: out of the way until asked for, then a list of their own. Counts and similar names follow.
  const showArchived = archivedOnly && Boolean(view?.repositories.some(isArchived));
  const listed = useMemo(() => (view ? { ...view, repositories: view.repositories.filter((r) => isArchived(r) === showArchived) } : null), [view, showArchived]);
  // Opens on the work left to do. Decided once, so filing the last one does not switch the page under you.
  if (view && start === null) setStart(view.repositories.some((r) => r.gitProjectId === null && !isArchived(r)) ? "unsorted" : "all");
  // A link to a git project that has gone shows the start too.
  const wanted = params.get("project");
  const shelf: Shelf = wanted && (!view || wanted === "all" || wanted === "unsorted" || view.projects.some((p) => p.id === wanted)) ? wanted : (start ?? "unsorted");
  const project = view?.projects.find((p) => p.id === shelf) ?? null;
  const clearSelection = () => {
    setSelected(new Set());
    setPicked(null);
    lastTicked.current = null;
  };
  const setShelf = (next: Shelf) => {
    clearSelection();
    updateParams({ project: next });
  };
  const toggleArchived = () => {
    clearSelection();
    setArchivedOnly(!showArchived);
  };
  const archivedHere = view ? onShelf(view.repositories, shelf).filter(isArchived).length : 0;
  const groups = useMemo(() => (listed && shelf === "unsorted" ? similarNames(onShelf(listed.repositories, "unsorted"), listed.organization).slice(0, 8) : []), [listed, shelf]);
  const group = groups.find((g) => g.key === picked) ?? null;
  const rows = useMemo(() => {
    const all = listed ? filterRepositories(onShelf(listed.repositories, shelf), filters) : [];
    return group ? all.filter((r) => group.ids.includes(r.id)) : all;
  }, [listed, shelf, filters, group]);
  // Another shelf, filter or group is another list, so it starts at its first page.
  const [perPage, setPerPage] = useState(25);
  const [paging, setPaging] = useState({ list: "", page: 1 });
  const list = JSON.stringify([shelf, filters, picked, perPage, showArchived]);
  const page = Math.min(paging.list === list ? paging.page : 1, Math.max(1, Math.ceil(rows.length / perPage)));
  const shown = rows.slice((page - 1) * perPage, page * perPage);
  const table = useRef<HTMLDivElement>(null);
  const goToPage = (next: number) => {
    setPaging({ list, page: next });
    // Phones scroll the page, not the table: back to the top of the list.
    if (table.current && table.current.getBoundingClientRect().top < 0) table.current.scrollIntoView({ block: "start" });
  };

  const setView = (update: (v: GitOrganizerView) => GitOrganizerView) => organizer.setData(update);
  const replaceRepository = (next: GitRepository) => setView((v) => ({ ...v, repositories: v.repositories.map((r) => (r.id === next.id ? next : r)) }));
  const placeHere = (ids: readonly string[], gitProjectId: string | null) => setView((v) => ({ ...v, repositories: v.repositories.map((r) => (ids.includes(r.id) ? { ...r, gitProjectId } : r)) }));

  const removeHere = (id: string) =>
    setView((v) => ({
      ...v,
      projects: v.projects.filter((p) => p.id !== id),
      repositories: v.repositories.map((r) => (r.gitProjectId === id ? { ...r, gitProjectId: null } : r)),
    }));

  const refreshNow = async () => {
    const next = await refresh();
    if (!next) return toast({ tone: "danger", title: "Not refreshed", description: "The server could not answer. Try again in a moment." });
    organizer.setData(next);
    if (!next.sync.problem) toast({ title: "List refreshed", description: `${countWords(next.repositories.length)} from ${next.organization}.` });
  };

  /** Optimistic; on error everything goes back and says so. */
  const move = async (ids: string[], gitProjectId: string | null, created?: GitProject) => {
    setDragging([]);
    if (!view) return;
    const moving = view.repositories.filter((r) => ids.includes(r.id) && r.gitProjectId !== gitProjectId);
    if (moving.length === 0) return clearSelection();
    const movingIds = moving.map((r) => r.id);
    const before = placesOf(view.repositories, movingIds);
    const putBack = () => before.forEach((back, place) => placeHere(back, place));
    placeHere(movingIds, gitProjectId);
    clearSelection();
    try {
      await api.gitOrganizer.place(movingIds, gitProjectId);
    } catch (error) {
      putBack();
      return toast({ tone: "danger", title: "Not moved", description: message(error) });
    }
    const name = created?.name ?? view.projects.find((p) => p.id === gitProjectId)?.name ?? "Unsorted";
    toast({
      title: created ? `${name} created with ${countWords(moving.length)}` : `${moving.length === 1 ? moving[0]!.name : countWords(moving.length)} moved to ${name}`,
      onUndo: () => {
        putBack();
        if (created) removeHere(created.id);
        const undo = async () => {
          await Promise.all([...before].map(([place, back]) => api.gitOrganizer.place(back, place)));
          if (created) await api.gitOrganizer.archiveProject(created.id);
        };
        undo().catch((error: unknown) => {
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

  /** The viewer's own order of the git projects. */
  const reorder = async (ids: string[]) => {
    const before = view?.projects.map((p) => p.id) ?? [];
    const show = (order: string[]) => setView((v) => ({ ...v, projects: inPersonalOrder(v.projects, order) }));
    show(ids);
    try {
      await api.gitOrganizer.setOrder(ids);
    } catch (error) {
      show(before);
      toast({ tone: "danger", title: "Order not saved", description: message(error) });
    }
  };

  const archive = async (project: GitProject) => {
    try {
      await api.gitOrganizer.archiveProject(project.id);
    } catch (error) {
      return toast({ tone: "danger", title: "Not archived", description: message(error) });
    }
    setShelf("unsorted");
    removeHere(project.id);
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

  const saved = (project: GitProject, isNew: boolean, repositories: readonly GitRepository[] = []) => {
    setView((v) => ({ ...v, projects: withProject(v.projects, project) }));
    if (!isNew) return;
    if (repositories.length > 0) return void move(repositories.map((r) => r.id), project.id, project);
    toast({ title: `${project.name} created`, description: "Drag repositories onto it, or select some and choose Move to." });
  };

  /** One press for a picked group: a git project of that name, with them in it. */
  const createWith = async (name: string, repositories: GitRepository[]) => {
    const made = await create(name);
    if (made) saved(made, true, repositories);
    else toast({ tone: "danger", title: "Git project not created", description: "Try again, or choose Move to and New git project." });
  };

  const newProject = (repositories: GitRepository[]) => {
    setDragging([]);
    setDialog({ type: "project", project: null, repositories });
  };

  // Only what the list holds moves, on any of its pages: a filter may have hidden some of what was selected.
  const chosen = rows.filter((r) => selected.has(r.id));
  const chosenIds = new Set(chosen.map((r) => r.id));
  const quickName = view && chosen.length > 1 ? suggestName(chosen, view.organization) : "";
  const quickProject = view?.projects.find((p) => p.name.toLowerCase() === quickName.toLowerCase()) ?? null;
  const narrowed = isFiltering(filters) || group !== null;
  const projectName = new Map(view?.projects.map((p) => [p.id, p.name]));

  const tick = (id: string, shift: boolean) => {
    setSelected(tickRows(selected, shown.map((r) => r.id), id, lastTicked.current, shift));
    lastTicked.current = id;
  };
  const pageTicked = shown.filter((r) => selected.has(r.id)).length;
  const tickPage = () => {
    const next = new Set(selected);
    for (const r of shown) {
      if (pageTicked === shown.length) next.delete(r.id);
      else next.add(r.id);
    }
    setSelected(next);
  };
  const pickGroup = (key: string) => {
    const next = groups.find((g) => g.key === key);
    if (!next || key === picked) return clearSelection();
    setPicked(key);
    // The group is picked whole, so a search or filter must not hide some of it.
    setFilters({ ...NO_FILTERS, sort: filters.sort });
    setSelected(new Set(next.ids));
    lastTicked.current = null;
  };

  return (
    // From lg up the page fills the window and only the table scrolls. A short window scrolls the page as well.
    <div className="relative lg:flex lg:h-full lg:min-h-[620px] lg:flex-col">
      {/* Phones: the two lesser actions as icons beside the title. */}
      <span className="absolute -top-1 right-0 flex sm:hidden">
        {superadmin ? <IconButton icon={UserCog} label="Choose who has access" onClick={() => setDialog({ type: "access" })} /> : null}
        {view?.sync.configured ? (
          <IconButton className={cx(refreshing.busy && "[&_svg]:animate-spin")} icon={RefreshCw} label={refreshing.busy ? "Refreshing the list" : "Refresh the list"} disabled={refreshing.busy} onClick={() => void refreshNow()} />
        ) : null}
      </span>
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
            <Button className="max-sm:hidden" variant={quickName ? "secondary" : "solid"} icon={Plus} disabled={!view} onClick={() => newProject([])}>
              New git project
            </Button>
          </>
        }
      />
      {organizer.status === "error" ? (
        <PageError error={organizer.error} onRetry={organizer.reload} title="Could not load the Git Organizer" />
      ) : !view || !listed ? (
        <OrganizerSkeleton />
      ) : (
        <div className="flex flex-col gap-4 max-sm:-mt-3 lg:min-h-0 lg:flex-1">
          {!view.sync.configured ? (
            <Alert tone="attention" title="Not connected to GitHub yet">
              Set the GITHUB_TOKEN secret on the API Worker. The steps are in docs/12-deployment/git-organizer.md.
            </Alert>
          ) : view.sync.problem ? (
            <Alert tone="attention" title="The list may be out of date">
              {SYNC_PROBLEM[view.sync.problem]}
            </Alert>
          ) : null}

          <div className="grid grid-cols-1 items-start gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[224px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-6">
            <ShelfRail
              view={listed}
              shelf={shelf}
              onShelf={setShelf}
              dragging={dragging.length}
              quietNew={quickName !== ""}
              onDrop={(ids, id) => void move(ids, id)}
              onReorder={(ids) => void reorder(ids)}
              onNew={(ids) => newProject(view.repositories.filter((r) => ids.includes(r.id)))}
            />
            <section aria-label={project?.name ?? (shelf === "all" ? "All repositories" : "Unsorted")} className={cx("flex min-w-0 flex-col gap-3 lg:h-full lg:min-h-0", chosen.length > 0 && "max-md:pb-32")}>
              <ShelfHeading project={project} shelf={shelf} order={view.projects.map((p) => p.id)} onReorder={(ids) => void reorder(ids)} onEdit={(p) => setDialog({ type: "project", project: p, repositories: [] })} onArchive={(p) => void archive(p)} />
              <Filters view={listed} filters={filters} onChange={setFilters} />
              {groups.length > 0 ? (
                <div role="group" aria-label="Similar names" className="-mx-4 flex shrink-0 items-center gap-1.5 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
                  <span className="bb-muted type-meta mr-1 shrink-0">Similar names</span>
                  {groups.map((g) => (
                    <button
                      key={g.key}
                      type="button"
                      aria-pressed={g.key === picked}
                      onClick={() => pickGroup(g.key)}
                      className={cx("bb-chip shrink-0 cursor-pointer text-text focus-visible:shadow-focus pointer-coarse:min-h-9", g.key === picked && "border-accent bg-accent-soft")}
                    >
                      {g.label}
                      <span className="bb-mono text-text-muted">
                        {g.ids.length}
                        <span className="bb-sr"> repositories</span>
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
              {rows.length === 0 ? (
                <NoRows view={view} shelf={shelf} narrowed={narrowed} archivedHere={archivedHere} showArchived={showArchived} onArchived={toggleArchived} onClear={() => (clearSelection(), setFilters({ ...NO_FILTERS, sort: filters.sort }))} onShelf={setShelf} />
              ) : (
                <div ref={table} className="@container flex scroll-mt-18 flex-col overflow-clip rounded-card border border-solid border-separator bg-surface shadow-card lg:min-h-0">
                  {/* A new page starts at its top. */}
                  <div key={`${list} ${page}`} className="lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain">
                    <div className="flex min-h-10 items-center gap-3 border-0 border-b border-solid border-separator bg-surface-raised px-3 lg:sticky lg:top-0 lg:z-[1]">
                      <span className="hidden w-4 shrink-0 pointer-fine:block" aria-hidden />
                      <label className="bb-check min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={pageTicked === shown.length}
                          ref={(el) => {
                            if (el) el.indeterminate = pageTicked > 0 && pageTicked < shown.length;
                          }}
                          onChange={tickPage}
                          aria-label="Select all on this page"
                        />
                        <span className="type-meta text-text-muted">{countWords(rows.length, showArchived ? "archived" : "")}</span>
                      </label>
                      <span className="type-meta hidden w-44 shrink-0 text-text-muted @4xl:block" aria-hidden>
                        Language
                      </span>
                      <span className="type-meta hidden w-34 shrink-0 text-text-muted @4xl:block" aria-hidden>
                        Last push
                      </span>
                      {/* On a wide table this is the column of the row's buttons. */}
                      <span className="flex shrink-0 justify-end @4xl:w-57.5">
                        {showArchived || archivedHere > 0 ? (
                          <Button size="sm" variant="ghost" icon={Archive} onClick={toggleArchived}>
                            {showArchived ? "Hide archived" : `Show archived (${archivedHere})`}
                          </Button>
                        ) : null}
                      </span>
                    </div>
                    <ul className="m-0 list-none p-0">
                      {shown.map((r) => (
                        <RepositoryRow
                          key={r.id}
                          repository={r}
                          place={shelf === "all" ? (projectName.get(r.gitProjectId ?? "") ?? "Unsorted") : undefined}
                          projects={view.projects}
                          selected={selected.has(r.id)}
                          dragged={dragging.includes(r.id)}
                          onSelect={(shift) => tick(r.id, shift)}
                          onDragStart={(e) => {
                            const ids = draggedIds(r.id, chosenIds);
                            startRepositoryDrag(e, ids, r.name);
                            // After the drag has begun: Chrome cancels it when the page changes in this event.
                            window.setTimeout(() => setDragging(ids));
                          }}
                          onDragEnd={() => setDragging([])}
                          onMove={(ids, to) => void move(ids, to)}
                          onNew={newProject}
                          onNote={() => setDialog({ type: "note", repository: r })}
                          onLabel={(input) => void label(r, input)}
                        />
                      ))}
                    </ul>
                  </div>
                  {rows.length > PAGE_SIZES[0] ? (
                    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-0 border-t border-solid border-separator px-3 py-2">
                      <Pagination className="min-w-0 flex-1 max-sm:basis-full" page={page} pageSize={perPage} total={rows.length} onPageChange={goToPage} />
                      <SelectControl
                        className="w-36 shrink-0"
                        aria-label="Repositories per page"
                        value={String(perPage)}
                        onChange={(e) => setPerPage(Number(e.target.value))}
                        options={PAGE_SIZES.map((n) => ({ value: String(n), label: `${n} per page` }))}
                      />
                    </div>
                  ) : null}
                </div>
              )}
              {/* Under the table; where the page scrolls it stays in reach at the bottom, on phones above the tab bar. */}
              {chosen.length > 0 ? (
                <div role="region" aria-label="Selected repositories" className="sticky bottom-2 z-10 flex shrink-0 flex-wrap items-center gap-2 max-sm:gap-x-1 rounded-card border border-solid border-control-border bg-surface-raised p-2 pl-4 shadow-card max-md:fixed max-md:inset-x-4 max-md:bottom-[calc(--spacing(17)+env(safe-area-inset-bottom))]">
                  <span className="type-ui mr-auto font-semibold" role="status">
                    {chosen.length} selected
                  </span>
                  {chosen.length < rows.length ? (
                    <Button className="max-sm:px-2" size="sm" variant="ghost" onClick={() => setSelected(new Set(rows.map((r) => r.id)))}>
                      Select all<span className="max-sm:hidden"> {rows.length}</span>
                    </Button>
                  ) : null}
                  <span className="sm:hidden">
                    <IconButton size="sm" icon={X} label="Clear selection" onClick={clearSelection} />
                  </span>
                  <Button className="max-sm:hidden" size="sm" variant="ghost" icon={X} onClick={clearSelection}>
                    Clear selection
                  </Button>
                  <MoveMenu
                    repositories={chosen}
                    projects={view.projects}
                    onMove={(ids, to) => void move(ids, to)}
                    onNew={newProject}
                    trigger={
                      <Button size="sm" variant="secondary" icon={FolderInput} menu>
                        Move to
                      </Button>
                    }
                  />
                  {quickName && !(quickProject && quickProject.id === shelf) ? (
                    <Button
                      className="max-sm:w-full"
                      size="sm"
                      variant="solid"
                      icon={quickProject ? FolderInput : Plus}
                      busy={creating.busy}
                      busyLabel="Creating..."
                      onClick={() => (quickProject ? void move([...chosenIds], quickProject.id) : void createWith(quickName, chosen))}
                    >
                      {quickProject ? `Move to ${quickProject.name}` : `New git project "${quickName}"`}
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </section>
          </div>
        </div>
      )}

      {dialog?.type === "access" ? (
        <AccessDialog
          onClose={() => setDialog(null)}
          onSaved={(next) => toast({ title: "Access saved", description: `${next.people.length} ${next.people.length === 1 ? "person has" : "people have"} access besides you.` })}
        />
      ) : null}
      {dialog?.type === "project" ? (
        <GitProjectDialog
          project={dialog.project}
          suggested={view ? suggestName(dialog.repositories, view.organization) : ""}
          moving={dialog.repositories.length}
          onClose={() => setDialog(null)}
          onSaved={(p) => saved(p, dialog.project === null, dialog.repositories)}
        />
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
    </div>
  );
}

/** What is shown, and for a git project what it is, its linked project and its actions. */
interface ShelfHeadingProps {
  project: GitProject | null;
  shelf: Shelf;
  /** The git projects' ids as the rail shows them. */
  order: string[];
  onReorder: (ids: string[]) => void;
  onEdit: (p: GitProject) => void;
  onArchive: (p: GitProject) => void;
}

function ShelfHeading({ project, shelf, order, onReorder, onEdit, onArchive }: ShelfHeadingProps) {
  if (!project) return <h2 className="type-section m-0 text-text max-lg:sr-only">{shelf === "all" ? "All repositories" : "Unsorted"}</h2>;
  return (
    <header className="flex items-start gap-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 className="type-section m-0 text-text">{project.name}</h2>
        {project.description ? <p className="bb-muted type-meta m-0">{project.description}</p> : null}
        {project.opsProject ? (
          <Link href={routes.project(project.opsProject.id)} className="type-meta inline-flex items-center gap-1.5 text-accent-text">
            <FolderKanban className="bb-ico" aria-hidden />
            {project.opsProject.name}
            <span className="bb-sr"> (linked project)</span>
          </Link>
        ) : null}
      </div>
      <Menu
        align="end"
        trigger={<IconButton icon={Ellipsis} size="sm" label={`Actions for ${project.name}`} />}
        items={[
          { id: "edit", label: "Edit git project", icon: Pencil, onSelect: () => onEdit(project) },
          ...orderMenu(order, project.id, (move) => onReorder(moveBy(order, project.id, move))),
          { id: "archive", label: "Archive git project", icon: Archive, onSelect: () => onArchive(project) },
        ]}
      />
    </header>
  );
}

interface NoRowsProps {
  view: GitOrganizerView;
  shelf: Shelf;
  narrowed: boolean;
  /** Repositories archived on GitHub on this shelf. */
  archivedHere: number;
  showArchived: boolean;
  onArchived: () => void;
  onClear: () => void;
  onShelf: (next: Shelf) => void;
}

function NoRows({ view, shelf, narrowed, archivedHere, showArchived, onArchived, onClear, onShelf: show }: NoRowsProps) {
  const archived = <Button icon={Archive} onClick={onArchived}>{showArchived ? "Hide archived" : `Show archived (${archivedHere})`}</Button>;
  if (view.repositories.length === 0) {
    return (
      <EmptyState icon={FolderGit2} title="No repositories yet" panel>
        {view.sync.configured ? "Press Refresh to read the list from GitHub." : "They appear here once GitHub is connected."}
      </EmptyState>
    );
  }
  if (narrowed) {
    return (
      <EmptyState icon={SearchX} title="No repositories match" panel action={<span className="flex flex-wrap justify-center gap-2"><Button onClick={onClear}>Clear filters</Button>{showArchived || archivedHere > 0 ? archived : null}</span>}>
        {showArchived ? "Only archived repositories are searched now." : archivedHere > 0 ? "Try another word, or look in the archived ones." : "Try another word, or clear the filters."}
      </EmptyState>
    );
  }
  if (showArchived) {
    return (
      <EmptyState icon={Archive} title="No archived repositories here" panel action={archived}>
        Hide archived to go back to the others.
      </EmptyState>
    );
  }
  if (archivedHere > 0) {
    return (
      <EmptyState icon={Archive} title="Only archived repositories here" panel action={archived}>
        {countWords(archivedHere)} here {archivedHere === 1 ? "is" : "are"} archived on GitHub.
      </EmptyState>
    );
  }
  if (shelf === "unsorted") {
    return (
      <EmptyState icon={FolderGit2} title="All sorted" panel action={<Button onClick={() => show("all")}>Show all repositories</Button>}>
        Every repository is in a git project.
      </EmptyState>
    );
  }
  return (
    <EmptyState icon={FolderGit2} title="No repositories in it yet" panel action={<Button onClick={() => show("unsorted")}>Go to Unsorted</Button>}>
      Select some in Unsorted and move them here.
    </EmptyState>
  );
}

function Filters({ view, filters, onChange }: { view: GitOrganizerView; filters: RepositoryFilters; onChange: (next: RepositoryFilters) => void }) {
  const [open, setOpen] = useState(false);
  const active = activeFilters(filters);
  const languages = [...new Set(view.repositories.flatMap((r) => r.language ?? []))].sort();
  const pick = <K extends keyof RepositoryFilters>(key: K, value: string) => onChange({ ...filters, [key]: value as RepositoryFilters[K] });
  const entries = (labels: Record<string, string>) => Object.entries(labels).map(([value, text]) => ({ value, label: text }));
  const choices = [
    { key: "environment", label: "Environment", placeholder: "Any environment", options: [...entries(ENVIRONMENT_LABEL), { value: "none", label: "No environment" }] },
    { key: "language", label: "Language", placeholder: "Any language", options: languages.map((l) => ({ value: l, label: l })) },
    {
      key: "state",
      label: "State on GitHub",
      placeholder: "Any state",
      options: [
        { value: "active", label: "Active" },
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
    <div className="flex flex-col gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          <SearchField label="Search repositories" placeholder="Search repositories" value={filters.search} onValueChange={(v) => pick("search", v)} />
        </div>
        <FilterSheet activeCount={active} onClear={() => onChange({ ...NO_FILTERS, search: filters.search, sort: filters.sort })}>
          {choices.map((c) => (
            <Select key={c.key} label={c.label} placeholder={c.placeholder} value={filters[c.key]} onChange={(e) => pick(c.key, e.target.value)} options={[...c.options]} />
          ))}
        </FilterSheet>
        <Button className="max-sm:hidden" variant="secondary" icon={ListFilter} aria-expanded={open} onClick={() => setOpen(!open)}>
          {active ? `Filters (${active})` : "Filters"}
        </Button>
        <SelectControl className="w-44 shrink-0 max-sm:hidden" aria-label="Sort by" value={filters.sort} onChange={(e) => pick("sort", e.target.value)} options={[...choices[3].options]} />
      </div>
      {open ? (
        <div className="hidden gap-2 sm:grid sm:grid-cols-3">
          {choices.slice(0, 3).map((c) => (
            <SelectControl key={c.key} aria-label={c.label} placeholder={c.placeholder} value={filters[c.key]} onChange={(e) => pick(c.key, e.target.value)} options={[...c.options]} />
          ))}
        </div>
      ) : null}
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
