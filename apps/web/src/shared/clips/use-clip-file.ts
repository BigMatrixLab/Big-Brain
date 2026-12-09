"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { clipFileProblem, clipLengthProblem, titleFromFileName } from "./clip-format";
import { readClipFile, type ClipFileInfo } from "./poster";

export interface ChosenClip {
  file: File;
  info: ClipFileInfo;
  /** For the preview player. Revoked when another file is chosen or the dialog closes. */
  previewUrl: string;
  suggestedTitle: string;
}

/** Choosing and reading a clip file in the browser: type, size, length, shape and the poster frame. */
export function useClipFile() {
  const [chosen, setChosen] = useState<ChosenClip | null>(null);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<string | undefined>();
  const urlRef = useRef<string | null>(null);
  const run = useRef(0);

  const revoke = () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  };

  const clear = useCallback(() => {
    run.current += 1;
    revoke();
    setChosen(null);
    setProblem(undefined);
    setReading(false);
  }, []);

  const choose = useCallback(async (file: File | undefined) => {
    if (!file) return;
    const id = ++run.current;
    const quick = clipFileProblem(file);
    if (quick) {
      setProblem(quick);
      return;
    }
    setProblem(undefined);
    setReading(true);
    try {
      const info = await readClipFile(file);
      if (id !== run.current) return;
      const tooLong = clipLengthProblem(info.durationMs);
      if (tooLong) {
        setProblem(tooLong);
        return;
      }
      revoke();
      const previewUrl = URL.createObjectURL(file);
      urlRef.current = previewUrl;
      setChosen({ file, info, previewUrl, suggestedTitle: titleFromFileName(file.name) });
    } catch (error) {
      if (id === run.current) setProblem(error instanceof Error ? error.message : "Choose an MP4 clip under 15 MB.");
    } finally {
      if (id === run.current) setReading(false);
    }
  }, []);

  useEffect(
    () => () => {
      run.current += 1;
      revoke();
    },
    [],
  );

  return { chosen, reading, problem, choose, clear };
}
