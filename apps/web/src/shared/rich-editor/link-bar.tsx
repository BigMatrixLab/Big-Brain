"use client";

import type { Editor } from "@tiptap/core";
import { useEffect, useRef, useState } from "react";
import { Button, TextField } from "@big-brain/ui";
import { normalizeLinkUrl } from "./markdown-bridge";

const LINK_ERROR = "Enter a web address such as https://example.com, or an email address.";

export interface LinkBarProps {
  editor: Editor;
  onClose: () => void;
}

/** Small inline field under the toolbar to set or remove the link on the selection. */
export function LinkBar({ editor, onClose }: LinkBarProps) {
  const current = (editor.getAttributes("link").href as string | undefined) ?? "";
  const [value, setValue] = useState(current);
  const [error, setError] = useState<string | undefined>();
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  const close = () => {
    onClose();
    editor.chain().focus().run();
  };

  const apply = () => {
    const url = normalizeLinkUrl(value);
    if (!url) {
      setError(LINK_ERROR);
      return;
    }
    const chain = editor.chain().focus();
    if (editor.isActive("link")) chain.extendMarkRange("link").setLink({ href: url }).run();
    else if (editor.state.selection.empty) {
      chain.insertContent({ type: "text", text: url, marks: [{ type: "link", attrs: { href: url } }] }).run();
    } else chain.setLink({ href: url }).run();
    onClose();
  };

  const remove = () => {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    onClose();
  };

  return (
    <form
      className="bb-rich__linkbar"
      aria-label="Link"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          close();
        }
      }}
    >
      <TextField
        ref={input}
        className="bb-rich__linkfield"
        label="Link address"
        type="url"
        inputMode="url"
        autoComplete="off"
        placeholder="https://example.com"
        value={value}
        onValueChange={(next) => {
          setValue(next);
          if (error) setError(undefined);
        }}
        error={error}
      />
      <div className="bb-rich__linkactions">
        <Button type="submit" size="sm">Apply link</Button>
        {current ? <Button type="button" size="sm" variant="ghost" onClick={remove}>Remove link</Button> : null}
        <Button type="button" size="sm" variant="ghost" onClick={close}>Cancel</Button>
      </div>
    </form>
  );
}
