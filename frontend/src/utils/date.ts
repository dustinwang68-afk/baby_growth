/**
 * Today's date as "YYYY-MM-DD" in the browser's own local timezone.
 *
 * `new Date().toISOString().slice(0, 10)` looks equivalent but isn't:
 * toISOString() always renders in UTC, so for anyone east of UTC (the
 * whole family is in China/Singapore, UTC+8) it returns *yesterday's*
 * date for the first several hours after local midnight — a date field
 * that's supposed to default to "today" would silently default to
 * yesterday for any entry logged overnight. toLocaleDateString("en-CA")
 * renders in the browser's local timezone and happens to use the same
 * YYYY-MM-DD format as the "en-CA" locale's short date style.
 */
export function todayStr(): string {
  return new Date().toLocaleDateString("en-CA");
}

/**
 * Formats an ISO timestamp (as returned by the API, always UTC) as a
 * "HH:mm" clock time in the browser's own local timezone.
 *
 * `iso.slice(11, 16)` looks like it reads the clock time out of the
 * string, but an API timestamp is always UTC, so that slice is the UTC
 * clock time — 8 hours behind what the family in China/Singapore actually
 * recorded. Always go through `new Date(iso)` + a local formatter instead.
 */
export function localTimeStr(iso: string): string {
  return new Date(iso).toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
