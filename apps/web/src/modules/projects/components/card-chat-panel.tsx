"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Hash, MessageSquare, RotateCcw } from "lucide-react";
import type { CardChatMention, CardDetail } from "@big-brain/types";
import { formatDateTime, formatRelative } from "@big-brain/shared";
import { Alert, Button, Note, SkeletonText, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { chatHref } from "@/modules/chat/lib/chat-view";
import { PersonLink } from "@/shared/people/person-link";
import { useCardMentions } from "./use-card-mentions";

/** "From a message in #channel", when the card was made from a chat message the viewer can still read. */
export function CardSourceLine({ card }: { card: CardDetail }) {
  const source = card.source;
  if (!source || source.conversationName === null) return null;
  return (
    <p className="type-meta m-0 text-text-muted">
      <Link className="bb-link inline-flex items-center gap-1" href={chatHref(source.conversationId, { message: source.messageId })}>
        <Hash className="bb-ico" aria-hidden />
        From a message in #{source.conversationName}
      </Link>
    </p>
  );
}

/** Posts the card to the project channel and opens that message. */
export function DiscussButton({ card, projectId, size = "sm" }: { card: CardDetail; projectId: string; size?: "sm" | "md" }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const result = await api.projects.discussCard(projectId, card.id);
      router.push(chatHref(result.conversationId, { message: result.messageId }));
    } catch (err) {
      setBusy(false);
      toast({ tone: "danger", title: "Could not post to the channel", description: err instanceof Error ? err.message : undefined });
    }
  };
  return (
    <Button size={size === "sm" ? "sm" : undefined} variant="secondary" icon={MessageSquare} busy={busy} busyLabel="Posting" onClick={() => void run()}>
      Discuss
    </Button>
  );
}

function MentionRow({ mention }: { mention: CardChatMention }) {
  return (
    <li className="flex flex-col gap-0.5">
      <Link className="bb-link" href={chatHref(mention.conversationId, { message: mention.messageId })}>
        {mention.excerpt}
      </Link>
      <span className="type-meta text-text-muted">
        {mention.author ? <PersonLink person={mention.author} /> : "Someone"} in #{mention.conversationName},{" "}
        <time dateTime={mention.at} title={formatDateTime(mention.at)}>
          {formatRelative(mention.at)}
        </time>
      </span>
    </li>
  );
}

/** "Mentioned in chat": the project channel's messages that name this card. */
export function CardChatMentions({ card, projectId }: { card: CardDetail; projectId: string }) {
  const mentions = useCardMentions(projectId, card.id);
  return (
    <section aria-labelledby="card-mentions" className="flex flex-col gap-2">
      <h3 id="card-mentions" className="bb-label m-0 flex items-center gap-1.5">
        <MessageSquare className="bb-ico" aria-hidden />
        Mentioned in chat
      </h3>
      {mentions.status === "loading" ? (
        <div aria-busy="true" aria-label="Loading chat mentions">
          <SkeletonText lines={["90%", "60%"]} />
        </div>
      ) : mentions.status === "error" ? (
        <Alert
          tone="danger"
          title="Could not load chat mentions"
          actions={
            <Button size="sm" icon={RotateCcw} onClick={mentions.reload}>
              Retry
            </Button>
          }
        >
          {mentions.error.message}
        </Alert>
      ) : mentions.data.length === 0 ? (
        <Note size="body">No chat messages mention {card.ref} yet.</Note>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {mentions.data.map((m) => (
            <MentionRow key={m.messageId} mention={m} />
          ))}
        </ul>
      )}
    </section>
  );
}
