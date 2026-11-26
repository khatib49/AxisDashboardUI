// Venue time zone
// ===============
// The API stores and returns every timestamp in UTC (ISO strings ending in
// "Z"). The dashboard formats them with Date#toLocaleString / DateString /
// TimeString, which without a `timeZone` option render in the *device's* zone,
// so a tablet or PC set to another zone showed the wrong times.
//
// installVenueTimeZone() makes those three methods default to Asia/Beirut.
// Calls that pass their own `timeZone` (e.g. the charts' "UTC" day buckets)
// are left untouched. Date#getHours()/dayjs() still use the device zone.

export const VENUE_TIME_ZONE = "Asia/Beirut";

type LocaleFn = (this: Date, locales?: string | string[], options?: Intl.DateTimeFormatOptions) => string;

let installed = false;

export function installVenueTimeZone(timeZone: string = VENUE_TIME_ZONE): void {
  if (installed) return;
  installed = true;
  try {
    // Fails on a browser without IANA zone data — then keep device time.
    new Intl.DateTimeFormat("en-US", { timeZone }).format(0);
  } catch {
    return;
  }
  const proto = Date.prototype as unknown as Record<string, LocaleFn>;
  for (const name of ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"]) {
    const original = proto[name];
    proto[name] = function (this: Date, locales?: string | string[], options?: Intl.DateTimeFormatOptions) {
      if (options?.timeZone) return original.call(this, locales, options);
      return original.call(this, locales, { ...options, timeZone });
    };
  }
}

// ── Business day ─────────────────────────────────────────────────────────
// The lounge's day runs 04:00 → 04:00 Beirut, so a sale at 01:30 belongs to
// the evening before. Matches the API's businessDays mode and Day Receipt.

export const BUSINESS_DAY_START_HOUR = 4;

/** "yyyy-MM-dd" business date running at `now` (before 04:00 Beirut = yesterday). */
export function currentBusinessDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: VENUE_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const ymd = `${parts.find((p) => p.type === "year")?.value}-${parts.find((p) => p.type === "month")?.value}-${parts.find((p) => p.type === "day")?.value}`;
  return get("hour") < BUSINESS_DAY_START_HOUR ? addDays(ymd, -1) : ymd;
}

/** Adds days to a "yyyy-MM-dd" date. */
export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
