import { Fragment, forwardRef, useSyncExternalStore, type HTMLAttributes } from "react";
import { cx } from "../lib/cx";

export interface KbdProps extends HTMLAttributes<HTMLElement> {
  /** One key, for example "N", "/", "Esc" or a modifier name ("Mod", "Shift"). */
  children: string;
}

const MAC_SYMBOLS: Record<string, string> = { Mod: "⌘", Cmd: "⌘", Ctrl: "⌃", Alt: "⌥", Option: "⌥", Shift: "⇧" };
const WORDS: Record<string, string> = { Mod: "Ctrl", Cmd: "Ctrl", Option: "Alt" };
const SPOKEN: Record<string, string> = { Mod: "Command", Cmd: "Command", Ctrl: "Control", Alt: "Option", Option: "Option", Shift: "Shift" };

function detectMac(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}

const noop = () => () => {};

/** True on Apple devices. False during the static render, so hydration matches. */
export function useIsMac(): boolean {
  return useSyncExternalStore(noop, detectMac, () => false);
}

/** Display text for a key: symbols for modifiers on Mac, words elsewhere. "Mod" is Cmd on Mac, Ctrl elsewhere. */
export function keyLabel(key: string, mac: boolean): string {
  return (mac ? MAC_SYMBOLS[key] : WORDS[key]) ?? key;
}

/**
 * A keycap. Spec: design/components/standard/Kbd.
 * Modifiers ("Mod", "Shift", "Alt") show symbols on Mac and words elsewhere.
 */
export const Kbd = forwardRef<HTMLElement, KbdProps>(function Kbd({ children, className, title, ...rest }, ref) {
  const mac = useIsMac();
  const label = keyLabel(children, mac);
  const spoken = mac ? SPOKEN[children] : undefined;
  return (
    <kbd ref={ref} className={cx("bb-kbd", className)} title={title ?? spoken} {...rest}>
      {spoken ? (
        <>
          <span aria-hidden>{label}</span>
          <span className="bb-sr">{spoken}</span>
        </>
      ) : (
        label
      )}
    </kbd>
  );
});

export interface ShortcutProps extends HTMLAttributes<HTMLSpanElement> {
  /** Keys pressed together, for example ["Mod", "K"]. */
  keys: string[];
}

/** Several keycaps for one shortcut, wrapped in an outer `<kbd>` as HTML recommends. */
export function Shortcut({ keys, className, ...rest }: ShortcutProps) {
  return (
    <kbd className={cx("inline-flex items-center gap-1 font-[inherit]", className)} {...rest}>
      {keys.map((key, index) => (
        <Fragment key={`${key}-${index}`}>
          <Kbd>{key}</Kbd>
        </Fragment>
      ))}
    </kbd>
  );
}
