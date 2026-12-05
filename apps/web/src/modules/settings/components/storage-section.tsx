"use client";

import { Archive, TriangleAlert } from "lucide-react";
import { Banner, LoadingRegion, Panel, SkeletonItem } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { PageError } from "@/shell/states";
import { formatBytes } from "../lib/format-bytes";
import { StorageExport } from "./storage-export";
import { StorageMeter } from "./storage-meter";

/**
 * Settings, "Storage" (Superadmin): how much of the free 10 GB the stored files use, split by module,
 * and a way to download the file list or export every file (decision 0018).
 */
export function StorageSection() {
  const usage = useResource(() => api.storage.usage(), []);

  if (usage.status === "loading") {
    return (
      <Panel title="Space used" icon={Archive} headingLevel={3}>
        <LoadingRegion label="Loading storage" className="flex flex-col gap-5 py-2">
          <SkeletonItem />
          <SkeletonItem />
          <SkeletonItem />
        </LoadingRegion>
      </Panel>
    );
  }
  if (usage.status === "error") return <PageError error={usage.error} onRetry={usage.reload} title="Could not load storage" />;

  const past = usage.data.totalBytes > usage.data.warnBytes;
  return (
    <div className="flex flex-col gap-5">
      {past ? (
        <Banner tone="attention" icon={TriangleAlert}>
          <strong>Storage is past {formatBytes(usage.data.warnBytes)}.</strong> Export older files now, then plan a second bucket before the free {formatBytes(usage.data.limitBytes)} runs out (decision 0018).
        </Banner>
      ) : null}
      <StorageMeter usage={usage.data} />
      <StorageExport />
    </div>
  );
}
