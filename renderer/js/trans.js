// 字幕の翻訳を、タイムラインに入れる計算（画面には触らない。訳すのは src/translate.js）
// 両方出すとき: 訳は cap と tr（言葉）と of（元のクリップ）の付いたテキスト。元の字幕とは別のレイヤーに置く
// 訳だけ出すとき: テキストは文字を入れ替えて、元の文を src に残す。セリフは声があるので、字幕だけ消して訳を同じ所に置く
import * as M from './model.js';
import { plainOf } from './ruby.js';

export const LANGS = { en: '英語', ko: '韓国語', 'zh-CN': '中国語（簡体字）', 'zh-TW': '中国語（繁体字）', es: 'スペイン語', fr: 'フランス語', de: 'ドイツ語', pt: 'ポルトガル語', it: 'イタリア語', ru: 'ロシア語', id: 'インドネシア語', vi: 'ベトナム語', th: 'タイ語', ja: '日本語' };
export const wordsOf = (c) => plainOf(c.src ?? c.text ?? '').trim();
// 訳す字幕。選んでいればそれだけ。なければ字幕とセリフの全部、それもなければテキスト全部
export function targets(p, sel = []) {
  const done = new Set(p.clips.filter((c) => c.tr).map((c) => c.of)), ok = (c) => !c.tr && !p.hidden.includes(c.layer) && !p.locked?.includes(c.layer) && wordsOf(c) && (c.type === 'text' || (c.type === 'voice' && (c.sub !== false || done.has(c.id))));
  const all = p.clips.filter(ok), own = all.filter((c) => sel.includes(c.id)), subs = all.filter((c) => c.cap || c.type === 'voice');
  return (own.length ? own : subs.length ? subs : all).sort((a, b) => a.start - b.start || a.layer - b.layer);
}
// 元の文に戻す。訳のクリップは消す
export function restore(p, list) {
  const ids = new Set(list.map((c) => c.id)), had = new Set(p.clips.filter((c) => c.tr && ids.has(c.of)).map((c) => c.of)); let n = 0;
  for (const c of list) { if (c.src !== undefined) { c.text = c.src; delete c.src; n++; } else if (had.has(c.id)) n++; if (c.type === 'voice' && had.has(c.id)) c.sub = true; }
  p.clips = p.clips.filter((c) => !(c.tr && ids.has(c.of))); return n;
}
// texts は list と同じ並びの訳。high(c) は、画面での字幕の高さ（px）。戻り値は、訳の入ったクリップ
export function put(p, list, texts, lang, both, high) {
  const before = new Map(p.clips.filter((c) => c.tr).map((c) => [c.of, structuredClone(c)])), look = before.get(list.find((c) => before.has(c.id))?.id);
  restore(p, list); const out = []; let layer = Math.max(...list.map((c) => c.layer)) + 1;
  const a = Math.min(...list.map((c) => c.start)), b = Math.max(...list.map(M.endOf)); while (layer < p.layers && (p.locked?.includes(layer) || !M.isFree(p, layer, a, b - a))) layer++;
  const pairs = [];
  list.forEach((c, i) => {
    const text = texts[i];
    if (!both && c.type === 'text') { c.src = c.text; c.text = text; out.push(c); return; }
    const t = M.addText(p, c.start, layer); t.dur = c.dur; Object.assign(t, { text, cap: true, tr: lang, of: c.id });
    for (const k of M.CAPTION_STYLE) if (c[k] === undefined) delete t[k]; else t[k] = structuredClone(c[k]);
    if (both) { // 訳の見た目を前に直していたら、それを使う。はじめは元の字幕より少し小さく
      if (look) { for (const k of M.CAPTION_STYLE) if (look[k] === undefined) delete t[k]; else t[k] = structuredClone(look[k]); } else { t.size = Math.round(c.size * 0.72); t.strokeW = Math.round((c.strokeW || 0) * 0.8); pairs.push([c, t]); }
    } else c.sub = false;
    out.push(t);
  });
  // 元の字幕の下に置く。1 つでも画面からはみ出すなら、全部を上に置く
  const gap = p.height * 0.008, off = pairs.map(([c, t]) => (high(c) + high(t)) / 2 + gap), down = pairs.every(([c, t], i) => p.height / 2 + c.y + off[i] + high(t) / 2 <= p.height * 0.985);
  pairs.forEach(([c, t], i) => { t.y = Math.round(c.y + (down ? off[i] : -off[i])); });
  return out;
}
