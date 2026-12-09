import { registerFileAccess } from "../../common/files";

/*
 * Clip videos and posters are readable by every signed-in person (the file route already needs a
 * session). A clip sent in chat or played in a meeting has to play for whoever is there, and the
 * clip id cannot be guessed. "Private" only keeps a clip out of other people's library list.
 */
registerFileAccess("clip", async () => true);
registerFileAccess("clip_poster", async () => true);
