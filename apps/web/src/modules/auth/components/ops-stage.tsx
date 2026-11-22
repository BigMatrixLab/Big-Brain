"use client";

import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight, FolderKanban, Users, Wallet } from "lucide-react";
import { countryForTimeZone } from "../lib/time-zone-country";

const AREAS: { icon: LucideIcon; name: string }[] = [
  { icon: Users, name: "Human resources" },
  { icon: FolderKanban, name: "Projects" },
  { icon: Wallet, name: "Finance" },
];

const TICKER = ["Human resources", "Projects", "Finance", "Log Book", "Meetings", "Documents", "Chat", "Payslips", "Expense requests"];

const COMPANIES = [
  { name: "Big-Matrix Solutions", href: "https://big-matrix.com/", logo: "/brand/big-matrix-solutions.png", width: 720, height: 189 },
  { name: "Big-Matrix R&D Lab", href: "https://lab.big-matrix.com/", logo: "/brand/big-matrix-lab.png", width: 720, height: 156 },
];

/** Glyphs for the data rain: binary, Bangla digits and hex. */
const GLYPHS = "0101০১২৩৪৫৬৭৮৯ABCDEF";

/**
 * The falling columns, from a fixed seed so the static export and the
 * browser draw the same thing.
 */
const RAIN = (() => {
  let seed = 11;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const count = 34;
  return Array.from({ length: count }, (_, i) => ({
    style: {
      "--x": `${((i + 0.2 + rand() * 0.6) / count) * 100}%`,
      "--h": `${24 + rand() * 40}vh`,
      "--t": `${6 + rand() * 9}s`,
      "--d": `${-rand() * 15}s`,
      "--o": `${0.35 + rand() * 0.65}`,
    } as CSSProperties,
    text: Array.from({ length: 52 }, () => GLYPHS[Math.floor(rand() * GLYPHS.length)]).join(""),
  }));
})();

interface Clock {
  /** "2:05", 12-hour like the rest of the app. */
  hm: string;
  s: string;
  /** "AM" or "PM". */
  period: string;
  date: string;
  /** Country from the device's time zone ("Asia/Dhaka" gives "Bangladesh"). */
  place: string;
  /** "UTC+6", "UTC-4:30", "UTC". */
  offset: string;
}

/**
 * The person's own time, date and country, from the device's clock and time
 * zone (no location permission needed), ticking each second. Null until
 * mounted, so the static export matches the first render.
 */
function useLocalClock(): Clock | null {
  const [clock, setClock] = useState<Clock | null>(null);
  useEffect(() => {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const time = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true });
    const date = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short", year: "numeric" });
    const zone = new Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "shortOffset" });
    const place = countryForTimeZone(timeZone);
    const tick = () => {
      const now = new Date();
      const parts = time.formatToParts(now);
      const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
      const gmt = zone.formatToParts(now).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
      setClock({
        hm: `${part("hour")}:${part("minute")}`,
        s: part("second") || "00",
        period: part("dayPeriod").toUpperCase(),
        date: date.format(now).replace(/,/g, ""),
        place,
        offset: gmt.replace("GMT", "UTC"),
      });
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);
  return clock;
}

/**
 * The full-screen sign-in stage: a readout bar (time, date, place, link
 * status), the product name, the sign-in card (children), falling data rain
 * over a slow glow, and a looping ticker. The card comes straight after the
 * bar, so keyboard and screen-reader users reach the form first.
 * Looks: `.bb-opsstage` in styles/component-overrides.css.
 */
export function OpsStage({ children }: { children: ReactNode }) {
  const titleId = useId();
  const clock = useLocalClock();
  return (
    <div className="bb-opsstage">
      <div aria-hidden className="bb-opsstage__bg" />
      <div aria-hidden className="bb-opsstage__rain">
        {RAIN.map((column, index) => (
          <span key={index} style={column.style}>
            {column.text}
          </span>
        ))}
      </div>

      <header className="bb-opsstage__bar">
        <span className="bb-opsstage__brand">
          <span aria-hidden className="bb-logo h-[26px] w-6" />
          Big-Matrix Ops
        </span>
        <dl className="bb-opsstage__readout">
          <div className="bb-opsstage__time">
            <dt>Local time</dt>
            <dd>
              <time>{clock?.hm ?? "--:--"}</time>
              <span>:{clock?.s ?? "--"}</span>
              <span className="bb-opsstage__period">{clock?.period ?? ""}</span>
            </dd>
          </div>
          <div className="bb-opsstage__date">
            <dt>Date</dt>
            <dd>{clock?.date ?? "---"}</dd>
          </div>
          <div>
            <dt>Country</dt>
            <dd>
              {clock?.place ?? "---"} <small>{clock?.offset ?? ""}</small>
            </dd>
          </div>
          <div className="bb-opsstage__link">
            <dt>Connection</dt>
            <dd>Secure</dd>
          </div>
        </dl>
      </header>

      <div className="bb-opsstage__card">{children}</div>

      <section aria-labelledby={titleId} className="bb-opsstage__hero">
        <h2 id={titleId} className="bb-opsstage__title">
          <span>Big-Matrix</span>
          <span className="bb-opsstage__outline" data-text="Operations">
            Operations
          </span>
        </h2>
        <ol className="bb-opsstage__facts">
          <li>
            <span aria-hidden className="bb-opsstage__index">01</span>
            <span className="bb-opsstage__term">Developed by</span>
            <span className="bb-opsstage__value">Big-Matrix Solutions</span>
          </li>
          <li>
            <span aria-hidden className="bb-opsstage__index">02</span>
            <span className="bb-opsstage__term">Manages</span>
            <ul className="bb-opsstage__value bb-opsstage__areas">
              {AREAS.map(({ icon: Icon, name }) => (
                <li key={name}>
                  <Icon className="bb-ico" aria-hidden />
                  {name}
                </li>
              ))}
            </ul>
          </li>
          <li>
            <span aria-hidden className="bb-opsstage__index">03</span>
            <span className="bb-opsstage__term">Built for</span>
            <ul className="bb-opsstage__value bb-opsstage__orgs">
              {COMPANIES.map((company) => (
                <li key={company.name}>
                  <a href={company.href} target="_blank" rel="noopener noreferrer" className="bb-opsstage__org">
                    <img src={company.logo} alt={company.name} width={company.width} height={company.height} decoding="async" />
                    <ArrowUpRight className="bb-ico" aria-hidden />
                    <span className="bb-sr">(opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          </li>
        </ol>
      </section>

      {/* Two identical groups, each wider than any screen (the list three
          times over); moving the track by half its width brings the second
          exactly where the first was, so the loop has no seam. */}
      <div aria-hidden className="bb-opsstage__ticker">
        <div className="bb-opsstage__track">
          {[0, 1].map((group) => (
            <ul key={group}>
              {[...TICKER, ...TICKER, ...TICKER].map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </div>
  );
}
