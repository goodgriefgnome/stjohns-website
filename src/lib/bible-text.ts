import { ApiClient, BibleClient } from '@youversion/platform-core';
import { bibleGatewayUrl, passageToUsfmList } from './reading-plan.mjs';

export type TranslationCode = 'NIV' | 'BSB';

export const TRANSLATIONS: Record<TranslationCode, { versionId: number; attribution: string }> = {
  NIV: {
    versionId: 111,
    attribution: 'Holy Bible, New International Version®, NIV® Copyright ©1973, 1978, 1984, 2011 by Biblica, Inc.® Used by permission. All rights reserved worldwide.',
  },
  BSB: {
    versionId: 3034,
    attribution: 'The Holy Bible, Berean Standard Bible, BSB is produced in cooperation with Bible Hub, Discovery Bible, OpenBible.com, and the Berean Bible Translation Committee.',
  },
};

export const TRANSLATION_CODES: TranslationCode[] = ['NIV', 'BSB'];
const APP_KEY = (import.meta.env.PUBLIC_YOUVERSION_APP_KEY ?? '').trim();

/** True when a YouVersion key is set, so NIV text can be shown on the page. */
export const HAS_BIBLE_KEY = Boolean(APP_KEY);

/** Translations opened on Bible Gateway from the switcher menu. */
export const GATEWAY_TRANSLATIONS: { code: string; version: string }[] = [
  ...(HAS_BIBLE_KEY ? [] : [{ code: 'NIV', version: 'NIVUK' }]),
  { code: 'ESV', version: 'ESV' },
  { code: 'CSB', version: 'CSB' },
];

export const getDefaultTranslation = (): TranslationCode => (APP_KEY ? 'NIV' : 'BSB');
export const isTranslationCode = (v: unknown): v is TranslationCode => v === 'NIV' || v === 'BSB';

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

let client: BibleClient | null = null;
const injectedSheets = new Set<string>();
const segmentCache = new Map<string, Promise<RenderedPassage>>();
const bsbCache = new Map<string, Promise<BsbChapter>>();

export interface RenderedPassage {
  html: string;
  attribution: string;
  containerAttributes?: Record<string, string>;
}

interface BsbInline { text?: string; poem?: number; descriptive?: boolean; noteId?: number; lineBreak?: boolean }
interface BsbNode { type: string; number?: number; content?: (string | BsbInline)[] }
interface BsbChapter { chapter: { number: number; content: BsbNode[] } }

const needsSpace = (a: string, b: string) =>
  Boolean(a && b && !/[\s“‘([—–-]$/.test(a) && !/^[\s,.;:!?）”’)\]]/.test(b));

const appendSmart = (html: string, raw: string) =>
  !html ? escapeHtml(raw) : `${html}${needsSpace(html.replace(/<[^>]+>/g, ''), raw) ? ' ' : ''}${escapeHtml(raw)}`;

const inlineText = (items?: (string | BsbInline)[]) =>
  (items ?? []).reduce<string>((acc, it) => {
    const t = typeof it === 'string' ? it : it?.text ?? '';
    return t ? `${acc}${needsSpace(acc, t) ? ' ' : ''}${t}` : acc;
  }, '').trim();

function fetchBsbChapter(book: string, ch: number): Promise<BsbChapter> {
  const key = `${book}.${ch}`;
  if (!bsbCache.has(key)) {
    const req = fetch(`https://bible.helloao.org/api/BSB/${book}/${ch}.json`).then(r => {
      if (!r.ok) throw new Error(`BSB ${r.status}`);
      return r.json() as Promise<BsbChapter>;
    });
    req.catch(() => bsbCache.delete(key));
    bsbCache.set(key, req);
  }
  return bsbCache.get(key)!;
}

function renderBsb(data: BsbChapter, startV: number | null, endV: number | null, showCh: boolean): string {
  const blocks: string[] = [];
  let prose = '';
  let poem: { indent: boolean; html: string }[] = [];
  let headings: string[] = [];
  let started = false;

  const flushProse = () => { if (prose) { blocks.push(`<p>${prose}</p>`); prose = ''; } };
  const flushPoem = () => {
    if (poem.length) {
      blocks.push(`<div class="rp-poetry">${poem.map(l => `<span class="rp-poem-line${l.indent ? ' rp-poem-indent' : ''}">${l.html}</span>`).join('')}</div>`);
      poem = [];
    }
  };

  for (const node of data.chapter.content) {
    if (node.type === 'heading' || node.type === 'hebrew_subtitle') {
      const text = inlineText(node.content);
      if (!text || (node.type === 'hebrew_subtitle' && /^Psalms\s+\d+/i.test(text))) continue;
      headings = startV !== null && !started ? [text] : [...headings, text];
      continue;
    }
    if (node.type === 'line_break') {
      if (started) { flushProse(); flushPoem(); }
      continue;
    }
    if (node.type !== 'verse' || typeof node.number !== 'number') continue;
    if (startV !== null && node.number < startV) continue;
    if (endV !== null && node.number > endV) break;

    if (headings.length) {
      flushProse(); flushPoem();
      for (const h of headings) blocks.push(`<h4>${escapeHtml(h)}</h4>`);
      headings = [];
    }
    const sup = `<sup class="rp-verse-num">${showCh && !started ? `${data.chapter.number}:${node.number}` : node.number}</sup>`;
    started = true;
    let supDone = false, sawNote = false, lastPoem: number | null = null;

    for (const it of node.content ?? []) {
      if (typeof it === 'object' && it) {
        if (it.noteId !== undefined && it.text === undefined) { sawNote = true; continue; }
        if (it.lineBreak) { lastPoem = null; sawNote = false; flushProse(); continue; }
        if (typeof it.poem === 'number' && typeof it.text === 'string') {
          flushProse();
          if (sawNote && lastPoem === it.poem && poem.length) {
            poem[poem.length - 1].html = appendSmart(poem[poem.length - 1].html, it.text);
          } else {
            poem.push({ indent: it.poem >= 2, html: `${!supDone ? ((supDone = true), sup) : ''}${escapeHtml(it.text)}` });
          }
          lastPoem = it.poem; sawNote = false;
          continue;
        }
        if (it.descriptive && it.text) {
          flushProse(); flushPoem();
          blocks.push(`<h4>${escapeHtml(it.text.trim())}</h4>`);
          lastPoem = null; sawNote = false;
          continue;
        }
      }
      const text = typeof it === 'string' ? it : it?.text ?? '';
      if (!text) continue;
      if (poem.length && text.trim() === 'Selah') {
        poem.push({ indent: true, html: `<em>${escapeHtml(text.trim())}</em>` });
        lastPoem = null; sawNote = false;
        continue;
      }
      flushPoem(); lastPoem = null; sawNote = false;
      prose = !supDone
        ? ((supDone = true), prose ? `${prose} ${sup}${escapeHtml(text)}` : `${sup}${escapeHtml(text)}`)
        : appendSmart(prose, text);
    }
  }
  flushProse(); flushPoem();
  return blocks.join('\n');
}

function fetchSegment(trans: TranslationCode, usfm: string, showCh: boolean): Promise<RenderedPassage> {
  const key = `${trans}:${usfm}:${showCh ? 1 : 0}`;
  if (!segmentCache.has(key)) {
    const meta = TRANSLATIONS[trans];
    const req = (async (): Promise<RenderedPassage> => {
      if (APP_KEY) {
        client ??= new BibleClient(new ApiClient({ appKey: APP_KEY }));
        try {
          const d = await client.getPassageDisplay({ versionId: meta.versionId, passageId: usfm, includeHeadings: true, includeNotes: false });
          for (const s of d.stylesheets) {
            if (!injectedSheets.has(s.href) && typeof document !== 'undefined') {
              injectedSheets.add(s.href);
              if (!document.head.querySelector(`link[href="${CSS.escape(s.href)}"]`)) {
                document.head.append(Object.assign(document.createElement('link'), { rel: s.rel || 'stylesheet', href: s.href }));
              }
            }
          }
          return { html: d.html, attribution: d.attribution.text || meta.attribution, containerAttributes: { ...d.containerAttributes } };
        } catch (err) {
          if (trans !== 'BSB') throw err;
        }
      }
      if (trans !== 'BSB') throw new Error('YouVersion unavailable');
      const [, book, ch, v1, v2] = usfm.match(/^([1-3A-Z]{3})\.(\d+)(?:\.(\d+)(?:-(\d+))?)?$/)!;
      const data = await fetchBsbChapter(book, Number(ch));
      const startV = v1 ? Number(v1) : null;
      return { html: renderBsb(data, startV, v2 ? Number(v2) : startV, showCh), attribution: meta.attribution };
    })();
    req.catch(() => segmentCache.delete(key));
    segmentCache.set(key, req);
  }
  return segmentCache.get(key)!;
}

export async function loadPassageDisplay(ref: string, trans: TranslationCode): Promise<RenderedPassage> {
  const meta = TRANSLATIONS[trans];
  const usfmList = passageToUsfmList(ref);
  try {
    const parts = await Promise.all(usfmList.map((u, i) => fetchSegment(trans, u, i > 0)));
    return {
      html: parts.map(p => p.html).join('\n'),
      attribution: parts[0]?.attribution || meta.attribution,
      containerAttributes: parts.find(p => p.containerAttributes)?.containerAttributes,
    };
  } catch {
    return {
      html: `<p class="rp-fallback"><a class="quiet-link" href="${escapeHtml(bibleGatewayUrl(ref))}" target="_blank" rel="noopener">Read ${escapeHtml(ref)} on Bible Gateway (NIV) ↗</a></p>`,
      attribution: meta.attribution,
    };
  }
}
