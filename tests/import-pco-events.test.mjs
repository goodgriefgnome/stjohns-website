import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dateKey, localIso, safeUrl, windowBounds } from '../scripts/import-pco-events/dates.mjs';
import { normalize, plainText } from '../scripts/import-pco-events/normalize.mjs';
import { fetchInstances, instanceUrl, UpstreamError } from '../scripts/import-pco-events/pco.mjs';
import { buildFile, commitMessage, serialize, validateEvents } from '../scripts/import-pco-events/build.mjs';
import { run } from '../scripts/import-pco-events/index.mjs';
import { mergeEventFiles } from '../src/lib/merge-events.mjs';

const now = new Date('2026-11-21T00:00:00Z');
const bounds = { from: now.toISOString(), to: '2027-11-21T00:00:00Z', timezone: 'Australia/Sydney' };

function fixture() {
  const event = { type: 'Event', id: 'event-1', attributes: { visible_in_church_center: true, link_only: false, approval_status: 'A', summary: 'Public summary', registration_url: 'https://example.org/register', internal_note: 'Secret' } };
  const time = { type: 'EventTime', id: 'time-1', attributes: { starts_at: '2026-11-22T23:00:00Z', ends_at: '2026-11-23T00:00:00Z', visible_on_widget_and_ical: true } };
  const tag = { type: 'Tag', id: '7', attributes: { name: 'Featured' } };
  const instance = { type: 'EventInstance', id: 'instance-1', attributes: {
    kind: 'standard', canceled: false, all_day_event: false, name: 'Sunday gathering', location: 'Church',
    description: '<p>Hello &amp; welcome</p><p>Details</p>',
    starts_at: '2026-11-22T20:00:00Z', ends_at: '2026-11-23T03:00:00Z',
    church_center_url: 'https://example.org/event', image_url: 'javascript:alert(1)',
    internal_note: 'Do not publish',
  }, relationships: { event: { data: { type: event.type, id: event.id } }, event_times: { data: [{ type: time.type, id: time.id }] }, tags: { data: [{ type: 'Tag', id: '7' }] } } };
  return { instances: [instance], included: new Map([[`${event.type}:${event.id}`, event], [`${time.type}:${time.id}`, time], ['Tag:7', tag]]), event, time, instance };
}

test('publishes public times, excluding private fields and unsafe URLs; ids and tags follow the new format', () => {
  const result = normalize(fixture(), bounds);
  assert.equal(result.events.length, 1);
  const event = result.events[0];
  assert.equal(event.id, 'pco:instance-1');
  assert.equal(event.eventId, 'pco:event-1');
  assert.deepEqual(event.tags, ['Featured']);
  assert.equal(event.start, '2026-11-22T23:00:00.000Z');
  assert.equal(event.startDate, '2026-11-23');
  assert.equal(event.description, 'Hello & welcome\nDetails');
  assert.equal(event.imageUrl, null);
  assert.equal(event.internal_note, undefined);
});

for (const [attribute, value] of [['visible_in_church_center', false], ['link_only', true], ['link_only', undefined], ['approval_status', 'P'], ['approval_status', 'R']]) {
  test(`excludes event with ${attribute}=${value}`, () => {
    const f = fixture(); f.event.attributes[attribute] = value;
    assert.equal(normalize(f, bounds).events.length, 0);
  });
}
for (const [attribute, value] of [['canceled', true], ['canceled', undefined], ['kind', 'blockout']]) {
  test(`excludes occurrence with ${attribute}=${value}`, () => {
    const f = fixture(); f.instance.attributes[attribute] = value;
    assert.equal(normalize(f, bounds).events.length, 0);
  });
}

test('restricted or missing event and time resources fail closed', () => {
  const f = fixture(); f.included.delete('Event:event-1');
  assert.equal(normalize(f, bounds).events.length, 0);
  const g = fixture(); g.included.delete('EventTime:time-1');
  assert.equal(normalize(g, bounds).events.length, 0);
});

test('no raw booking-time fallback when no public times exist', () => {
  const f = fixture(); f.time.attributes.visible_on_widget_and_ical = false;
  assert.equal(normalize(f, bounds).events.length, 0);
  f.instance.attributes.published_starts_at = '10:00am';
  f.instance.attributes.published_ends_at = '11:00am';
  assert.equal(normalize(f, bounds).events.length, 0);
  f.instance.attributes.published_starts_at = '2026-11-23T10:00:00+11:00';
  f.instance.attributes.published_ends_at = '2026-11-23T11:00:00+11:00';
  assert.equal(normalize(f, bounds).events.length, 1);
});

test('all-day exclusive end dates stay on the right local day', () => {
  const f = fixture(); f.instance.attributes.all_day_event = true;
  f.time.attributes.starts_at = '2026-11-22T13:00:00Z';
  f.time.attributes.ends_at = '2026-11-24T13:00:00Z';
  const event = normalize(f, bounds).events[0];
  assert.equal(event.startDate, '2026-11-23');
  assert.equal(event.endDate, '2026-11-24');
});

test('keeps ongoing events, drops events outside the window, deduplicates ids', () => {
  const f = fixture(); f.instances.push(f.instance);
  assert.equal(normalize(f, bounds).events.length, 1);
  assert.equal(normalize(f, { ...bounds, from: '2026-11-22T23:30:00Z' }).events.length, 1);
  assert.equal(normalize(f, { ...bounds, from: '2026-11-24T00:00:00Z' }).events.length, 0);
});

test('HTML becomes plain text; unsafe URLs are dropped', () => {
  assert.equal(plainText('<script>alert(1)</script><b>Text</b> &lt;b&gt;'), 'Text <b>');
  assert.equal(plainText('a'.repeat(500), 10).length, 10);
  for (const url of ['javascript:alert(1)', 'data:image/svg+xml,hi', 'http://example.org', 'https://user:pass@example.org']) assert.equal(safeUrl(url), null);
  assert.equal(safeUrl('https://example.org'), 'https://example.org/');
  assert.equal(dateKey('2026-10-03T14:30:00Z', 'Australia/Sydney'), '2026-10-04');
});

const secrets = { PCO_APPLICATION_ID: 'test-id', PCO_SECRET: 'test-secret' };
const page = (data, next = null, included = []) => Response.json({ data, included, links: { next } });
const quiet = async () => {};

test('fetches every page, joins included data, sends auth, version and a user agent without a hard-coded owner', async () => {
  const f = fixture(); const calls = [];
  const result = await fetchInstances({ ...secrets, GITHUB_REPOSITORY: 'someone/their-site' }, bounds.from, bounds.to, { fetcher: async (url, options) => {
    calls.push([url, options]);
    return calls.length === 1 ? page(f.instances, 'https://api.planningcenteronline.com/calendar/v2/event_instances?offset=100', [f.event]) : page([], null, [f.time]);
  } });
  assert.equal(result.pages, 2); assert.equal(result.included.size, 2);
  assert.equal(calls[0][1].headers.Authorization, `Basic ${btoa('test-id:test-secret')}`);
  assert.equal(calls[0][1].headers['X-PCO-API-Version'], '2026-06-22');
  assert.equal(calls[0][1].headers['User-Agent'], 'stjohns-website events importer (https://github.com/someone/their-site)');
  assert.equal(calls[0][1].redirect, 'manual');
  assert.match(instanceUrl(bounds.from, bounds.to), /fields%5BEventInstance%5D/);
});

test('never follows pagination to another origin', async () => {
  let calls = 0;
  await assert.rejects(fetchInstances(secrets, bounds.from, bounds.to, { fetcher: async () => {
    calls++; return page([], 'https://attacker.example/calendar/v2/events');
  } }), /Unexpected Planning Center/);
  assert.equal(calls, 1);
});

test('detects pagination loops', async () => {
  const start = instanceUrl(bounds.from, bounds.to);
  await assert.rejects(fetchInstances(secrets, bounds.from, bounds.to, { fetcher: async () => page([], start) }), /Pagination is incomplete/);
});

test('honours Retry-After and gives up after a bounded number of tries', async () => {
  let calls = 0; const waits = [];
  await fetchInstances(secrets, bounds.from, bounds.to, {
    fetcher: async () => ++calls === 1 ? new Response('', { status: 429, headers: { 'Retry-After': '3' } }) : page([]),
    sleep: async (ms) => waits.push(ms),
  });
  assert.deepEqual(waits, [3000]);
  calls = 0;
  await assert.rejects(fetchInstances(secrets, bounds.from, bounds.to, { fetcher: async () => { calls++; return new Response('', { status: 503 }); }, sleep: quiet }), UpstreamError);
  assert.equal(calls, 4);
});

test('authentication failure is not retried; redirects are not followed', async () => {
  let calls = 0;
  await assert.rejects(fetchInstances(secrets, bounds.from, bounds.to, { fetcher: async () => { calls++; return new Response('', { status: 401 }); } }), /PCO_HTTP_401/);
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(fetchInstances(secrets, bounds.from, bounds.to, { fetcher: async () => { calls++; return new Response('', { status: 302, headers: { Location: 'https://attacker.example/' } }); } }), UpstreamError);
  assert.equal(calls, 1);
});

test('the window runs to the end of the month 12 months ahead, in Sydney time', () => {
  assert.equal(windowBounds(new Date('2026-12-05T03:00:00Z')).toDate, '2027-12-31');
  assert.equal(windowBounds(new Date('2026-01-31T03:00:00Z')).toDate, '2027-01-31');
  // Across daylight saving: end of a winter month starts at +10:00, end of a summer month at +11:00.
  assert.equal(windowBounds(new Date('2026-04-02T00:00:00Z')).to, '2027-04-30T14:00:00.000Z');
  assert.equal(windowBounds(new Date('2026-09-02T00:00:00Z')).to, '2027-09-30T14:00:00.000Z');
  assert.equal(windowBounds(new Date('2026-10-02T00:00:00Z')).to, '2027-10-31T13:00:00.000Z');
  // 15:30 UTC on 2026-12-31 is already 2027-01-01 in Sydney.
  assert.equal(windowBounds(new Date('2026-12-31T15:30:00Z')).toDate, '2028-01-31');
  assert.equal(localIso(new Date('2026-12-04T16:00:12Z')), '2026-12-05T03:00:12+11:00');
  assert.equal(localIso(new Date('2026-06-04T16:00:12Z')), '2026-06-05T02:00:12+10:00');
});

const ev = (n, over = {}) => ({
  id: `pco:${n}`, eventId: `pco:e${n}`, title: `Event ${n}`, start: `2026-12-0${n}T00:00:00.000Z`, end: `2026-12-0${n}T01:00:00.000Z`,
  startDate: `2026-12-0${n}`, endDate: `2026-12-0${n}`, allDay: false, location: '', description: '', recurrence: '',
  detailsUrl: null, registrationUrl: null, imageUrl: null, tags: [], ...over,
});
const win = windowBounds(new Date('2026-12-05T03:00:00Z'));
const file = (events, at = '2026-12-05T03:00:00Z') => buildFile({ checkedAt: new Date(at), window: windowBounds(new Date(at)), events });

test('output has fixed key order, sorted events, 2-space indent, trailing newline and stable bytes', () => {
  const a = serialize(file([ev(3), ev(1)]));
  assert.ok(a.endsWith('}\n'));
  const parsed = JSON.parse(a);
  assert.deepEqual(Object.keys(parsed), ['checkedAt', 'source', 'timezone', 'window', 'events']);
  assert.equal(parsed.source, 'pco');
  assert.deepEqual(parsed.events.map((e) => e.id), ['pco:1', 'pco:3']);
  assert.match(a, /\n {2}"checkedAt"/);
  const b = serialize(file([ev(1), ev(3)], '2026-12-06T03:00:00Z'));
  const strip = (s) => s.replace(/"checkedAt": "[^"]*"/, '').replace(/"from": "[^"]*"/, '').replace(/"to": "[^"]*"/, '');
  assert.equal(strip(a), strip(b));
  assert.equal(serialize(file([ev(1)])), serialize(file([ev(1)])));
});

test('validation names the event and field, never the value', () => {
  assert.throws(() => validateEvents([ev(1, { startDate: 'Dec 5' })]), (e) => /pco:1, field startDate/.test(e.message) && !/Dec 5/.test(e.message));
  assert.throws(() => validateEvents([ev(1, { tags: [{ id: 1 }] })]), /field tags/);
  assert.throws(() => validateEvents([ev(1, { start: 'soon' })]), /field start/);
  assert.throws(() => validateEvents([ev(1, { id: '1' })]), /field id/);
  assert.throws(() => validateEvents([ev(1), ev(1)]), /duplicate/);
  validateEvents([ev(1)]);
});

test('commit message lists added, changed (with parts), cancelled and past, sorted', () => {
  const old = file([ev(1, { end: '2026-12-01T01:00:00.000Z' }), ev(2), ev(7), ev(8)], '2026-12-04T03:00:00Z');
  const next = file([ev(2, { location: 'Hall', start: '2026-12-02T05:00:00.000Z', tags: ['Featured'] }), ev(9, { title: 'B' }), ev(6, { title: 'A', startDate: '2026-12-09' }), ev(8)]);
  const msg = commitMessage(old, next);
  assert.equal(msg, [
    'PCO events import, 2026-12-05 14:00 +11:00', '',
    'Added (2)', '- 2026-12-09: A', '- 2026-12-09: B', '',
    'Changed (1)', '- 2026-12-02: Event 2 (time, place, tags)', '',
    'Cancelled (1)', '- 2026-12-07: Event 7', '',
    'Past: 1 event finished', '',
  ].join('\n'));
});

test('quiet nights say "No changes"; past-only nights show just the Past line', () => {
  const same = commitMessage(file([ev(1)], '2026-12-04T03:00:00Z'), file([ev(1)]));
  assert.equal(same, 'PCO events import, 2026-12-05 14:00 +11:00\n\nNo changes\n');
  const old = file([ev(1, { end: '2026-12-01T01:00:00.000Z' }), ev(2), ev(3)], '2026-12-04T03:00:00Z');
  assert.equal(commitMessage(old, file([ev(2), ev(3)])), 'PCO events import, 2026-12-05 14:00 +11:00\n\nPast: 1 event finished\n');
  assert.match(commitMessage(null, file([])), /No changes/);
});

// --- end-to-end with a fake Planning Center ---
function fakeFetcher(f, calls = []) {
  return async (url, options) => { calls.push([String(url), options]); return page(f.instances, null, [...f.included.values()]); };
}
const tmp = () => mkdtempSync(join(tmpdir(), 'pco-'));

test('run writes the file and the message; a second run on the same data changes only checkedAt', async () => {
  const dir = tmp(), out = join(dir, 'pco-events.json'), messageFile = join(dir, 'm.txt');
  const f = fixture();
  const at = new Date('2026-11-21T01:00:00Z');
  await run({ env: secrets, fetcher: fakeFetcher(f), now: at, out, messageFile });
  const first = readFileSync(out, 'utf8');
  assert.match(readFileSync(messageFile, 'utf8'), /^PCO events import, 2026-11-21 12:00 \+11:00\n\nAdded \(1\)\n- 2026-11-23: Sunday gathering/);
  await run({ env: secrets, fetcher: fakeFetcher(f), now: new Date('2026-11-21T02:00:00Z'), out, messageFile });
  const second = readFileSync(out, 'utf8');
  assert.equal(second.replace(/"checkedAt": "[^"]*"/, ''), first.replace(/"checkedAt": "[^"]*"/, ''));
  assert.match(readFileSync(messageFile, 'utf8'), /No changes/);
});

test('zero events with a non-empty previous file fails and writes nothing, unless allowed', async () => {
  const dir = tmp(), out = join(dir, 'pco-events.json');
  writeFileSync(out, serialize(file([ev(1)])));
  const before = readFileSync(out, 'utf8');
  const empty = { instances: [], included: new Map() };
  await assert.rejects(run({ env: secrets, fetcher: fakeFetcher(empty), now, out, messageFile: join(dir, 'm.txt') }), /no events/);
  assert.equal(readFileSync(out, 'utf8'), before);
  assert.ok(!existsSync(join(dir, 'm.txt')));
  await run({ env: secrets, fetcher: fakeFetcher(empty), now, out, messageFile: join(dir, 'm.txt'), allowEmpty: true });
  assert.deepEqual(JSON.parse(readFileSync(out, 'utf8')).events, []);
});

test('an empty calendar is fine when there was no previous file', async () => {
  const dir = tmp(), out = join(dir, 'pco-events.json');
  await run({ env: secrets, fetcher: fakeFetcher({ instances: [], included: new Map() }), now, out, messageFile: join(dir, 'm.txt') });
  assert.ok(existsSync(out));
});

test('missing credentials fail with a clear message and write nothing', async () => {
  const dir = tmp(), out = join(dir, 'pco-events.json');
  await assert.rejects(run({ env: {}, now, out }), /docs\/planning-center-setup\.md/);
  assert.ok(!existsSync(out));
});

test('Planning Center errors fail without touching the previous file', async () => {
  const dir = tmp(), out = join(dir, 'pco-events.json');
  writeFileSync(out, serialize(file([ev(1)])));
  const before = readFileSync(out, 'utf8');
  await assert.rejects(run({ env: secrets, fetcher: async () => new Response('', { status: 401 }), now, out }), /PCO_HTTP_401/);
  assert.equal(readFileSync(out, 'utf8'), before);
});

test('secrets never appear in logs or error messages', async () => {
  const lines = [];
  const orig = [console.log, console.error];
  console.log = console.error = (...args) => lines.push(JSON.stringify(args));
  const env = { PCO_APPLICATION_ID: 'APPID-123456', PCO_SECRET: 'SECRET-abcdef' };
  let message = '';
  try {
    await run({ env, fetcher: async () => new Response('SECRET-abcdef', { status: 500 }), sleep: quiet, now, out: join(tmp(), 'x.json') });
  } catch (error) { message = error.message; } finally { [console.log, console.error] = orig; }
  const everything = lines.join('\n') + message;
  assert.ok(lines.length > 0);
  for (const secret of ['APPID-123456', 'SECRET-abcdef', btoa('APPID-123456:SECRET-abcdef')]) assert.ok(!everything.includes(secret), secret);
});

// --- site: merging sources ---
const source = (name, events) => [`../../imported/${name}-events.json`, { source: name, checkedAt: '2026-12-05T03:00:00+11:00', events }];

test('two source files merge into one list sorted by start then id', () => {
  const { events, checkedAt } = mergeEventFiles([
    source('pco', [ev(3), ev(1)]),
    source('other', [ev(2, { id: 'other:2' }), ev(1, { id: 'other:1' })]),
  ]);
  assert.deepEqual(events.map((e) => e.id), ['other:1', 'pco:1', 'other:2', 'pco:3']);
  assert.deepEqual(Object.keys(checkedAt).sort(), ['other', 'pco']);
});

test('a duplicate id across files, or a source that does not match the file name, fails', () => {
  assert.throws(() => mergeEventFiles([source('pco', [ev(1)]), source('other', [ev(1)])]), /unique/);
  assert.throws(() => mergeEventFiles([['../../imported/pco-events.json', { source: 'x', checkedAt: '', events: [] }]]), /must match|Make them match/);
});

test('the committed imported/pco-events.json is valid', () => {
  const data = JSON.parse(readFileSync(new URL('../imported/pco-events.json', import.meta.url), 'utf8'));
  assert.equal(data.source, 'pco');
  validateEvents(data.events);
});
