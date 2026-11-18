"use client";

import { useState } from "react";
import { Download, Filter, Plus, Send, Trash2 } from "lucide-react";
import { Button } from "@big-brain/ui";
import { Specimen, States } from "../specimen";

export default function ActionsSection() {
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Specimen name="Button" note="design/components/standard/Button">
        <States label="Variants">
          <Button variant="solid" icon={Send}>Submit log</Button>
          <Button icon={Plus}>Add card</Button>
          <Button variant="secondary" icon={Download}>Export...</Button>
          <Button variant="ghost" icon={Filter}>Filter</Button>
          <Button variant="danger" icon={Trash2}>Deactivate</Button>
        </States>
        <States label="Sizes and menus">
          <Button size="sm" icon={Plus}>Small</Button>
          <Button icon={Plus}>Default</Button>
          <Button size="lg">Large</Button>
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
          <Button icon={Plus} disabled>Disabled</Button>
        </States>
      </Specimen>
    </>
  );
}
