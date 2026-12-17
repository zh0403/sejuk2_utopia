export const MYT_TIMEZONE = "Asia/Kuala_Lumpur";
const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;

export type TimeRangeKey = "today" | "this_week" | "last_week" | "all_time";

export interface DateRange {
  startIso: string;
  endIso: string;
  startDateMyt: string;
  endDateMyt: string;
}

/**
 * Shift a UTC Date into a synthetic UTC Date whose UTC getters match Asia/Kuala_Lumpur wall-clock time.
 */
function toMytShifted(date: Date): Date {
  return new Date(date.getTime() + MYT_OFFSET_MS);
}

/**
 * Build a real UTC Date from Asia/Kuala_Lumpur wall-clock components.
 */
export function fromMytParts(
  year: number,
  month1Based: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0
): Date {
  const utcMs =
    Date.UTC(year, month1Based - 1, day, hour, minute, second, ms) -
    MYT_OFFSET_MS;
  return new Date(utcMs);
}

/**
 * Format a Date as YYYY-MM-DD in Asia/Kuala_Lumpur (UTC+8).
 */
export function getMytDateString(date: Date = new Date()): string {
  const shifted = toMytShifted(date);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Format a Date as YYYYMMDD in Asia/Kuala_Lumpur (UTC+8) for ORD-YYYYMMDD-XXXX.
 */
export function getMytCompactDate(date: Date = new Date()): string {
  return getMytDateString(date).replace(/-/g, "");
}

/**
 * Return start/end ISO timestamps (in UTC) corresponding to Asia/Kuala_Lumpur calendar boundaries.
 * Weeks start on Monday (ISO 8601, standard in Malaysia).
 */
export function getMytRange(
  range: Exclude<TimeRangeKey, "all_time">,
  now: Date = new Date()
): DateRange {
  const shifted = toMytShifted(now);
  const y = shifted.getUTCFullYear();
  const m = shifted.getUTCMonth() + 1;
  const d = shifted.getUTCDate();
  // Convert JS Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const dayOfWeekMon0 = (shifted.getUTCDay() + 6) % 7;

  let start: Date;
  let end: Date;

  if (range === "today") {
    start = fromMytParts(y, m, d, 0, 0, 0, 0);
    end = fromMytParts(y, m, d, 23, 59, 59, 999);
  } else if (range === "this_week") {
    const monday = new Date(Date.UTC(y, m - 1, d - dayOfWeekMon0));
    const sunday = new Date(Date.UTC(y, m - 1, d - dayOfWeekMon0 + 6));
    start = fromMytParts(
      monday.getUTCFullYear(),
      monday.getUTCMonth() + 1,
      monday.getUTCDate(),
      0,
      0,
      0,
      0
    );
    end = fromMytParts(
      sunday.getUTCFullYear(),
      sunday.getUTCMonth() + 1,
      sunday.getUTCDate(),
      23,
      59,
      59,
      999
    );
  } else {
    // last_week: previous Monday 00:00:00 MYT -> previous Sunday 23:59:59.999 MYT
    const prevMonday = new Date(Date.UTC(y, m - 1, d - dayOfWeekMon0 - 7));
    const prevSunday = new Date(Date.UTC(y, m - 1, d - dayOfWeekMon0 - 1));
    start = fromMytParts(
      prevMonday.getUTCFullYear(),
      prevMonday.getUTCMonth() + 1,
      prevMonday.getUTCDate(),
      0,
      0,
      0,
      0
    );
    end = fromMytParts(
      prevSunday.getUTCFullYear(),
      prevSunday.getUTCMonth() + 1,
      prevSunday.getUTCDate(),
      23,
      59,
      59,
      999
    );
  }

  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    startDateMyt: getMytDateString(start),
    endDateMyt: getMytDateString(end),
  };
}

/**
 * Helper to create a timestamp offset by N days from today in MYT at a given local hour/minute.
 */
export function makeMytRelativeTimestamp(
  daysOffset: number,
  hour: number,
  minute = 0,
  now: Date = new Date()
): string {
  const shifted = toMytShifted(now);
  const target = new Date(
    Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate() + daysOffset
    )
  );
  return fromMytParts(
    target.getUTCFullYear(),
    target.getUTCMonth() + 1,
    target.getUTCDate(),
    hour,
    minute,
    0,
    0
  ).toISOString();
}

/**
 * Human-readable MYT timestamp (e.g. "18 Dec 2026, 2:30 PM").
 */
export function formatMytDateTime(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  return new Intl.DateTimeFormat("en-MY", {
    timeZone: MYT_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}
