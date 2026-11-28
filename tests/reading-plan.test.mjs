import assert from 'node:assert/strict';
import test from 'node:test';
import { isValidStructuralUsfmReference } from '@youversion/platform-core';
import {
  buildCycleMonths,
  cycleStartYear,
  entryIsoDate,
  entryWeekday,
  getDayEntry,
  passageToUsfmList,
  readingPlan,
  todayDayNumber,
} from '../src/lib/reading-plan.mjs';

test('schedule contains 365 sequential days from 29 November to 28 November', () => {
  assert.equal(readingPlan.length, 365);
  assert.equal(readingPlan[0].day, 1);
  assert.equal(readingPlan[0].mmdd, '11-29');
  assert.equal(readingPlan[0].dateLabel, '29 November');
  assert.equal(readingPlan[364].day, 365);
  assert.equal(readingPlan[364].mmdd, '11-28');
  assert.equal(readingPlan[364].dateLabel, '28 November');

  const seenMmdd = new Set();
  for (let i = 0; i < readingPlan.length; i++) {
    const entry = readingPlan[i];
    assert.equal(entry.day, i + 1);
    assert.match(entry.mmdd, /^\d{2}-\d{2}$/);
    assert.notEqual(entry.mmdd, '02-29');
    assert.equal(seenMmdd.has(entry.mmdd), false, `Duplicate mmdd ${entry.mmdd}`);
    seenMmdd.add(entry.mmdd);
    assert.ok(Array.isArray(entry.A) && entry.A.length >= 2 && entry.A.length <= 4, `Invalid A on day ${entry.day}`);
    assert.ok(Array.isArray(entry.B) && entry.B.length >= 2 && entry.B.length <= 3, `Invalid B on day ${entry.day}`);
  }
});

test('spot-checks across every month and special PDF cases for Version A and Version B', () => {
  const byMmdd = Object.fromEntries(readingPlan.map(d => [d.mmdd, d]));

  // Start of plan (Nov & Dec)
  assert.deepEqual(byMmdd['11-29'].A, ['Genesis 1–2', 'Psalms 1', 'John 1', 'Romans 1']);
  assert.deepEqual(byMmdd['11-29'].B, ['Genesis 1', 'Psalms 1', 'John 1:1–18']);
  assert.deepEqual(byMmdd['12-01'].A, ['Genesis 5–6', 'Psalms 3', 'John 3', 'Romans 3']);
  assert.deepEqual(byMmdd['12-01'].B, ['Genesis 3', 'Psalms 3', 'John 1:35–51']);
  assert.deepEqual(byMmdd['12-15'].A, ['Genesis 33–34', 'Psalms 18', 'John 17']);

  // January
  assert.deepEqual(byMmdd['01-06'].B, ['Genesis 39', 'Psalms 40', 'John 15:26–16:15']);
  assert.deepEqual(byMmdd['01-25'].A, ['Leviticus 25–27', 'Psalms 60', 'Luke 21', 'Ephesians 4']);
  assert.deepEqual(byMmdd['01-29'].A, ['Numbers 7–8', 'Psalms 64', 'Acts 1']);

  // February
  assert.deepEqual(byMmdd['02-27'].A, ['Deuteronomy 29–30', 'Psalms 93', 'Philippians 1']);
  assert.deepEqual(byMmdd['02-28'].A, ['Deuteronomy 31–32', 'Psalms 94', 'John 1', 'Philippians 2']);
  assert.deepEqual(byMmdd['02-28'].B, ['Leviticus 2', 'Psalms 94', '2 Corinthians 9']);

  // March (including Th ligatures & Mark cross-chapter splits & Psalm 119 start)
  assert.deepEqual(byMmdd['03-07'].A, ['Joshua 11–12', 'Psalms 101', 'John 8', 'Philemon 1']);
  assert.deepEqual(byMmdd['03-09'].A, ['Joshua 15–16', 'Psalms 103', 'John 10', '1 Thessalonians 1']);
  assert.deepEqual(byMmdd['03-14'].A, ['Judges 1–2', 'Psalms 108', 'John 15', '2 Thessalonians 1']);
  assert.deepEqual(byMmdd['03-21'].B, ['Leviticus 23', 'Psalms 115', 'Mark 8:22–9:1']);
  assert.deepEqual(byMmdd['03-25'].A, ['Ruth 3–4', 'Psalms 119:1–8', 'Mark 5', '2 Timothy 2']);
  assert.deepEqual(byMmdd['03-28'].B, ['Numbers 3', 'Psalms 119:25–32', 'Mark 10:46–11:11']);

  // April (including Gospel rest day Apr 30)
  assert.deepEqual(byMmdd['04-15'].A, ['2 Samuel 11–12', 'Psalms 119:169–176', 'Luke 10', 'James 1']);
  assert.deepEqual(byMmdd['04-30'].A, ['1 Kings 17–18', 'Psalms 134', '1 John 2']);

  // May (including single-chapter epistles, May 17 blank Psalms cell, May 29–31 Luke 12 verbatim)
  assert.deepEqual(byMmdd['05-04'].A, ['2 Kings 3–4', 'Psalms 138', 'Matthew 4', '2 John 1']);
  assert.deepEqual(byMmdd['05-05'].A, ['2 Kings 5–6', 'Psalms 139', 'Matthew 5', '3 John 1']);
  assert.deepEqual(byMmdd['05-06'].A, ['2 Kings 7–8', 'Psalms 140', 'Matthew 6', 'Jude 1']);
  assert.deepEqual(byMmdd['05-17'].A, ['1 Chronicles 5–6', 'Matthew 17', 'Revelation 10']);
  assert.deepEqual(byMmdd['05-17'].B, ['Deuteronomy 17', 'Luke 9:51–62']);
  assert.deepEqual(byMmdd['05-29'].B, ['Deuteronomy 29', 'Proverbs 16', 'Luke 12:1–14']);
  assert.deepEqual(byMmdd['05-30'].B, ['Deuteronomy 30', 'Proverbs 17', 'Luke 12:15–24']);
  assert.deepEqual(byMmdd['05-31'].B, ['Deuteronomy 31', 'Proverbs 18', 'Luke 12:25–35']);

  // June (Proverbs cross-chapter splits)
  assert.deepEqual(byMmdd['06-03'].A, ['2 Chronicles 11–12', 'Proverbs 21:1–22:16', 'John 5', 'Romans 4']);
  assert.deepEqual(byMmdd['06-04'].B, ['Joshua 1', 'Proverbs 22:17–24:22', 'Luke 16:16–31']);
  assert.deepEqual(byMmdd['06-05'].B, ['Joshua 2', 'Proverbs 24:23–34', 'Luke 17:1–19']);

  // July & August (2-reading rest days & Th ligatures in Version B)
  assert.deepEqual(byMmdd['07-23'].B, ['1 Samuel 1', 'Psalms 42–43', '1 Thessalonians 1']);
  assert.deepEqual(byMmdd['07-28'].B, ['1 Samuel 6', 'Psalms 48', '2 Thessalonians 1']);
  assert.deepEqual(byMmdd['07-30'].A, ['Song of Songs 3–4', 'Psalms 50']);
  assert.deepEqual(byMmdd['08-28'].A, ['Isaiah 53–54', 'Psalms 79']);

  // September & October (including Sep 15–20 Version B where non-existent 2 Samuel 25–30 are omitted)
  assert.deepEqual(byMmdd['09-14'].B, ['2 Samuel 24', 'Psalms 96', 'Matthew 20:20–34']);
  assert.deepEqual(byMmdd['09-15'].B, ['Psalms 97', 'Matthew 21:1–27']);
  assert.deepEqual(byMmdd['09-20'].B, ['Psalms 102', 'Matthew 23']);
  assert.deepEqual(byMmdd['09-21'].B, ['1 Kings 1', 'Psalms 103', 'Matthew 24:1–35']);
  assert.deepEqual(byMmdd['09-30'].A, ['Lamentations 3', 'Psalms 112', 'Mark 12']);
  assert.deepEqual(byMmdd['10-02'].B, ['1 Kings 12', 'Psalms 114', 'Matthew 27:62–28:15']);
  assert.deepEqual(byMmdd['10-29'].A, ['Daniel 7–8', 'Psalms 120', '1 John 1']);

  // November (including Amos 1–2, 3–5, 7–9 verbatim & end of plan)
  assert.deepEqual(byMmdd['11-08'].A, ['Amos 1–2', 'Psalms 130', 'Matthew 10', 'Revelation 2']);
  assert.deepEqual(byMmdd['11-09'].A, ['Amos 3–5', 'Psalms 131', 'Matthew 11', 'Revelation 3']);
  assert.deepEqual(byMmdd['11-10'].A, ['Amos 7–9', 'Psalms 132', 'Matthew 12', 'Revelation 4']);
  assert.deepEqual(byMmdd['11-11'].A, ['Obadiah 1', 'Psalms 133', 'Matthew 13', 'Revelation 5']);
  assert.deepEqual(byMmdd['11-28'].A, ['Malachi 3–4', 'Psalms 150', 'Revelation 22']);
  assert.deepEqual(byMmdd['11-28'].B, ['1 Chronicles 22', 'Psalms 150', 'Revelation 22']);
});

test('todayDayNumber, cycleStartYear, weekdays, and 13-sheet cycle calendar respect Australia/Sydney', () => {
  // 2026-11-28T14:00:00Z is 2026-11-29 01:00 AEDT in Sydney -> Day 1, cycleStartYear 2026
  const sydneyNov29 = new Date('2026-11-28T14:00:00Z');
  assert.equal(todayDayNumber(sydneyNov29), 1);
  assert.equal(cycleStartYear(sydneyNov29), 2026);
  assert.equal(entryWeekday(1, sydneyNov29), 'Sunday');
  assert.equal(entryWeekday(3, sydneyNov29), 'Tuesday'); // 1 Dec 2026 is Tuesday

  // 2026-11-28T02:00:00Z is 2026-11-28 13:00 AEDT in Sydney -> Day 365, cycleStartYear 2025
  const sydneyNov28 = new Date('2026-11-28T02:00:00Z');
  assert.equal(todayDayNumber(sydneyNov28), 365);
  assert.equal(cycleStartYear(sydneyNov28), 2025);

  // Leap day 2028-02-29 in Sydney maps cleanly to Day 92 (28 February)
  const sydneyLeapDay = new Date('2028-02-29T01:00:00Z');
  assert.equal(todayDayNumber(sydneyLeapDay), 92);
  assert.equal(getDayEntry(todayDayNumber(sydneyLeapDay)).mmdd, '02-28');
  // Real weekday of 1 March 2028 (Day 93) in cycle 2027–2028 is Wednesday
  assert.equal(entryIsoDate(93, cycleStartYear(sydneyLeapDay)), '2028-03-01');
  assert.equal(entryWeekday(93, sydneyLeapDay), 'Wednesday');

  // 13 chronological calendar sheets for 2026–2027 cycle
  const months = buildCycleMonths(sydneyNov29);
  assert.equal(months.length, 13);
  assert.equal(months[0].key, '2026-11');
  assert.equal(months[1].key, '2026-12');
  assert.equal(months[12].key, '2027-11');

  // First November: only 29–30 active (days 1–2)
  assert.deepEqual(
    months[0].days.filter(d => d.planDay !== null).map(d => [d.day, d.planDay]),
    [[29, 1], [30, 2]],
  );
  // Final November: only 1–28 active (days 338–365)
  const finalNovActive = months[12].days.filter(d => d.planDay !== null);
  assert.equal(finalNovActive.length, 28);
  assert.equal(finalNovActive[0].day, 1);
  assert.equal(finalNovActive[0].planDay, 338);
  assert.equal(finalNovActive[27].day, 28);
  assert.equal(finalNovActive[27].planDay, 365);
  assert.equal(months[12].days[28].planDay, null);
  assert.equal(months[12].days[29].planDay, null);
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
  assert.deepEqual(passageToUsfmList('Mark 12:19–45'), ['MRK.12.19-44']);

  assert.deepEqual(passageToUsfmList('Proverbs 21:1–22:16'), ['PRO.21.1-31', 'PRO.22.1-16']);
  assert.deepEqual(passageToUsfmList('Proverbs 22:17–24:22'), ['PRO.22.17-29', 'PRO.23', 'PRO.24.1-22']);
  assert.deepEqual(passageToUsfmList('John 15:26–16:15'), ['JHN.15.26-27', 'JHN.16.1-15']);
  assert.deepEqual(passageToUsfmList('Mark 8:22–9:1'), ['MRK.8.22-38', 'MRK.9.1']);
  assert.deepEqual(passageToUsfmList('Mark 10:46–11:11'), ['MRK.10.46-52', 'MRK.11.1-11']);
  assert.deepEqual(passageToUsfmList('Matthew 27:62–28:15'), ['MAT.27.62-66', 'MAT.28.1-15']);
});

test('every passage across all 365 days in Version A and Version B resolves to valid single-chapter USFM IDs', () => {
  const usfmPattern = /^[1-3A-Z]{3}\.\d+(?:\.\d+(?:-\d+)?)?$/;
  let totalPassages = 0;
  let totalSegments = 0;

  for (const entry of readingPlan) {
    for (const version of ['A', 'B']) {
      for (const ref of entry[version]) {
        totalPassages++;
        const segments = passageToUsfmList(ref);
        assert.ok(segments.length >= 1, `Empty USFM list for "${ref}" on day ${entry.day}`);
        for (const seg of segments) {
          totalSegments++;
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

  assert.ok(totalPassages > 2500);
  assert.ok(totalSegments > 2900);
});
