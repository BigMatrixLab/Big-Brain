"use client";

import Link from "next/link";
import { ArrowLeft, CircleAlert, Lock, RotateCcw } from "lucide-react";
import type { ChannelDetail } from "@big-brain/types";
import { Button, EmptyState, LoadingRegion, Skeleton, SkeletonText } from "@big-brain/ui";
import { chatHref } from "../lib/chat-view";

export function ChannelStart({ detail, title }: { detail: ChannelDetail; title: string }) {
  return (
    <div className="flex flex-col gap-1 px-5 pt-4 pb-2">
      <p className="bb-section m-0 text-[15px]">{detail.kind === "dm" ? `Start of your conversation with ${detail.name}` : `Start of ${title}`}</p>
      {detail.topic && <p className="bb-muted m-0 text-[13px]">{detail.topic}</p>}
    </div>
  );
}

export function ConversationSkeleton() {
  return (
    <LoadingRegion label="Loading conversation" className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex min-h-14 items-center gap-3 border-b border-separator px-4">
        <div className="flex flex-1 flex-col gap-1.5">
          <Skeleton width={160} height={16} />
          <Skeleton width="45%" height={12} />
        </div>
        <Skeleton shape="tile" width={30} />
        <Skeleton shape="tile" width={30} />
      </div>
      <div className="flex flex-1 flex-col justify-end gap-5 overflow-hidden px-5 pb-4">
        {["70%", "45%", "85%", "60%", "50%"].map((w, i) => (
          <div key={i} className="flex gap-3">
            <Skeleton shape="avatar" width={32} />
            <SkeletonText lines={["30%", w]} className="flex-1" />
          </div>
        ))}
      </div>
      <div className="px-4 pb-4">
        <Skeleton shape="block" height={92} />
      </div>
    </LoadingRegion>
  );
}

export function ConversationError({ code, message, onRetry }: { code: string; message: string; onRetry: () => void }) {
  const forbidden = code === "forbidden";
  const missing = code === "not_found";
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex min-h-14 items-center border-b border-separator px-2 md:hidden">
        <Link href={chatHref(null)} className="bb-btn bb-btn--ghost bb-btn--sm">
          <ArrowLeft className="bb-ico" aria-hidden />
          Conversations
        </Link>
      </div>
      <div className="flex flex-1 items-start justify-center p-4 pt-10">
        <EmptyState
          alert
          icon={forbidden ? Lock : CircleAlert}
          title={
            forbidden
              ? "You are not in this conversation"
              : missing
                ? "This conversation was not found"
                : "Could not load this conversation"
          }
          headingLevel={2}
          panel
          className={forbidden || missing ? "w-full max-w-lg" : "bb-empty--danger w-full max-w-lg"}
          action={
            forbidden || missing ? (
              <Link href={chatHref(null)} className="bb-btn bb-btn--secondary">
                Back to your conversations
              </Link>
            ) : (
              <Button icon={RotateCcw} onClick={onRetry}>
                Retry
              </Button>
            )
          }
        >
          {forbidden
            ? "Private channels and direct messages are open only to their members. Ask someone in it to add you."
            : message}
        </EmptyState>
      </div>
    </div>
  );
}
