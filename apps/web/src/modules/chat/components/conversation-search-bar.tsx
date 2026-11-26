"use client";

import { X } from "lucide-react";
import { IconButton, SearchField, SegmentedControl } from "@big-brain/ui";

export type SearchScope = "here" | "all";

interface ConversationSearchBarProps {
  title: string;
  query: string;
  onQueryChange: (query: string) => void;
  onSearch: (term: string) => void;
  scope: SearchScope;
  onScopeChange: (scope: SearchScope) => void;
  onClose: () => void;
}

/** The search row under the header: a query, where to search (here or everywhere) and Close. */
export function ConversationSearchBar({ title, query, onQueryChange, onSearch, scope, onScopeChange, onClose }: ConversationSearchBarProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-separator px-3 py-2 md:px-4">
      <SearchField
        label={scope === "here" ? `Search ${title}` : "Search all conversations"}
        placeholder={scope === "here" ? `Search ${title}` : "Search all conversations"}
        value={query}
        onValueChange={onQueryChange}
        onSearch={onSearch}
        autoFocus
        className="min-w-0 flex-1 basis-56"
        onKeyDown={(e) => {
          if (e.key === "Escape" && !query) {
            e.preventDefault();
            onClose();
          }
        }}
      />
      <SegmentedControl
        label="Where to search"
        value={scope}
        onValueChange={onScopeChange}
        options={[
          { value: "here", label: "Here" },
          { value: "all", label: "Everywhere" },
        ]}
      />
      <IconButton label="Close search" icon={X} onClick={onClose} />
    </div>
  );
}
