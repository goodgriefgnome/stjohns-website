import assert from 'node:assert/strict';
import test from 'node:test';
import { isValidStructuralUsfmReference } from '@youversion/platform-core';
import {
  bibleGatewayUrl,
  entryLongDate,
  entryWeekday,
  getDayEntry,
  passageToUsfmList,
  planEndDate,
  planPhase,
  planStartDate,
  readingPlan,
  todayDayNumber,
} from '../src/lib/reading-plan.mjs';

test('schedule has sequential day numbers, consecutive YYYY-MM-DD dates, and non-empty A/B readings', () => {
  assert.ok(readingPlan.length >= 365);

  let previous = null;
  for (let i = 0; i < readingPlan.length; i++) {
    const entry = readingPlan[i];
    assert.equal(entry.day, i + 1);
    assert.match(entry.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(entry.dateLabel.length > 0);
    if (previous) {
      const gap = (new Date(`${entry.date}T00:00:00Z`) - new Date(`${previous}T00:00:00Z`)) / 86400000;
      assert.equal(gap, 1, `Dates must be consecutive at day ${entry.day}`);
    }
    previous = entry.date;
    assert.ok(Array.isArray(entry.A) && entry.A.length >= 1, `Invalid A on day ${entry.day}`);
    assert.ok(Array.isArray(entry.B) && entry.B.length >= 1, `Invalid B on day ${entry.day}`);
  }
});

test('today is found by real date in Australia/Sydney, with before and after the plan handled', () => {
  const sydneyNoonUtc = iso => new Date(`${iso}T02:00:00Z`);
  const dayBeforeStart = new Date(new Date(`${planStartDate}T00:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10);
  const dayAfterEnd = new Date(new Date(`${planEndDate}T00:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);

  assert.equal(planPhase(sydneyNoonUtc(dayBeforeStart)), 'before');
  assert.equal(todayDayNumber(sydneyNoonUtc(dayBeforeStart)), 1);

  assert.equal(planPhase(sydneyNoonUtc(planStartDate)), 'running');
  assert.equal(todayDayNumber(sydneyNoonUtc(planStartDate)), 1);

  assert.equal(planPhase(sydneyNoonUtc(planEndDate)), 'running');
  assert.equal(todayDayNumber(sydneyNoonUtc(planEndDate)), readingPlan.length);

  assert.equal(planPhase(sydneyNoonUtc(dayAfterEnd)), 'finished');
  assert.equal(todayDayNumber(sydneyNoonUtc(dayAfterEnd)), readingPlan.length);

  assert.equal(entryLongDate(1), `${entryWeekday(1)} ${getDayEntry(1).dateLabel}`);
});

test('passageToUsfmList converts single chapters, ranges, verse ranges, and cross-chapter ranges', () => {
  assert.deepEqual(passageToUsfmList('Genesis 1'), ['GEN.1']);
  assert.deepEqual(passageToUsfmList('Obadiah 1'), ['OBA.1']);
  assert.deepEqual(passageToUsfmList('Philemon 1'), ['PHM.1']);
  assert.deepEqual(passageToUsfmList('2 John 1'), ['2JN.1']);
  assert.deepEqual(passageToUsfmList('3 John 1'), ['3JN.1']);
  assert.deepEqual(passageToUsfmList('Jude 1'), ['JUD.1']);

  assert.deepEqual(passageToUsfmList('Genesis 1–2'), ['GEN.1', 'GEN.2']);
  assert.deepEqual(passageToUsfmList('Leviticus 25–27'), ['LEV.25', 'LEV.26', 'LEV.27']);

  assert.deepEqual(passageToUsfmList('John 1:1–18'), ['JHN.1.1-18']);
  assert.deepEqual(passageToUsfmList('Psalms 119:1–8'), ['PSA.119.1-8']);
  assert.deepEqual(passageToUsfmList('Mark 12:18–44'), ['MRK.12.18-44']);
  assert.deepEqual(passageToUsfmList('Mark 12:19–45'), ['MRK.12.19-44']);

  assert.deepEqual(passageToUsfmList('Proverbs 21:1–22:16'), ['PRO.21.1-31', 'PRO.22.1-16']);
  assert.deepEqual(passageToUsfmList('Proverbs 22:17–24:22'), ['PRO.22.17-29', 'PRO.23', 'PRO.24.1-22']);
  assert.deepEqual(passageToUsfmList('John 15:26–16:15'), ['JHN.15.26-27', 'JHN.16.1-15']);
  assert.deepEqual(passageToUsfmList('Mark 8:22–9:1'), ['MRK.8.22-38', 'MRK.9.1']);
  assert.deepEqual(passageToUsfmList('Mark 10:46–11:11'), ['MRK.10.46-52', 'MRK.11.1-11']);
  assert.deepEqual(passageToUsfmList('Matthew 27:62–28:15'), ['MAT.27.62-66', 'MAT.28.1-15']);
});

test('every passage in the schedule resolves to valid single-chapter USFM IDs', () => {
  const usfmPattern = /^[1-3A-Z]{3}\.\d+(?:\.\d+(?:-\d+)?)?$/;

  for (const entry of readingPlan) {
    for (const version of ['A', 'B']) {
      for (const ref of entry[version]) {
        const segments = passageToUsfmList(ref);
        assert.ok(segments.length >= 1, `Empty USFM list for "${ref}" on day ${entry.day}`);
        for (const seg of segments) {
          assert.match(seg, usfmPattern, `Invalid USFM segment "${seg}" from "${ref}" (day ${entry.day} ${version})`);
          assert.equal(
            isValidStructuralUsfmReference(seg),
            true,
            `YouVersion rejected USFM "${seg}" from "${ref}" (day ${entry.day} ${version})`,
          );
        }
      }
    }
  }
});

test('bibleGatewayUrl joins passages with "; ", turns en dashes into hyphens, and supports NIVUK, ESV, and CSB', () => {
  assert.equal(
    bibleGatewayUrl(['Genesis 1–2', 'Psalms 1', 'John 1:1–18']),
    'https://www.biblegateway.com/passage/?search=Genesis%201-2%3B%20Psalms%201%3B%20John%201%3A1-18&version=NIVUK',
  );
  assert.equal(
    bibleGatewayUrl('1 Kings 17–18'),
    'https://www.biblegateway.com/passage/?search=1%20Kings%2017-18&version=NIVUK',
  );
  assert.equal(
    bibleGatewayUrl(['Genesis 1–2', 'Psalms 1'], 'ESV'),
    'https://www.biblegateway.com/passage/?search=Genesis%201-2%3B%20Psalms%201&version=ESV',
  );
  assert.equal(
    bibleGatewayUrl(['Genesis 1–2', 'Psalms 1'], 'CSB'),
    'https://www.biblegateway.com/passage/?search=Genesis%201-2%3B%20Psalms%201&version=CSB',
  );
});
