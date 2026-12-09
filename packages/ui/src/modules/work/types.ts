/** A person as the API returns them in cards, messages and notifications. */
export interface WorkPerson {
  id: string;
  name: string;
  /** Role from the API: its colour tints the avatar and the name. */
  role: { name: string; color: string };
  avatarUrl?: string;
}

/** A file attached to a card or a message. */
export interface WorkAttachment {
  id: string;
  name: string;
  /** Size in bytes. */
  sizeBytes?: number;
  /** MIME type, used to pick the file icon: "text/csv", "application/pdf". */
  mimeType?: string;
  /** Pixel size of an image, so its preview can reserve space before it loads. */
  width?: number;
  height?: number;
  /** The picked file while its message is still sending, so an image can show before it is uploaded. */
  file?: Blob;
}
