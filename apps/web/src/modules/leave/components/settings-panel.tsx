"use client";

import { useState } from "react";
import { SegmentedControl } from "@big-brain/ui";
import { SettingsHolidays } from "./settings-holidays";
import { SettingsPeople } from "./settings-people";
import { SettingsTypes } from "./settings-types";

type Section = "types" | "holidays" | "people";

/** Superadmin settings: leave types, company holidays, and balances per person. */
export function SettingsPanel() {
  const [section, setSection] = useState<Section>("types");
  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        label="Leave settings"
        value={section}
        onValueChange={setSection}
        options={[
          { value: "types", label: "Leave types" },
          { value: "holidays", label: "Holidays" },
          { value: "people", label: "People" },
        ]}
        className="self-start"
      />
      {section === "types" ? <SettingsTypes /> : section === "holidays" ? <SettingsHolidays /> : <SettingsPeople />}
    </div>
  );
}
