/**
 * Consistent event date & start time handling in Eastern Time (America/New_York).
 */

const NY_TZ = "America/New_York";

/** Parse "14:00", "2:30 PM", "09:30 AM" into { hours24, minutes } */
export function parseTimeTo24h(timeStr?: string | null): {
  hours: number;
  minutes: number;
} {
  if (!timeStr) return { hours: 12, minutes: 0 };
  const clean = timeStr.trim();

  const ampm = clean.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampm) {
    let hours = parseInt(ampm[1], 10);
    const minutes = parseInt(ampm[2], 10);
    const period = ampm[3].toUpperCase();
    if (period === "PM" && hours < 12) hours += 12;
    if (period === "AM" && hours === 12) hours = 0;
    return {
      hours: Math.min(23, Math.max(0, hours)),
      minutes: Math.min(59, Math.max(0, minutes)),
    };
  }

  const h24 = clean.match(/^(\d{1,2}):(\d{2})$/);
  if (h24) {
    return {
      hours: Math.min(23, Math.max(0, parseInt(h24[1], 10))),
      minutes: Math.min(59, Math.max(0, parseInt(h24[2], 10))),
    };
  }

  return { hours: 12, minutes: 0 };
}

/** Extract YYYY-MM-DD in Eastern Time or from an ISO date-only string */
export function extractDateYMD(dateInput: Date | string): string {
  if (typeof dateInput === "string") {
    const m = dateInput.trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
  }
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) {
    throw new Error("Invalid event date");
  }
  // If stored as midnight/noon UTC date anchor, UTC date represents calendar date
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  return `${y}-${m}-${day}`;
}

/**
 * Convert a calendar date (Date or YYYY-MM-DD) + optional startTime ("14:00" / "2:00 PM")
 * in America/New_York to an exact UTC Date timestamp.
 */
export function getEventStartUtc(
  dateInput: Date | string,
  startTime?: string | null,
): Date {
  const ymd = extractDateYMD(dateInput);
  const [year, month, day] = ymd.split("-").map(Number);
  const { hours, minutes } = parseTimeTo24h(startTime);

  // Initial UTC guess: treat local wall time as UTC, then adjust by NY offset at that instant
  const naiveUtc = new Date(Date.UTC(year, month - 1, day, hours, minutes, 0));

  const nyParts = new Intl.DateTimeFormat("en-US", {
    timeZone: NY_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(naiveUtc);

  const nyYear = Number(nyParts.find((p) => p.type === "year")?.value);
  const nyMonth = Number(nyParts.find((p) => p.type === "month")?.value);
  const nyDay = Number(nyParts.find((p) => p.type === "day")?.value);
  let nyHour = Number(nyParts.find((p) => p.type === "hour")?.value);
  if (nyHour === 24) nyHour = 0;
  const nyMinute = Number(nyParts.find((p) => p.type === "minute")?.value);

  const nyAsUtcMs = Date.UTC(nyYear, nyMonth - 1, nyDay, nyHour, nyMinute, 0);
  const offsetMs = naiveUtc.getTime() - nyAsUtcMs;
  return new Date(naiveUtc.getTime() + offsetMs);
}

/** Determine whether YYYY-MM-DD falls on Saturday (6) or Sunday (0) */
export function isWeekendDate(dateInput: Date | string): boolean {
  const ymd = extractDateYMD(dateInput);
  const [y, m, d] = ymd.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
  return day === 0 || day === 6;
}
