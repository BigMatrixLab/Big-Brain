"use client";

import { useState } from "react";
import { Building2, FolderUp, UserRound } from "lucide-react";
import type { DocumentCategory, HubEntity, HubItem, UploadKind } from "@big-brain/types";
import { DEFAULT_CATEGORY_IDS } from "@big-brain/types";
import {
  Alert,
  Button,
  Checkbox,
  DateField,
  FileDrop,
  Note,
  SegmentedControl,
  Select,
  TextArea,
  TextField,
  useToast,
  type FileDropItem,
} from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { Sheet } from "@/shell/sheet";
import { categoryOptions, ENTITY_CHOICES, parseTags } from "../lib/hub";
import { UPLOAD_KINDS, uploadTitle } from "../lib/uploads";

type Where = "library" | "person";

export interface HubUploadSheetProps {
  open: boolean;
  categories: DocumentCategory[];
  /** Starts in this category (the one open in the rail). */
  categoryId?: string;
  /** Starts in this person's folder. */
  personId?: string;
  onClose: () => void;
  onUploaded: (item: HubItem) => void;
}

/** Adds an organisation file (MoU, NDA, funding document) or a file to someone's folder. Admin and Superadmin. */
export function HubUploadSheet(props: HubUploadSheetProps) {
  return (
    <Sheet open={props.open} onClose={props.onClose} title="Upload a document" className="sm:max-w-[620px]!">
      {props.open ? <UploadForm {...props} /> : null}
    </Sheet>
  );
}

function UploadForm({ categories, categoryId, personId, onClose, onUploaded }: HubUploadSheetProps) {
  const { toast } = useToast();
  const { can } = useViewer();
  const superadmin = can("superadmin");
  const [where, setWhere] = useState<Where>(personId ? "person" : "library");
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState<FileDropItem[]>([]);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(categoryId ?? (personId ? DEFAULT_CATEGORY_IDS.personal : DEFAULT_CATEGORY_IDS.contracts));
  const [entity, setEntity] = useState<HubEntity | "">("");
  const [person, setPerson] = useState(personId ?? "");
  const [kind, setKind] = useState<UploadKind>("contract");
  const [project, setProject] = useState("");
  const [call, setCall] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [signedOn, setSignedOn] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [tags, setTags] = useState("");
  const [notes, setNotes] = useState("");
  const [confidential, setConfidential] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const people = useResource(() => api.people.list(), []);
  const projects = useResource(() => api.projects.list(), []);
  const calls = useResource(() => (superadmin ? api.fundTracker.list() : Promise.resolve([])), [superadmin]);

  const pick = (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setFile(f);
    setPending([{ id: "picked", name: f.name, size: f.size, type: f.type, status: "done", file: f }]);
    if (!title.trim()) setTitle(where === "person" ? uploadTitle(kind, f.name) : f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
    setErrors((e) => ({ ...e, file: "" }));
  };

  const submit = async () => {
    const problems: Record<string, string> = {};
    if (!file) problems.file = "Choose a file to upload.";
    if (!title.trim()) problems.title = "Give it a title.";
    if (where === "library" && !entity) problems.entity = "Choose Company, Lab or both.";
    if (where === "person" && !person) problems.person = "Choose whose folder it goes in.";
    setErrors(problems);
    if (Object.values(problems).some(Boolean) || !file) return;
    setBusy(true);
    setFailure(null);
    setPending([{ id: "picked", name: file.name, size: file.size, type: file.type, status: "uploading", file }]);
    const meta = { fileName: file.name, size: file.size, mimeType: file.type || "application/octet-stream", file };
    const opt = (v: string) => (v.trim() ? v.trim() : null);
    try {
      let item: HubItem;
      if (where === "library") {
        const created = await api.documents.createLibraryItem({
          title: title.trim(),
          categoryId: category,
          entity: entity as HubEntity,
          counterparty: opt(counterparty),
          projectId: opt(project),
          opportunityId: opt(call),
          signedOn: opt(signedOn),
          expiresOn: opt(expiresOn),
          notes: opt(notes),
          tags: parseTags(tags),
          confidential: superadmin ? confidential : undefined,
        });
        item = await api.documents.addLibraryFile(created.id, meta);
      } else {
        item = await api.documents.addPersonFile({
          ...meta,
          personId: person,
          title: title.trim(),
          kind,
          categoryId: category,
          entity: entity === "solutions" || entity === "lab" ? entity : null,
          projectId: opt(project),
          expiresOn: opt(expiresOn),
          notes: opt(notes),
          tags: parseTags(tags),
        });
      }
      onUploaded(item);
      toast({ title: `${item.title} added`, description: "It is filed and ready to find." });
      onClose();
    } catch (error) {
      setPending([{ id: "picked", name: file.name, size: file.size, type: file.type, status: "error", file, error: error instanceof Error ? error.message : "The upload failed." }]);
      setFailure(error instanceof Error ? error.message : "The upload failed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const none = { value: "", label: "None" };
  const personOptions = (people.data ?? [])
    .filter((p) => p.status !== "deactivated")
    .map((p) => ({ value: p.id, label: p.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const projectOptions = [none, ...(projects.data ?? []).map((p) => ({ value: p.id, label: p.name })).sort((a, b) => a.label.localeCompare(b.label))];
  const callOptions = [none, ...(calls.data ?? []).map((c) => ({ value: c.id, label: c.title }))];
  const entityOptions = (where === "person" ? ENTITY_CHOICES.filter((e) => e.value !== "both") : ENTITY_CHOICES).map((e) => ({ value: e.value, label: e.label }));

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
        <SegmentedControl<Where>
          label="Where it goes"
          // Both themes: the control fills the width and the two options share it equally.
          className="standard:flex standard:w-full fui:flex fui:w-full"
          optionClassName="standard:flex-1 standard:justify-center fui:flex-1 fui:justify-center"
          value={where}
          onValueChange={(v) => {
            setWhere(v);
            setCategory(v === "person" ? DEFAULT_CATEGORY_IDS.personal : (categoryId ?? DEFAULT_CATEGORY_IDS.contracts));
            if (v === "person" && entity === "both") setEntity("");
          }}
          options={[
            { value: "library", label: "Organisation file", icon: Building2 },
            { value: "person", label: "Person's folder", icon: UserRound },
          ]}
        />
        <Note>
          {where === "library"
            ? "MoUs, NDAs, contracts, funding documents and invoices that belong to Company or Lab."
            : "A file for one person, such as a signed contract. It shows in their My documents."}
        </Note>
        <div className="flex flex-col gap-1.5">
          <FileDrop
            title="Drop the file here"
            accept={[".pdf", ".jpg", ".jpeg", ".png", ".docx", ".xlsx"]}
            acceptLabel="PDF, image, Word or Excel"
            maxSize={where === "person" ? 10 * 1024 * 1024 : 25 * 1024 * 1024}
            browseLabel="Browse files"
            photo
            files={pending}
            onFiles={pick}
            onCancel={() => setPending([])}
            onRemove={() => {
              setPending([]);
              setFile(null);
            }}
          />
          {errors.file ? (
            <span className="bb-field__error" role="alert">
              {errors.file}
            </span>
          ) : null}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {where === "person" ? (
            <>
              <Select label="Person" searchable searchPlaceholder="Search people" value={person} placeholder="Choose a person" options={personOptions} onChange={(e) => setPerson(e.target.value)} error={errors.person || undefined} />
              <Select label="What it is" value={kind} options={UPLOAD_KINDS.map((k) => ({ value: k.value, label: k.label }))} onChange={(e) => setKind(e.target.value as UploadKind)} />
            </>
          ) : null}
          <TextField label="Title" className="sm:col-span-2" value={title} onValueChange={setTitle} error={errors.title || undefined} />
          <Select label="Category" value={category} options={categoryOptions(categories)} onChange={(e) => setCategory(e.target.value)} />
          <Select
            label="Entity"
            optional={where === "person"}
            value={entity}
            placeholder={where === "person" ? "Not set" : "Choose"}
            options={entityOptions}
            onChange={(e) => setEntity(e.target.value as HubEntity | "")}
            error={errors.entity || undefined}
          />
          {where === "library" ? <TextField label="Counterparty" optional value={counterparty} onValueChange={setCounterparty} hint="The other organisation, such as Acme Ltd." /> : null}
          <Select label="Project" optional searchable searchPlaceholder="Search projects" value={project} options={projectOptions} onChange={(e) => setProject(e.target.value)} />
          {where === "library" && superadmin ? <Select label="Funding call" optional searchable value={call} options={callOptions} onChange={(e) => setCall(e.target.value)} /> : null}
          {where === "library" ? <DateField label="Signed on" optional value={signedOn} onValueChange={setSignedOn} clearable /> : null}
          <DateField label="Expires on" optional value={expiresOn} onValueChange={setExpiresOn} clearable hint="Superadmins are reminded 30 and 7 days before." />
          <TextField label="Tags" optional className="sm:col-span-2" value={tags} onValueChange={setTags} hint="Separate with commas, such as grant, 2026." />
          <TextArea label="Notes" optional className="sm:col-span-2" value={notes} onValueChange={setNotes} limit={2000} maxRows={4} />
          {where === "library" && superadmin ? (
            <div className="sm:col-span-2">
              <Checkbox label="Confidential" description="Only Superadmins can see it. Opening it is audited." checked={confidential} onCheckedChange={setConfidential} />
            </div>
          ) : null}
        </div>
        {failure ? (
          <Alert tone="danger" title="Not uploaded" urgent>
            {failure}
          </Alert>
        ) : null}
      </div>
      <div className="sticky bottom-0 z-10 flex flex-wrap justify-end gap-2 border-t border-separator bg-surface px-4 py-3 sm:px-5 fui:bg-[var(--hud-panel)]">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="solid" icon={FolderUp} onClick={() => void submit()} busy={busy} busyLabel="Uploading...">
          Upload
        </Button>
      </div>
    </div>
  );
}
