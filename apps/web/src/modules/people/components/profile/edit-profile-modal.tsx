"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Pencil, Trash2 } from "lucide-react";
import type { Person } from "@big-brain/types";
import { Alert, Avatar, Button, FileDrop, Modal, TextField, useToast, type FileDropItem } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { PhoneField } from "@/shared/forms/phone-field";
import { PhotoCropDialog } from "@/shared/forms/photo-crop-dialog";
import { loadPhotoFile } from "@/shared/forms/photo-file";
import { shortName } from "../../lib/labels";

const PHONE = /^\+?[0-9 ()-]{7,20}$/;
/** The chosen photo may be large: it is cut down to a small square before it is uploaded. */
const MAX_PHOTO = 12 * 1024 * 1024;

interface Draft {
  name: string;
  email: string;
  title: string;
  phone: string;
}
type Field = keyof Draft;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function problem(field: Field, value: string): string | undefined {
  if (field === "name" && !value.trim()) return "Enter the name as colleagues should see it.";
  if (field === "email" && !EMAIL.test(value.trim())) return "Enter a work email, such as name@big-matrix.com.";
  if (field === "phone" && value.trim() && !PHONE.test(value.trim())) return "Enter digits only, such as +880 1712 345678.";
  return undefined;
}

const draftOf = (p: Person): Draft => ({ name: p.name, email: p.email, title: p.title ?? "", phone: p.phone ?? "" });

export interface EditProfileModalProps {
  open: boolean;
  person: Person;
  onClose: () => void;
  /** Reload the profile (and the viewer, when it was their own). */
  onSaved: () => void;
}

/** Superadmin: change anyone's name, title, phone and photo. Audited by the API. */
export function EditProfileModal({ open, person, onClose, onSaved }: EditProfileModalProps) {
  const { toast } = useToast();
  const first = shortName(person.name);
  const [draft, setDraft] = useState<Draft>(() => draftOf(person));
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [photoRow, setPhotoRow] = useState<FileDropItem | null>(null);
  const [photoUrl, setPhotoUrl] = useState(person.avatarUrl);
  const [cropping, setCropping] = useState<File | null>(null);
  const [save, saving] = useAction((d: Draft) => {
    const email = d.email.trim().toLowerCase();
    return api.people.editProfile(person.id, {
      name: d.name.trim(),
      title: d.title.trim(),
      phone: d.phone.trim(),
      ...(email !== person.email.toLowerCase() ? { email } : {}),
    });
  });
  const [upload, uploading] = useAction((file: File | null) => api.people.setPersonAvatar(person.id, file));

  useEffect(() => {
    if (!open) return;
    setDraft(draftOf(person));
    setErrors({});
    setPhotoRow(null);
    setCropping(null);
    setPhotoUrl(person.avatarUrl);
    // Only when the modal opens: a reload behind it must not wipe what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const change = (field: Field, value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    if (errors[field] && !problem(field, value)) setErrors((e) => ({ ...e, [field]: undefined }));
  };
  const blur = (field: Field) => setErrors((e) => ({ ...e, [field]: problem(field, draft[field]) }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(person));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = { name: problem("name", draft.name), email: problem("email", draft.email), phone: problem("phone", draft.phone) };
    setErrors(found);
    if (found.name || found.email || found.phone) return;
    const next = await save(draft);
    if (!next) return;
    onSaved();
    onClose();
    const emailChanged = next.email !== person.email;
    toast({ title: `${first}'s profile saved`, ...(emailChanged ? { description: `${first} now signs in with ${next.email}.` } : {}) });
  };

  const choosePhoto = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    const row: FileDropItem = { id: `photo-${file.name}-${file.size}`, name: file.name, size: file.size, type: file.type, status: "uploading", progress: 60, file };
    setPhotoRow(row);
    const next = await upload(file);
    if (next) {
      setPhotoRow({ ...row, status: "done", progress: 100 });
      setPhotoUrl(next.avatarUrl);
      onSaved();
      toast({ title: "Photo updated" });
    } else {
      setPhotoRow({ ...row, status: "error", error: "The photo did not upload. Try again.", retryable: true });
    }
  };

  const adjustPhoto = async () => {
    if (!photoUrl) return;
    try {
      setCropping(await loadPhotoFile(photoUrl));
    } catch {
      toast({ title: "Could not open the photo", description: "Choose it again with Choose a photo.", tone: "danger" });
    }
  };

  const removePhoto = async () => {
    const next = await upload(null);
    if (!next) return;
    setPhotoRow(null);
    setPhotoUrl(undefined);
    onSaved();
    toast({ title: "Photo removed", description: "Their initials show instead." });
  };

  const serverField = saving.error?.details.field as Field | undefined;

  return (
    <>
    <Modal
      open={open}
      onClose={onClose}
      icon={Pencil}
      title={`Edit ${first}'s profile`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" type="submit" form="edit-profile-form" busy={saving.busy} busyLabel="Saving..." disabled={!dirty && !saving.busy}>
            Save profile
          </Button>
        </>
      }
    >
      <form id="edit-profile-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
        {saving.error && !serverField ? (
          <Alert tone="danger" title="Could not save the profile" urgent>
            {saving.error.message}
          </Alert>
        ) : null}
        <div className="flex items-center gap-3">
          <Avatar name={draft.name || person.name} color={person.role.color} src={photoUrl} size="lg" decorative={false} />
          {photoUrl ? (
            <Button size="sm" variant="ghost" icon={Pencil} onClick={() => void adjustPhoto()}>
              Adjust photo
            </Button>
          ) : null}
          {photoUrl ? (
            <Button size="sm" variant="ghost" icon={Trash2} busy={uploading.busy} busyLabel="Removing..." onClick={() => void removePhoto()}>
              Remove photo
            </Button>
          ) : null}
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
        <TextField
          label="Display name"
          value={draft.name}
          maxLength={80}
          onValueChange={(v) => change("name", v)}
          onBlur={() => blur("name")}
          error={errors.name ?? (serverField === "name" ? saving.error?.message : undefined)}
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="off"
          hint={person.status === "invited" ? "Their invite link keeps working. A resent invite goes to this address." : "This is how they sign in. Both the old and new address get a notice."}
          value={draft.email}
          maxLength={320}
          onValueChange={(v) => change("email", v)}
          onBlur={() => blur("email")}
          error={errors.email ?? (serverField === "email" ? saving.error?.message : undefined)}
        />
        {/* One field per row: side by side, the phone number had no room next to its country picker. */}
        <TextField label="Title" optional placeholder="Lead Developer" value={draft.title} maxLength={80} onValueChange={(v) => change("title", v)} error={serverField === "title" ? saving.error?.message : undefined} />
        <PhoneField
          optional
          value={draft.phone}
          onValueChange={(v) => change("phone", v)}
          onBlur={() => blur("phone")}
          error={errors.phone ?? (serverField === "phone" ? saving.error?.message : undefined)}
        />
      </form>
    </Modal>
    <PhotoCropDialog
      file={cropping}
      onCancel={() => setCropping(null)}
      onCropped={(cut) => {
        setCropping(null);
        void choosePhoto([cut]);
      }}
    />
    </>
  );
}
