import { APP_TIMEZONE } from "./db.js";

// Date.prototype.toISOString() is always UTC regardless of the Postgres
// session timezone set in db.ts, so any clock time or calendar date shown
// to the user (or used to bucket "today"/"this month") must go through
// one of these rather than slicing an ISO string directly — see the
// timeline time-mismatch bug this was extracted from.
const timeFormatter = new Intl.DateTimeFormat("zh-CN", {
  timeZone: APP_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
// en-CA's format is already YYYY-MM-DD.
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export const localTimeStr = (d: Date) => timeFormatter.format(d);
export const localDateStr = (d: Date) => dateFormatter.format(d);
export const localMonthStr = (d: Date) => localDateStr(d).slice(0, 7);
