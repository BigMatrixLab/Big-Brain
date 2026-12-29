"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ChevronRight, Lock, Mail, Pencil, Trash2, User } from "lucide-react";
import type { Person } from "@big-brain/types";
import { Alert, Avatar, Button, FileDrop, IconButton, LoadingRegion, Panel, RoleBadge, RoleName, Skeleton, SkeletonText, TextField, useToast, type FileDropItem } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageError } from "@/shell/states";
import { EntityList, LevelLabel } from "@/modules/people/components/person-badges";
import { MetaChip } from "@/modules/logbook/components/meta-chip";
import { PhoneField } from "@/shared/forms/phone-field";
import { PhotoCropDialog } from "@/shared/forms/photo-crop-dialog";
import { loadPhotoFile } from "@/shared/forms/photo-file";

const PHONE = /^\+?[0-9 ()-]{7,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** The chosen photo may be large: it is cut down to a small square before it is uploaded. */
const MAX_PHOTO = 12 * 1024 * 1024;

interface Draft {
  name: string;
  phone: string;
  title: string;
}

type Field = keyof Draft;

function problem(field: Field, value: string): string | undefined {
  if (field === "name" && !value.trim()) return "Enter your name as you want colleagues to see it.";
  if (field === "phone" && value.trim() && !PHONE.test(value.trim())) return "Enter digits only, such as +880 1712 345678.";
  return undefined;
}

function draftOf(person: Person): Draft {
  return { name: person.name, phone: person.phone ?? "", title: person.title ?? "" };
}

export function ProfileSection() {
  const me = useResource(() => api.people.me(), []);
  if (me.status === "loading") return <ProfileSkeleton />;
  if (me.status === "error") return <PageError error={me.error} onRetry={me.reload} title="Could not load your profile" />;
  return <ProfileForm person={me.data} onSaved={(p) => me.setData(p)} />;
}

function ProfileSkeleton() {
  return (
    <LoadingRegion label="Loading your profile" className="flex flex-col gap-5 rounded-card border border-separator bg-surface p-5">
      <div className="flex items-center gap-4">
        <Skeleton shape="avatar" width={132} className="shrink-0" />
        {/* min-w-0 keeps the block inside the card beside the fixed-width photo. */}
        <div className="min-w-0 flex-1">
          <Skeleton shape="block" height={96} />
        </div>
      </div>
      <SkeletonText lines={["20%", "100%"]} />
      <SkeletonText lines={["20%", "100%"]} />
      <SkeletonText lines={["20%", "100%"]} />
    </LoadingRegion>
  );
}

function ProfileForm({ person, onSaved }: { person: Person; onSaved: (p: Person) => void }) {
  const { reload: reloadViewer, can } = useViewer();
  const isSuperadmin = can("superadmin");
  const { toast } = useToast();
  const [draft, setDraft] = useState<Draft>(() => draftOf(person));
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [save, saving] = useAction((d: Draft) => api.people.updateProfile({ name: d.name, phone: d.phone, title: d.title }));
  const [upload, uploading] = useAction((input: { file: File | null; onProgress?: (percent: number) => void }) => api.people.setAvatar(input.file, input.onProgress));
  const [photoRow, setPhotoRow] = useState<FileDropItem | null>(null);
  const [cropping, setCropping] = useState<File | null>(null);

  useEffect(() => setDraft(draftOf(person)), [person]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(person));

  const change = (field: Field, value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    if (errors[field] && !problem(field, value)) setErrors((e) => ({ ...e, [field]: undefined }));
  };
  const blur = (field: Field) => setErrors((e) => ({ ...e, [field]: problem(field, draft[field]) }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = { name: problem("name", draft.name), phone: problem("phone", draft.phone) };
    setErrors(found);
    if (found.name || found.phone) return;
    const next = await save(draft);
    if (!next) return;
    onSaved(next);
    reloadViewer();
    toast({ title: "Profile saved" });
  };

  const choosePhoto = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const row: FileDropItem = { id: `photo-${file.name}-${file.size}`, name: file.name, size: file.size, type: file.type, status: "uploading", progress: 0, file };
    setPhotoRow(row);
    // The bar follows the real upload.
    const next = await upload({ file, onProgress: (percent) => setPhotoRow((r) => (r && r.id === row.id && r.status === "uploading" ? { ...r, progress: percent } : r)) });
    if (next) {
      setPhotoRow({ ...row, status: "done", progress: 100 });
      onSaved(next);
      reloadViewer();
      toast({ title: "Photo updated" });
    } else {
      setPhotoRow({ ...row, status: "error", error: "The photo did not upload. Try again.", retryable: true });
    }
  };

  /** Opens the saved photo in the crop dialog, to move or zoom it. */
  const adjustPhoto = async () => {
    if (!person.avatarUrl) return;
    try {
      setCropping(await loadPhotoFile(person.avatarUrl));
    } catch {
      toast({ title: "Could not open your photo", description: "Choose it again with Choose a photo.", tone: "danger" });
    }
  };

  const removePhoto = async () => {
    const next = await upload({ file: null });
    if (!next) return;
    setPhotoRow(null);
    onSaved(next);
    reloadViewer();
    toast({ title: "Photo removed", description: "Your initials show instead." });
  };

  const serverField = saving.error?.details.field as Field | undefined;

  return (
    <div className="flex flex-col gap-5">
      <Panel
        title="Photo"
        icon={User}
        headingLevel={3}
        actions={
          person.avatarUrl ? (
            <>
              <Button size="sm" variant="ghost" icon={Pencil} onClick={() => void adjustPhoto()}>
                Adjust photo
              </Button>
              <Button size="sm" variant="ghost" icon={Trash2} onClick={() => void removePhoto()} busy={uploading.busy} busyLabel="Removing...">
                Remove photo
              </Button>
            </>
          ) : undefined
        }
      >
        {/* Like the person page: a large photo beside your name and badges, with the drop zone to change it. */}
        <div className="bb-profile bb-profile--edit">
          <span className="bb-profile__photo">
            <Avatar name={person.name} color={person.role.color} src={person.avatarUrl} size="lg" decorative={false} />
          </span>
          <div className="bb-profile__main">
            <div className="flex min-w-0 flex-col gap-1.5">
              <RoleName name={person.name} color={person.role.color} className="bb-profile__name" />
              <span className="flex flex-wrap items-center gap-1.5">
                <RoleBadge role={person.role} level={person.level} />
                {person.title && person.title !== person.role.name ? <MetaChip>{person.title}</MetaChip> : null}
              </span>
            </div>
            <FileDrop
              className="min-w-0"
              title="Drop a photo here"
              accept={["image/png", "image/jpeg", "image/webp"]}
              acceptLabel="PNG, JPG or WebP"
              maxSize={MAX_PHOTO}
              browseLabel="Choose a photo"
              files={photoRow ? [photoRow] : []}
              onFiles={(files) => setCropping(files[0] ?? null)}
              onRemove={() => setPhotoRow(null)}
              onRetry={() => photoRow?.file && void choosePhoto([photoRow.file])}
            />
          </div>
        </div>
        <PhotoCropDialog
          file={cropping}
          onCancel={() => setCropping(null)}
          onCropped={(cut) => {
            setCropping(null);
            void choosePhoto([cut]);
          }}
        />
      </Panel>

      <Panel title="Details" icon={User} headingLevel={3}>
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          {saving.error && !serverField ? (
            <Alert tone="danger" title="Could not save your profile" urgent>
              {saving.error.message}
            </Alert>
          ) : null}
          <TextField
            label="Display name"
            autoComplete="name"
            value={draft.name}
            maxLength={80}
            onValueChange={(v) => change("name", v)}
            onBlur={() => blur("name")}
            error={errors.name ?? (serverField === "name" ? saving.error?.message : undefined)}
            hint="Shown on cards, in chat and on documents."
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <PhoneField
              optional
              value={draft.phone}
              onValueChange={(v) => change("phone", v)}
              onBlur={() => blur("phone")}
              error={errors.phone ?? (serverField === "phone" ? saving.error?.message : undefined)}
            />
            <TextField
              label="Title"
              optional
              placeholder="Lead Developer"
              value={draft.title}
              maxLength={80}
              onValueChange={(v) => change("title", v)}
              error={serverField === "title" ? saving.error?.message : undefined}
            />
          </div>
          <EmailField
            person={person}
            canEdit={isSuperadmin}
            onSaved={(p) => {
              onSaved(p);
              reloadViewer();
              toast({ title: "Email changed", description: `You now sign in with ${p.email}.` });
            }}
          />
          <div className="flex justify-end">
            <Button variant="solid" type="submit" busy={saving.busy} busyLabel="Saving..." disabled={!dirty && !saving.busy}>
              Save profile
            </Button>
          </div>
        </form>
      </Panel>

      <Panel
        title="Role and access"
        icon={Lock}
        headingLevel={3}
        meta={isSuperadmin ? "You can change these" : "Set by a Superadmin"}
        actions={
          isSuperadmin ? (
            <Link href={routes.person(person.id)} className="bb-btn bb-btn--ghost bb-btn--sm" aria-label="Edit your role and access in People">
              Edit in People
              <ChevronRight className="bb-ico bb-ico--end" aria-hidden />
            </Link>
          ) : undefined
        }
      >
        <dl className="bb-logfacts">
          <div>
            <dt>Role</dt>
            <dd>
              <RoleBadge role={person.role} level={person.level} />
            </dd>
          </div>
          <div>
            <dt>Level</dt>
            <dd>
              <LevelLabel level={person.level} />
            </dd>
          </div>
          <div>
            <dt>Entities</dt>
            <dd>
              <EntityList ids={person.entityIds} />
            </dd>
          </div>
        </dl>
      </Panel>
    </div>
  );
}

/**
 * The sign-in email. Always disabled and view only: clicking it does nothing. Only a Superadmin gets the edit icon
 * beside it, which unlocks the field for one change (Save email or Cancel). Everyone else is told to ask a Superadmin.
 */
function EmailField({ person, canEdit, onSaved }: { person: Person; canEdit: boolean; onSaved: (p: Person) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(person.email);
  const [problemText, setProblemText] = useState<string | undefined>();
  const [save, saving] = useAction((email: string) => api.people.changeEmail(email));

  useEffect(() => {
    if (!editing) setValue(person.email);
  }, [person.email, editing]);

  const check = (v: string) => (EMAIL.test(v.trim()) ? undefined : "Enter a work email, such as name@big-matrix.com.");
  const cancel = () => {
    setEditing(false);
    setValue(person.email);
    setProblemText(undefined);
    saving.reset();
  };
  const submit = async () => {
    const found = check(value);
    setProblemText(found);
    if (found) return;
    if (value.trim().toLowerCase() === person.email.toLowerCase()) return cancel();
    const next = await save(value.trim());
    if (!next) return;
    setEditing(false);
    onSaved(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <TextField
            label="Email"
            icon={Mail}
            type="email"
            autoComplete="email"
            value={value}
            disabled={!editing}
            onValueChange={(v) => {
              setValue(v);
              if (problemText && !check(v)) setProblemText(undefined);
              if (saving.error) saving.reset();
            }}
            onBlur={() => editing && setProblemText(check(value))}
            onKeyDown={(event) => {
              // Enter saves the email, not the whole profile form around it.
              if (event.key === "Enter") {
                event.preventDefault();
                void submit();
              } else if (event.key === "Escape") cancel();
            }}
            error={problemText ?? (editing ? saving.error?.message : undefined)}
            hint={
              editing
                ? "This is how you sign in. The old address gets a notice."
                : canEdit
                  ? "Your sign-in address. Use the edit icon to change it."
                  : "Your sign-in address. Ask a Superadmin to change it."
            }
            hintIcon={Lock}
          />
        </div>
        {canEdit && !editing ? (
          // Level with the box, not with the hint under it. FUI has the label above the box.
          <span className="shrink-0 fui:mt-5 standard:pointer-coarse:mt-1.5 standard:pointer-fine:mt-2">
            <IconButton label="Edit email address" tooltip="Edit email" icon={Pencil} onClick={() => setEditing(true)} />
          </span>
        ) : null}
      </div>
      {editing ? (
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={cancel} disabled={saving.busy}>
            Cancel
          </Button>
          <Button type="button" busy={saving.busy} busyLabel="Saving..." onClick={() => void submit()}>
            Save email
          </Button>
        </div>
      ) : null}
    </div>
  );
}
