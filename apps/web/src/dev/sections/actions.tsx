"use client";

import { useState } from "react";
import {
  Bell,
  Check,
  ChevronDown,
  Copy,
  Download,
  Ellipsis,
  ListFilter,
  Pencil,
  Plus,
  Search,
  Send,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { Button, ButtonGroup, IconButton, Kbd, Link, Shortcut, Tooltip } from "@big-brain/ui";
import { Specimen, States } from "../specimen";

export default function ActionsSection() {
  const [busy, setBusy] = useState(false);
  const [filtersOn, setFiltersOn] = useState(true);
  return (
    <>
      <Specimen name="Button" note="design/components/standard/Button">
        <States label="Variants">
          <Button variant="solid" icon={Send}>Submit log</Button>
          <Button icon={Plus}>Add card</Button>
          <Button variant="secondary" icon={Download}>Export...</Button>
          <Button variant="ghost" icon={ListFilter}>Filter</Button>
          <Button variant="danger" icon={Trash2}>Deactivate</Button>
        </States>
        <States label="Sizes, split button and menus">
          <Button size="sm" icon={Plus}>Small</Button>
          <Button icon={Plus}>Default</Button>
          <Button size="lg">Large</Button>
          <ButtonGroup aria-label="Approve options">
            <Button variant="solid" icon={Check}>Approve</Button>
            <Button variant="solid" icon={ChevronDown} aria-label="More approve options" aria-haspopup="menu" />
          </ButtonGroup>
          <Button variant="secondary" menu>Sort</Button>
        </States>
        <States label="Busy and disabled">
          <Button
            variant="solid"
            busy={busy}
            busyLabel="Submitting..."
            onClick={() => {
              setBusy(true);
              setTimeout(() => setBusy(false), 1500);
            }}
          >
            Submit log
          </Button>
          <Button variant="solid" busy busyLabel="Submitting...">Submit log</Button>
          <Button icon={Plus} disabled>Disabled</Button>
        </States>
      </Specimen>

      <Specimen name="IconButton" note="design/components/standard/IconButton">
        <States label="Ghost (row actions)">
          <IconButton icon={Pencil} label="Edit card" shortcut="E" />
          <IconButton icon={Copy} label="Duplicate card" />
          <IconButton icon={Share2} label="Share card" />
          <IconButton icon={Trash2} label="Delete card" />
          <IconButton icon={Ellipsis} label="More actions" />
        </States>
        <States label="Secondary, default and small">
          <IconButton icon={Search} label="Search" variant="secondary" shortcut="/" />
          <IconButton icon={ListFilter} label="Filter" variant="secondary" />
          <IconButton icon={Plus} label="Add card" variant="default" />
          <IconButton icon={Bell} label="Notifications" size="sm" />
          <IconButton icon={X} label="Close" size="sm" />
        </States>
        <States label="Toggled on, disabled and tooltip">
          <IconButton
            icon={ListFilter}
            label="Show filters"
            pressed={filtersOn}
            onClick={() => setFiltersOn((on) => !on)}
          />
          <IconButton icon={Trash2} label="Delete card" disabled />
          <span className="pb-10">
            <IconButton icon={Pencil} label="Edit card" shortcut="E" tooltipOpen />
          </span>
        </States>
      </Specimen>

      <Specimen name="Link" note="design/components/standard/Link">
        <p className="m-0 max-w-[520px]">
          Spending is above plan. <Link href="#group-forms">Open the Q3 budget</Link> to see each head.
        </p>
        <p className="m-0 max-w-[520px]">
          Read the{" "}
          <Link href="https://www.brevo.com/legal/termsofuse/" external>
            Brevo sending policy
          </Link>{" "}
          before bulk email.
        </p>
      </Specimen>

      <Specimen name="Kbd" note="design/components/standard/Kbd">
        <div className="bb-row gap-4 text-[13px]">
          <span>
            <Kbd>/</Kbd> Search
          </span>
          <span>
            <Kbd>N</Kbd> New card
          </span>
          <span className="inline-flex items-center gap-1">
            <Shortcut keys={["Mod", "K"]} /> Command menu
          </span>
          <span>
            <Kbd>?</Kbd> All shortcuts
          </span>
          <span>
            <Kbd>Esc</Kbd> Close
          </span>
        </div>
      </Specimen>

      <Specimen name="Tooltip" note="design/components/standard/Tooltip">
        <States label="Hover (500ms) or keyboard focus; Escape hides">
          <IconButton icon={Bell} label="Notifications" variant="secondary" shortcut="N" />
          <IconButton icon={Search} label="Search" variant="secondary" shortcut="/" />
          <Tooltip content="FF Foundation MoU draft v3 final">
            <button type="button" className="bb-chip inline-block max-w-[150px] cursor-default truncate leading-6">
              FF Foundation MoU draft v3 final
            </button>
          </Tooltip>
        </States>
        <States label="Shown">
          <div className="flex flex-wrap items-start gap-7 pb-12 [&>*]:min-w-[140px]">
            <IconButton icon={Bell} label="Notifications" variant="secondary" shortcut="N" tooltipOpen />
            <IconButton icon={Search} label="Search" variant="secondary" shortcut="/" tooltipOpen />
            <Tooltip content="FF Foundation MoU draft v3 final" open>
              <span className="bb-chip inline-block max-w-[150px] truncate leading-6" tabIndex={0}>
                FF Foundation MoU draft v3 final
              </span>
            </Tooltip>
          </div>
        </States>
      </Specimen>
    </>
  );
}
