"use client";

import { useRef, useState } from "react";
import { Download } from "lucide-react";
import type { ChatMessageRecord } from "@big-brain/types";
import { displayDayKey } from "@big-brain/shared";
import { Alert, Button, Modal, Radio, RadioGroup, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { downloadBlob } from "@/shared/files/download";
import { EXPORT_MIME, exportFileName, orderForExport, toCsv, toJson, toRow, toText, type ExportFormat } from "../lib/channel-export";

const MAX_PAGES = 200;
const MAX_THREADS = 300;
const PARALLEL = 4;

const FORMATS: { id: ExportFormat; label: string }[] = [
  { id: "text", label: "Text (easy to read)" },
  { id: "csv", label: "CSV (opens in a spreadsheet)" },
  { id: "json", label: "JSON (for other tools)" },
];

export interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
  channelId: string;
  title: string;
}

/** Saves what the person can see in this conversation. Built here by reading the pages the app already loads, so the server does no extra work. */
export function ExportDialog({ open, onClose, channelId, title }: ExportDialogProps) {
  const [format, setFormat] = useState<ExportFormat>("text");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const cancelled = useRef(false);
  const { toast } = useToast();
  if (!open) return null;

  async function run() {
    cancelled.current = false;
    setBusy(true);
    setError(null);
    try {
      const channel: ChatMessageRecord[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const got = await api.chat.messages(channelId, cursor ? { before: cursor } : undefined);
        channel.push(...got.items);
        setProgress(`${channel.length} messages read`);
        if (!got.nextCursor || cancelled.current) break;
        cursor = got.nextCursor;
      }
      const roots = channel.filter((m) => m.replyCount > 0 && !m.threadRootId).slice(0, MAX_THREADS);
      const replies = new Map<string, ChatMessageRecord[]>();
      let next = 0;
      let done = 0;
      await Promise.all(
        Array.from({ length: PARALLEL }, async () => {
          while (next < roots.length && !cancelled.current) {
            const root = roots[next++] as ChatMessageRecord;
            replies.set(root.id, (await api.chat.thread(root.id)).replies);
            setProgress(`${channel.length} messages read, threads ${++done} of ${roots.length}`);
          }
        }),
      );
      if (cancelled.current) return;
      const rows = orderForExport(channel, replies).map(toRow);
      const body = format === "csv" ? toCsv(rows) : format === "json" ? toJson(title, rows) : toText(title, rows);
      downloadBlob(new Blob([body], { type: EXPORT_MIME[format] }), exportFileName(title, format, displayDayKey(Date.now())));
      toast({ title: `Saved ${rows.length} messages`, tone: "success" });
      onClose();
    } catch (e) {
      setError((e as Error).message || "The export did not finish.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  return (
    <Modal
      open
      onClose={() => {
        cancelled.current = true;
        onClose();
      }}
      title={`Export ${title}`}
      icon={Download}
      footer={
        <>
          <Button
            variant="secondary"
            onClick={() => {
              cancelled.current = true;
              onClose();
            }}
          >
            Cancel
          </Button>
          <Button variant="solid" icon={Download} busy={busy} busyLabel="Exporting..." onClick={() => void run()}>
            Export messages
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="bb-muted m-0 text-[13px]">
          Saves the messages you can see here, with thread replies, oldest first. Secret messages are included only if you are in their audience. Files are listed by name, not saved.
        </p>
        <RadioGroup legend="Format" value={format} onValueChange={(v) => setFormat(v as ExportFormat)}>
          {FORMATS.map((f) => (
            <Radio key={f.id} value={f.id} label={f.label} />
          ))}
        </RadioGroup>
        {busy && progress ? (
          <p className="bb-muted m-0 text-[13px]" role="status">
            {progress}
          </p>
        ) : null}
        {error ? (
          <Alert tone="danger" title="Could not export">
            {error}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
