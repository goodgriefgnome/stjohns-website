import {
  escapeHtml,
  GATEWAY_TRANSLATIONS,
  HAS_BIBLE_KEY,
  getDefaultTranslation,
  isTranslationCode,
  loadPassageDisplay,
  TRANSLATIONS,
  TRANSLATION_CODES,
  type TranslationCode,
} from './bible-text';
import {
  entryLongDate,
  entryWeekday,
  planPhase,
  bibleGatewayUrl,
  getDayEntry,
  readingPlan,
  todayDayNumber,
} from './reading-plan.mjs';

const STORAGE_KEY = 'stjohns_reading_plan_v1';
type Mode = 'bookmark' | 'today';
type Version = 'A' | 'B';
type StartChoice = 'keep' | 'day1' | 'today';

interface Prefs { mode: Mode; version: Version; bookmarkDay: number; trans?: TranslationCode }

const clampDay = (n: unknown) => Math.max(1, Math.min(readingPlan.length, Math.trunc(Number(n)) || 1));

function loadPrefs(): Prefs | null {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!p || (p.mode !== 'bookmark' && p.mode !== 'today') || (p.version !== 'A' && p.version !== 'B')) return null;
    return { mode: p.mode, version: p.version, bookmarkDay: clampDay(p.bookmarkDay ?? 1), trans: isTranslationCode(p.trans) ? p.trans : undefined };
  } catch { return null; }
}

export function initReadingPlan(root: HTMLElement): void {
  const now = new Date();
  const phase = planPhase(now);
  const todayDay = todayDayNumber(now);

  const saved = loadPrefs();
  const startDay = saved ? (saved.mode === 'today' ? todayDay : saved.bookmarkDay) : 1;

  const state = {
    screen: (saved ? 'reader' : 'setup') as 'setup' | 'reader',
    mode: (saved?.mode ?? 'bookmark') as Mode,
    version: (saved?.version ?? 'A') as Version,
    userTrans: (saved?.trans ?? null) as TranslationCode | null,
    bookmarkDay: saved?.bookmarkDay ?? 1,
    hasSavedBefore: Boolean(saved),
    draftMode: (saved?.mode ?? 'bookmark') as Mode,
    draftVersion: (saved?.version ?? 'A') as Version,
    startChoice: (saved ? 'keep' : 'day1') as StartChoice,
    viewingDay: startDay,
    // Calendar mode after the plan's last day: say it has finished and show no passages.
    pastEnd: phase === 'finished' && saved?.mode === 'today',
  };

  const savePrefs = () => {
    try {
      const data: Prefs = { mode: state.mode, version: state.version, bookmarkDay: state.bookmarkDay };
      if (state.userTrans) data.trans = state.userTrans;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {}
  };

  const q = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const setupEl = q('[data-setup]');
  const readerEl = q('[data-reader]');
  let reqCounter = 0;

  function syncSetup(): void {
    q('[data-setup-mode="bookmark"]').setAttribute('aria-pressed', String(state.draftMode === 'bookmark'));
    q('[data-setup-mode="today"]').setAttribute('aria-pressed', String(state.draftMode === 'today'));
    q('[data-subpanel]').hidden = state.draftMode !== 'bookmark';
    q('[data-keep-wrap]').hidden = !state.hasSavedBefore;
    q('[data-keep-text]').textContent = `Where you left off (Day ${state.bookmarkDay})`;
    q('[data-today-text]').textContent = `Today’s reading (Day ${todayDay})`;
    const radio = setupEl.querySelector<HTMLInputElement>(`input[name="rp-start"][value="${state.startChoice}"]`);
    if (radio) radio.checked = true;
    q('[data-setup-ver="A"]').setAttribute('aria-pressed', String(state.draftVersion === 'A'));
    q('[data-setup-ver="B"]').setAttribute('aria-pressed', String(state.draftVersion === 'B'));
    q('[data-save-setup]').textContent = state.hasSavedBefore ? 'Save' : 'Start reading →';
    q('[data-cancel-setup]').hidden = !state.hasSavedBefore;
  }

  function syncReader(): void {
    const entry = getDayEntry(state.viewingDay);
    const prev = entry.day > 1 ? getDayEntry(entry.day - 1) : null;
    const next = entry.day < readingPlan.length ? getDayEntry(entry.day + 1) : null;
    const readings: string[] = entry[state.version];
    const isBm = state.mode === 'bookmark';
    const pastEnd = !isBm && state.pastEnd;
    const trans = state.userTrans ?? getDefaultTranslation();

    const weekdayEl = q('[data-weekday]');
    weekdayEl.hidden = isBm || state.pastEnd;
    weekdayEl.textContent = isBm ? '' : entryWeekday(entry.day);
    q('[data-ver-label]').textContent = `Version ${state.version}`;
    q('[data-trans-code]').textContent = trans;
    const transMenu = q<HTMLDetailsElement>('[data-trans-menu]');
    transMenu.open = false;
    // With a YouVersion key the menu switches NIV/BSB inline and links ESV/CSB out; without one it links NIV, ESV and CSB to Bible Gateway.
    const inlineItems = HAS_BIBLE_KEY
      ? TRANSLATION_CODES.map(code => `<button type="button" data-pick-trans="${code}"><span>${code}</span><span aria-hidden="true">${code === trans ? '✓' : ''}</span></button>`).join('')
      : '';
    const gatewayItems = GATEWAY_TRANSLATIONS.map(
      ({ code, version }) => `<a href="${escapeHtml(bibleGatewayUrl(readings, version))}" target="_blank" rel="noopener"><span>${code}, on Bible Gateway</span><span aria-hidden="true">↗</span></a>`,
    ).join('');
    q('[data-trans-list]').innerHTML = `${inlineItems}${gatewayItems}`;
    q('[data-heading]').textContent = isBm ? `Day ${entry.day}` : pastEnd ? 'Plan finished' : entry.dateLabel;

    const prevBtn = q<HTMLButtonElement>('[data-prev-btn]');
    const nextBtn = q<HTMLButtonElement>('[data-next-btn]');
    prevBtn.disabled = !prev; prevBtn.dataset.viewDay = prev ? String(prev.day) : '';
    nextBtn.disabled = !next || pastEnd; nextBtn.dataset.viewDay = next ? String(next.day) : '';

    const noticeEl = q('[data-notice]');
    if (pastEnd) {
      noticeEl.hidden = false;
      noticeEl.textContent = `This year’s plan finished on ${getDayEntry(readingPlan.length).dateLabel}. The next one is coming.`;
    } else if (!isBm && phase === 'before' && entry.day === 1) {
      noticeEl.hidden = false;
      noticeEl.textContent = `The plan starts ${entryLongDate(1)}.`;
    } else if (!isBm && entry.day !== todayDay) {
      noticeEl.hidden = false;
      noticeEl.innerHTML = `<button type="button" class="quiet-link" data-view-day="${todayDay}">Back to today</button>`;
    } else {
      noticeEl.hidden = true;
      noticeEl.innerHTML = '';
    }

    q('[data-toc]').hidden = pastEnd;
    q('[data-attribution]').hidden = pastEnd;
    if (pastEnd) {
      q('[data-toc]').innerHTML = '';
      q('[data-passages]').innerHTML = '';
      q('[data-foot]').innerHTML = '';
      ++reqCounter;
      return;
    }
    q('[data-toc]').innerHTML = readings.map((r, i) => `<a href="#passage-${i}" data-scroll-passage="passage-${i}">${escapeHtml(r)}</a>`).join('');
    q('[data-passages]').innerHTML = readings.map((r, i) => `<article class="rp-passage" id="passage-${i}"><h3>${escapeHtml(r)}</h3><div class="passage-body" data-passage-idx="${i}"><p class="rp-loading">Loading passage…</p></div></article>`).join('');

    // Own-pace mode ends each reading with one button to the next day; calendar mode ends with the passages.
    q('[data-foot]').innerHTML = isBm && next
      ? `<button type="button" class="action action-filled rp-end-button" data-view-day="${next.day}">On to Day ${next.day} →</button>`
      : '';

    const attrEl = q('[data-attribution]');
    attrEl.textContent = TRANSLATIONS[trans].attribution;

    const reqId = ++reqCounter;
    void Promise.all(readings.map(async (ref, idx) => {
      const res = await loadPassageDisplay(ref, trans);
      if (reqId !== reqCounter || state.screen !== 'reader') return;
      const body = root.querySelector<HTMLElement>(`[data-passage-idx="${idx}"]`);
      if (!body) return;
      if (res.containerAttributes) {
        for (const [k, v] of Object.entries(res.containerAttributes)) body.setAttribute(k, v);
        body.classList.remove('rp-bsb-text');
      } else {
        body.removeAttribute('data-yv-sdk'); body.removeAttribute('data-slot');
        body.classList.add('rp-bsb-text');
      }
      body.innerHTML = res.html;
      if (idx === 0 && res.attribution) attrEl.textContent = res.attribution;
    }));
  }

  function render(): void {
    const isSetup = state.screen === 'setup';
    setupEl.hidden = !isSetup;
    readerEl.hidden = isSetup;
    if (isSetup) { reqCounter++; syncSetup(); } else syncReader();
  }

  const scrollTop = (smooth = false) => window.scrollTo({
    top: 0,
    behavior: smooth && matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'auto',
  });

  root.addEventListener('change', e => {
    const t = e.target as HTMLElement;
    if (t instanceof HTMLInputElement && t.name === 'rp-start') {
      state.startChoice = t.value as StartChoice;
    }
  });

  root.addEventListener('click', e => {
    const t = e.target as Element;
    if (t.closest('[data-trans-list] a')) {
      q<HTMLDetailsElement>('[data-trans-menu]').open = false;
      return;
    }
    const transBtn = t.closest<HTMLButtonElement>('[data-pick-trans]');
    if (transBtn && isTranslationCode(transBtn.dataset.pickTrans)) {
      state.userTrans = transBtn.dataset.pickTrans;
      if (state.hasSavedBefore) savePrefs();
      syncReader();
      return;
    }
    const modeBtn = t.closest<HTMLButtonElement>('[data-setup-mode]');
    if (modeBtn) { state.draftMode = modeBtn.dataset.setupMode as Mode; syncSetup(); return; }
    const verBtn = t.closest<HTMLButtonElement>('[data-setup-ver]');
    if (verBtn) { state.draftVersion = verBtn.dataset.setupVer as Version; syncSetup(); return; }

    if (t.closest('[data-save-setup]')) {
      state.mode = state.draftMode; state.version = state.draftVersion;
      if (state.mode === 'bookmark') {
        if (state.startChoice === 'day1') state.bookmarkDay = 1;
        else if (state.startChoice === 'today') state.bookmarkDay = todayDay;
        state.viewingDay = state.bookmarkDay;
      } else state.viewingDay = todayDay;
      state.pastEnd = phase === 'finished' && state.mode === 'today';
      state.hasSavedBefore = true;
      savePrefs(); state.screen = 'reader';
      render(); scrollTop(); q('[data-heading]').focus({ preventScroll: true }); return;
    }
    if (t.closest('[data-cancel-setup]')) {
      state.draftMode = state.mode; state.draftVersion = state.version;
      state.screen = 'reader';
      render(); q('[data-heading]').focus({ preventScroll: true }); return;
    }
    if (t.closest('[data-open-settings]')) {
      state.draftMode = state.mode; state.draftVersion = state.version;
      state.startChoice = state.hasSavedBefore ? 'keep' : 'day1';
      state.screen = 'setup';
      render(); scrollTop(); q('[data-setup-heading]').focus({ preventScroll: true }); return;
    }
    const viewBtn = t.closest<HTMLButtonElement>('[data-view-day]');
    if (viewBtn?.dataset.viewDay) {
      state.viewingDay = clampDay(viewBtn.dataset.viewDay);
      state.pastEnd = false;
      // In own-pace mode every move is the place to open to next time.
      if (state.mode === 'bookmark') { state.bookmarkDay = state.viewingDay; savePrefs(); }
      render(); scrollTop(true);
      // ‹ › stay where they are; a button that has just gone (the end button, Back to today) hands focus to the heading, so Tab carries on from the reading.
      if (!viewBtn.matches('[data-prev-btn], [data-next-btn]')) q('[data-heading]').focus({ preventScroll: true });
      return;
    }
    const jump = t.closest<HTMLAnchorElement>('[data-scroll-passage]');
    if (jump?.dataset.scrollPassage) {
      e.preventDefault();
      document.getElementById(jump.dataset.scrollPassage)?.scrollIntoView({
        behavior: matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'auto',
      });
    }
  });

  // Close the translation menu on a tap outside it and on Escape (focus goes back to its button).
  const transMenu = q<HTMLDetailsElement>('[data-trans-menu]');
  document.addEventListener('click', e => {
    if (transMenu.open && !e.composedPath().includes(transMenu)) transMenu.open = false;
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && transMenu.open) {
      transMenu.open = false;
      transMenu.querySelector('summary')?.focus();
    }
  });

  render();
}
