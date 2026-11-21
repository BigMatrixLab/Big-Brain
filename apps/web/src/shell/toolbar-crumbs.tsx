"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronsUpDown, Ellipsis, FolderKanban, House } from "lucide-react";
import { Menu, type MenuEntry } from "@big-brain/ui";
import { myProjects, useNavData } from "./nav-data";
import type { PageCrumb } from "./page-header";

const PROJECT_HREF = /^\/projects\/view\/\?id=([^&]+)/;

function Slash() {
  return (
    <span className="bb-crumbs__slash" aria-hidden>
      /
    </span>
  );
}

/** A project crumb that opens a menu of your projects; picking one keeps you on the same kind of page. */
function ProjectSwitch({ crumb, projectId }: { crumb: PageCrumb; projectId: string }) {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const { projects } = useNavData();
  const mine = myProjects(projects);
  const items: MenuEntry[] = [
    { id: "overview", label: `${crumb.label} overview`, icon: FolderKanban, onSelect: () => router.push(crumb.href) },
    ...(mine.length > 0 ? [{ kind: "group" as const, id: "yours", label: "Your projects" }] : []),
    ...mine.map((project) => ({
      id: project.id,
      kind: "radio" as const,
      label: project.name,
      checked: project.id === decodeURIComponent(projectId),
      onSelect: () => router.push(`${pathname}?id=${encodeURIComponent(project.id)}`),
    })),
  ];
  return (
    <Menu
      label="Switch project"
      items={items}
      trigger={
        <button type="button" className="bb-crumb bb-crumb--switch" aria-label={`${crumb.label}, switch project`}>
          <span className="truncate">{crumb.label}</span>
          <ChevronsUpDown className="bb-ico" aria-hidden />
        </button>
      }
    />
  );
}

function CrumbLink({ crumb }: { crumb: PageCrumb }) {
  const project = PROJECT_HREF.exec(crumb.href);
  if (project?.[1]) return <ProjectSwitch crumb={crumb} projectId={project[1]} />;
  return (
    <Link href={crumb.href} className="bb-crumb">
      <span className="truncate">{crumb.label}</span>
    </Link>
  );
}

/**
 * Standard's toolbar trail (768px and up): a home chip, chips joined by "/",
 * the current place as the ink chip. A project crumb switches project, and a
 * trail of more than two parents folds the middle into a "···" chip.
 */
export function ToolbarCrumbs({ title, crumbs }: { title: string; crumbs: PageCrumb[] }) {
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  const atHome = pathname === "/";
  const folded = crumbs.length > 2 ? crumbs.slice(0, -1) : [];
  const shown = crumbs.length > 2 ? crumbs.slice(-1) : crumbs;

  return (
    <nav aria-label="Breadcrumb" className="bb-breadcrumbs bb-toolbar-crumbs hidden min-w-0 md:block fui:hidden">
      <ol className="bb-crumbs">
        {atHome ? null : (
          <li>
            <Link href="/" className="bb-crumb bb-crumb--home" aria-label="Home">
              <House className="bb-ico" aria-hidden />
            </Link>
          </li>
        )}
        {folded.length > 0 ? (
          <li>
            <Slash />
            <Menu
              label="Hidden levels"
              items={folded.map((crumb) => ({ id: crumb.href, label: crumb.label, onSelect: () => router.push(crumb.href) }))}
              trigger={
                <button type="button" className="bb-crumb bb-crumb--more" aria-label={`Show ${folded.length} more levels`} title="Show more levels">
                  <Ellipsis className="bb-ico" aria-hidden />
                </button>
              }
            />
          </li>
        ) : null}
        {shown.map((crumb) => (
          <li key={crumb.href}>
            <Slash />
            <CrumbLink crumb={crumb} />
          </li>
        ))}
        {title ? (
          <li>
            {atHome ? null : <Slash />}
            <span className="bb-crumb" aria-current="page">
              {title}
            </span>
          </li>
        ) : null}
      </ol>
    </nav>
  );
}
