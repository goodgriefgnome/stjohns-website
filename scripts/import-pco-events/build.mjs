// Turns normalised events into imported/pco-events.json, checks them, and describes what changed since last time.
import { CalendarError } from './errors.mjs';
import { dateKey, localIso, TIMEZONE } from './dates.mjs';

export const SOURCE = 'pco';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const instant = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value));
const nullableString = (value) => value === null || typeof value === 'string';

// Field order in the file, and how each field is checked (these match the Event interface in src/lib/content.ts).
const FIELDS = {
  id: (v) => typeof v === 'string' && v.startsWith(`${SOURCE}:`),
  eventId: (v) => typeof v === 'string' && v.startsWith(`${SOURCE}:`),
  title: (v) => typeof v === 'string' && v.length > 0,
  start: instant,
  end: instant,
  startDate: (v) => typeof v === 'string' && DATE.test(v),
  endDate: (v) => typeof v === 'string' && DATE.test(v),
  allDay: (v) => typeof v === 'boolean',
  location: (v) => typeof v === 'string',
  description: (v) => typeof v === 'string',
  recurrence: (v) => typeof v === 'string',
  detailsUrl: nullableString,
  registrationUrl: nullableString,
  imageUrl: nullableString,
  tags: (v) => Array.isArray(v) && v.every((tag) => typeof tag === 'string'),
};

export const sortEvents = (events) => [...events].sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));

// Fails the run, naming the event id and field (never the value).
export function validateEvents(events) {
  for (const [index, event] of events.entries()) {
    const id = typeof event?.id === 'string' ? event.id : `#${index}`;
    for (const [field, valid] of Object.entries(FIELDS)) {
      if (!valid(event?.[field])) throw new CalendarError('EVENT_DATA_INVALID', `event ${id}, field ${field}`);
    }
  }
  if (new Set(events.map((e) => e.id)).size !== events.length) throw new CalendarError('EVENT_DATA_INVALID', 'duplicate event id');
}

const ordered = (event) => Object.fromEntries(Object.keys(FIELDS).map((field) => [field, event[field]]));

export function buildFile({ checkedAt, window, events }) {
  return {
    checkedAt: localIso(checkedAt),
    source: SOURCE,
    timezone: TIMEZONE,
    window: { from: window.fromDate, to: window.toDate },
    events: sortEvents(events).map(ordered),
  };
}

// Two-space JSON with a trailing newline: stable bytes, line-by-line diffs.
export const serialize = (file) => JSON.stringify(file, null, 2) + '\n';

// What changed, in plain words, grouped by what the church would call it.
const PARTS = [
  ['time', ['start', 'end', 'allDay']],
  ['title', ['title']],
  ['place', ['location']],
  ['description', ['description']],
  ['repeat', ['recurrence']],
  ['link', ['detailsUrl', 'registrationUrl']],
  ['picture', ['imageUrl']],
  ['tags', ['tags']],
];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function summarize(oldFile, newFile) {
  const previous = new Map((oldFile?.events ?? []).map((e) => [e.id, e]));
  const current = new Map(newFile.events.map((e) => [e.id, e]));
  const added = [], changed = [], cancelled = [];
  let past = 0;
  for (const event of newFile.events) {
    const before = previous.get(event.id);
    if (!before) { added.push({ event }); continue; }
    const parts = PARTS.filter(([, fields]) => fields.some((f) => !same(before[f], event[f]))).map(([name]) => name);
    if (parts.length) changed.push({ event, parts });
  }
  for (const event of previous.values()) {
    if (current.has(event.id)) continue;
    if (Date.parse(event.end) < Date.parse(newFile.checkedAt)) past++; else cancelled.push({ event });
  }
  return { added, changed, cancelled, past };
}

const byDateThenTitle = (a, b) => a.event.startDate.localeCompare(b.event.startDate) || a.event.title.localeCompare(b.event.title);

export function commitMessage(oldFile, newFile) {
  const { added, changed, cancelled, past } = summarize(oldFile, newFile);
  const checked = newFile.checkedAt; // e.g. 2026-12-05T03:00:12+11:00
  const headline = `PCO events import, ${checked.slice(0, 10)} ${checked.slice(11, 16)} ${checked.slice(19)}`;
  const section = (title, items, line) => items.length
    ? `${title} (${items.length})\n${[...items].sort(byDateThenTitle).map((item) => `- ${item.event.startDate}: ${line(item)}`).join('\n')}`
    : null;
  const sections = [
    section('Added', added, ({ event }) => event.title),
    section('Changed', changed, ({ event, parts }) => `${event.title} (${parts.join(', ')})`),
    section('Cancelled', cancelled, ({ event }) => event.title),
    past ? `Past: ${past} event${past === 1 ? '' : 's'} finished` : null,
  ].filter(Boolean);
  return `${headline}\n\n${sections.length ? sections.join('\n\n') : 'No changes'}\n`;
}

export { dateKey };
