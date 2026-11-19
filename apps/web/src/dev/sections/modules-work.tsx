"use client";

import { useRef, useState } from "react";
import { Check, ExternalLink, Pencil, Trash2, UserPlus } from "lucide-react";
import { mockPeople } from "@big-brain/api-client";
import {
  ChatDayDivider,
  ChatLog,
  ChatMessage,
  ClutterLine,
  Composer,
  KanbanCard,
  KanbanLane,
  NotificationFeed,
  TypingIndicator,
  shouldGroupMessages,
  type ChatMessageData,
  type ComposerAttachment,
  type ComposerHandle,
  type KanbanCardData,
  type KanbanLaneData,
  type KanbanLaneRef,
  type NotificationItem,
  type WorkPerson,
} from "@big-brain/ui";
import { Specimen, States } from "../specimen";

// Fixed "now" so due states and times read the same on every visit: Wed 18 Nov 2026, 10:30 Dhaka.
const NOW = "2026-11-18T04:30:00Z";
const at = (hours: number) => new Date(Date.parse(NOW) + hours * 3_600_000).toISOString();
const atMin = (minutes: number) => new Date(Date.parse(NOW) + minutes * 60_000).toISOString();

function person(id: string): WorkPerson {
  const p = mockPeople.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown fixture person ${id}`);
  return { id: p.id, name: p.name, role: { name: p.role.name, color: p.role.color }, avatarUrl: p.avatarUrl };
}

const ayesha = person("usr_ayesha");
const nadia = person("usr_nadia");
const farhan = person("usr_farhan");
const misbah = person("usr_misbah");
const tahmina = person("usr_tahmina");
const imran = person("usr_imran");
const monir = person("usr_monir");

const LABELS = {
  legal: { id: "lb_legal", name: "Legal", color: "var(--role-researcher)" },
  urgent: { id: "lb_urgent", name: "Urgent", color: "var(--danger)" },
  build: { id: "lb_build", name: "Build", color: "var(--role-software-developer)" },
  events: { id: "lb_events", name: "Events", color: "var(--attention)" },
  funding: { id: "lb_funding", name: "Funding", color: "var(--success)" },
};

const CARD_DUE_SOON: KanbanCardData = {
  id: "c42",
  ref: "SCR-42",
  title: "Draft MoU summary for the board",
  labels: [LABELS.legal, LABELS.urgent],
  dueAt: at(48),
  checklist: { done: 3, total: 5 },
  commentCount: 4,
  attachmentCount: 2,
  assignees: [nadia, farhan],
};
const CARD_OVERDUE: KanbanCardData = {
  id: "c39",
  ref: "SCR-39",
  title: "Ship sign-in with 2FA",
  labels: [LABELS.build],
  dueAt: at(-48),
  commentCount: 9,
  assignees: [farhan],
  watching: true,
};
const CARD_DONE: KanbanCardData = {
  id: "c31",
  ref: "SCR-31",
  title: "Collect Co-PI documents",
  labels: [LABELS.funding],
  dueAt: at(-72),
  done: true,
  checklist: { done: 6, total: 6 },
  assignees: [ayesha],
};
const CARD_UPCOMING: KanbanCardData = {
  id: "c44",
  ref: "SCR-44",
  title: "Book venue for lab stall",
  labels: [LABELS.events],
  dueAt: at(24 * 13),
  assignees: [nadia],
};

const BOARD_LANES: KanbanLaneData[] = [
  { id: "todo", name: "To do" },
  { id: "doing", name: "In progress", wipLimit: 3 },
  { id: "done", name: "Done" },
];

const INITIAL_BOARD: Record<string, KanbanCardData[]> = {
  todo: [
    CARD_UPCOMING,
    {
      id: "c45",
      ref: "SCR-45",
      title: "Write the Scriptor onboarding guide",
      assignees: [tahmina, imran, misbah, ayesha, nadia],
    },
  ],
  doing: [CARD_DUE_SOON, CARD_OVERDUE],
  done: [CARD_DONE],
};

/** A copy with its own id, for specimens that show the same card twice. */
const copy = (card: KanbanCardData, suffix: string): KanbanCardData => ({ ...card, id: `${card.id}-${suffix}` });

function moveCard(board: Record<string, KanbanCardData[]>, cardId: string, toLaneId: string, index: number) {
  const next: Record<string, KanbanCardData[]> = {};
  let moving: KanbanCardData | undefined;
  for (const [laneId, cards] of Object.entries(board)) {
    next[laneId] = cards.filter((c) => {
      if (c.id === cardId) moving = c;
      return c.id !== cardId;
    });
  }
  if (!moving) return board;
  const target = next[toLaneId] ?? [];
  target.splice(index, 0, moving);
  next[toLaneId] = target;
  return next;
}

function Board() {
  const [board, setBoard] = useState(INITIAL_BOARD);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<string | undefined>("c42");
  const counter = useRef(46);
  const lanes: KanbanLaneRef[] = BOARD_LANES.map((l) => ({ id: l.id, name: l.name, count: board[l.id]?.length ?? 0 }));
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2">
      <div className="flex items-start gap-4">
        {BOARD_LANES.map((lane) => (
          <KanbanLane
            key={lane.id}
            lane={lane}
            cards={board[lane.id] ?? []}
            lanes={lanes}
            now={NOW}
            selectedCardId={selected}
            onOpenCard={setSelected}
            onMove={(cardId, toLaneId, index) => setBoard((b) => moveCard(b, cardId, toLaneId, index))}
            onAddCard={(laneId, title) =>
              new Promise<void>((resolve) => {
                window.setTimeout(() => {
                  const id = `c${counter.current++}`;
                  setBoard((b) => ({
                    ...b,
                    [laneId]: [...(b[laneId] ?? []), { id, ref: `SCR-${id.slice(1)}`, title }],
                  }));
                  resolve();
                }, 400);
              })
            }
            collapsed={collapsed[lane.id]}
            onCollapsedChange={(value) => setCollapsed((c) => ({ ...c, [lane.id]: value }))}
            actions={[{ id: "limit", label: "Set card limit", icon: Pencil }]}
          />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Chat

const MENTIONS = [
  { id: nadia.id, handle: "Nadia", name: nadia.name },
  { id: farhan.id, handle: "Farhan", name: farhan.name },
];

const INITIAL_MESSAGES: ChatMessageData[] = [
  {
    id: "m0",
    kind: "system",
    text: "Nadia Karim joined #lab-general",
    createdAt: atMin(-40),
  },
  {
    id: "m1",
    author: { ...ayesha, presence: "online" },
    text: "Uploaded the CT batch. @Nadia can you check the labels by Thursday?",
    createdAt: atMin(-18),
    mentions: MENTIONS,
    attachments: [{ id: "f1", name: "labels-batch-07.csv", sizeBytes: 2_200_000, mimeType: "text/csv" }],
    reactions: [
      { emoji: "👍", count: 3, mine: true, names: ["Farhan Mahmud", "Misbah Khan"] },
      { emoji: "👀", count: 1, mine: false, names: ["Nadia Karim"] },
    ],
    replyCount: 2,
    lastReplyAt: atMin(1),
  },
  {
    id: "m2",
    author: ayesha,
    text: "Protocol notes are here: https://docs.example.org/scriptor/ct-protocol (page 4).",
    createdAt: atMin(-16),
    editedAt: atMin(-15),
  },
  {
    id: "m3",
    author: misbah,
    text: "Sign-in with 2FA is on staging.",
    createdAt: atMin(10),
    status: "seen",
    seenCount: 3,
    pinned: true,
  },
  {
    id: "m4",
    author: misbah,
    text: "Recovery codes are in the profile page now.\nTry them before Thursday.",
    createdAt: atMin(11),
    status: "failed",
  },
  {
    id: "m5",
    author: misbah,
    text: "Pushing the fix for the email code fallback.",
    createdAt: atMin(12),
    status: "sending",
  },
];

function Chat() {
  const [messages, setMessages] = useState(INITIAL_MESSAGES);
  const [clutterOpen, setClutterOpen] = useState(false);
  const [lastAction, setLastAction] = useState("Hover or Tab into a message to see its tools.");
  const update = (id: string, change: (m: ChatMessageData) => ChatMessageData) =>
    setMessages((list) => list.map((m) => (m.id === id ? change(m) : m)));

  const toggleReaction = (id: string, emoji: string) =>
    update(id, (m) => ({
      ...m,
      reactions: (m.reactions ?? [])
        .map((r) => (r.emoji === emoji ? { ...r, mine: !r.mine, count: r.count + (r.mine ? -1 : 1) } : r))
        .filter((r) => r.count > 0),
    }));

  return (
    <div className="flex flex-col gap-2">
      <ChatLog label="Messages in #lab-general" className="pt-4">
        <ChatDayDivider date={NOW} now={NOW} />
        {messages.map((message, i) => {
          const own = message.author?.id === misbah.id;
          return (
            <div key={message.id} className="contents">
              {i === 1 && (
                <ClutterLine
                  label="4 join and bot messages hidden"
                  expanded={clutterOpen}
                  onToggle={() => setClutterOpen((v) => !v)}
                />
              )}
              <ChatMessage
                message={message}
                grouped={shouldGroupMessages(messages[i - 1], message)}
                own={own}
                currentUserId={misbah.id}
                hovered={message.id === "m1" ? true : undefined}
                onToggleReaction={toggleReaction}
                onAddReaction={(id) => setLastAction(`Add reaction to ${id}`)}
                onReply={(id) => setLastAction(`Open thread for ${id}`)}
                onPin={(id, pinned) => update(id, (m) => ({ ...m, pinned }))}
                onCopyLink={(id) => setLastAction(`Copied link to ${id}`)}
                onEdit={(id) => setLastAction(`Edit ${id}`)}
                onDelete={(id) => setMessages((list) => list.filter((m) => m.id !== id))}
                onRetry={(id) => {
                  update(id, (m) => ({ ...m, status: "sending" }));
                  window.setTimeout(() => update(id, (m) => ({ ...m, status: "sent" })), 900);
                }}
                onDownload={(_, file) => setLastAction(`Download ${file.name}`)}
              />
            </div>
          );
        })}
        <TypingIndicator names={["Nadia"]} />
      </ChatLog>
      <p className="bb-muted m-0 text-[13px]" aria-live="polite">
        {lastAction}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Composer

const PEOPLE = [ayesha, nadia, farhan, misbah, tahmina];

function LiveComposer() {
  const composer = useRef<ComposerHandle>(null);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [sent, setSent] = useState<string[]>([]);
  const [files, setFiles] = useState<ComposerAttachment[]>([]);
  const matches =
    query === null ? [] : PEOPLE.filter((p) => p.name.toLowerCase().includes(query.toLowerCase())).slice(0, 4);

  const pick = (p: WorkPerson) => {
    composer.current?.completeMention(p.name.split(" ")[0] ?? p.name);
    setQuery(null);
  };

  return (
    <div className="flex w-full max-w-[620px] flex-col gap-2">
      {sent.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px]">
          {sent.map((text, i) => (
            <li key={i} className="whitespace-pre-wrap">
              <span className="bb-muted">Sent: </span>
              {text}
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        {matches.length > 0 && (
          <div className="bb-menu absolute bottom-full left-2 z-30 mb-1" role="listbox" aria-label="People to mention">
            {matches.map((p, i) => (
              <button
                key={p.id}
                type="button"
                role="option"
                aria-selected={i === active}
                className={`bb-menu__item ${i === active ? "is-active" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(p)}
              >
                <span className="bb-menu__text">
                  {p.name}
                  <small>{p.role.name}</small>
                </span>
              </button>
            ))}
          </div>
        )}
        <Composer
          ref={composer}
          label="Message #lab-general"
          onSend={(text, ids) => {
            setSent((s) => [...s, `${text}${ids.length ? ` (+${ids.length} file)` : ""}`]);
            setFiles([]);
          }}
          attachments={files}
          onAttachFiles={(list) =>
            setFiles((f) => [
              ...f,
              ...list.map((file, i) => ({ id: `${file.name}-${Date.now()}-${i}`, name: file.name })),
            ])
          }
          onRemoveAttachment={(id) => setFiles((f) => f.filter((x) => x.id !== id))}
          onMentionQuery={(q) => {
            setQuery(q);
            setActive(0);
          }}
          suggestionsOpen={matches.length > 0}
          onSuggestionKey={(key) => {
            if (key === "ArrowDown") setActive((a) => (a + 1) % matches.length);
            else if (key === "ArrowUp") setActive((a) => (a - 1 + matches.length) % matches.length);
            else if (key === "Escape") setQuery(null);
            else {
              const p = matches[active];
              if (p) pick(p);
            }
          }}
          onEmoji={() => composer.current?.insertText("🙂")}
          onGif={() => undefined}
          onSound={() => undefined}
        />
      </div>
    </div>
  );
}

function FailingComposer() {
  return (
    <Composer
      label="Message #scriptor"
      className="max-w-[620px]"
      defaultValue="Here is the Q3 budget, @Farhan please take a look"
      onSend={() =>
        new Promise<void>((_, reject) =>
          window.setTimeout(
            () => reject(new Error("Message not sent. You are offline; your text is kept. Press Enter to try again.")),
            700,
          ),
        )
      }
    />
  );
}

// ---------------------------------------------------------------------------
// Notifications

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: "n1",
    kind: "mention",
    actor: { id: ayesha.id, name: "Ayesha" },
    text: "mentioned you in #lab-general",
    createdAt: atMin(-2),
    read: false,
    actions: [{ id: "reply", label: "Reply" }],
  },
  {
    id: "n2",
    kind: "approval",
    actor: { id: nadia.id, name: "Nadia" },
    text: "asked for ৳62,000.00 for Travel",
    createdAt: atMin(-20),
    read: false,
    actions: [
      { id: "approve", label: "Approve", icon: Check, primary: true },
      { id: "open", label: "Open" },
    ],
  },
  {
    id: "n3",
    kind: "comment",
    text: "3 new comments on SCR-42",
    createdAt: at(-3),
    read: true,
  },
  {
    id: "n4",
    kind: "log-book",
    text: "Your log for week 47 is due Thursday",
    createdAt: at(-16.5),
    read: true,
  },
  {
    id: "n5",
    kind: "document",
    text: "Experience letter issued to Nadia Karim",
    createdAt: at(-23),
    read: true,
  },
  {
    id: "n6",
    kind: "meeting",
    actor: { id: monir.id, name: "Dr Monir Uddin" },
    text: "moved the Scriptor review to Sun 23 Nov, 11:00 AM",
    createdAt: at(-80),
    read: true,
  },
];

function Feed() {
  const [items, setItems] = useState(INITIAL_NOTIFICATIONS);
  const [opened, setOpened] = useState<string | null>(null);
  return (
    <div className="flex w-full max-w-[460px] flex-col gap-2">
      <NotificationFeed
        items={items}
        now={NOW}
        onOpen={(item) => {
          setOpened(item.text);
          setItems((list) => list.map((i) => (i.id === item.id ? { ...i, read: true } : i)));
        }}
        onAction={(itemId, actionId) => {
          if (actionId !== "approve") {
            setOpened(`${actionId} on ${itemId}`);
            return;
          }
          return new Promise<void>((resolve) =>
            window.setTimeout(() => {
              setItems((list) =>
                list.map((i) => (i.id === itemId ? { ...i, read: true, resolved: "Approved by you" } : i)),
              );
              resolve();
            }, 800),
          );
        }}
        onMarkAllRead={() => setItems((list) => list.map((i) => ({ ...i, read: true })))}
        onOpenSettings={() => setOpened("Notification settings")}
      />
      {opened && <p className="bb-muted m-0 text-[13px]">Opened: {opened}</p>}
    </div>
  );
}

export default function ModulesWorkSection() {
  const [readOnlyOpen, setReadOnlyOpen] = useState<string | null>(null);
  const singleLane: KanbanLaneRef[] = [{ id: "solo", name: "Review", count: 1 }];
  return (
    <>
      <Specimen name="KanbanCard" note="design/components/standard/KanbanCard">
        <States label="Due soon, overdue, done and upcoming">
          {[CARD_DUE_SOON, CARD_OVERDUE, CARD_DONE].map((card) => (
            <div key={card.id} className="w-[280px] max-w-full">
              <KanbanCard card={card} now={NOW} onOpen={setReadOnlyOpen} />
            </div>
          ))}
        </States>
        <States label="Dragging, selected, five assignees, title only">
          <div className="w-[280px] max-w-full">
            <KanbanCard card={CARD_UPCOMING} now={NOW} dragging />
          </div>
          <div className="w-[280px] max-w-full">
            <KanbanCard card={CARD_DUE_SOON} now={NOW} selected onOpen={setReadOnlyOpen} />
          </div>
          <div className="w-[280px] max-w-full">
            <KanbanCard card={INITIAL_BOARD.todo?.[1] ?? CARD_UPCOMING} now={NOW} />
          </div>
          <div className="w-[280px] max-w-full">
            <KanbanCard card={{ id: "c50", title: "Order lab gloves" }} now={NOW} />
          </div>
        </States>
        <States label="Movable: hover or focus shows Move to (M); Space picks up">
          <div className="w-[280px] max-w-full">
            <KanbanCard
              card={copy(CARD_OVERDUE, "solo")}
              laneId="solo"
              index={0}
              lanes={singleLane}
              onMove={() => undefined}
              now={NOW}
            />
          </div>
          <span className="bb-muted text-[13px]">
            {readOnlyOpen ? `Opened ${readOnlyOpen}` : "Cards without onMove cannot be moved (read-only members)."}
          </span>
        </States>
      </Specimen>

      <Specimen
        name="KanbanLane"
        note="Drag cards, or focus one and press Space, arrows, Space. M opens Move to. N adds a card to the focused lane."
      >
        <Board />
        <States label="Loading, empty, error and drop target">
          <div className="flex flex-wrap items-start gap-4">
            <KanbanLane lane={{ id: "l-load", name: "To do" }} cards={[]} loading />
            <KanbanLane lane={{ id: "l-empty", name: "Blocked" }} cards={[]} onAddCard={() => undefined} />
            <KanbanLane
              lane={{ id: "l-error", name: "In review" }}
              cards={[]}
              error="Cards did not load. Check your connection."
              onRetry={() => undefined}
            />
            <KanbanLane
              lane={{ id: "l-drop", name: "Done" }}
              cards={[copy(CARD_DONE, "drop")]}
              dropTarget
              onMove={() => undefined}
              onAddCard={() => undefined}
            />
          </div>
        </States>
        <States label="Over its limit, adding a card, collapsed, read-only">
          <div className="flex flex-wrap items-start gap-4">
            <KanbanLane
              lane={{ id: "l-over", name: "In progress", wipLimit: 1 }}
              cards={[copy(CARD_DUE_SOON, "over"), copy(CARD_OVERDUE, "over")]}
              now={NOW}
              onAddCard={() => undefined}
            />
            <KanbanLane
              lane={{ id: "l-add", name: "To do" }}
              cards={[copy(CARD_UPCOMING, "add")]}
              now={NOW}
              onAddCard={() => undefined}
              defaultAdding
            />
            <KanbanLane
              lane={{ id: "l-col", name: "Archive" }}
              cards={[copy(CARD_DONE, "col"), copy(CARD_UPCOMING, "col")]}
              collapsed
              onCollapsedChange={() => undefined}
              actions={[
                { id: "invite", label: "Add a watcher", icon: UserPlus },
                { id: "archive", label: "Archive lane", icon: Trash2, danger: true, separatorBefore: true },
              ]}
            />
            <KanbanLane lane={{ id: "l-ro", name: "Done" }} cards={[copy(CARD_DONE, "ro")]} now={NOW} />
          </div>
        </States>
      </Specimen>

      <Specimen name="ChatMessage" note="design/components/standard/ChatMessage">
        <Chat />
      </Specimen>

      <Specimen name="Composer" note="Enter sends, Shift+Enter adds a line. Type @ for people.">
        <States label="Live: format row on focus, attach, mention, emoji, GIF and sound">
          <LiveComposer />
        </States>
        <States label="Failed send keeps the text (press Enter)">
          <FailingComposer />
        </States>
        <States label="Sending, file chips with a draft hint, format row always shown">
          <Composer
            label="Message #scriptor"
            className="max-w-[620px]"
            formatBar="always"
            defaultValue="Here is the Q3 budget, @Farhan please take a look"
            attachments={[
              { id: "a1", name: "budget-q3.pdf" },
              { id: "a2", name: "receipts-oct.zip", status: "uploading" },
            ]}
            onRemoveAttachment={() => undefined}
            onAttachFiles={() => undefined}
            draftHint="Draft restored"
            sending
            onSend={() => undefined}
          />
        </States>
        <States label="Disabled: read-only channel">
          <Composer
            label="Message #announcements"
            className="max-w-[620px]"
            disabled
            disabledReason="Only admins can post in #announcements"
            onSend={() => undefined}
            onAttachFiles={() => undefined}
          />
        </States>
      </Specimen>

      <Specimen name="NotificationFeed" note="design/components/standard/NotificationFeed">
        <Feed />
        <States label="Loading, empty and error">
          <div className="w-full max-w-[380px]">
            <NotificationFeed items={[]} loading onMarkAllRead={() => undefined} headingLevel={3} />
          </div>
          <div className="w-full max-w-[380px]">
            <NotificationFeed
              items={[]}
              onMarkAllRead={() => undefined}
              onOpenSettings={() => undefined}
              headingLevel={3}
            />
          </div>
          <div className="w-full max-w-[380px]">
            <NotificationFeed
              items={[]}
              error="Check your connection, then try again."
              onRetry={() => undefined}
              headingLevel={3}
            />
          </div>
        </States>
        <p className="bb-muted m-0 flex items-center gap-1.5 text-[13px]">
          <ExternalLink className="bb-ico" aria-hidden />
          Items with an address open it; the rest call onOpen.
        </p>
      </Specimen>
    </>
  );
}
