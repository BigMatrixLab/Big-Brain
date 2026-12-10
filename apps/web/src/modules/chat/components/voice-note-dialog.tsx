"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { Alert, Button, Modal } from "@big-brain/ui";
import { formatShortDhakaDate, formatTime24 } from "@big-brain/shared";

type Phase = "idle" | "recording" | "recorded";

const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
const MAX_SECONDS = 300;

function pickType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t));
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Records a voice note with the microphone and hands it over as an audio file. Nothing is kept if you cancel. */
export function VoiceNoteDialog({ open, onClose, onAttach }: { open: boolean; onClose: () => void; onAttach: (file: File) => void }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ url: string; file: File } | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number | null>(null);

  const release = useCallback(() => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  const reset = useCallback(() => {
    release();
    if (recorder.current && recorder.current.state !== "inactive") {
      recorder.current.onstop = null;
      recorder.current.stop();
    }
    recorder.current = null;
    chunks.current = [];
    setPreview((p) => {
      if (p) URL.revokeObjectURL(p.url);
      return null;
    });
    setPhase("idle");
    setSeconds(0);
    setProblem(null);
  }, [release]);

  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);
  useEffect(() => reset, [reset]);

  const stop = useCallback(() => {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  const start = async () => {
    setProblem(null);
    const type = pickType();
    if (!navigator.mediaDevices?.getUserMedia || !type) {
      setProblem("This browser cannot record audio. Try Chrome, Edge, Firefox or Safari.");
      return;
    }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setProblem("Big-Matrix Ops cannot use the microphone. Allow it in the browser's site settings, then try again.");
      return;
    }
    const rec = new MediaRecorder(stream.current, { mimeType: type });
    chunks.current = [];
    rec.ondataavailable = (e) => e.data.size > 0 && chunks.current.push(e.data);
    rec.onstop = () => {
      release();
      const blob = new Blob(chunks.current, { type: type.split(";")[0] });
      const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
      const now = new Date();
      const stamp = `${formatShortDhakaDate(now)} ${formatTime24(now)}`.replace(/[^A-Za-z0-9]+/g, ".");
      const file = new File([blob], `Voice note ${stamp}.${ext}`, { type: blob.type });
      setPreview({ url: URL.createObjectURL(file), file });
      setPhase("recorded");
    };
    recorder.current = rec;
    rec.start();
    setSeconds(0);
    setPhase("recording");
    timer.current = window.setInterval(() => setSeconds((s) => s + 1), 1000);
  };

  useEffect(() => {
    if (phase === "recording" && seconds >= MAX_SECONDS) stop();
  }, [phase, seconds, stop]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record a voice note"
      icon={Mic}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {phase === "recorded" && preview ? (
            <>
              <Button variant="secondary" onClick={reset}>
                Record again
              </Button>
              <Button
                variant="solid"
                onClick={() => {
                  onAttach(preview.file);
                  onClose();
                }}
              >
                Attach voice note
              </Button>
            </>
          ) : null}
        </>
      }
    >
      <div className="flex flex-col items-center gap-3 py-2">
        <p className="type-body m-0 text-text-muted" role="status" aria-live="polite">
          {phase === "idle" ? "Press Start recording and speak. Up to 5 minutes." : phase === "recording" ? `Recording ${clock(seconds)}` : `Recorded ${clock(seconds)}`}
        </p>
        {phase === "idle" ? (
          <Button variant="solid" icon={Mic} onClick={() => void start()}>
            Start recording
          </Button>
        ) : null}
        {phase === "recording" ? (
          <Button variant="danger" icon={Square} onClick={stop}>
            Stop recording
          </Button>
        ) : null}
        {phase === "recorded" && preview ? (
          // eslint-disable-next-line jsx-a11y/media-has-caption
          <audio controls src={preview.url} aria-label="Play your recording" className="w-full" />
        ) : null}
        {problem ? (
          <Alert tone="attention" title="Could not record">
            {problem}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
