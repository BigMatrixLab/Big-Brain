"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Alert, Button, Modal } from "@big-brain/ui";

export interface ConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** Says what will happen: "Reset Farhan's password?" */
  title: string;
  icon?: LucideIcon;
  /** One or two sentences on the consequence, including what is kept. */
  children: ReactNode;
  /** Repeats the verb: "Reset password". Never "OK". */
  confirmLabel: string;
  busy?: boolean;
  busyLabel?: string;
  /** Shown when the action failed, so the person can try again or cancel. */
  error?: string | null;
  danger?: boolean;
}

/**
 * Confirmation for what cannot be undone. An alert dialog: first focus on
 * Cancel, Escape cancels, and Return does not trigger the action.
 */
export function ConfirmModal({ open, onClose, onConfirm, title, icon, children, confirmLabel, busy, busyLabel, error, danger }: ConfirmModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      role="alertdialog"
      className="bb-cardsheet"
      title={title}
      icon={icon}
      iconTone={danger ? "danger" : "accent"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={danger ? "danger" : "default"} onClick={onConfirm} busy={busy} busyLabel={busyLabel}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="m-0">{children}</div>
        {error ? (
          <Alert tone="danger" title="That did not work" urgent>
            {error}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
