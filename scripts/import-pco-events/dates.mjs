// Copied (safeUrl, dateKey) from goodgriefgnome/cloudflare-planning-center-calendar e97bece (MIT).
// Small helpers for safe links and for reading dates in the church's time zone.
export const TIMEZONE = 'Australia/Sydney';

export function safeUrl(value) {
  if (typeof value !== 'string' || value.length > 4096) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function dateKey(value, timezone) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(value));
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

// Minutes the time zone is ahead of UTC at an instant (Sydney: 660 in summer, 600 in winter).
function offsetMinutes(instant, timezone) {
  const name = new Intl.DateTimeFormat('en', { timeZone: timezone, timeZoneName: 'longOffset' })
    .formatToParts(new Date(instant)).find((p) => p.type === 'timeZoneName').value;
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  return match ? (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) : 0;
}

// An instant written the way people read diffs: local time with its UTC offset, e.g. 2026-12-05T03:00:12+11:00.
export function localIso(instant, timezone = TIMEZONE) {
  const offset = offsetMinutes(instant, timezone);
  const shifted = new Date(new Date(instant).getTime() + offset * 60_000).toISOString().slice(0, 19);
  const sign = offset < 0 ? '-' : '+';
  const abs = Math.abs(offset);
  return `${shifted}${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}

// The instant when a calendar day starts in the time zone.
export function startOfLocalDay(year, month, day, timezone = TIMEZONE) {
  const guess = Date.UTC(year, month - 1, day);
  // Try the offset at the guess, then correct once for a daylight saving change between the two.
  let instant = guess - offsetMinutes(guess, timezone) * 60_000;
  instant = guess - offsetMinutes(instant, timezone) * 60_000;
  return new Date(instant);
}

// The importer's window: from now to the first instant of the month 13 months after the current month,
// that is, through the last day of the month 12 months ahead.
export function windowBounds(now, timezone = TIMEZONE) {
  const [year, month] = dateKey(now, timezone).split('-').map(Number);
  const index = year * 12 + (month - 1) + 13;
  const to = startOfLocalDay(Math.floor(index / 12), (index % 12) + 1, 1, timezone);
  const lastDay = dateKey(new Date(to.getTime() - 1), timezone);
  return { from: new Date(now).toISOString(), to: to.toISOString(), fromDate: dateKey(now, timezone), toDate: lastDay, timezone };
}
