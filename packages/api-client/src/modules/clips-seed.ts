import { hoursFromNow } from "../mock/fixtures";

/** A stored clip in the mock. Seeded clips have no bytes: play() points at the demo asset in apps/web/public/clips. */
export interface ClipRow {
  id: string;
  title: string;
  system: boolean;
  ownerId: string | null;
  visibility: "public" | "private";
  sizeBytes: number;
  durationMs: number;
  width: number | null;
  height: number | null;
  createdAt: string;
  deletedAt: string | null;
  videoFileId: string;
  posterFileId: string | null;
  /** Seeded clips play the demo asset. */
  demo: boolean;
}

export const DEMO_VIDEO_URL = "/clips/demo-clip.mp4";
export const DEMO_POSTER_URL = "/clips/demo-clip-poster.jpg";
const KB = 1024;

function seedRow(id: string, title: string, ownerId: string | null, visibility: "public" | "private", sizeBytes: number, hours: number): ClipRow {
  return {
    id,
    title,
    system: ownerId === null,
    ownerId,
    visibility,
    sizeBytes,
    durationMs: 3000,
    width: 640,
    height: 360,
    createdAt: hoursFromNow(hours),
    deletedAt: null,
    videoFileId: `${id}_video`,
    posterFileId: `${id}_poster`,
    demo: true,
  };
}

/** Two system clips, public clips by other people, one private clip, and one of the common test viewer's own. */
export function seedClips(): ClipRow[] {
  return [
    seedRow("clip_sys_back", "I will be back", null, "public", 375 * KB, -240),
    seedRow("clip_sys_vista", "Hasta la vista", null, "public", 410 * KB, -239),
    seedRow("clip_karim_cheer", "Team cheer", "usr_karim", "public", 3 * 1024 * KB, -30),
    seedRow("clip_ayesha_nice", "Nice work", "usr_ayesha", "public", 1200 * KB, -20),
    seedRow("clip_nadia_secret", "Inside joke", "usr_nadia", "private", 380 * KB, -10),
    seedRow("clip_misbah_ship", "Shipped it", "usr_misbah", "public", 2 * 1024 * KB, -5),
  ];
}
