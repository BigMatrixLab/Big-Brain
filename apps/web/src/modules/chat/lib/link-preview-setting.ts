const KEY = "bb.linkPreviews";
const EVENT = "bb:link-previews";

/** Link previews show unless the person turned them off on this device. */
export function linkPreviewsOn(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setLinkPreviews(on: boolean): void {
  try {
    if (on) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, "off");
  } catch {
    /* storage blocked: the choice lasts until reload */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeLinkPreviews(listener: () => void): () => void {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
