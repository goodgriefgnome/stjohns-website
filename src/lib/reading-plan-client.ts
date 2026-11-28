import {
  escapeHtml,
  getDefaultTranslation,
  isTranslationCode,
  loadPassageDisplay,
  TRANSLATIONS,
  type TranslationCode,
} from './bible-text';
import {
  buildCycleMonths,
  entryWeekday,
  getDayEntry,
  readingPlan,
  sydneyDateIso,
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
  const todayIso = sydneyDateIso(now);
  const todayDay = todayDayNumber(now);
  const months = buildCycleMonths(now);
  const monthIdxOf = (day: number) => Math.max(0, months.findIndex(m => m.days.some(d => d.planDay === day)));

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
    popoverOpen: false,
    calMonthIdx: monthIdxOf(startDay),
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
  const popEl = q('[data-popover]');
  const popTrigger = q<HTMLButtonElement>('[data-toggle-pop]');
  let reqCounter = 0;

  function syncPopover(): void {
    popTrigger.setAttribute('aria-expanded', String(state.popoverOpen));
    popEl.hidden = !state.popoverOpen;
    if (!state.popoverOpen) return;

    const d = state.viewingDay;
    if (state.mode === 'bookmark') {
      popEl.innerHTML = `<p class="label rp-pop-label">Go to day</p>
        <form class="rp-day-form" data-day-form>
          <input type="number" min="1" max="${readingPlan.length}" value="${d}" class="rp-day-input" aria-label="Day number" name="daynum" />
          <button type="submit" class="rp-day-go">Go</button>
        </form>
        ${d !== state.bookmarkDay ? `<div class="rp-pop-foot"><button type="button" class="quiet-link rp-btn-link" data-view-day="${state.bookmarkDay}">Back to Day ${state.bookmarkDay}</button></div>` : ''}`;
      const input = popEl.querySelector<HTMLInputElement>('.rp-day-input');
      input?.focus(); input?.select();
      return;
    }

    const m = months[state.calMonthIdx] ?? months[0];
    const prevM = months[state.calMonthIdx - 1];
    const nextM = months[state.calMonthIdx + 1];
    const cells = m.days.map(c => {
      const col = c.day === 1 ? ` style="grid-column-start:${m.startDow + 1}"` : '';
      if (c.planDay === null) return `<li${col}><button type="button" class="rp-cal-day" disabled>${c.day}</button></li>`;
      const isSel = d === 92 && todayIso.endsWith('-02-29') ? c.date === todayIso : c.planDay === d && !c.date.endsWith('-02-29');
      const cls = `rp-cal-day${c.date === todayIso ? ' is-today' : ''}${isSel ? ' is-selected' : ''}`;
      return `<li${col}><button type="button" class="${cls}" data-view-day="${c.planDay}">${c.day}</button></li>`;
    }).join('');

    popEl.innerHTML = `<div class="rp-cal-head">
        <button type="button" ${prevM ? `data-cal-idx="${state.calMonthIdx - 1}" aria-label="Previous month, ${escapeHtml(prevM.label)}"` : 'disabled aria-label="Previous month"'}>‹</button>
        <p>${escapeHtml(m.label)}</p>
        <button type="button" ${nextM ? `data-cal-idx="${state.calMonthIdx + 1}" aria-label="Next month, ${escapeHtml(nextM.label)}"` : 'disabled aria-label="Next month"'}>›</button>
      </div>
      <div class="rp-cal-weekdays" aria-hidden="true"><span>S</span><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span></div>
      <ol class="rp-cal-days" role="list">${cells}</ol>
      ${d !== todayDay ? `<div class="rp-pop-foot"><button type="button" class="quiet-link rp-btn-link" data-view-day="${todayDay}">Back to today</button></div>` : ''}`;
  }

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
    const trans = state.userTrans ?? getDefaultTranslation();

    const weekdayEl = q('[data-weekday]');
    weekdayEl.hidden = isBm;
    weekdayEl.textContent = isBm ? '' : entryWeekday(entry.day, now);
    q('[data-ver-label]').textContent = `Version ${state.version}`;
    q<HTMLSelectElement>('[data-trans-select]').value = trans;
    q('[data-heading-label]').textContent = isBm ? `Day ${entry.day}` : entry.dateLabel;

    const prevBtn = q<HTMLButtonElement>('[data-prev-btn]');
    const nextBtn = q<HTMLButtonElement>('[data-next-btn]');
    prevBtn.disabled = !prev; prevBtn.dataset.viewDay = prev ? String(prev.day) : '';
    nextBtn.disabled = !next; nextBtn.dataset.viewDay = next ? String(next.day) : '';
    syncPopover();

    const noticeEl = q('[data-notice]');
    if (isBm && entry.day !== state.bookmarkDay) {
      noticeEl.hidden = false;
      noticeEl.innerHTML = `<button type="button" class="quiet-link rp-btn-link" data-view-day="${state.bookmarkDay}">Back to Day ${state.bookmarkDay}</button><span aria-hidden="true">·</span><button type="button" class="quiet-link rp-btn-link" data-set-bm="${entry.day}">Bookmark Day ${entry.day}</button>`;
    } else if (!isBm && entry.day !== todayDay) {
      noticeEl.hidden = false;
      noticeEl.innerHTML = `<button type="button" class="quiet-link rp-btn-link" data-view-day="${todayDay}">Back to today</button>`;
    } else {
      noticeEl.hidden = true;
      noticeEl.innerHTML = '';
    }

    q('[data-toc]').innerHTML = readings.map((r, i) => `<a href="#passage-${i}" data-scroll-passage="passage-${i}">${escapeHtml(r)}</a>`).join('');
    q('[data-passages]').innerHTML = readings.map((r, i) => `<article class="rp-passage" id="passage-${i}"><h3>${escapeHtml(r)}</h3><div class="passage-body" data-passage-idx="${i}"><p class="rp-loading">Loading passage…</p></div></article>`).join('');

    const leftFoot = prev
      ? `<button type="button" class="quiet-link rp-btn-link" data-view-day="${prev.day}">← ${isBm ? `Day ${prev.day}` : escapeHtml(prev.dateLabel)}</button>`
      : '<span></span>';
    const rightFoot = isBm
      ? entry.day !== state.bookmarkDay
        ? `<button type="button" class="action action-filled" data-set-bm="${entry.day}">Bookmark Day ${entry.day}</button>`
        : next ? `<button type="button" class="action action-filled" data-advance-bm="${next.day}">Next day →</button>` : '<span></span>'
      : next ? `<button type="button" class="quiet-link rp-btn-link" data-view-day="${next.day}">${escapeHtml(next.dateLabel)} →</button>` : '<span></span>';
    q('[data-foot]').innerHTML = `${leftFoot}${rightFoot}`;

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
    } else if (t instanceof HTMLSelectElement && t.matches('[data-trans-select]') && isTranslationCode(t.value)) {
      state.userTrans = t.value;
      if (state.hasSavedBefore) savePrefs();
      syncReader();
    }
  });

  root.addEventListener('submit', e => {
    const form = (e.target as Element).closest<HTMLFormElement>('[data-day-form]');
    if (!form) return;
    e.preventDefault();
    state.viewingDay = clampDay((form.elements.namedItem('daynum') as HTMLInputElement | null)?.value);
    state.calMonthIdx = monthIdxOf(state.viewingDay);
    state.popoverOpen = false;
    render(); scrollTop(true);
  });

  root.addEventListener('click', e => {
    const t = e.target as Element;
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
      state.calMonthIdx = monthIdxOf(state.viewingDay);
      state.hasSavedBefore = true; state.popoverOpen = false;
      savePrefs(); state.screen = 'reader';
      render(); scrollTop(); return;
    }
    if (t.closest('[data-cancel-setup]')) {
      state.draftMode = state.mode; state.draftVersion = state.version;
      state.popoverOpen = false; state.screen = 'reader';
      render(); return;
    }
    if (t.closest('[data-open-settings]')) {
      state.draftMode = state.mode; state.draftVersion = state.version;
      state.startChoice = state.hasSavedBefore ? 'keep' : 'day1';
      state.popoverOpen = false; state.screen = 'setup';
      render(); scrollTop(); return;
    }
    if (t.closest('[data-toggle-pop]')) {
      state.popoverOpen = !state.popoverOpen;
      if (state.popoverOpen) state.calMonthIdx = monthIdxOf(state.viewingDay);
      syncPopover(); return;
    }
    const calBtn = t.closest<HTMLButtonElement>('[data-cal-idx]');
    if (calBtn) {
      const wasPrev = calBtn.getAttribute('aria-label')?.startsWith('Previous');
      const hadFocus = document.activeElement === calBtn;
      state.calMonthIdx = Math.max(0, Math.min(months.length - 1, Number(calBtn.dataset.calIdx)));
      syncPopover();
      if (hadFocus) {
        const btns = popEl.querySelectorAll<HTMLButtonElement>('[data-cal-idx]');
        (popEl.querySelector<HTMLButtonElement>(`[aria-label^="${wasPrev ? 'Previous' : 'Next'} month,"]`) ?? btns[0])?.focus();
      }
      return;
    }

    const viewBtn = t.closest<HTMLButtonElement>('[data-view-day]');
    if (viewBtn?.dataset.viewDay) {
      state.viewingDay = clampDay(viewBtn.dataset.viewDay);
      state.calMonthIdx = monthIdxOf(state.viewingDay);
      state.popoverOpen = false; render(); scrollTop(true); return;
    }
    const advBtn = t.closest<HTMLButtonElement>('[data-advance-bm]');
    if (advBtn?.dataset.advanceBm) {
      state.bookmarkDay = state.viewingDay = clampDay(advBtn.dataset.advanceBm);
      state.calMonthIdx = monthIdxOf(state.viewingDay);
      state.popoverOpen = false; savePrefs(); render(); scrollTop(true); return;
    }
    const bmBtn = t.closest<HTMLButtonElement>('[data-set-bm]');
    if (bmBtn?.dataset.setBm) {
      state.bookmarkDay = state.viewingDay = clampDay(bmBtn.dataset.setBm);
      state.calMonthIdx = monthIdxOf(state.viewingDay);
      state.popoverOpen = false; savePrefs(); render(); return;
    }
    const jump = t.closest<HTMLAnchorElement>('[data-scroll-passage]');
    if (jump?.dataset.scrollPassage) {
      e.preventDefault();
      document.getElementById(jump.dataset.scrollPassage)?.scrollIntoView({
        behavior: matchMedia('(prefers-reduced-motion: no-preference)').matches ? 'smooth' : 'auto',
      });
    }
  });

  const headRow = q('[data-head-row]');
  document.addEventListener('click', e => {
    if (state.popoverOpen && !e.composedPath().includes(headRow)) {
      state.popoverOpen = false; syncPopover();
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && state.popoverOpen) {
      state.popoverOpen = false; syncPopover(); popTrigger.focus();
    }
  });

  render();
}
