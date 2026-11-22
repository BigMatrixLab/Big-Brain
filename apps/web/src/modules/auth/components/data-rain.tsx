"use client";

import { useEffect, useRef } from "react";

/** Glyphs for the data rain: binary, Bangla digits and hex. */
const GLYPHS = "0101০১২৩৪৫৬৭৮৯ABCDEF";
/** Cell size of the glyph grid, in CSS px. */
const CELL_W = 18;
const CELL_H = 18;
const FONT = '600 14px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

interface Drop {
  /** Column, in cells. */
  col: number;
  /** Row of the head, in cells (can be above the top). */
  y: number;
  /** Rows per second. */
  speed: number;
  /** Trail length, in cells. */
  length: number;
  /** One glyph per trail cell, the head first. */
  glyphs: string[];
  /** How bright the whole drop is, so some columns sit further back. */
  depth: number;
}

const glyph = () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)] ?? "0";

/** A "#rrggbb" colour moved `t` of the way to white; other formats come back as a pale default. */
function lighten(colour: string, t: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(colour);
  if (!m?.[1]) return "#eafff6";
  const n = parseInt(m[1], 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) + (255 - ((n >> shift) & 255)) * t);
  return `rgb(${ch(16)}, ${ch(8)}, ${ch(0)})`;
}

function newDrop(cols: number, rows: number, fromTop: boolean): Drop {
  const length = 8 + Math.floor(Math.random() * 22);
  return {
    col: Math.floor(Math.random() * cols),
    // At the start the screen is already raining; later drops enter from above.
    y: fromTop ? -Math.random() * rows * 0.6 : Math.random() * (rows + length),
    speed: 3 + Math.random() * 6,
    length,
    glyphs: Array.from({ length }, glyph),
    depth: 0.35 + Math.random() * 0.65,
  };
}

/**
 * The sign-in stage's data rain, drawn on a canvas: falling trails of single
 * glyphs, each one its own character that keeps changing as it falls, with a
 * bright head and a fading tail. Colour follows the accent. With reduced
 * motion it draws one still frame. Decorative; the parent hides it from
 * screen readers.
 */
export function DataRain({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let cols = 0;
    let rows = 0;
    let drops: Drop[] = [];
    let accent = "#17d18e";
    let head = "#e9fff6";

    const readColours = () => {
      const style = getComputedStyle(canvas);
      // A theme can set its own rain colours (FUI light uses a deep trail and a dark head); otherwise the accent.
      accent = style.getPropertyValue("--rain-ink").trim() || style.getPropertyValue("--accent").trim() || accent;
      // The head is the accent lifted towards white (worked out here: canvas colours do not take color-mix()).
      head = style.getPropertyValue("--rain-head").trim() || lighten(accent, 0.35);
    };

    const resize = () => {
      const { width, height } = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.max(1, Math.floor(width / CELL_W));
      rows = Math.max(1, Math.ceil(height / CELL_H));
      // About one drop for every three columns, so the rain stays a quiet texture.
      const count = Math.round(cols * 0.32);
      drops = Array.from({ length: count }, () => newDrop(cols, rows, false));
    };

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.font = FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const d of drops) {
        const headRow = Math.floor(d.y);
        const x = d.col * CELL_W + CELL_W / 2;
        for (let i = 0; i < d.length; i += 1) {
          const row = headRow - i;
          if (row < 0 || row > rows) continue;
          const fade = 1 - i / d.length;
          ctx.globalAlpha = d.depth * (i === 0 ? 1 : 0.15 + fade * 0.7);
          if (i === 0) {
            ctx.fillStyle = head;
            ctx.shadowColor = accent;
            ctx.shadowBlur = 0;
          } else {
            ctx.fillStyle = accent;
            ctx.shadowBlur = 0;
          }
          ctx.fillText(d.glyphs[i] ?? "0", x, row * CELL_H + CELL_H / 2);
        }
      }
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
    };

    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      for (let k = 0; k < drops.length; k += 1) {
        const d = drops[k];
        if (!d) continue;
        const before = Math.floor(d.y);
        d.y += d.speed * dt;
        // Each step down, the trail moves one cell and the head gets a fresh glyph.
        if (Math.floor(d.y) !== before) {
          d.glyphs.pop();
          d.glyphs.unshift(glyph());
        }
        // Glyphs in the trail flicker to other characters as they fall.
        for (let i = 1; i < d.glyphs.length; i += 1) {
          if (Math.random() < dt * 0.6) d.glyphs[i] = glyph();
        }
        if (d.y - d.length > rows) drops[k] = newDrop(cols, rows, true);
      }
      draw();
      frame = requestAnimationFrame(tick);
    };

    readColours();
    resize();
    if (still) draw();
    else frame = requestAnimationFrame(tick);

    const observer = new ResizeObserver(() => {
      resize();
      if (still) draw();
    });
    observer.observe(canvas);
    // The accent can change while the page is open (Settings in another tab, theme scripts).
    const colours = new MutationObserver(readColours);
    colours.observe(document.documentElement, { attributes: true, attributeFilter: ["data-accent", "data-theme", "data-mode"] });

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      colours.disconnect();
    };
  }, []);

  return <canvas ref={ref} className={className} />;
}
