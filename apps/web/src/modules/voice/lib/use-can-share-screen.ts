"use client";

import { useEffect, useState } from "react";
import { screenShareSupported } from "./media";

/** False on the static page and on phones; true once the browser is known to support screen capture. */
export function useCanShareScreen(): boolean {
  const [can, setCan] = useState(false);
  useEffect(() => setCan(screenShareSupported()), []);
  return can;
}
