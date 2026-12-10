"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Trash2, Upload } from "lucide-react";
import { formatDateTime } from "@big-brain/shared";
import { Button, Note, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { PosterFrame } from "@/modules/voice/components/poster-frame";
import { POSTER_MAX_KB, posterBrief } from "@/modules/voice/lib/poster-brief";

/**
 * The meeting's waiting-room poster, for the people who can edit it. Without an upload, the default poster shows.
 * "Copy AI instructions" gives a ready brief to paste into any AI chat; the file it returns is uploaded here.
 */
export function PosterPanel({ meetingId, title, start }: { meetingId: string; title: string; start: string }) {
  const { toast } = useToast();
  const [html, setHtml] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const brief = posterBrief({ title, when: `${formatDateTime(start)}, Dhaka time` });

  useEffect(() => {
    let live = true;
    api.meetings
      .poster(meetingId)
      .then((p) => live && setHtml(p.html))
      .catch(() => live && setHtml(null));
    return () => {
      live = false;
    };
  }, [meetingId]);

  async function copyBrief() {
    try {
      await navigator.clipboard.writeText(brief);
      toast({ title: "Instructions copied. Paste them into your AI chat." });
    } catch {
      toast({ title: "Could not copy. Select the text below and copy it.", tone: "danger" });
    }
  }

  async function upload(f: File | undefined) {
    if (!f) return;
    setProblem(null);
    if (f.size > POSTER_MAX_KB * 1000) return setProblem(`That file is over ${POSTER_MAX_KB} KB. Ask the AI for smaller pictures.`);
    if (!/\.html?$/i.test(f.name) && f.type !== "text/html") return setProblem("Choose an HTML file (it ends in .html).");
    setBusy(true);
    try {
      const saved = await api.meetings.savePoster(meetingId, await f.text());
      setHtml(saved.html);
      toast({ title: "Poster saved" });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not save the poster. Try again.");
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api.meetings.removePoster(meetingId);
      setHtml(null);
      toast({ title: "Poster removed. The default poster will show." });
    } catch {
      setProblem("Could not remove the poster. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Note size="ui">
        People who open the room early see a poster with a countdown, from 12 minutes before the start.{" "}
        {html ? "Your uploaded poster shows." : "No poster uploaded, so the default poster shows."}
      </Note>

      {html ? <PosterFrame html={html} label="Poster preview" /> : null}

      <div className="flex flex-wrap gap-2">
        <input ref={file} type="file" accept=".html,.htm,text/html" className="bb-sr" aria-label="Poster HTML file" onChange={(e) => void upload(e.target.files?.[0])} />
        <Button variant="secondary" busy={busy} busyLabel="Saving..." onClick={() => file.current?.click()}>
          <Upload className="bb-ico" aria-hidden />
          {html ? "Replace poster file" : "Upload poster file"}
        </Button>
        {html ? (
          <Button variant="ghost" disabled={busy} onClick={() => void remove()}>
            <Trash2 className="bb-ico" aria-hidden />
            Remove poster
          </Button>
        ) : null}
      </div>
      {problem ? (
        <p className="type-meta m-0 text-danger" role="alert">
          {problem}
        </p>
      ) : null}

      <details className="rounded-card border border-separator bg-surface-raised px-4 py-3">
        <summary className="type-ui cursor-pointer text-text">Make a poster with AI</summary>
        <p className="type-meta mb-3 mt-2 text-text-muted">
          Copy these instructions into any AI chat, fill in the square brackets, then upload the HTML file it gives you. The poster is 1600 by 900 pixels, and the
          bottom band is kept empty for the countdown.
        </p>
        <Button variant="secondary" onClick={() => void copyBrief()}>
          <Copy className="bb-ico" aria-hidden />
          Copy AI instructions
        </Button>
        <pre className="type-meta mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-card bg-surface p-3 text-text-muted">{brief}</pre>
      </details>
    </div>
  );
}
