// Reads public events from Planning Center and saves them as imported/pco-events.json (run: npm run import:pco-events).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchInstances } from './pco.mjs';
import { normalize } from './normalize.mjs';
import { windowBounds, TIMEZONE } from './dates.mjs';
import { buildFile, commitMessage, serialize, validateEvents, SOURCE } from './build.mjs';
import { CalendarError, diagnosticCode } from './errors.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_OUT = resolve(root, `imported/${SOURCE}-events.json`);

function readPrevious(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new CalendarError('EVENT_DATA_INVALID', 'the previous file is unreadable');
  }
}

// Does everything except exit; throws on any problem, having written nothing.
export async function run({ env = process.env, fetcher, now = new Date(), out = DEFAULT_OUT, messageFile = null, allowEmpty = false, sleep } = {}) {
  if (!env.PCO_APPLICATION_ID || !env.PCO_SECRET) {
    throw new CalendarError('PCO_CREDENTIALS_MISSING', 'set the repo secrets PCO_APPLICATION_ID and PCO_SECRET; see docs/planning-center-setup.md');
  }
  const window = windowBounds(now);
  const raw = await fetchInstances(env, window.from, window.to, { ...(fetcher && { fetcher }), ...(sleep && { sleep }) });
  const { events, skipped } = normalize(raw, { from: window.from, to: window.to, timezone: TIMEZONE });
  validateEvents(events);
  const previous = readPrevious(out);
  if (events.length === 0 && (previous?.events?.length ?? 0) > 0 && !allowEmpty) {
    throw new CalendarError('CALENDAR_EMPTY', 'Planning Center returned no events but the saved file has some. A token that lost its permissions looks like this. Nothing was written; run with allow_empty to save an empty calendar');
  }
  const file = buildFile({ checkedAt: now, window, events });
  const message = commitMessage(previous, file);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, serialize(file));
  if (messageFile) writeFileSync(messageFile, message); else console.log(message);
  console.log(`Saved ${events.length} events (${skipped} not public).`);
  return { file, message, skipped };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const option = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
  try {
    await run({ messageFile: option('--message-file'), allowEmpty: args.includes('--allow-empty') });
  } catch (error) {
    // Only safe codes and our own messages are printed: never response bodies, tokens or records.
    const own = error instanceof CalendarError;
    console.error(`Import failed: ${own ? error.message : diagnosticCode(error)}`);
    process.exit(1);
  }
}
