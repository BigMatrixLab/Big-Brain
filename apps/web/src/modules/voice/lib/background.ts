/**
 * Keeps a call usable when a phone moves the page to the background.
 *
 * Phone browsers pause microphone capture for a hidden page, so others stop hearing you while you still hear them
 * (their sound is playing audio, which is allowed to continue). We cannot force capture to continue, so we do the
 * things that help:
 *  1. Tell the system this is a live call with the Media Session API. Chrome on Android then treats the page as
 *     active media and keeps capture running far more often; it also puts mute and hang up on the lock screen.
 *  2. On Safari, set the Audio Session to play-and-record for the whole call (setCallAudioSession), so the sound
 *     does not change route or loudness each time the page goes away and back.
 *  3. When the page comes back, give the system a moment to hand the microphone back (waitForMic), and open it
 *     again only if it ended or stayed silent.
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

type Waitable = Pick<MediaStreamTrack, "readyState" | "muted" | "addEventListener" | "removeEventListener">;

/**
 * Resolves true once the track is live and sending again, or false after `ms`. A phone pauses capture for a hidden
 * page and resumes it a moment after the page is back: opening the microphone again during that moment fights the
 * system for it (iOS ends the first capture and re-routes the call's sound, which then plays quietly).
 */
export function waitForMic(track: Waitable, ms: number): Promise<boolean> {
  if (track.readyState === "ended") return Promise.resolve(false);
  if (!track.muted) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      track.removeEventListener("unmute", onUnmute);
      track.removeEventListener("ended", onEnded);
      resolve(ok);
    };
    const onUnmute = () => done(true);
    const onEnded = () => done(false);
    const timer = setTimeout(() => done(!track.muted && track.readyState !== "ended"), ms);
    track.addEventListener("unmute", onUnmute);
    track.addEventListener("ended", onEnded);
  });
}

type AudioSessionType = "auto" | "playback" | "transient" | "transient-solo" | "ambient" | "play-and-record";

/**
 * Safari's Audio Session API: during a call the page both plays and records. Saying so up front keeps iOS from
 * switching the session between playback and recording each time the page goes to the background and back, the
 * switch that leaves the call's sound much quieter. Elsewhere there is no `navigator.audioSession` and this does
 * nothing.
 */
export function setCallAudioSession(inCall: boolean): void {
  if (typeof navigator === "undefined") return;
  const session = (navigator as Navigator & { audioSession?: { type: AudioSessionType } }).audioSession;
  if (!session) return;
  try {
    session.type = inCall ? "play-and-record" : "auto";
  } catch {
    // Not allowed here; the browser keeps its own choice.
  }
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
