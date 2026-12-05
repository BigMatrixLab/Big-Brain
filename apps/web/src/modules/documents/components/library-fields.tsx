"use client";

import type { LibraryCategory } from "@big-brain/types";
import { Checkbox, DateField, Select, TextArea, TextField, type SelectOption } from "@big-brain/ui";
import type { LibraryFormApi } from "../lib/use-library-form";

export interface LibraryFieldsProps {
  api: LibraryFormApi;
  /** Categories to offer: not retired, plus the document's own when editing. */
  categories: LibraryCategory[];
  projectOptions: SelectOption[];
  /** Null when this person cannot read the Fund tracker: the field is left out. */
  opportunityOptions: SelectOption[] | null;
  /** The add form also asks for a note on version 1. */
  withVersionNote?: boolean;
}

const ENTITY_OPTIONS: SelectOption[] = [
  { value: "both", label: "Company and Lab" },
  { value: "solutions", label: "Company" },
  { value: "lab", label: "Lab" },
];

/** The document details shared by "Add document" and "Edit details". Validates on blur. */
export function LibraryFields({ api, categories, projectOptions, opportunityOptions, withVersionNote }: LibraryFieldsProps) {
  const { form, errors, set, blur } = api;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <TextField
        className="sm:col-span-2"
        label="Title"
        value={form.title}
        error={errors.title}
        maxLength={220}
        onValueChange={(value) => set("title", value)}
        onBlur={() => blur("title")}
      />
      <Select
        label="Category"
        value={form.categoryId}
        placeholder="Choose a category"
        options={categories.map((c) => ({ value: c.id, label: c.retired ? `${c.name} (retired)` : c.name }))}
        error={errors.categoryId}
        onChange={(event) => set("categoryId", event.target.value)}
      />
      <Select
        label="Entity"
        value={form.entity}
        options={ENTITY_OPTIONS}
        onChange={(event) => set("entity", event.target.value as typeof form.entity)}
      />
      <TextField
        label="Counterparty"
        optional
        hint="The other party, such as Acme Ltd."
        value={form.counterparty}
        error={errors.counterparty}
        onValueChange={(value) => set("counterparty", value)}
        onBlur={() => blur("counterparty")}
      />
      <Select
        label="Project"
        optional
        value={form.projectId}
        placeholder="No project"
        options={projectOptions}
        onChange={(event) => set("projectId", event.target.value)}
      />
      {opportunityOptions ? (
        <Select
          label="Funding call"
          optional
          value={form.opportunityId}
          placeholder="No funding call"
          options={opportunityOptions}
          onChange={(event) => set("opportunityId", event.target.value)}
        />
      ) : null}
      <DateField
        label="Signed on"
        optional
        clearable
        value={form.signedOn}
        error={errors.signedOn}
        onValueChange={(value) => set("signedOn", value)}
        onBlur={() => blur("signedOn")}
      />
      <DateField
        label="Expires on"
        optional
        clearable
        value={form.expiresOn}
        error={errors.expiresOn}
        onValueChange={(value) => set("expiresOn", value)}
        onBlur={() => blur("expiresOn")}
      />
      <TextField
        className="sm:col-span-2"
        label="Tags"
        optional
        hint="Separate tags with commas, such as grant, legal."
        value={form.tagsText}
        error={errors.tagsText}
        onValueChange={(value) => set("tagsText", value)}
        onBlur={() => blur("tagsText")}
      />
      <TextArea
        className="sm:col-span-2"
        label="Notes"
        optional
        value={form.notes}
        error={errors.notes}
        limit={4000}
        onValueChange={(value) => set("notes", value)}
        onBlur={() => blur("notes")}
      />
      {withVersionNote ? (
        <TextField
          className="sm:col-span-2"
          label="Note on this file"
          optional
          hint="Shown in the versions list, such as Signed copy."
          value={form.versionNote}
          error={errors.versionNote}
          onValueChange={(value) => set("versionNote", value)}
          onBlur={() => blur("versionNote")}
        />
      ) : null}
      <div className="sm:col-span-2">
        <Checkbox
          label="Confidential"
          description="Only Admins and Superadmins can open it. Members never see it, even in their project."
          checked={form.confidential}
          onCheckedChange={(checked) => set("confidential", checked)}
        />
      </div>
    </div>
  );
}
