// 文字の中の印。ふりがなと、途中で変えるフォント
// フォントは <font=名前> と書いた所から先が変わり、</font>（<font> でもよい）で元に戻る
const FONT = /<font(?:\s*=\s*["']?([^<>"'\n]*?)["']?)?\s*>|<\/font>/giu, noFont = (s) => s.replace(FONT, '');
// ふりがな。文字の中に {漢字|かんじ} と書くと、漢字の上に小さく「かんじ」が出る。{漢字|かん じ} のように空白で区切ると、1 文字ずつに付く
const MARK = /[{｛]([^{}｛｝|｜\n]+)[|｜]([^{}｛｝|｜\n]*)[}｝]/gu, seg = new Intl.Segmenter('ja', { granularity: 'grapheme' });
export const lettersOf = (s) => [...seg.segment(s)].map((q) => q.segment);
export const hasRuby = (t) => String(t ?? '').search(MARK) >= 0;
// { s: ふりがなを除いた文字, marks: [{ at, len, yomi }]（s の中の場所） }
export function parseRuby(text) {
  text = String(text ?? ''); let s = '', last = 0; const marks = [], fonts = [];
  const add = (q) => { let i = 0; for (const m of q.matchAll(FONT)) { s += q.slice(i, m.index); fonts.push({ at: s.length, font: (m[1] || '').trim() }); i = m.index + m[0].length; } s += q.slice(i); };
  for (const m of text.matchAll(MARK)) { add(text.slice(last, m.index)); const at = s.length, yomi = noFont(m[2]).trim(); add(m[1]); if (yomi && s.length > at) marks.push({ at, len: s.length - at, yomi }); last = m.index + m[0].length; }
  add(text.slice(last)); return { s, marks, ...(fonts.length && { fonts }) }; // fonts: [{ at, font }]。font が空なら、元のフォント
}
export const fontsOf = (text) => [...new Set((parseRuby(text).fonts || []).map((f) => f.font).filter(Boolean))];
// text の at（印も数えた場所）で効いているフォント。元のフォントなら空
export const fontAt = (text, at) => (parseRuby(String(text ?? '').slice(0, at)).fonts || []).at(-1)?.font || '';
// a〜b のフォントを変える。font が空なら元に戻す。文字が無ければ null
export function putFont(text, a, b, font) {
  for (const re of [MARK, FONT]) for (const m of text.matchAll(re)) { const x = m.index, y = x + m[0].length; if (x < b && y > a) { a = Math.min(a, x); b = Math.max(b, y); } } // 印の途中では切らない
  const own = noFont(text.slice(a, b)), name = font.replace(/[<>"'\n]/g, '').trim(), was = fontAt(text, a), then = fontAt(text, b); if (!own.trim()) return null;
  const tag = (f) => (f ? `<font=${f}>` : '</font>'), put = (name === was ? '' : tag(name)) + own, rest = text.slice(b), back = name === then || !plainOf(rest) || rest.search(FONT) === 0 ? '' : tag(then);
  return { text: text.slice(0, a) + put + back + rest, a, b: a + put.length };
}
export const plainOf = (text) => parseRuby(text).s;
// 声で読むときの文字。ふりがながあれば、そちらを読む
export const readOf = (text) => noFont(String(text ?? '')).replace(MARK, (_m, s, y) => y.replace(/\s+/g, '') || s);
// a〜b（text の中の場所）に、ふりがなを付ける。yomi が空なら外す。付けられないときは null
export function putRuby(text, a, b, yomi) {
  for (const m of text.matchAll(MARK)) { const x = m.index, y = x + m[0].length; if (x < b && y > a) { a = Math.min(a, x); b = Math.max(b, y); } }
  if (noFont(text.slice(a, b)) !== text.slice(a, b)) return null; // フォントの切り替わりをまたいでは付けられない
  const base = plainOf(text.slice(a, b)); yomi = yomi.replace(/[{}｛｝|｜\n]/g, '').trim(); if (!base.trim() || /[\n{}｛｝|｜]/.test(base)) return null;
  const put = yomi ? `{${base}|${yomi}}` : base; return { text: text.slice(0, a) + put + text.slice(b), a, b: a + put.length };
}
// どの文字の上に、何を置くか。chars: 漢字の側の [{ at, x, w }]、wide(文字) → 幅、size: ふりがなの大きさ。[{ s, x（真ん中）, w, at }]
export function layRuby(chars, yomi, wide, size) {
  const parts = yomi.split(/[\s　]+/).filter(Boolean), each = parts.length > 1 && parts.length === chars.length;
  const lay = (cs, y) => {
    const l = lettersOf(y).map((s) => ({ s, w: wide(s) })), x0 = cs[0].x, x1 = cs.at(-1).x + cs.at(-1).w, span = x1 - x0, sum = l.reduce((n, q) => n + q.w, 0), max = span + size * 0.8, k = Math.min(1, max / sum);
    const gap = l.length > 1 ? Math.min(size, Math.max(0, (span - sum) / l.length)) : 0; let x = (x0 + x1) / 2 - (sum * k + gap * (l.length - 1)) / 2;
    return l.map((q, i) => { const w = q.w * k, o = { s: q.s, x: x + w / 2, w, at: cs[Math.min(cs.length - 1, Math.floor((i * cs.length) / l.length))].at }; x += w + gap; return o; });
  };
  return each ? chars.flatMap((c, i) => lay([c], parts[i])) : lay(chars, parts.join(''));
}
