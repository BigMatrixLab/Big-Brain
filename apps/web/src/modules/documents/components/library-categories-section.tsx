"use client";

import { useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Check, FolderOpen, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import type { LibraryCategory } from "@big-brain/types";
import { Button, EmptyState, IconButton, LoadingRegion, Note, Panel, SkeletonItem, StatusTag, TextField, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { PageError } from "@/shell/states";
import { validateCategoryName } from "../lib/library-form";

const byPosition = (a: LibraryCategory, b: LibraryCategory) => a.position - b.position || a.name.localeCompare(b.name);

/**
 * Settings, "Library categories" (Admin and Superadmin): add, rename, reorder, retire and bring back.
 * Retired categories stay on the documents that use them but cannot be picked for new ones.
 */
export function LibraryCategoriesSection() {
  const { toast } = useToast();
  const categories = useResource(async () => (await api.library.categories()).sort(byPosition), []);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | undefined>();
  const [adding, setAdding] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState<string | undefined>();
  const [busyId, setBusyId] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const fail = (title: string, error: unknown) =>
    toast({ tone: "danger", title, description: error instanceof Error ? error.message : "Try again in a moment." });

  if (categories.status === "loading") {
    return (
      <Panel title="Library categories" icon={FolderOpen} headingLevel={3}>
        <LoadingRegion label="Loading categories" className="flex flex-col gap-5 py-2">
          <SkeletonItem />
          <SkeletonItem />
          <SkeletonItem />
        </LoadingRegion>
      </Panel>
    );
  }
  if (categories.status === "error") return <PageError error={categories.error} onRetry={categories.reload} title="Could not load the categories" />;

  const list = categories.data;
  const names = (exceptId?: string) => list.filter((c) => c.id !== exceptId).map((c) => c.name);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const problem = validateCategoryName(name, names());
    setNameError(problem);
    if (problem) return;
    setAdding(true);
    try {
      const created = await api.library.createCategory(name.trim());
      categories.setData((rows) => [...rows, created].sort(byPosition));
      setName("");
      toast({ title: "Category added", description: created.name });
    } catch (error) {
      fail("Could not add the category", error);
    } finally {
      setAdding(false);
    }
  };

  const startRename = (category: LibraryCategory) => {
    setRenamingId(category.id);
    setDraft(category.name);
    setDraftError(undefined);
  };

  const saveRename = async (category: LibraryCategory, event?: FormEvent) => {
    event?.preventDefault();
    const problem = validateCategoryName(draft, names(category.id));
    setDraftError(problem);
    if (problem) return;
    if (draft.trim() === category.name) {
      setRenamingId(null);
      return;
    }
    setBusyId(category.id);
    try {
      const saved = await api.library.updateCategory(category.id, { name: draft.trim() });
      categories.setData((rows) => rows.map((c) => (c.id === saved.id ? saved : c)));
      setRenamingId(null);
      toast({ title: "Category renamed", description: saved.name });
    } catch (error) {
      fail("Could not rename the category", error);
    } finally {
      setBusyId(null);
    }
  };

  const setRetired = async (category: LibraryCategory, retired: boolean) => {
    setBusyId(category.id);
    try {
      const saved = await api.library.updateCategory(category.id, { retired });
      categories.setData((rows) => rows.map((c) => (c.id === saved.id ? saved : c)));
      toast({
        title: retired ? "Category retired" : "Category brought back",
        description: retired ? `${saved.name} can no longer be picked for new documents.` : saved.name,
        onUndo: retired
          ? () => {
              void api.library
                .updateCategory(category.id, { retired: false })
                .then((back) => categories.setData((rows) => rows.map((c) => (c.id === back.id ? back : c))))
                .catch((error: unknown) => fail("Could not undo", error));
            }
          : undefined,
      });
    } catch (error) {
      fail(retired ? "Could not retire the category" : "Could not bring the category back", error);
    } finally {
      setBusyId(null);
    }
  };

  /** Swaps a category with its neighbour and gives every category its index as position. */
  const move = async (category: LibraryCategory, direction: -1 | 1) => {
    const from = list.findIndex((c) => c.id === category.id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= list.length) return;
    const next = [...list];
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    const reordered = next.map((c, index) => ({ ...c, position: index }));
    categories.setData(reordered);
    setBusyId(category.id);
    try {
      await Promise.all(reordered.filter((c) => list.find((old) => old.id === c.id)?.position !== c.position).map((c) => api.library.updateCategory(c.id, { position: c.position })));
    } catch (error) {
      fail("Could not move the category", error);
      categories.reload();
    } finally {
      setBusyId(null);
      // The button that was pressed sits in a new place; give focus back to it (or its twin at the end of the list).
      requestAnimationFrame(() => {
        const row = listRef.current?.querySelector<HTMLElement>(`[data-category="${category.id}"]`);
        const wanted = row?.querySelector<HTMLButtonElement>(direction === -1 ? "[data-move=up]" : "[data-move=down]");
        const other = row?.querySelector<HTMLButtonElement>(direction === -1 ? "[data-move=down]" : "[data-move=up]");
        (wanted && !wanted.disabled ? wanted : other)?.focus();
      });
    }
  };

  return (
    <Panel title="Library categories" icon={FolderOpen} headingLevel={3} meta={`${list.filter((c) => !c.retired).length} in use`}>
      <div className="flex flex-col gap-5">
        <Note size="ui">
          Every library document has one category. Retire a category to stop it being picked for new documents; the documents that already use it keep it.
        </Note>

        <form className="flex flex-wrap items-start gap-3" onSubmit={add} noValidate>
          <TextField
            className="min-w-56 flex-1"
            label="New category"
            hint="Such as Policy or Insurance."
            value={name}
            error={nameError}
            onValueChange={(value) => {
              setName(value);
              if (nameError) setNameError(validateCategoryName(value, names()));
            }}
            onBlur={() => name !== "" && setNameError(validateCategoryName(name, names()))}
          />
          <Button variant="solid" icon={Plus} type="submit" busy={adding} busyLabel="Adding..." className="sm:mt-6">
            Add category
          </Button>
        </form>

        {list.length === 0 ? (
          <EmptyState icon={FolderOpen} title="No categories yet">
            Add the first category above.
          </EmptyState>
        ) : (
          <ul ref={listRef} className="m-0 list-none p-0" aria-label="Categories">
            {list.map((category, index) => {
              const renaming = renamingId === category.id;
              const busy = busyId === category.id;
              return (
                <li
                  key={category.id}
                  data-category={category.id}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-separator py-2.5 first:border-t-0"
                >
                  {renaming ? (
                    <form className="flex min-w-0 flex-1 flex-wrap items-start gap-2" onSubmit={(event) => void saveRename(category, event)} noValidate>
                      <TextField
                        className="min-w-48 flex-1"
                        label={`New name for ${category.name}`}
                        value={draft}
                        error={draftError}
                        data-autofocus
                        onValueChange={(value) => {
                          setDraft(value);
                          if (draftError) setDraftError(validateCategoryName(value, names(category.id)));
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Escape") {
                            event.stopPropagation();
                            setRenamingId(null);
                          }
                        }}
                      />
                      <span className="flex gap-2 sm:mt-6">
                        <Button type="submit" icon={Check} busy={busy} busyLabel="Saving...">
                          Save name
                        </Button>
                        <Button variant="secondary" icon={X} onClick={() => setRenamingId(null)}>
                          Cancel
                        </Button>
                      </span>
                    </form>
                  ) : (
                    <>
                      <span className="flex min-w-0 flex-1 items-center gap-2">
                        <span className={category.retired ? "bb-muted type-ui" : "type-ui font-medium"}>{category.name}</span>
                        {category.retired ? (
                          <StatusTag status="muted" onPanel>
                            Retired
                          </StatusTag>
                        ) : null}
                      </span>
                      <span className="flex flex-wrap items-center gap-1">
                        <IconButton
                          label={`Move ${category.name} up`}
                          tooltip="Move up"
                          icon={ArrowUp}
                          size="sm"
                          data-move="up"
                          disabled={index === 0 || busyId !== null}
                          onClick={() => void move(category, -1)}
                        />
                        <IconButton
                          label={`Move ${category.name} down`}
                          tooltip="Move down"
                          icon={ArrowDown}
                          size="sm"
                          data-move="down"
                          disabled={index === list.length - 1 || busyId !== null}
                          onClick={() => void move(category, 1)}
                        />
                        <Button variant="secondary" size="sm" icon={Pencil} disabled={busy} onClick={() => startRename(category)}>
                          <span className="bb-sr">Rename {category.name}</span>
                          <span aria-hidden>Rename</span>
                        </Button>
                        {category.retired ? (
                          <Button variant="secondary" size="sm" icon={RotateCcw} busy={busy} busyLabel="Bringing back..." onClick={() => void setRetired(category, false)}>
                            <span className="bb-sr">Bring back {category.name}</span>
                            <span aria-hidden>Bring back</span>
                          </Button>
                        ) : (
                          <Button variant="secondary" size="sm" icon={Trash2} busy={busy} busyLabel="Retiring..." onClick={() => void setRetired(category, true)}>
                            <span className="bb-sr">Retire {category.name}</span>
                            <span aria-hidden>Retire</span>
                          </Button>
                        )}
                      </span>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Panel>
  );
}
