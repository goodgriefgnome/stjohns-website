import { serviceTimeOn } from './church.mjs';
import { mergeEventFiles } from './merge-events.mjs';
import snapshot from '../../imported/snapshot.json';

export interface Sermon {
  id: string;
  slug: string;
  title: string;
  date: string;
  /** The service the sermon was recorded at, a key of `services` in imported/church.json, e.g. "morning". */
  service: string;
  scripture: string;
  series: string;
  preacher: string;
  description: string[];
  audioUrl: string;
  /** Size of the audio file in bytes, required by the podcast feed's <enclosure>. */
  audioBytes: number;
  durationSeconds: number;
  /** `src` is the wide image; `podcastSrc` is a square JPEG (1400–3000px), used for podcast apps (which don't accept WebP) and for the square artwork on wide screens. */
  artwork?: { src: string; alt: string; podcastSrc: string };
}
export interface Event {
  id: string;
  /** The Church Center event that a repeating occurrence belongs to. */
  eventId?: string;
  title: string;
  start: string;
  end: string;
  startDate: string;
  endDate: string;
  /** Church Center's description of the schedule, e.g. "Every other Wednesday from 10:00am to 11:00am beginning 04/11/2026". */
  recurrence?: string;
  allDay: boolean;
  location: string;
  description: string;
  detailsUrl: string | null;
  registrationUrl: string | null;
  /** Church Center tags. "Featured" puts an event under Save the date on the home page. */
  tags?: string[];
  imageUrl?: string | null;
}

export const sermons = Object.entries(import.meta.glob<Sermon>('../../imported/sermons/*.json', { eager: true, import: 'default' }))
  .map(([file, sermon]) => {
    if (sermon.artwork && !sermon.artwork.podcastSrc) {
      throw new Error(`${file}: the sermon has artwork but no square version. Add artwork.podcastSrc (a square JPEG, 1400px or more).`);
    }
    return sermon;
  })
  .sort((a, b) => b.date.localeCompare(a.date));
// Every imported/<source>-events.json file (one per calendar source) is merged into one list.
const merged = mergeEventFiles(Object.entries(import.meta.glob<{ source: string; checkedAt: string; events: Event[] }>('../../imported/*-events.json', { eager: true, import: 'default' })));
export const events: Event[] = merged.events;
/** When each source's calendar was last read, keyed by source, e.g. { pco: "2026-12-05T03:00:12+11:00" }. */
export const eventsCheckedAt: Record<string, string> = merged.checkedAt;

const date = new Intl.DateTimeFormat('en-AU', { dateStyle: 'long', timeZone: snapshot.timezone });
export const displayDate = (value: string) => date.format(new Date(value.length === 10 ? value + 'T00:00:00Z' : value));

// The moment a sermon was preached: its date at its service's start time on that date.
export function sermonStart({ date, service }: Sermon) {
  const time = serviceTimeOn(service, date);
  // Read the wall-clock time as if it were UTC, then subtract Sydney's offset from UTC at that moment.
  const asUtc = new Date(`${date}T${time}:00Z`);
  const offset = (instant: Date) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', { timeZone: snapshot.timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
        .formatToParts(instant).map(part => [part.type, part.value]),
    );
    return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second) - instant.getTime();
  };
  return new Date(asUtc.getTime() - offset(new Date(asUtc.getTime() - offset(asUtc))));
}

export function safeHref(href: string) {
  try {
    const url = new URL(href);
    if (['https:', 'mailto:', 'tel:'].includes(url.protocol) && !url.username && !url.password) return href;
  } catch {
    return undefined;
  }
}
