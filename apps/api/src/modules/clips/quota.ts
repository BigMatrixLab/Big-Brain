import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { invalid } from "../../common/errors";
import type { Viewer } from "../../common/session";
import type { ClipUsage } from "@big-brain/types";
import { clipUsage } from "./service";

const mb = (bytes: number) => String(Math.round((bytes / 1024 / 1024) * 10) / 10);

/** Throws when `addBytes` more would break the person's limit or the library's limit. */
export function assertRoom(usage: ClipUsage, addBytes: number): void {
  if (usage.mineBytes + addBytes > usage.mineLimitBytes) {
    invalid(`You have used ${mb(usage.mineBytes)} MB of ${mb(usage.mineLimitBytes)} MB. Delete a clip to make room.`, { quota: "person" });
  }
  if (usage.totalBytes + addBytes > usage.totalLimitBytes) {
    invalid("The clip library is full. Ask a Superadmin to clear some space.", { quota: "total" });
  }
}

/** Used by the upload ticket for a clip video: refuse early when the quota is already used up. */
export async function assertClipRoom(c: Context<AppEnv>, viewer: Viewer, size: number): Promise<void> {
  assertRoom(await clipUsage(c.var.db, viewer.id), size);
}
