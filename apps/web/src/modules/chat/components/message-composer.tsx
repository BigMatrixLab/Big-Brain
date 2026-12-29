"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { CircleAlert, Lock, Reply, Sparkles, Video, X } from "lucide-react";
import type { ChatAttachmentInput, ChatPerson, Clip, SendGifInput, SendPollInput } from "@big-brain/types";
import { Avatar, Composer, IconButton, cx, useToast, type ComposerAttachment, type ComposerHandle, type ComposerSuggestionKey } from "@big-brain/ui";
import { isPreviewableImage, readImageSize } from "@/shared/files/read-image-size";
import { restoreDraft, storeDraft } from "../lib/composer-logic";
import { useComposerPreference } from "../lib/composer-preference";
import { searchEmoji } from "../lib/emoji";
import { useEmojiGroups } from "../lib/emoji-full";
import type { FormatResult } from "../lib/format-text";
import { improveBody, matchCommands, slashQuery, type SlashCommand, type SlashCommandId } from "../lib/slash-commands";
import { useFormatShortcuts } from "../lib/use-format-shortcuts";
import { useIsDesktop } from "../lib/use-is-desktop";
import { useAiReady } from "@/shared/ai/ai-improve-button";
import { api } from "@/shared/api/client";
import { ClipsPicker } from "@/shared/clips/clips-picker";
import { CreatePollDialog } from "./create-poll-dialog";
import { SecretDialog } from "./secret-dialog";
import { useChatGroups } from "./use-chat-groups";
import { EmojiPicker } from "./emoji-picker";
import { FormatToolbar } from "./format-toolbar";
import { RichComposer, type RichComposerHandle } from "./rich-composer";


/** Drafts kept per conversation while the page is open (Composer README: drafts survive switching). */
const drafts = new Map<string, string>();

const MAX_FILE_BYTES = 25 * 1024 * 1024;

interface LocalFile extends ComposerAttachment {
  sizeBytes: number;
  mimeType: string;
  /** Pixel size of a picture, read right after it is picked, so the message can reserve its space. */
  width?: number;
  height?: number;
  /** The picked file. Its bytes upload right after the message is sent. */
  file: File;
}

type Suggestion =
  | { kind: "person"; id: string; handle: string; person: ChatPerson | null; label: string; hint: string }
  | { kind: "emoji"; id: string; char: string; label: string }
  | { kind: "command"; id: string; command: SlashCommand };

/** Shown in the empty box so people find the slash commands. The box's accessible name stays "Message #channel". */
const COMMAND_HINT = "Type / for commands: poll, meme, gif, schedule";

export interface MessageComposerProps {
  /** "Message #scriptor". */
  label: string;
  /** Keeps a separate draft per conversation or thread. */
  draftKey: string;
  /** People offered after "@". */
  members: ChatPerson[];
  viewerId: string;
  disabled?: boolean;
  disabledReason?: string | null;
  /**
   * Sends. Return nothing to clear the text at once (the log shows Sending and
   * Retry); return a promise to keep the text until it resolves, and on failure.
   */
  onSend: (text: string, attachments: ChatAttachmentInput[], options?: { secretTo?: string[]; urgent?: boolean }) => void | Promise<void>;
  /** Offers /secret: the next message is seen only by the people chosen. Not for threads or direct messages. */
  allowSecret?: boolean;
  /** The message the next one answers. Shown above the box until it is sent or cancelled. */
  replyingTo?: { name: string; text: string } | null;
  onCancelReply?: () => void;
  /** Sends a clip from the library as its own message (empty text). Shows the Clips button when set. */
  onSendClip?: (clip: { id: string; title: string; durationMs: number }) => void | Promise<void>;
  /** Send a GIF from the library. Adds the GIFs tab next to the memes. */
  onSendGif?: (gif: SendGifInput) => void | Promise<void>;
  /** Start a poll. Adds Poll to the + menu. */
  onSendPoll?: (poll: SendPollInput) => void | Promise<void>;
  /** Offers /schedule: opens the dialog that writes a message to send later. */
  onSchedule?: () => void;
  /** Offers /groups: opens the user groups dialog. */
  onGroups?: () => void;
  /** Starts or joins this conversation's huddle. Undefined where there is none (DMs call from the header). */
  onHuddle?: () => void;
  /** /remind, /meeting and /card. Each is undefined where it does not apply. */
  onRemind?: () => void;
  onMeeting?: () => void;
  onCard?: () => void;
  /** Up arrow in an empty composer: edit your last message. */
  onEditLast?: () => void;
  autoFocus?: boolean;
  className?: string;
}

/** The Composer with the people menu for "@", emoji for ":" and the Emoji button, and file chips. */
export function MessageComposer({
  label,
  draftKey,
  members,
  viewerId,
  disabled,
  disabledReason,
  onSend,
  onSendClip,
  onSendGif,
  onSendPoll,
  onSchedule,
  onGroups,
  onHuddle,
  onRemind,
  onMeeting,
  onCard,
  onEditLast,
  allowSecret,
  replyingTo,
  onCancelReply,
  autoFocus,
  className,
}: MessageComposerProps) {
  const { toast } = useToast();
  const aiReady = useAiReady();
  const [improving, setImproving] = useState(false);
  const listId = useId();
  const isDesktop = useIsDesktop();
  const preference = useComposerPreference();
  const plain = preference === "plain";
  const plainComposer = useRef<ComposerHandle>(null);
  const richComposer = useRef<RichComposerHandle>(null);
  // Both boxes offer focus, insertText, completeMention and completeEmoji; the pickers use whichever is showing.
  const composer = plain ? plainComposer : richComposer;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [emojiQuery, setEmojiQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [files, setFiles] = useState<LocalFile[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [clipsOpen, setClipsOpen] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [secretOpen, setSecretOpen] = useState(false);
  const [secret, setSecret] = useState<string[] | null>(null);
  const [urgent, setUrgent] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [slashClosed, setSlashClosed] = useState(false);
  const [restoredFor, setRestoredFor] = useState<string | null>(null);

  useEffect(() => {
    setRestoredFor(restoreDraft(drafts, draftKey).restored ? draftKey : null);
  }, [draftKey]);

  useEffect(() => {
    // Not on phones: focusing would open the keyboard over the conversation.
    if (autoFocus && !disabled && window.matchMedia("(min-width: 768px)").matches) composer.current?.focus();
  }, [autoFocus, disabled, draftKey]);

  // Loads the full emoji set the first time ":" is typed, and re-renders so ":rock" can find 🪨.
  useEmojiGroups(emojiQuery !== null);
  const userGroups = useChatGroups();

  const suggestions: Suggestion[] = [];
  if (mentionQuery !== null) {
    const q = mentionQuery.toLowerCase();
    for (const p of members) {
      if (p.id === viewerId) continue;
      if (p.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || p.handle.toLowerCase().startsWith(q)) {
        suggestions.push({ kind: "person", id: p.id, handle: p.handle, person: p, label: p.name, hint: p.role.name });
      }
    }
    for (const group of userGroups) {
      if (group.handle.startsWith(q) || group.name.toLowerCase().startsWith(q)) {
        suggestions.push({ kind: "person", id: group.id, handle: group.handle, person: null, label: `@${group.handle}`, hint: `Group, ${group.memberIds.length} ${group.memberIds.length === 1 ? "person" : "people"}` });
      }
    }
    if ("everyone".startsWith(q)) {
      suggestions.push({ kind: "person", id: "everyone", handle: "everyone", person: null, label: "@everyone", hint: "Notify everyone here" });
    }
  } else if (emojiQuery !== null && emojiQuery.length >= 2) {
    for (const e of searchEmoji(emojiQuery, 6)) {
      suggestions.push({ kind: "emoji", id: e.name, char: e.char, label: `:${e.name}:` });
    }
  }
  const available = new Set<SlashCommandId>();
  if (onSendPoll) available.add("poll");
  if (onSendClip) {
    available.add("gif");
    available.add("meme");
  }
  if (allowSecret) available.add("secret");
  available.add("urgent");
  if (aiReady && !secret) available.add("improve");
  if (onSchedule) available.add("schedule");
  if (onGroups) available.add("groups");
  if (onHuddle) available.add("huddle");
  if (onRemind) available.add("remind");
  if (onMeeting) available.add("meeting");
  if (onCard) available.add("card");
  const slash = slashQuery(draftText);
  if (slash !== null && !slashClosed && mentionQuery === null && emojiQuery === null) {
    for (const command of matchCommands(slash, available)) suggestions.push({ kind: "command", id: `/${command.id}`, command });
  }
  // Commands show in full (the list scrolls); people and emoji stay at six.
  const shown = suggestions.slice(0, suggestions[0]?.kind === "command" ? 12 : 6);
  const open = shown.length > 0;

  const runCommand = (id: SlashCommandId) => {
    if (id === "improve") {
      // Not run now: it waits for the message. "/improve " stays in the box and the message is fixed when it is sent.
      if (plain) plainComposer.current?.applyEdit({ value: "/improve ", selectionStart: 9, selectionEnd: 9 });
      else {
        richComposer.current?.clear();
        richComposer.current?.insertText("/improve ");
      }
      setDraftText("/improve ");
      return;
    }
    clearText();
    if (id === "poll") setPollOpen(true);
    else if (id === "gif" || id === "meme") setClipsOpen(true);
    else if (id === "secret") setSecretOpen(true);
    else if (id === "urgent") setUrgent(true);
    else if (id === "schedule") onSchedule?.();
    else if (id === "groups") onGroups?.();
    else if (id === "huddle") onHuddle?.();
    else if (id === "remind") onRemind?.();
    else if (id === "meeting") onMeeting?.();
    else if (id === "card") onCard?.();
  };

  const pick = (s: Suggestion | undefined) => {
    if (!s) return;
    if (s.kind === "person") composer.current?.completeMention(s.handle);
    else if (s.kind === "emoji") composer.current?.completeEmoji(s.char);
    else runCommand(s.command.id);
    setMentionQuery(null);
    setEmojiQuery(null);
  };

  const clearText = () => {
    if (plain) plainComposer.current?.applyEdit({ value: "", selectionStart: 0, selectionEnd: 0 });
    else richComposer.current?.clear();
    setDraftText("");
    storeDraft(drafts, draftKey, "");
  };

  const onText = (text: string) => {
    setDraftText(text);
    setSlashClosed(false);
    storeDraft(drafts, draftKey, text);
  };

  const onSuggestionKey = (key: ComposerSuggestionKey) => {
    if (key === "ArrowDown") setActive((a) => (a + 1) % shown.length);
    else if (key === "ArrowUp") setActive((a) => (a - 1 + shown.length) % shown.length);
    else if (key === "Escape") {
      setSlashClosed(true);
      setMentionQuery(null);
      setEmojiQuery(null);
    } else pick(shown[active]);
  };

  const applyFormatResult = useCallback((result: FormatResult) => plainComposer.current?.applyEdit(result), []);
  const formatHandlers = useFormatShortcuts(applyFormatResult);

  const onKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (event.key === "Escape" && !open && replyingTo) {
      event.preventDefault();
      onCancelReply?.();
      return;
    }
    if (
      event.key === "ArrowUp" &&
      !open &&
      !event.altKey &&
      !event.shiftKey &&
      !event.metaKey &&
      !event.ctrlKey &&
      target instanceof HTMLTextAreaElement &&
      target.value === "" &&
      onEditLast
    ) {
      event.preventDefault();
      onEditLast();
    }
  };

  const removeFile = (id: string) => setFiles((current) => current.filter((f) => f.id !== id));
  const onMention = (q: string | null) => {
    setMentionQuery(q);
    setActive(0);
  };
  const onEmojiQuery = (q: string | null) => {
    setEmojiQuery(q);
    setActive(0);
  };
  const hint = restoredFor === draftKey && !disabled ? "Draft restored" : undefined;

  const attach = (list: File[]) => {
    const added: LocalFile[] = list.map((file, i) => ({
      id: `${Date.now()}-${i}-${file.name}`,
      name: file.name,
      sizeBytes: file.size,
      mimeType: file.type || "application/octet-stream",
      // Files upload after the message is sent, so a chip is ready as soon as it is checked.
      status: file.size > MAX_FILE_BYTES ? "failed" : "ready",
      file,
    }));
    setFiles((current) => [...current, ...added]);
    for (const item of added) {
      if (!isPreviewableImage(item.mimeType, item.name)) continue;
      void readImageSize(item.file).then((size) => {
        if (size) setFiles((current) => current.map((f) => (f.id === item.id ? { ...f, ...size } : f)));
      });
    }
  };

  const send = (text: string, ids: string[]) => {
    const body = improveBody(text);
    if (body !== null) return improveThenSend(body, ids);
    return sendNow(text, ids);
  };

  /** "/improve ..." in front of a message: fix and polish it first, then send. If the helper fails, the message goes as written. */
  const improveThenSend = async (body: string, ids: string[]) => {
    if (secret) {
      toast({ title: "Sent as written", description: "The writing helper is off for secret messages.", tone: "info" });
      return sendNow(body, ids);
    }
    setImproving(true);
    try {
      const { text } = await api.ai.improve({ text: body, mode: "polish" });
      return await sendNow(text, ids);
    } catch (e) {
      toast({ title: "Sent as written", description: e instanceof Error ? e.message : "The writing helper did not answer.", tone: "info" });
      return await sendNow(body, ids);
    } finally {
      setImproving(false);
    }
  };

  const sendNow = (text: string, ids: string[]) => {
    const chosen = files
      .filter((f) => ids.includes(f.id))
      .map(({ name, sizeBytes, mimeType, width, height, file }) => ({ name, sizeBytes, mimeType, width, height, file }));
    const options = { ...(secret ? { secretTo: secret } : {}), ...(urgent ? { urgent: true } : {}) };
    const result = onSend(text, chosen, Object.keys(options).length > 0 ? options : undefined);
    const clear = () => {
      setSecret(null);
      setUrgent(false);
      setRestoredFor(null);
      setFiles((current) => current.filter((f) => !ids.includes(f.id)));
      drafts.delete(draftKey);
    };
    if (result && typeof result.then === "function") return result.then(clear);
    clear();
    return undefined;
  };

  return (
    <div ref={wrapRef} className={cx("relative", className)} onKeyDownCapture={onKeyDownCapture}>
      {open && (
        <div
          id={listId}
          className="bb-menu absolute bottom-full left-2 z-30 mb-1 max-h-[45dvh] max-w-[calc(100%-16px)] overflow-y-auto"
          role="listbox"
          aria-label={shown[0]?.kind === "emoji" ? "Emoji" : shown[0]?.kind === "command" ? "Commands" : "People to mention"}
        >
          {shown.map((s, i) => (
            <button
              key={s.id}
              type="button"
              role="option"
              aria-selected={i === active}
              tabIndex={-1}
              className={cx("bb-menu__item", i === active && "is-active")}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(s)}
            >
              {s.kind === "person" ? (
                <>
                  {s.person ? (
                    <Avatar name={s.person.name} src={s.person.avatarUrl} color={s.person.role.color} size="sm" presence={s.person.presence} />
                  ) : null}
                  <span className="bb-menu__text">
                    {s.label}
                    <small>{s.hint}</small>
                  </span>
                </>
              ) : s.kind === "command" ? (
                <span className="bb-menu__text">
                  /{s.command.name}
                  <small>{s.command.help}</small>
                </span>
              ) : (
                <>
                  <span className="text-[18px] leading-none" aria-hidden>
                    {s.char}
                  </span>
                  <span className="bb-menu__text">{s.label}</span>
                </>
              )}
            </button>
          ))}
        </div>
      )}
      {replyingTo ? (
        <div className="mb-1.5 flex items-center gap-2.5 rounded-control border-0 border-l-[3px] border-solid border-accent bg-accent-soft py-1 pr-1 pl-2.5 text-[13px]" role="status">
          <Reply className="bb-ico shrink-0 text-accent-text" aria-hidden />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-semibold text-accent-text">Replying to {replyingTo.name}</span>
            <span className="truncate text-text-muted">{replyingTo.text}</span>
          </span>
          <IconButton label="Cancel reply" icon={X} size="sm" onClick={() => onCancelReply?.()} />
        </div>
      ) : null}
      {urgent ? (
        <div className="flex items-center gap-2 px-3 pb-1 text-[13px] text-text-muted">
          <CircleAlert className="bb-ico text-danger" aria-hidden />
          <span>Urgent: everyone who can see your next message is notified, even if they muted this. 5 a day.</span>
          <IconButton label="Send as a normal message" icon={X} size="sm" onClick={() => setUrgent(false)} />
        </div>
      ) : null}
      {improving ? (
        <p role="status" className="type-meta m-0 flex items-center gap-1.5 px-3 pb-1 text-text-muted">
          <Sparkles className="bb-ico animate-pulse text-accent-text" aria-hidden />
          Improving your message, then sending...
        </p>
      ) : null}
      {secret ? (
        <div className="flex items-center gap-2 px-3 pb-1 text-[13px] text-text-muted">
          <Lock className="bb-ico" aria-hidden />
          <span>
            Secret: only you and {secret.length} {secret.length === 1 ? "person" : "people"} will see your next message.
          </span>
          <IconButton label="Send to everyone instead" icon={X} size="sm" onClick={() => setSecret(null)} />
        </div>
      ) : null}
      {plain ? (
        <>
          <Composer
            key={draftKey}
            ref={plainComposer}
            label={label}
            placeholder={COMMAND_HINT}
            defaultValue={drafts.get(draftKey) ?? ""}
            onValueChange={onText}
            onSend={send}
            attachments={files}
            onAttachFiles={attach}
            onRemoveAttachment={removeFile}
            onMentionQuery={onMention}
            onEmojiQuery={onEmojiQuery}
            suggestionsOpen={open}
            onSuggestionKey={onSuggestionKey}
            onEmoji={() => setPickerOpen(true)}
            disabled={disabled}
            disabledReason={disabledReason ?? undefined}
            // The always-visible toolbar below replaces the built-in row (one that appears on focus
            // would shift the log). Phones skip the toolbar; the shortcuts still work there.
            formatBar="never"
            onTextKeyDown={formatHandlers.onKeyDown}
            onTextPaste={formatHandlers.onPaste}
            draftHint={hint}
            className="w-full"
          />
          {isDesktop && !disabled && <FormatToolbar composer={plainComposer} noAi={secret !== null} />}
          {onSendClip && !disabled && (
            <div className="flex justify-end pt-1">
              <IconButton label="Send a clip" icon={Video} size="sm" onClick={() => setClipsOpen(true)} />
            </div>
          )}
        </>
      ) : (
        <RichComposer
          key={draftKey}
          ref={richComposer}
          label={label}
          placeholder={COMMAND_HINT}
          initialText={restoreDraft(drafts, draftKey).initialText}
          onTextChange={onText}
          onSend={send}
          attachments={files}
          onAttachFiles={attach}
          onRemoveAttachment={removeFile}
          onMentionQuery={onMention}
          onEmojiQuery={onEmojiQuery}
          suggestionsOpen={open}
          onSuggestionKey={onSuggestionKey}
          onEmoji={() => setPickerOpen(true)}
          onEditLast={onEditLast}
          onClips={onSendClip ? () => setClipsOpen(true) : undefined}
          onCommands={draftText.trim() === "" ? () => { richComposer.current?.insertText("/"); richComposer.current?.focus(); } : undefined}
          onPoll={onSendPoll ? () => setPollOpen(true) : undefined}
          disabled={disabled}
          disabledReason={disabledReason ?? undefined}
          draftHint={hint}
          className="w-full"
        />
      )}
      {allowSecret && (
        <SecretDialog
          key={secretOpen ? "open" : "closed"}
          open={secretOpen}
          onClose={() => setSecretOpen(false)}
          people={members.filter((p) => p.id !== viewerId)}
          initial={secret ?? []}
          onChoose={(ids) => setSecret(ids)}
        />
      )}
      {onSendPoll && <CreatePollDialog open={pollOpen} onClose={() => setPollOpen(false)} onCreate={onSendPoll} />}
      {onSendClip && (
        <ClipsPicker
          open={clipsOpen}
          gifs={onSendGif ? { clipsLabel: "Memes", onPick: ({ id, title, url, previewUrl, width, height }) => onSendGif({ id, title, url, previewUrl, width, height }) } : undefined}
          onClose={() => setClipsOpen(false)}
          onPick={async (clip: Clip) => {
            setClipsOpen(false);
            try {
              await onSendClip({ id: clip.id, title: clip.title, durationMs: clip.durationMs });
            } catch {
              toast({ title: "Clip not sent. Check your connection and send it again.", tone: "danger" });
            }
          }}
        />
      )}
      <EmojiPicker
        open={pickerOpen}
        anchor={wrapRef.current}
        label="Insert emoji"
        onClose={() => setPickerOpen(false)}
        onPick={(emoji) => {
          setPickerOpen(false);
          window.setTimeout(() => {
            composer.current?.focus();
            composer.current?.insertText(emoji);
          }, 0);
        }}
      />
    </div>
  );
}
