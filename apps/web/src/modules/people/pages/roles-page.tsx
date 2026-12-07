"use client";

import { useState } from "react";
import { Pencil, Plus, Tag } from "lucide-react";
import type { RoleSummary } from "@big-brain/types";
import { Button, EmptyState, IconButton, RoleBadge, Table, useToast, type TableColumn } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { PageHeader } from "@/shell/page-header";
import { PageError, RequireLevel } from "@/shell/states";
import { LevelLabel } from "../components/person-badges";
import { RoleModal } from "../components/role-modal";
import { LEVELS } from "../lib/labels";

export default function RolesPage() {
  return (
    <RequireLevel level="superadmin">
      <Roles />
    </RequireLevel>
  );
}

function Roles() {
  const roles = useResource(() => api.people.roles(), []);
  const { toast } = useToast();
  const [editing, setEditing] = useState<RoleSummary | null>(null);
  const [open, setOpen] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setOpen(true);
  };
  const openEdit = (role: RoleSummary) => {
    setEditing(role);
    setOpen(true);
  };

  const columns: TableColumn<RoleSummary>[] = [
    {
      id: "role",
      header: "Role",
      sortValue: (r) => r.name.toLowerCase(),
      cell: (r) => (
        <span className="inline-flex items-center gap-2.5">
          <span className="size-4 shrink-0 rounded-pill border border-separator" style={{ background: r.color }} aria-hidden />
          <RoleBadge role={r} />
        </span>
      ),
    },
    { id: "colour", header: "Colour", cell: (r) => <span className="bb-mono text-text-muted">{r.color}</span> },
    { id: "level", header: "Default level", sortValue: (r) => LEVELS.indexOf(r.defaultLevel), cell: (r) => <LevelLabel level={r.defaultLevel} /> },
    { id: "people", header: "People", numeric: true, sortValue: (r) => r.peopleCount, cell: (r) => r.peopleCount },
  ];

  return (
    <>
      <PageHeader
        title="Roles"
        breadcrumbs={[{ label: "People", href: routes.people }]}
        description="A role names what someone does. Its colour tints their name everywhere, always next to the role name."
        actions={
          <Button variant="solid" icon={Plus} onClick={openCreate}>
            Create role
          </Button>
        }
      />
      <Table
        caption="Roles"
        title="Roles"
        titleMeta={roles.status === "ready" ? `${roles.data.length} ${roles.data.length === 1 ? "role" : "roles"}` : undefined}
        columns={columns}
        rows={roles.status === "ready" ? roles.data : []}
        getRowId={(r) => r.id}
        status={roles.status}
        loadingRows={6}
        defaultSort={{ columnId: "role", direction: "ascending" }}
        onRowClick={openEdit}
        rowActions={(r) => <IconButton label={`Edit ${r.name}`} icon={Pencil} size="sm" onClick={() => openEdit(r)} />}
        error={roles.status === "error" ? <PageError error={roles.error} onRetry={roles.reload} title="Could not load roles" /> : null}
        empty={
          <EmptyState
            icon={Tag}
            title="No roles yet"
            action={
              <Button icon={Plus} onClick={openCreate}>
                Create role
              </Button>
            }
          >
            Create roles such as Researcher or Software Developer, then give one to each person.
          </EmptyState>
        }
      />
      <RoleModal
        open={open}
        role={editing}
        onClose={() => setOpen(false)}
        onSaved={(role, created) => {
          setOpen(false);
          toast({ title: created ? `${role.name} created` : `${role.name} saved`, description: created ? "You can now give it to people." : undefined });
          roles.reload();
        }}
      />
    </>
  );
}
