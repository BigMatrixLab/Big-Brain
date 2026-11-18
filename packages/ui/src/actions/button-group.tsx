import { forwardRef, type HTMLAttributes } from "react";
import { cx } from "../lib/cx";

export interface ButtonGroupProps extends HTMLAttributes<HTMLSpanElement> {
  /** Names the group for screen readers, for example "Approve options". */
  "aria-label"?: string;
}

/**
 * Joins buttons edge to edge. Used for a split button: the main action plus a
 * chevron Button (`aria-label="More approve options"`, `aria-haspopup="menu"`)
 * that opens related options. Spec: design/components/standard/Button.
 */
export const ButtonGroup = forwardRef<HTMLSpanElement, ButtonGroupProps>(function ButtonGroup(
  { className, role = "group", ...rest },
  ref,
) {
  return <span ref={ref} role={role} className={cx("bb-btngroup", className)} {...rest} />;
});
