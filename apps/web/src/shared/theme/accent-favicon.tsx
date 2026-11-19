"use client";

import { useEffect } from "react";
import type { Appearance } from "./appearance";

const LOGO = "/brand/logo.png";
const SIZE = 64;

let logo: Promise<HTMLImageElement> | null = null;
function loadLogo(): Promise<HTMLImageElement> {
  logo ??= new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = LOGO;
  });
  return logo;
}

/** The logo, tinted with `color`, as a PNG data URL. */
async function tintedLogo(color: string): Promise<string> {
  const img = await loadLogo();
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  const scale = Math.min(SIZE / img.width, SIZE / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img, (SIZE - w) / 2, (SIZE - h) / 2, w, h);
  // Keep the logo's shape, fill it with the accent.
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, SIZE, SIZE);
  return canvas.toDataURL("image/png");
}

/** Points every <link rel="icon"> at `href`; the static PNG stays for the first paint and for no-JS. */
function setIcons(href: string): void {
  document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]').forEach((link) => {
    link.dataset.bbStatic ??= link.href;
    link.href = href;
    link.removeAttribute("sizes");
    link.type = "image/png";
  });
}

/**
 * Keeps the browser tab's icon in the person's accent colour. The colour is
 * read from the active theme's --accent token, so it follows the theme, the
 * light or dark mode and the chosen colour. App icons (home screen, install)
 * are fixed files and stay green.
 */
export function AccentFavicon({ appearance }: { appearance: Appearance }) {
  const accentId = appearance.accent[appearance.theme];
  useEffect(() => {
    let cancelled = false;
    const paint = () => {
      const color = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
      if (!color) return;
      tintedLogo(color)
        .then((href) => {
          if (!cancelled) setIcons(href);
        })
        .catch(() => {
          // Canvas or image blocked: the static favicon stays.
        });
    };
    paint();
    // Standard's Auto mode changes the accent shade with the device.
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", paint);
    return () => {
      cancelled = true;
      media.removeEventListener("change", paint);
    };
  }, [appearance.theme, appearance.mode, accentId]);
  return null;
}
