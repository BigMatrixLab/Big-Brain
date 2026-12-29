"use client";

import { Check, Copy } from "lucide-react";
import { createContext, useContext, useMemo, useState, type ComponentProps, type ReactNode } from "react";
import ReactMarkdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { noteImageFileId } from "@big-brain/shared";
import { StoredImage } from "@/shared/files/stored-image";
import { outlineEntries } from "./markdown-outline";
import { taskLines } from "./markdown-toggle";

export interface MarkdownViewProps {
  source: string;
  className?: string;
  /** When given, task checkboxes are enabled and call this with the 0-based task index in document order. */
  onToggleTask?: (taskIndex: number, checked: boolean) => void;
  /** Opens a stored picture (a note's own) large. Without it the picture is not a button. */
  onOpenImage?: (fileId: string, alt: string) => void;
}

interface HastNode {
  type?: string;
  value?: string;
  tagName?: string;
  children?: HastNode[];
  position?: { start?: { line?: number } };
}

const SAFE_LINK = /^(https?:|mailto:)/i;
const SAFE_IMAGE = /^https:\/\//i;
const remarkPlugins = [remarkGfm];
/** Keeps the addresses of stored pictures, which the library would drop as an unknown scheme. */
const urlTransform = (url: string) => (noteImageFileId(url) ? url : defaultUrlTransform(url));
/** The task index of the list item being rendered, so its checkbox knows which task it toggles. */
const TaskIndexContext = createContext<number | undefined>(undefined);

function TaskCheckbox({ checked, onToggleTask }: { checked: boolean; onToggleTask?: (index: number, checked: boolean) => void }) {
  const index = useContext(TaskIndexContext);
  const interactive = Boolean(onToggleTask) && index !== undefined;
  return (
    <input
      type="checkbox"
      className="bb-mdoc__check"
      checked={checked}
      disabled={!interactive}
      aria-label={interactive ? "Task done" : undefined}
      onChange={(event) => {
        if (interactive) onToggleTask?.(index, event.currentTarget.checked);
      }}
    />
  );
}

function textOf(node: HastNode | undefined): string {
  if (!node) return "";
  if (node.type === "text") return node.value ?? "";
  return (node.children ?? []).map(textOf).join("");
}

function CodeBlock({ code, children }: { code: string; children: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };
  const Icon = copied ? Check : Copy;
  return (
    <div className="bb-mdoc__codewrap">
      <button type="button" className="bb-mdoc__copy" onClick={copy} aria-label="Copy code" title={copied ? "Copied" : "Copy code"} data-copied={copied || undefined}>
        <Icon size={14} aria-hidden="true" />
        <span aria-live="polite" className="bb-mdoc__copy-text">{copied ? "Copied" : "Copy"}</span>
      </button>
      <pre className="bb-mdoc__pre" tabIndex={0}>{children}</pre>
    </div>
  );
}

/** GitHub-flavoured Markdown, rendered safely: raw HTML is shown as text and only http, https and mailto links work. */
export function MarkdownView({ source, className, onToggleTask, onOpenImage }: MarkdownViewProps) {
  const components = useMemo<Components>(() => {
    const headingIds = new Map(outlineEntries(source).map((e) => [e.line, e.id]));
    const taskIndexByLine = new Map(taskLines(source).map((line, i) => [line, i]));
    const heading = (Tag: "h1" | "h2" | "h3" | "h4") =>
      function Heading({ node, children }: ComponentProps<"h1"> & { node?: HastNode }) {
        return <Tag id={headingIds.get(node?.position?.start?.line ?? -1)} className="bb-mdoc__h">{children}</Tag>;
      };
    return {
      h1: heading("h1"),
      h2: heading("h2"),
      h3: heading("h3"),
      h4: heading("h4"),
      a({ href, children }) {
        if (!href || !SAFE_LINK.test(href)) return <>{children}</>;
        return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
      },
      img({ src, alt }) {
        const url = typeof src === "string" ? src : "";
        const fileId = noteImageFileId(url);
        if (fileId) return <StoredImage fileId={fileId} alt={alt || "Image"} onOpen={onOpenImage ? () => onOpenImage(fileId, alt || "Image") : undefined} />;
        if (!SAFE_IMAGE.test(url)) return <>{alt ?? ""}</>;
        // eslint-disable-next-line @next/next/no-img-element -- static export, no image optimisation (decision 0004)
        return <img src={url} alt={alt ?? ""} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="bb-mdoc__img" />;
      },
      table({ children }) {
        return (
          <div className="bb-mdoc__table" role="region" aria-label="Table" tabIndex={0}>
            <table>{children}</table>
          </div>
        );
      },
      pre({ node, children }: ComponentProps<"pre"> & { node?: HastNode }) {
        return <CodeBlock code={textOf(node).replace(/\n$/, "")}>{children}</CodeBlock>;
      },
      li({ node, className, children }: ComponentProps<"li"> & { node?: HastNode }) {
        const index = className?.includes("task-list-item") ? taskIndexByLine.get(node?.position?.start?.line ?? -1) : undefined;
        return (
          <li className={className}>
            <TaskIndexContext.Provider value={index}>{children}</TaskIndexContext.Provider>
          </li>
        );
      },
      input({ checked, type }: ComponentProps<"input">) {
        return type === "checkbox" ? <TaskCheckbox checked={Boolean(checked)} onToggleTask={onToggleTask} /> : null;
      },
    };
  }, [source, onToggleTask, onOpenImage]);

  return (
    <div className={className ? `bb-mdoc ${className}` : "bb-mdoc"}>
      <ReactMarkdown remarkPlugins={remarkPlugins} urlTransform={urlTransform} components={components}>
        {source}
      </ReactMarkdown>
    </div>
  );
}
