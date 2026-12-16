"use client";

import { Download, ExternalLink } from "lucide-react";
import { Button } from "@big-brain/ui";
import { Sheet } from "@/shell/sheet";
import { FilePreview } from "./file-preview";
import { useOpenFile } from "./use-open-file";

export interface FilePreviewDrawerFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
}

export interface FilePreviewDrawerProps {
  open: boolean;
  onClose: () => void;
  /** The file to show; the drawer renders nothing while null. */
  file: FilePreviewDrawerFile | null;
  /** Returns the short-lived signed link: for the preview and for Open file. */
  getUrl: () => Promise<string>;
  /** Saves the file to the device (the caller asks for a download link). */
  onDownload: () => void | Promise<void>;
}

/**
 * A right drawer (full screen on phones) that previews a PDF or image without leaving the page.
 * Escape and the backdrop close it, focus stays inside and returns to the trigger on close
 * (the Sheet does this). Files that cannot be previewed show a note and still offer Download file.
 */
export function FilePreviewDrawer({ open, onClose, file, getUrl, onDownload }: FilePreviewDrawerProps) {
  const { open: openFile, opening } = useOpenFile();
  return (
    <Sheet
      open={open && file !== null}
      onClose={onClose}
      title={file?.name ?? "File"}
      className="sm:max-w-[720px]! max-sm:top-0! max-sm:h-dvh! max-sm:max-h-none!"
      footer={
        file ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="secondary" icon={ExternalLink} disabled={opening === file.id} onClick={() => void openFile(file.id, file.name, getUrl)}>
              Open file
            </Button>
            <Button variant="secondary" icon={Download} onClick={() => void onDownload()}>
              Download file
            </Button>
          </div>
        ) : null
      }
    >
      {file ? (
        <div className="flex flex-col gap-4 p-4">
          <FilePreview key={file.id} name={file.name} mimeType={file.mimeType} sizeBytes={file.sizeBytes} getUrl={getUrl} />
        </div>
      ) : null}
    </Sheet>
  );
}
