/**
 * Keeps a call usable when a phone moves the page to the background.
 *
 * Phone browsers pause microphone capture for a hidden page, so others stop hearing you while you still hear them
 * (their sound is playing audio, which is allowed to continue). We cannot force capture to continue, so we do the
 * two things that help:
 *  1. Tell the system this is a live call with the Media Session API. Chrome on Android then treats the page as
 *     active media and keeps capture running far more often; it also puts mute and hang up on the lock screen.
 *  2. When the page comes back, check the microphone and open it again if the browser ended or left it silent.
 */

export interface BackgroundHooks {
  /** Shown on the lock screen and in the notification shade. */
  title: string;
  /** The page is visible again (or came back from the back-forward cache). */
  onReturn: () => void;
  /** The page went to the background. */
  onHide?: () => void;
  onToggleMic: () => void;
  onHangUp: () => void;
  /** The browser leaves the tab and wants a floating picture (Chrome's automatic picture in picture). */
  onEnterPip?: () => void;
}

type Action = MediaSessionAction | "togglemicrophone" | "hangup" | "enterpictureinpicture";

function setAction(session: MediaSession, action: Action, handler: (() => void) | null): void {
  try {
    session.setActionHandler(action as MediaSessionAction, handler);
  } catch {
    // This browser does not know the action. Fine.
  }
}

/** True when a microphone track needs to be opened again. */
export function micNeedsRecovery(track: Pick<MediaStreamTrack, "readyState" | "muted"> | null): boolean {
  return !!track && (track.readyState === "ended" || track.muted);
}

/** Starts watching. Returns a function that stops it, for when the call ends. */
export function keepCallAlive(hooks: BackgroundHooks): () => void {
  if (typeof document === "undefined") return () => undefined;
  const session = typeof navigator !== "undefined" && "mediaSession" in navigator ? navigator.mediaSession : null;
  if (session) {
    try {
      session.metadata = new MediaMetadata({ title: hooks.title, artist: "Big Brain call" });
      session.playbackState = "playing";
    } catch {
      // Metadata is optional.
    }
    setAction(session, "togglemicrophone", hooks.onToggleMic);
    setAction(session, "hangup", hooks.onHangUp);
    if (hooks.onEnterPip) setAction(session, "enterpictureinpicture", hooks.onEnterPip);
  }
  const back = () => {
    if (document.visibilityState === "visible") hooks.onReturn();
    else hooks.onHide?.();
  };
  const restored = (event: PageTransitionEvent) => {
    if (event.persisted) hooks.onReturn();
  };
  document.addEventListener("visibilitychange", back);
  window.addEventListener("pageshow", restored);
  return () => {
    document.removeEventListener("visibilitychange", back);
    window.removeEventListener("pageshow", restored);
    if (session) {
      try {
        session.playbackState = "none";
        session.metadata = null;
      } catch {
        // Nothing to undo.
      }
      setAction(session, "togglemicrophone", null);
      setAction(session, "hangup", null);
      if (hooks.onEnterPip) setAction(session, "enterpictureinpicture", null);
    }
  };
}
