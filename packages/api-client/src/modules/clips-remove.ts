import { ApiError } from "../errors";

/** Shared by HTTP and mock: calls `step` until nothing remains. A call that removes none and leaves some is an error. */
export async function removeManyLoop(
  step: (ids: string[]) => Promise<{ removed: number; remaining: string[] }>,
  ids: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const total = ids.length;
  let pending = ids;
  let removed = 0;
  while (pending.length > 0) {
    const result = await step(pending);
    removed += result.removed;
    pending = result.remaining;
    onProgress?.(total - pending.length, total);
    if (result.removed === 0 && pending.length > 0) {
      throw new ApiError("server_error", "The clips could not be deleted. Try again in a moment.", 500);
    }
  }
  return removed;
}
