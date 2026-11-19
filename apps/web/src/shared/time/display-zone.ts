"use client";

import { deviceTimeZone, setDisplayTimeZone } from "@big-brain/shared";

/**
 * Dates and times are shown in the person's own time zone, the one this
 * device reports. This runs once when the client bundle loads, before React
 * renders. The static HTML is built in Dhaka time; anything time-based is
 * rendered after mount, so nothing differs at hydration. Business rules
 * (Log Book weeks, deadlines, reminders) stay in Dhaka.
 */
if (typeof window !== "undefined") setDisplayTimeZone(deviceTimeZone());
