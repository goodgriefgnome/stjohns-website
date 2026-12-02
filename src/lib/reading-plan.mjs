import planData from '../../imported/reading-plans/2027.json' with { type: 'json' };

export const BOOK_USFM = Object.freeze({
  'Genesis': 'GEN',
  'Exodus': 'EXO',
  'Leviticus': 'LEV',
  'Numbers': 'NUM',
  'Deuteronomy': 'DEU',
  'Joshua': 'JOS',
  'Judges': 'JDG',
  'Ruth': 'RUT',
  '1 Samuel': '1SA',
  '2 Samuel': '2SA',
  '1 Kings': '1KI',
  '2 Kings': '2KI',
  '1 Chronicles': '1CH',
  '2 Chronicles': '2CH',
  'Ezra': 'EZR',
  'Nehemiah': 'NEH',
  'Esther': 'EST',
  'Job': 'JOB',
  'Psalms': 'PSA',
  'Proverbs': 'PRO',
  'Ecclesiastes': 'ECC',
  'Song of Songs': 'SNG',
  'Isaiah': 'ISA',
  'Jeremiah': 'JER',
  'Lamentations': 'LAM',
  'Ezekiel': 'EZK',
  'Daniel': 'DAN',
  'Hosea': 'HOS',
  'Joel': 'JOL',
  'Amos': 'AMO',
  'Obadiah': 'OBA',
  'Jonah': 'JON',
  'Micah': 'MIC',
  'Nahum': 'NAM',
  'Habakkuk': 'HAB',
  'Zephaniah': 'ZEP',
  'Haggai': 'HAG',
  'Zechariah': 'ZEC',
  'Malachi': 'MAL',
  'Matthew': 'MAT',
  'Mark': 'MRK',
  'Luke': 'LUK',
  'John': 'JHN',
  'Acts': 'ACT',
  'Romans': 'ROM',
  '1 Corinthians': '1CO',
  '2 Corinthians': '2CO',
  'Galatians': 'GAL',
  'Ephesians': 'EPH',
  'Philippians': 'PHP',
  'Colossians': 'COL',
  '1 Thessalonians': '1TH',
  '2 Thessalonians': '2TH',
  '1 Timothy': '1TI',
  '2 Timothy': '2TI',
  'Titus': 'TIT',
  'Philemon': 'PHM',
  'Hebrews': 'HEB',
  'James': 'JAS',
  '1 Peter': '1PE',
  '2 Peter': '2PE',
  '1 John': '1JN',
  '2 John': '2JN',
  '3 John': '3JN',
  'Jude': 'JUD',
  'Revelation': 'REV',
});

// Exact verse counts per chapter (1-indexed via chapter - 1) for books with cross-chapter ranges
// and full chapter counts for validation across all 66 books.
const CHAPTER_COUNTS = Object.freeze({
  GEN: 50, EXO: 40, LEV: 27, NUM: 36, DEU: 34, JOS: 24, JDG: 21, RUT: 4,
  '1SA': 31, '2SA': 24, '1KI': 22, '2KI': 25, '1CH': 29, '2CH': 36, EZR: 10, NEH: 13,
  EST: 10, JOB: 42, PSA: 150, PRO: 31, ECC: 12, SNG: 8, ISA: 66, JER: 52,
  LAM: 5, EZK: 48, DAN: 12, HOS: 14, JOL: 3, AMO: 9, OBA: 1, JON: 4,
  MIC: 7, NAM: 3, HAB: 3, ZEP: 3, HAG: 2, ZEC: 14, MAL: 4,
  MAT: 28, MRK: 16, LUK: 24, JHN: 21, ACT: 28, ROM: 16, '1CO': 16, '2CO': 13,
  GAL: 6, EPH: 6, PHP: 4, COL: 4, '1TH': 5, '2TH': 3, '1TI': 6, '2TI': 4,
  TIT: 3, PHM: 1, HEB: 13, JAS: 5, '1PE': 5, '2PE': 3, '1JN': 5, '2JN': 1,
  '3JN': 1, JUD: 1, REV: 22,
});

const CHAPTER_VERSES = Object.freeze({
  PRO: [33, 22, 35, 27, 23, 35, 27, 36, 18, 32, 31, 28, 25, 35, 33, 33, 28, 24, 29, 30, 31, 29, 35, 34, 28, 28, 27, 28, 27, 33, 31],
  MAT: [25, 23, 17, 25, 48, 34, 29, 34, 38, 42, 30, 50, 58, 36, 39, 28, 27, 35, 30, 34, 46, 46, 39, 51, 46, 75, 66, 20],
  MRK: [45, 28, 35, 41, 43, 56, 37, 38, 50, 52, 33, 44, 37, 72, 47, 20],
  LUK: [80, 52, 38, 44, 39, 49, 50, 56, 62, 42, 54, 59, 35, 35, 32, 31, 37, 43, 48, 47, 38, 71, 56, 53],
  JHN: [51, 25, 36, 54, 47, 71, 53, 59, 41, 42, 57, 50, 38, 31, 27, 33, 26, 40, 42, 31, 25],
});

const dateLabelFmt = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const weekdayFmt = new Intl.DateTimeFormat('en-AU', { weekday: 'long', timeZone: 'UTC' });
const sydneyIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' });

/** One entry per day: { day, date (YYYY-MM-DD), dateLabel ("29 November"), A, B }. */
export const readingPlan = planData.map(entry => ({
  ...entry,
  dateLabel: dateLabelFmt.format(new Date(`${entry.date}T00:00:00Z`)),
}));

export const planStartDate = readingPlan[0].date;
export const planEndDate = readingPlan.at(-1).date;
const dateToDay = new Map(readingPlan.map(entry => [entry.date, entry.day]));
const dayToEntry = new Map(readingPlan.map(entry => [entry.day, entry]));

/** Current YYYY-MM-DD in Australia/Sydney. */
export function sydneyDateIso(now = new Date()) {
  return sydneyIso.format(now);
}

/** Whether the plan has not started yet, is running, or has finished, on `now`'s date in Sydney. */
export function planPhase(now = new Date()) {
  const iso = sydneyDateIso(now);
  if (iso < planStartDate) return 'before';
  if (iso > planEndDate) return 'finished';
  return 'running';
}

/** Today's plan day by real date: Day 1 before the plan starts, the last day after it finishes. */
export function todayDayNumber(now = new Date()) {
  const phase = planPhase(now);
  if (phase === 'before') return 1;
  if (phase === 'finished') return readingPlan.length;
  return dateToDay.get(sydneyDateIso(now));
}

/** Returns schedule entry for a day (clamped to the plan's first and last day). */
export function getDayEntry(day) {
  const clamped = Math.max(1, Math.min(readingPlan.length, Math.trunc(Number(day) || 1)));
  return dayToEntry.get(clamped) ?? readingPlan[0];
}

/** Weekday name (e.g. "Tuesday") of a plan day. */
export function entryWeekday(day) {
  return weekdayFmt.format(new Date(`${getDayEntry(day).date}T00:00:00Z`));
}

/** "Sunday 29 November" for a plan day. */
export function entryLongDate(day) {
  const entry = getDayEntry(day);
  return `${entryWeekday(day)} ${entry.dateLabel}`;
}

/** Bible Gateway address for one or more passages (defaults to NIVUK; also supports ESV, CSB, etc.). */
export function bibleGatewayUrl(refs, version = 'NIVUK') {
  const list = (Array.isArray(refs) ? refs : [refs]).map(r => r.replace(/–/g, '-')).join('; ');
  return `https://www.biblegateway.com/passage/?search=${encodeURIComponent(list)}&version=${encodeURIComponent(version)}`;
}

const BOOK_NAMES_BY_LENGTH = Object.keys(BOOK_USFM).sort((a, b) => b.length - a.length);

/**
 * Converts a human-readable passage reference into an array of single-chapter USFM IDs
 * accepted by YouVersion (which forbids cross-chapter USFM ranges).
 */
export function passageToUsfmList(ref) {
  if (typeof ref !== 'string') throw new Error(`Invalid passage reference: ${String(ref)}`);
  const trimmed = ref.trim();
  const book = BOOK_NAMES_BY_LENGTH.find(name => trimmed.startsWith(`${name} `));
  if (!book) throw new Error(`Unknown Bible book in reference "${ref}"`);

  const usfm = BOOK_USFM[book];
  const maxChapter = CHAPTER_COUNTS[usfm];
  const spec = trimmed.slice(book.length).trim().replace(/–/g, '-').replace(/\./g, ':');

  // 1. Single chapter: "1"
  let m = spec.match(/^(\d+)$/);
  if (m) {
    const ch = Number(m[1]);
    if (ch < 1 || ch > maxChapter) throw new Error(`Chapter out of range in "${ref}"`);
    return [`${usfm}.${ch}`];
  }

  // 2. Multi-chapter range: "1-2"
  m = spec.match(/^(\d+)-(\d+)$/);
  if (m) {
    const startCh = Number(m[1]);
    const endCh = Number(m[2]);
    if (startCh < 1 || endCh < startCh || endCh > maxChapter) {
      throw new Error(`Chapter range out of bounds in "${ref}"`);
    }
    return Array.from({ length: endCh - startCh + 1 }, (_, i) => `${usfm}.${startCh + i}`);
  }

  // 3. Single verse: "1:1"
  m = spec.match(/^(\d+):(\d+)$/);
  if (m) {
    const ch = Number(m[1]);
    const v = Number(m[2]);
    if (ch < 1 || ch > maxChapter || v < 1) throw new Error(`Verse out of bounds in "${ref}"`);
    return [`${usfm}.${ch}.${v}`];
  }

  // 4. Same-chapter verse range: "1:1-18"
  m = spec.match(/^(\d+):(\d+)-(\d+)$/);
  if (m) {
    const ch = Number(m[1]);
    const startV = Number(m[2]);
    const rawEndV = Number(m[3]);
    if (ch < 1 || ch > maxChapter || startV < 1 || rawEndV < startV) {
      throw new Error(`Same-chapter verse range out of bounds in "${ref}"`);
    }
    const maxV = CHAPTER_VERSES[usfm]?.[ch - 1];
    if (maxV && startV > maxV) throw new Error(`Start verse exceeds chapter length in "${ref}"`);
    const endV = maxV ? Math.min(rawEndV, maxV) : rawEndV;
    return [startV === endV ? `${usfm}.${ch}.${startV}` : `${usfm}.${ch}.${startV}-${endV}`];
  }

  // 5. Cross-chapter verse range: "21:1-22:16"
  m = spec.match(/^(\d+):(\d+)-(\d+):(\d+)$/);
  if (m) {
    const startCh = Number(m[1]);
    const startV = Number(m[2]);
    const endCh = Number(m[3]);
    const rawEndV = Number(m[4]);
    if (startCh < 1 || endCh <= startCh || endCh > maxChapter || startV < 1 || rawEndV < 1) {
      throw new Error(`Cross-chapter verse range out of bounds in "${ref}"`);
    }
    const verseCounts = CHAPTER_VERSES[usfm];
    if (!verseCounts) {
      throw new Error(`Missing chapter verse counts for ${usfm} in "${ref}"`);
    }
    const startMaxV = verseCounts[startCh - 1];
    const endMaxV = verseCounts[endCh - 1];
    if (!startMaxV || startV > startMaxV || !endMaxV) {
      throw new Error(`Verse exceeds chapter length in "${ref}"`);
    }
    const endV = Math.min(rawEndV, endMaxV);
    const parts = [];
    parts.push(startV === startMaxV ? `${usfm}.${startCh}.${startV}` : `${usfm}.${startCh}.${startV}-${startMaxV}`);
    for (let ch = startCh + 1; ch < endCh; ch++) {
      parts.push(`${usfm}.${ch}`);
    }
    parts.push(endV === 1 ? `${usfm}.${endCh}.1` : `${usfm}.${endCh}.1-${endV}`);
    return parts;
  }

  throw new Error(`Unrecognized passage format in "${ref}"`);
}

/** The three lines of a date tile for a plan day: weekday, day of the month, month ("Thu", "3", "Dec"). */
export function entryTile(day) {
  const date = new Date(`${getDayEntry(day).date}T00:00:00Z`);
  const part = options => new Intl.DateTimeFormat('en-AU', { ...options, timeZone: 'UTC' }).format(date);
  return { top: part({ weekday: 'short' }), big: part({ day: 'numeric' }), bottom: part({ month: 'short' }) };
}
