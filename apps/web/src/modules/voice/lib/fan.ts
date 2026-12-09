/* The fan of person cards beside a share being watched: where each card sits on the curved arc. */

/** Where card `i` sits when card `center` is in front. Pure, so the arc is tested. */
export function fanSlot(i: number, center: number): { transform: string; opacity: number; zIndex: number; visible: boolean } {
  const d = i - center;
  const a = Math.abs(d);
  const visible = a <= 3.2;
  const y = d * 142 - Math.sign(d) * a * a * 6;
  const x = -a * a * 14;
  const rotY = -10 - a * 3;
  const rotZ = d * 1.5;
  return {
    transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${(-a * 60).toFixed(1)}px) rotateY(${rotY}deg) rotateZ(${rotZ.toFixed(1)}deg)`,
    opacity: visible ? Math.max(0, 1 - Math.max(0, a - 1.6) * 0.55) : 0,
    zIndex: 100 - Math.round(a * 10),
    visible,
  };
}

/** Folded into the notch on the right edge. */
export const FAN_FOLDED = "translate3d(300px, 0, 0) rotateY(-60deg) scale(0.6)";
