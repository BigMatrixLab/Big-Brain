"use client";

import { useState } from "react";
import {
  Calendar,
  Download,
  FolderKanban,
  ListFilter,
  Plus,
  RotateCcw,
  SearchX,
  CheckCheck,
  User,
} from "lucide-react";
import { mockPeople } from "@big-brain/api-client";
import {
  Avatar,
  AvatarStack,
  Button,
  Chip,
  EmptyState,
  FilterChips,
  LoadingRegion,
  PersonIdentity,
  ProgressBar,
  RoleBadge,
  RoleName,
  Skeleton,
  SkeletonItem,
  SkeletonText,
  Spinner,
  StatusTag,
  STATUS_TAGS,
  ToggleChip,
  type ActiveFilter,
  type StatusName,
} from "@big-brain/ui";
import { Specimen, States } from "../specimen";

function fixture(id: string) {
  const p = mockPeople.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown fixture person ${id}`);
  return p;
}

const monir = fixture("usr_monir");
const ayesha = fixture("usr_ayesha");
const nadia = fixture("usr_nadia");
const farhan = fixture("usr_farhan");
const team = mockPeople.filter((p) => p.status === "active").slice(0, 7);

const INITIAL_FILTERS: ActiveFilter[] = [
  { id: "assignee", field: "Assignee", value: "Nadia", icon: User },
  { id: "due", field: "Due", value: "This week", icon: Calendar },
  { id: "label", field: "Label", value: "Research" },
];

const STATUS_ROWS: Array<{ label: string; names: StatusName[] }> = [
  { label: "Done family", names: ["done", "approved", "submitted", "paid", "issued"] },
  { label: "Attention", names: ["due-soon", "late", "pending"] },
  { label: "Problems", names: ["problem", "missing", "rejected", "over-budget"] },
  { label: "Live and neutral", names: ["live", "draft", "muted"] },
];

export default function DisplaySection() {
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [labels, setLabels] = useState({ research: true, urgent: false, funding: false });
  const [stackOpen, setStackOpen] = useState(false);
  const [job, setJob] = useState<"running" | "cancelled">("running");

  return (
    <>
      <Specimen name="Avatar" note="design/components/standard/Avatar">
        <States label="Sizes and presence">
          <Avatar name={nadia.name} color={nadia.role.color} size="lg" presence="online" />
          <Avatar name={farhan.name} color={farhan.role.color} presence="away" />
          <Avatar name={ayesha.name} color={ayesha.role.color} presence="offline" />
          <Avatar name={monir.name} color={monir.role.color} size="sm" />
          <span className="bb-muted text-[13px]">Nadia online, Farhan away, Ayesha offline</span>
        </States>
        <States label="Standalone (named for screen readers), image that fails falls back to initials, no role colour">
          <Avatar name={ayesha.name} color={ayesha.role.color} presence="online" decorative={false} />
          <Avatar name={farhan.name} color={farhan.role.color} src="/missing-photo.jpg" decorative={false} />
          <Avatar name="Guest" />
        </States>
        <States label="Stack: at most four, then a counter that opens the full list">
          <AvatarStack people={team.map((p) => ({ id: p.id, name: p.name, color: p.role.color }))} onShowAll={() => setStackOpen((v) => !v)} />
          <span className="bb-muted text-[13px]">{team.length} members</span>
          <AvatarStack size="sm" people={team.slice(0, 3).map((p) => ({ id: p.id, name: p.name, color: p.role.color }))} />
        </States>
        {stackOpen && (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {team.map((p) => (
              <li key={p.id}>
                <PersonIdentity name={p.name} role={p.role} level={p.level} showBadge={false} />
              </li>
            ))}
          </ul>
        )}
      </Specimen>

      <Specimen name="RoleBadge" note="design/components/standard/RoleBadge">
        <div className="flex flex-col gap-3">
          {[monir, ayesha, nadia, farhan].map((p) => (
            <PersonIdentity key={p.id} name={p.name} role={p.role} level={p.level} />
          ))}
        </div>
        <States label="Badge and name on their own (dense tables skip the badge)">
          <RoleBadge role={monir.role} level="superadmin" />
          <RoleBadge role={farhan.role} level="admin" />
          <RoleBadge role={nadia.role} />
          <RoleName name={ayesha.name} color={ayesha.role.color} />
        </States>
      </Specimen>

      <Specimen name="StatusTag" note="design/components/standard/StatusTag">
        {STATUS_ROWS.map((row) => (
          <States key={row.label} label={row.label}>
            {row.names.map((name) => (
              <StatusTag key={name} status={name} />
            ))}
          </States>
        ))}
        <States label="Custom word and custom state">
          <StatusTag status="missing">2 overdue</StatusTag>
          <StatusTag tone="done" icon={CheckCheck}>
            Seen
          </StatusTag>
        </States>
        <p className="bb-muted m-0 text-[13px]">
          Named states: {Object.keys(STATUS_TAGS).join(", ")}.
        </p>
      </Specimen>

      <Specimen name="Chip" note="design/components/standard/Chip">
        <States label="Card labels">
          <Chip label="Research" swatch={ayesha.role.color} />
          <Chip label="Urgent" swatch="var(--danger)" />
          <Chip label="Funding" swatch="var(--success)" />
        </States>
        <States label="Filter chips: Field: value, removable, Clear all">
          <FilterChips
            filters={filters}
            onRemove={(id) => setFilters((f) => f.filter((x) => x.id !== id))}
            onClearAll={() => setFilters([])}
          />
          {filters.length === 0 && (
            <Button variant="secondary" size="sm" icon={RotateCcw} onClick={() => setFilters(INITIAL_FILTERS)}>
              Restore filters
            </Button>
          )}
        </States>
        <States label="Toggle chips (selected shows a check)">
          <ToggleChip
            label="Research"
            swatch={ayesha.role.color}
            selected={labels.research}
            onSelectedChange={(v) => setLabels((l) => ({ ...l, research: v }))}
          />
          <ToggleChip
            label="Urgent"
            swatch="var(--danger)"
            selected={labels.urgent}
            onSelectedChange={(v) => setLabels((l) => ({ ...l, urgent: v }))}
          />
          <ToggleChip
            label="Funding"
            swatch="var(--success)"
            selected={labels.funding}
            onSelectedChange={(v) => setLabels((l) => ({ ...l, funding: v }))}
          />
          <ToggleChip label="Archived" selected={false} onSelectedChange={() => undefined} disabled />
        </States>
      </Specimen>

      <Specimen name="EmptyState" note="design/components/standard/EmptyState">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <EmptyState
            panel
            icon={FolderKanban}
            title="Create your first board"
            action={
              <Button variant="solid" icon={Plus}>
                New board
              </Button>
            }
          >
            Boards hold lists and cards for one project.
          </EmptyState>
          <EmptyState
            panel
            icon={SearchX}
            title='No cards match "mou draft"'
            action={
              <Button variant="secondary" icon={ListFilter}>
                Clear filters
              </Button>
            }
          >
            Check the spelling or search all projects.
          </EmptyState>
          <EmptyState panel tone="success" icon={CheckCheck} title="You are all caught up">
            No approvals waiting. New requests appear here.
          </EmptyState>
        </div>
      </Specimen>

      <Specimen name="Loader" note="design/components/standard/Loader">
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          <LoadingRegion label="Loading cards" className="bb-panel flex flex-col gap-3 p-4">
            <SkeletonItem />
            <Skeleton width="90%" />
            <Skeleton width="60%" />
          </LoadingRegion>
          <div className="bb-panel p-4">
            {job === "running" ? (
              <ProgressBar
                label="Exporting chat history"
                value={62}
                hint="About 1 minute left. You can keep working."
                onCancel={() => setJob("cancelled")}
                cancelLabel="Cancel export"
              />
            ) : (
              <div className="flex items-center justify-between gap-3 text-[13px]">
                <span className="bb-muted">Export cancelled.</span>
                <Button size="sm" icon={Download} onClick={() => setJob("running")}>
                  Start export
                </Button>
              </div>
            )}
          </div>
          <LoadingRegion label="Loading people" className="bb-panel flex flex-col gap-3 p-4">
            <SkeletonItem leading="avatar" />
            <SkeletonItem leading="avatar" />
            <SkeletonText lines={["80%", "50%"]} />
          </LoadingRegion>
          <div className="bb-panel flex flex-col gap-4 p-4">
            <ProgressBar label="Uploading receipts" hint="Working out how long this takes." />
            <div className="bb-row">
              <Spinner label="Saving..." />
              <Spinner />
              <Skeleton shape="block" width={120} height={48} />
            </div>
          </div>
        </div>
      </Specimen>
    </>
  );
}
