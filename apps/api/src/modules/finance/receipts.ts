import { schema, type Db } from "@big-brain/db";
import { eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { invalid } from "../../common/errors";
import type { Viewer } from "../../common/session";
import { newId } from "../../lib/ids";

export interface ReceiptInput {
  name: string;
  sizeBytes: number;
  contentType: string;
  fileId?: string | undefined;
}

/**
 * The file row a receipt points at. With `fileId` it links an upload the person made through
 * POST /v1/files/upload-url (their own file only). Without it, the web client sends only the
 * file's name, size and type, so a file row is recorded from that (no bytes in R2 yet).
 */
export async function resolveReceipt(
  db: Db,
  viewer: Viewer,
  receipt: ReceiptInput,
  ownerModule: "expense" | "fund",
  now: number,
): Promise<{ fileId: string; insert: BatchItem<"sqlite"> | null }> {
  if (receipt.fileId) {
    const file = await db.select({ id: schema.files.id, uploadedBy: schema.files.uploadedBy }).from(schema.files).where(eq(schema.files.id, receipt.fileId)).get();
    if (!file || file.uploadedBy !== viewer.id) invalid("Attach the receipt again. That upload was not found.", { receipt: "not_found" });
    return { fileId: file.id, insert: null };
  }
  const fileId = newId("fil", now);
  return {
    fileId,
    insert: db.insert(schema.files).values({
      id: fileId,
      r2Key: `${ownerModule}/${fileId}`,
      filename: receipt.name.slice(0, 200),
      contentType: receipt.contentType || "application/octet-stream",
      sizeBytes: Math.max(0, receipt.sizeBytes),
      ownerModule,
      uploadedBy: viewer.id,
      createdAt: now,
    }),
  };
}
