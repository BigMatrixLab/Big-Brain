"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CircleAlert, KeyRound, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { ApiError } from "@big-brain/api-client";
import { formatDate, formatRelative } from "@big-brain/shared";
import { MAX_PASSKEYS, type Passkey } from "@big-brain/types";
import { Alert, Button, IconButton, LoadingRegion, Modal, Note, Panel, SkeletonItem, TextField, useToast } from "@big-brain/ui";
import { ConfirmModal } from "@/modules/people/components/confirm-modal";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { alreadyAdded, createPasskey, passkeysSupported, wasCancelled } from "@/shared/passkeys/passkeys";

type Dialog = { type: "add" } | { type: "rename" | "remove"; passkey: Passkey };

/** Settings, Security: sign in with a fingerprint, face or PIN instead of email, password and 2FA code. */
export function PasskeysPanel() {
  const { toast } = useToast();
  const passkeys = useResource(() => api.passkeys.list(), []);
  const [supported, setSupported] = useState(true);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [remove, removing] = useAction((id: string) => api.passkeys.remove(id).then(() => true as const));
  useEffect(() => setSupported(passkeysSupported()), []);

  const list = passkeys.status === "ready" ? passkeys.data : [];
  const full = list.length >= MAX_PASSKEYS;
  const close = () => {
    setDialog(null);
    removing.reset();
  };

  return (
    <Panel title="Passkeys" icon={KeyRound} headingLevel={3} meta={list.length > 0 ? `${list.length} of ${MAX_PASSKEYS}` : undefined}>
      <div className="flex flex-col gap-3">
        {passkeys.status === "loading" ? (
          <LoadingRegion label="Loading your passkeys">
            <SkeletonItem />
          </LoadingRegion>
        ) : passkeys.status === "error" ? (
          <Alert
            tone="danger"
            icon={CircleAlert}
            title="Could not load your passkeys"
            actions={
              <Button size="sm" icon={RotateCcw} onClick={passkeys.reload}>
                Retry
              </Button>
            }
          >
            {passkeys.error.message}
          </Alert>
        ) : list.length > 0 ? (
          <ul className="m-0 flex list-none flex-col p-0" aria-label="Your passkeys">
            {list.map((p) => (
              <li key={p.id} className="flex items-center gap-3 border-0 border-t border-solid border-separator py-3 first:border-t-0 first:pt-0">
                <KeyRound className="bb-ico bb-muted shrink-0" aria-hidden />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="type-ui [overflow-wrap:anywhere]">
                    <span className="font-semibold">{p.name}</span>
                  </span>
                  <span className="bb-muted type-meta">
                    Added {formatDate(p.createdAt)} · {p.lastUsedAt ? `Last used ${formatRelative(p.lastUsedAt)}` : "Not used yet"} · {p.synced ? "Works on your synced devices" : "This device or key only"}
                  </span>
                </span>
                <IconButton icon={Pencil} size="sm" label={`Rename ${p.name}`} onClick={() => setDialog({ type: "rename", passkey: p })} />
                <IconButton icon={Trash2} size="sm" label={`Remove ${p.name}`} onClick={() => setDialog({ type: "remove", passkey: p })} />
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Note className="min-w-0 flex-1 basis-60">
            {!supported
              ? "This browser does not support passkeys. Open Settings in an up-to-date Chrome, Edge, Safari or Firefox to add one."
              : full
                ? "You have the most passkeys an account can have. Remove one to add another."
                : "Sign in with your fingerprint, face or screen lock instead of your password and 2FA code. Your password keeps working."}
          </Note>
          {supported ? (
            <Button variant="secondary" icon={Plus} disabled={full || passkeys.status !== "ready"} onClick={() => setDialog({ type: "add" })}>
              Add passkey
            </Button>
          ) : null}
        </div>
      </div>

      {dialog?.type === "add" ? (
        <AddDialog
          onClose={close}
          onAdded={(p) => {
            passkeys.setData((rows) => [p, ...rows]);
            toast({ title: "Passkey added", description: "Next time, choose Sign in with a passkey." });
          }}
        />
      ) : null}
      {dialog?.type === "rename" ? <RenameDialog passkey={dialog.passkey} onClose={close} onSaved={(p) => passkeys.setData((rows) => rows.map((r) => (r.id === p.id ? p : r)))} /> : null}
      <ConfirmModal
        open={dialog?.type === "remove"}
        onClose={close}
        icon={Trash2}
        title={`Remove ${dialog?.type === "remove" ? dialog.passkey.name : "passkey"}?`}
        confirmLabel="Remove passkey"
        danger
        busy={removing.busy}
        busyLabel="Removing..."
        error={removing.error?.message}
        onConfirm={async () => {
          if (dialog?.type !== "remove" || !(await remove(dialog.passkey.id))) return;
          passkeys.setData((rows) => rows.filter((r) => r.id !== dialog.passkey.id));
          close();
          toast({ title: "Passkey removed" });
        }}
      >
        It stops signing in to Big-Matrix Ops at once. Your device may still list it: delete it in the device&apos;s password settings too. Devices that are signed in stay signed in; see Sessions.
      </ConfirmModal>
    </Panel>
  );
}

const FORM_ID = "passkey-form";

function AddDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (p: Passkey) => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [add, adding] = useAction(async (current: string) => {
    const options = await api.passkeys.startAdding(current);
    let registration;
    try {
      registration = await createPasskey(options);
    } catch (e) {
      throw new ApiError(
        "conflict",
        alreadyAdded(e)
          ? "This device already has a passkey for your account."
          : wasCancelled(e)
            ? "No passkey was made. Try again when you are ready."
            : e instanceof Error && !(e instanceof DOMException)
              ? e.message
              : "This browser could not make a passkey. Try another browser or device.",
        0,
      );
    }
    return api.passkeys.add(registration);
  });
  const wrong = typeof adding.error?.details?.password === "string" ? adding.error.details.password : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!password) return setError("Enter your password.");
    const passkey = await add(password);
    if (!passkey) return;
    onAdded(passkey);
    onClose();
  };

  return (
    <Modal
      open
      onClose={adding.busy ? () => undefined : onClose}
      icon={KeyRound}
      title="Add a passkey"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={adding.busy}>
            Cancel
          </Button>
          <Button variant="solid" type="submit" form={FORM_ID} busy={adding.busy} busyLabel="Waiting for your device...">
            Continue
          </Button>
        </>
      }
    >
      <form id={FORM_ID} noValidate className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
        <p className="m-0">Enter your password so we know it is you. Your device then asks for your fingerprint, face or screen lock. Only add a passkey on a device that is yours.</p>
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          data-autofocus
          value={password}
          onValueChange={(v) => {
            setPassword(v);
            setError(undefined);
            if (adding.error) adding.reset();
          }}
          error={error ?? wrong}
        />
        {adding.error && !wrong ? (
          <Alert tone="danger" urgent title="Passkey not added">
            {adding.error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}

function RenameDialog({ passkey, onClose, onSaved }: { passkey: Passkey; onClose: () => void; onSaved: (p: Passkey) => void }) {
  const [name, setName] = useState(passkey.name);
  const [error, setError] = useState<string>();
  const [save, saving] = useAction((next: string) => api.passkeys.rename(passkey.id, next));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setError("Enter a name.");
    const saved = await save(name.trim());
    if (!saved) return;
    onSaved(saved);
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      icon={Pencil}
      title="Rename passkey"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" type="submit" form={FORM_ID} busy={saving.busy} busyLabel="Saving...">
            Save name
          </Button>
        </>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={(e) => void submit(e)}>
        <TextField
          label="Name"
          hint="For example, My phone or Office laptop."
          maxLength={60}
          data-autofocus
          value={name}
          onValueChange={(v) => {
            setName(v);
            if (v.trim()) setError(undefined);
          }}
          error={error ?? saving.error?.message}
        />
      </form>
    </Modal>
  );
}
