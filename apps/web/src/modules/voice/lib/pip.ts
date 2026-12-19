/**
 * Picture in picture by default, like Google Meet and Discord: when the person leaves the tab while a share is
 * on screen (watching one, or sharing their own), the browser asks us to open it as a floating window.
 *
 * Chrome does this through the Media Session action "enterpictureinpicture" (the page cannot open picture in
 * picture on its own without a click). The picture comes from a small hidden <video> we own, not from the
 * meeting page, so it works after the person has moved to another page of the app.
 */
import { trackKey } from "./transport";

interface PipSnap {
  watching: readonly string[];
  deviceId: string;
  screen: MediaStream | null;
  remote: Readonly<Record<string, MediaStreamTrack>>;
}

/** The share to float: the one being watched first, else this device's own share. Null when there is none. */
export function pickPipTrack(snap: PipSnap): MediaStreamTrack | null {
  for (const id of snap.watching) {
    if (id === snap.deviceId) continue;
    const track = snap.remote[trackKey(id, "screen")];
    if (track && track.readyState === "live") return track;
  }
  const own = snap.screen?.getVideoTracks()[0];
  return own && own.readyState === "live" ? own : null;
}

/** True when this browser can float a video. */
export function pipSupported(): boolean {
  return typeof document !== "undefined" && "pictureInPictureEnabled" in document && document.pictureInPictureEnabled === true;
}

/** Opens `track` in picture in picture. Does nothing (and never throws) when it is already open or not allowed. */
export async function enterPip(track: MediaStreamTrack | null): Promise<void> {
  if (!track || !pipSupported() || document.pictureInPictureElement) return;
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.setAttribute("aria-hidden", "true");
  video.style.cssText = "position:fixed;width:2px;height:2px;opacity:0;pointer-events:none;left:0;top:0";
  video.srcObject = new MediaStream([track]);
  document.body.appendChild(video);
  const done = () => {
    video.srcObject = null;
    video.remove();
  };
  try {
    await video.play();
    await video.requestPictureInPicture();
    video.addEventListener("leavepictureinpicture", done, { once: true });
  } catch {
    done();
  }
}
