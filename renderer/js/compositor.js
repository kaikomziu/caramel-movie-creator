// 1 フレームの合成。プレビューと書き出しの両方がこれを使うので、見た目が一致する
import { mediaOf, kindOf } from './model.js';
import { valueAt, itemsAt, base, cameraAt, cameraClip, camFor } from './anim.js';
import { nudge, nudges, resized } from './clipanim.js';
import { drawLine, drawWave, OPEN } from './shapes.js';
import { particlesAt, drawParticles } from './particles.js';
import { freshSound } from './sound.js';
import { puppet, hasLayer } from './puppet.js';
import { drawDeco } from './deco.js';
import { isEndless, isActing, bareOf, tile } from './endless.js';
import { picOf } from './flip.js';
import { celAt, celImage } from './cels.js';
import { swaysAt, bend } from './sway.js';
import { boilAt, BOIL_KINDS } from './boil.js';
import { hasAnchor, anchorOf, shiftOf, markOf } from './anchor.js';
import { rigMat, rigMoves, giveSize, grow, at6 } from './rig.js';
import { gradeAt, toneBytes } from './grade.js';
import { parseRuby, layRuby } from './ruby.js';
import { warp, shiver, effect, luma, tint, mul, from2d, turn, toQuad, apply } from './gl.js';
import { animated, textMove, spans, rank } from './textanim.js';

export const BLENDS = { 'source-over': '通常', lighter: '加算', screen: 'スクリーン', multiply: '乗算', overlay: 'オーバーレイ', 'soft-light': 'ソフトライト', darken: '比較（暗）', lighten: '比較（明）', difference: '差の絶対値' };
// テキストとボイス（字幕つきの声）は同じ描き方
export const isText = (c) => c.type === 'text' || c.type === 'voice';
const canvas = (w, h) => new OffscreenCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)));
const ruler = canvas(1, 1).getContext('2d');

// ---- テキスト
// family: 途中で変えたフォント。無ければクリップのフォント
const fontOf = (c, size, family) => `${c.italic ? 'italic ' : ''}${c.bold ? 'bold ' : ''}${size}px "${String(family || c.font || 'Yu Gothic UI').replace(/["\\]/g, '')}", "Yu Gothic UI", "Meiryo", sans-serif`;
// 幅に収まるように折り返す。英単語は途中で切らず、句読点や小さい文字は行の頭に置かない
// keep: ふりがなの付いた所（[始まり, 終わり]）。途中では切らない。width(文字, 行の中の場所) → 幅
function wrapLine(s, max, width, keep) {
  const out = [], words = []; let cur = '', at = 0, from = 0, now = 0;
  for (const [a, b] of [...keep, [s.length, s.length]]) { words.push(...(s.slice(at, a).match(/[!-~]+|[^!-~]/gu) || [])); if (b > a) words.push(s.slice(a, b)); at = b; }
  for (const w of words) {
    if (cur && width(cur + w, from) > max && !/^[、。，．,.!?！？」』）)】〉》ーぁぃぅぇぉっゃゅょァィゥェォッャュョ…]/u.test(w)) { out.push(cur.trimEnd()); cur = w.trimStart(); from = now + w.length - cur.length; } else cur += w;
    now += w.length;
  }
  return [...out, cur];
}
const layouts = new Map();
export function resetText() { layouts.clear(); cache.clear(); } // フォントが増えたとき
function textLayout(c, t) {
  const size = valueAt(c, 'size', t), gap = valueAt(c, 'spacing', t), line = valueAt(c, 'line', t), wrap = valueAt(c, 'wrap', t), small = (size * valueAt(c, 'rubyS', t)) / 100, font = fontOf(c, size);
  const key = `${font}|${gap}|${line}|${wrap}|${!!c.bg}|${small}|${c.text}`;
  let L = layouts.get(key);
  if (L) return L;
  const { s: plain, marks, fonts } = parseRuby(c.text), lines = []; let from = 0;
  // plain の a〜b を、フォントの変わり目で分ける
  const runs = (a, b) => { if (!fonts) return [{ a, b }]; const l = []; let at = a, f = ''; for (const q of fonts) { if (q.at >= b) break; if (q.at > at) { l.push({ a: at, b: q.at, f }); at = q.at; } f = q.font; } if (at < b) l.push({ a: at, b, f }); return l; };
  const wide = (a, b) => { ruler.letterSpacing = `${gap}px`; let w = 0; for (const r of runs(a, b)) { ruler.font = r.f ? fontOf(c, size, r.f) : font; w += ruler.measureText(plain.slice(r.a, r.b)).width; } return w; };
  const lh = (size * line) / 100, width = (s, at) => Math.max(0, wide(at, at + s.length) - (s ? gap : 0));
  for (const s of plain.split('\n')) {
    const keep = marks.filter((m) => m.at >= from && m.at < from + s.length).map((m) => [m.at - from, m.at - from + m.len]); let at = 0;
    for (const q of wrap > 0 && width(s, from) > wrap ? wrapLine(s, Math.max(size, wrap), (q, i) => width(q, from + i), keep) : [s]) { at = Math.max(0, s.indexOf(q, at)); lines.push({ s: q, w: width(q, from + at), at: from + at }); at += q.length; }
    from += s.length + 1;
  }
  // 途中でフォントが変わる行は、フォントごとに分けて描く。{ at, s, x, f }（at と x は行の頭から）
  if (fonts) for (const l of lines) l.runs = runs(l.at, l.at + l.s.length).map((r) => ({ at: r.a - l.at, s: plain.slice(r.a, r.b), x: wide(l.at, r.a), f: r.f }));
  // ふりがなの場所（行の左はしから）。ある文では、どの行にも同じだけ場所を空ける
  for (const l of marks.length ? lines : []) {
    const own = marks.filter((m) => m.at >= l.at && m.at + m.len <= l.at + l.s.length).map((m) => ({ yomi: m.yomi, f: runs(m.at, m.at + 1)[0].f, chars: [...seg.segment(l.s.slice(m.at - l.at, m.at - l.at + m.len))].map((q) => { const a = m.at - l.at + q.index, x = wide(l.at, l.at + a); return { at: a, x, w: wide(l.at, l.at + a + q.segment.length) - x - gap }; }) }));
    if (!own.length) continue; ruler.letterSpacing = '0px'; l.ruby = own.flatMap((m) => { ruler.font = fontOf(c, small, m.f); return layRuby(m.chars, m.yomi, (s) => ruler.measureText(s).width, small).map((q) => (m.f ? { ...q, f: m.f } : q)); });
  }
  const pad = c.bg ? size * 0.25 : 0;
  const rh = marks.length ? small : 0;
  L = { size, gap, lh, rh, small, lines, pad, adv: (l, n) => wide(l.at, l.at + n), w: Math.max(1, ...lines.map((l) => l.w)) + pad * 2, h: (lh + rh) * lines.length + pad * 2, y: (i) => pad + (lh + rh) * i + rh + lh / 2 };
  if (layouts.size > 300) layouts.clear();
  layouts.set(key, L);
  return L;
}
// 縁と塗り。縁は外側のものから { color, w }。塗りは行ごとのグラデーションにできる
const edgeOf = (c, t) => valueAt(c, 'strokeW', t) + valueAt(c, 'st2W', t) + valueAt(c, 'st3W', t);
function penOf(g, c, t, L) {
  const a = valueAt(c, 'strokeW', t), b = valueAt(c, 'st2W', t), d = valueAt(c, 'st3W', t), rows = new Map(), lines = [];
  if (d > 0) lines.push({ color: c.st3 || '#000000', w: a + b + d }); if (b > 0) lines.push({ color: c.st2 || '#ffffff', w: a + b }); if (a > 0) lines.push({ color: c.stroke || '#000000', w: a });
  return { lines, fill: (row) => {
    if (!c.tg2) return c.color || '#ffffff'; let f = rows.get(row); if (f) return f;
    const r = (valueAt(c, 'tgA', t) * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r), w = Math.max(1, L.w - L.pad * 2), h = L.size * 0.9, k = (Math.abs(cs) * w + Math.abs(sn) * h) / 2, x = L.w / 2, y = L.y(row);
    f = g.createLinearGradient(x - cs * k, y - sn * k, x + cs * k, y + sn * k); f.addColorStop(0, c.color || '#ffffff'); if (c.tg3) f.addColorStop(0.5, c.tg3); f.addColorStop(1, c.tg2); rows.set(row, f); return f;
  } };
}
// ふりがなを描く。letters: [{ s, x, w }]、edge: 縁の太さ（塗るときは 0）
function drawRuby(g, c, L, letters, x0, y, edge, color) {
  g.save(); g.font = fontOf(c, L.small); g.letterSpacing = '0px'; g.textAlign = 'center'; const Y = y - L.size / 2 - L.small * 0.55;
  for (const q of letters) { g.font = fontOf(c, L.small, q.f); if (edge) { g.strokeStyle = color; g.lineWidth = edge * 2 * Math.min(1, (L.small / L.size) * 1.3); g.strokeText(q.s, x0 + q.x, Y, q.w * 1.001); } else { g.fillStyle = color; g.fillText(q.s, x0 + q.x, Y, q.w * 1.001); } }
  g.restore();
}
function drawText(g, c, t, L) {
  if (c.bg) { g.fillStyle = c.bg; g.beginPath(); g.roundRect(0, 0, L.w, L.h, L.size * 0.12); g.fill(); }
  g.font = fontOf(c, L.size);
  g.letterSpacing = `${L.gap}px`;
  g.textBaseline = 'middle'; g.lineJoin = 'round';
  const total = L.lines.reduce((n, l) => n + [...l.s].length, 0), pen = penOf(g, c, t, L);
  const all = Math.round((total * valueAt(c, 'reveal', t)) / 100);
  for (const pass of [...pen.lines, null]) {
    let left = all;
    L.lines.forEach((l, i) => {
      const ch = [...l.s], s = ch.slice(0, Math.max(0, left)).join('');
      left -= ch.length;
      if (!s) return;
      const x = L.pad + (c.align === 'left' ? 0 : c.align === 'right' ? 1 : 0.5) * (L.w - L.pad * 2 - l.w), y = L.y(i);
      if (l.ruby) drawRuby(g, c, L, l.ruby.filter((q) => q.at < s.length), x, y, pass?.w || 0, pass?.color || pen.fill(i));
      if (pass) { g.strokeStyle = pass.color; g.lineWidth = pass.w * 2; } else g.fillStyle = pen.fill(i);
      const put = (q, X) => (pass ? g.strokeText(q, X, y) : g.fillText(q, X, y));
      if (!l.runs) return put(s, x);
      for (const r of l.runs) if (r.at < s.length) { g.font = fontOf(c, L.size, r.f); put(r.s.slice(0, s.length - r.at), x + r.x); }
      g.font = fontOf(c, L.size);
    });
  }
}

// ---- 文字のアニメ。1 文字ずつ、動きを掛けて描く
const seg = new Intl.Segmenter('ja', { granularity: 'grapheme' }), words = new Intl.Segmenter('ja', { granularity: 'word' });
// 文字ごとの場所と、何番目の文字・ことば・行か
function charsOf(c, L) {
  if (L.chars?.align === c.align) return L.chars;
  const list = [], box = { char: [], word: [], line: [] }; let n = 0, word = -1, line = -1;
  L.lines.forEach((l, row) => {
    const x0 = L.pad + (c.align === 'left' ? 0 : c.align === 'right' ? 1 : 0.5) * (L.w - L.pad * 2 - l.w), y = L.y(row), starts = new Set();
    for (const s of words.segment(l.s)) if (s.isWordLike || !s.index) starts.add(s.index); // 記号は前のことばに付ける
    let x = 0, fresh = true;
    for (const { segment: s, index } of seg.segment(l.s)) {
      const to = L.adv(l, index + s.length), at = n; n += [...s].length;
      if (starts.has(index)) fresh = true;
      if (s.trim()) {
        if (!list.length || list.at(-1).row !== row) line++;
        if (fresh) word++; fresh = false;
        const q = { s, x: x0 + x, y, w: Math.max(1, to - x - L.gap), n: at, row, x0, f: l.runs?.findLast((r) => r.at <= index)?.f || '', ruby: l.ruby?.filter((r) => r.at === index), id: { char: list.length, word, line } };
        for (const u of ['char', 'word', 'line']) { const b = box[u][q.id[u]] ||= [Infinity, y, -Infinity]; b[0] = Math.min(b[0], q.x); b[2] = Math.max(b[2], q.x + q.w); }
        list.push(q);
      }
      x = to;
    }
  });
  return L.chars = { align: c.align, list, total: n, box, count: { char: list.length, word: word + 1, line: line + 1 } };
}
// テキストをばらすための、まとまりごとの文字と場所（クリップの中心から）。unit: char / word / line
// 1 文字ずつ出る動きが付いていれば、出るのが遅れるフレーム数を late、先に消えるフレーム数を early に入れる
export function partsOf(p, c, t, unit = 'char') {
  const L = textLayout(c, t), C = charsOf(c, L), of = new Map();
  for (const q of C.list) { const k = q.id[unit], o = of.get(k), yomi = q.ruby?.map((r) => r.s).join(''), s = (q.f === (o?.f || '') ? '' : q.f ? `<font=${q.f}>` : '</font>') + (yomi ? `{${q.s}|${yomi}}` : q.s); if (o) { o.s += ' '.repeat(Math.max(0, q.n - o.to)) + s; o.x1 = q.x + q.w; } else of.set(k, { s, x0: q.x, x1: q.x + q.w, y: q.y, n: q.n, ids: [] }); if (yomi) of.get(k).up = L.rh / 2; of.get(k).f = q.f; of.get(k).to = q.n + [...q.s].length; of.get(k).ids.push(q.id); }
  const sp = spans(c, C.count), turn = (s, ids) => ids.map((id) => rank(id[s.a.unit], s.n, s.a.order));
  const shown = (n) => { if (!c.keys?.reveal?.length) return 0; for (let f = 0; f < c.dur; f++) if (Math.round((C.total * valueAt(c, 'reveal', f)) / 100) > n) return f; return 0; };
  return { w: L.w, h: L.h, size: L.size, gap: L.gap, spans: sp, list: [...of.values()].map((o) => ({ s: o.s, x: (o.x0 + o.x1 - L.w) / 2, y: o.y - L.h / 2 - (o.up || 0), li: o.ids[0], late: shown(o.n) + (sp.in ? Math.min(...turn(sp.in, o.ids)) * sp.in.gap : 0), early: sp.out ? Math.max(0, sp.out.all - sp.out.dur - Math.max(...turn(sp.out, o.ids)) * sp.out.gap) : 0 })) };
}
let glyph;
function moveText(p, c, t, k, L) {
  const C = charsOf(c, L), now = textMove(c, t, c.start + t, p.fps, L.size, C.count);
  if (!now) return null;
  const sw = edgeOf(c, t), all = Math.round((C.total * valueAt(c, 'reveal', t)) / 100), side = sw + L.size * 0.35, out = [];
  let over = 0;
  for (const q of C.list) {
    if (q.n >= all) break;
    let m = [1, 0, 0, 1, 0, 0], a = 1, blur = 0, color;
    for (const d of now.move(q.id)) {
      const b = C.box[d.unit][q.id[d.unit]], px = (b[0] + b[2]) / 2, py = b[1], r = ((d.r || 0) * Math.PI) / 180, s = d.s ?? 1, sx = s * (d.sx ?? 1), cs = Math.cos(r), sn = Math.sin(r);
      const o = [cs * sx, sn * sx, -sn * s, cs * s, 0, 0]; o[4] = px + (d.x || 0) - o[0] * px - o[2] * py; o[5] = py + (d.y || 0) - o[1] * px - o[3] * py;
      m = [o[0] * m[0] + o[2] * m[1], o[1] * m[0] + o[3] * m[1], o[0] * m[2] + o[2] * m[3], o[1] * m[2] + o[3] * m[3], o[0] * m[4] + o[2] * m[5] + o[4], o[1] * m[4] + o[3] * m[5] + o[5]];
      a *= d.a ?? 1; blur += d.b || 0; color ||= d.color;
    }
    if (a <= 0.002 || Math.abs(m[0] * m[3] - m[1] * m[2]) < 1e-6) continue;
    const edge = side + blur * 2.5;
    for (const [x, y] of [[q.x - edge, q.y - L.lh / 2 - L.rh - edge], [q.x + q.w + edge, q.y - L.lh / 2 - L.rh - edge], [q.x - edge, q.y + L.lh / 2 + edge], [q.x + q.w + edge, q.y + L.lh / 2 + edge]]) {
      const X = m[0] * x + m[2] * y + m[4], Y = m[1] * x + m[3] * y + m[5]; over = Math.max(over, -X, -Y, X - L.w, Y - L.h);
    }
    out.push({ q, m, a: Math.min(1, a), blur, color });
  }
  const pad = Math.ceil(side), step = L.size, ex = Math.max(0, Math.ceil((over - pad) / step)) * step, rim = pad + ex; // はみ出すぶんだけ、まわりを広げる
  const res = Math.min(1.3 ** Math.ceil(Math.log(Math.max(0.05, k)) / Math.log(1.3)), 4096 / (L.w + rim * 2), 4096 / (L.h + rim * 2));
  const [img, g] = stage(6, (L.w + rim * 2) * res, (L.h + rim * 2) * res);
  const style = (o) => { o.font = fontOf(c, L.size); o.letterSpacing = '0px'; o.textBaseline = 'middle'; o.lineJoin = 'round'; };
  // 1 文字分（ふりがなも）。pass が無ければ塗る
  const mark = (o, pen, { q, color }, pass) => { if (q.ruby?.length) drawRuby(o, c, L, q.ruby, q.x0, q.y, pass?.w || 0, pass?.color || color || pen.fill(q.row)); o.font = fontOf(c, L.size, q.f); if (pass) { o.strokeStyle = pass.color; o.lineWidth = pass.w * 2; o.strokeText(q.s, q.x, q.y); } else { o.fillStyle = color || pen.fill(q.row); o.fillText(q.s, q.x, q.y); } };
  g.save(); g.scale(res, res); g.translate(rim, rim); style(g);
  if (c.bg) { g.globalAlpha = now.back; g.fillStyle = c.bg; g.beginPath(); g.roundRect(0, 0, L.w, L.h, L.size * 0.12); g.fill(); g.globalAlpha = 1; }
  const solid = out.filter((o) => o.a >= 0.999 && o.blur < 0.3);
  const each = (o, fn) => { g.save(); g.transform(...o.m); fn(); g.restore(); };
  const pen = penOf(g, c, t, L); for (const pass of [...pen.lines, null]) for (const o of solid) each(o, () => mark(g, pen, o, pass));
  // 薄い文字とぼけた文字は、縁と重なって濃くならないように、別に描いてから置く
  for (const o of out) if (!solid.includes(o)) {
    const w = Math.ceil((o.q.w + side * 2) * res), h = Math.ceil((L.lh + L.rh + side * 2) * res);
    if (!glyph || glyph.width < w || glyph.height < h) glyph = canvas(Math.max(w, glyph?.width || 0), Math.max(h, glyph?.height || 0));
    const j = glyph.getContext('2d');
    j.setTransform(1, 0, 0, 1, 0, 0); j.clearRect(0, 0, glyph.width, glyph.height); j.scale(res, res); j.translate(side - o.q.x, side + L.lh / 2 + L.rh - o.q.y); style(j);
    const own = penOf(j, c, t, L); for (const pass of [...own.lines, null]) mark(j, own, o, pass);
    each(o, () => { g.globalAlpha = o.a; if (o.blur >= 0.3) g.filter = `blur(${o.blur * res}px)`; g.drawImage(glyph, 0, 0, w, h, o.q.x - side, o.q.y - L.lh / 2 - L.rh - side, w / res, h / res); });
  }
  g.restore();
  return { img, pad: rim, ex, res, w: L.w, h: L.h };
}

// ---- 図形
function shapePath(g, c, w, h, r) {
  const poly = (pts) => { pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * w, y * h)); g.closePath(); };
  const ring = (n, inner) => Array.from({ length: inner ? n * 2 : n }, (_, i) => {
    const a = (i / (inner ? n * 2 : n)) * Math.PI * 2 - Math.PI / 2, k = inner && i % 2 ? inner : 1;
    return [0.5 + 0.5 * k * Math.cos(a), 0.5 + 0.5 * k * Math.sin(a)];
  });
  g.beginPath();
  if (c.shape === 'ellipse') g.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (c.shape === 'triangle') poly([[0.5, 0], [1, 1], [0, 1]]);
  else if (c.shape === 'star') poly(ring(5, 0.45));
  else if (c.shape === 'hexagon') poly(ring(6));
  else if (c.shape === 'arrow') poly([[0, 0.3], [0.6, 0.3], [0.6, 0], [1, 0.5], [0.6, 1], [0.6, 0.7], [0, 0.7]]);
  else if (c.shape === 'heart') { g.moveTo(w / 2, h); g.bezierCurveTo(-w * 0.35, h * 0.45, w * 0.12, -h * 0.25, w / 2, h * 0.22); g.bezierCurveTo(w * 0.88, -h * 0.25, w * 1.35, h * 0.45, w / 2, h); g.closePath(); }
  else g.roundRect(0, 0, w, h, (r / 100) * Math.min(w, h) / 2);
}

// 折り返したあとの、行ごとの文字
export const linesOf = (c) => textLayout(c, 0).lines.map((l) => l.s);

// 拡大率 100% のときの大きさ（プロジェクトの px）
export function sizeOf(p, c, t) {
  if (isText(c)) { const L = textLayout(c, t); return { w: L.w, h: L.h, L }; }
  if (c.type === 'draw') return { w: c.cw, h: c.ch };
  if (['shape', 'particle', 'wave', 'deco'].includes(c.type)) return { w: valueAt(c, 'w', t), h: valueAt(c, 'h', t) };
  if (c.type === 'group') return { w: c.pw, h: c.ph };
  if (c.type === 'card') return { w: p.width, h: p.height };
  const m = c.type === 'flip' ? picOf(p, c, t) || p : mediaOf(p, c), s = Math.min(p.width / m.width, p.height / m.height); // 絵がないときは画面の大きさ
  return { w: m.width * s, h: m.height * s };
}
giveSize(sizeOf);
// 画面上の枠（つかんで動かす表示用）
export function boxOf(p, c, t) {
  const s = sizeOf(p, c, t), n = nudge(p, c, t), k = (valueAt(c, 'scale', t) / 100) * n.scale, rot = ((valueAt(c, 'rotation', t) + n.rot) * Math.PI) / 180, [ax, ay] = shiftOf(c, anchorOf(c, t, s.w, s.h), k * n.sx, k * n.sy, rot);
  return { x: p.width / 2 + valueAt(c, 'x', t) + n.x + (c.px || 0) + ax, y: p.height / 2 + valueAt(c, 'y', t) + n.y + (c.py || 0) + ay, w: s.w * k * n.sx, h: s.h * k * n.sy, rot };
}
// アンカーポイントの、画面での場所。rest は、自動のゆれなどを入れない場所
export function pivotOf(p, c, t, rest) {
  const s = sizeOf(p, c, t), n = rest ? { x: 0, y: 0 } : nudge(p, c, t), [ax, ay] = markOf(c, anchorOf(c, t, s.w, s.h));
  return [p.width / 2 + valueAt(c, 'x', t) + n.x + (c.px || 0) + ax, p.height / 2 + valueAt(c, 'y', t) + n.y + (c.py || 0) + ay];
}
// アンカーを動かしても絵がずれないように合わせる、絵の真ん中の場所（自動のゆれや登場のアニメは入れない）
export function centerOf(p, c, t) {
  const s = sizeOf(p, c, t), a = anchorOf(c, t, s.w, s.h), k = valueAt(c, 'scale', t) / 100, kx = (k * valueAt(c, 'rsX', t)) / 100, ky = (k * valueAt(c, 'rsY', t)) / 100, rot = (valueAt(c, 'rotation', t) * Math.PI) / 180, [ax, ay] = shiftOf(c, a, kx, ky, rot), m = spinOf(p, c, t, s.w, s.h, k);
  const [x, y] = m ? apply(m, 0, 0) : [0, 0], X = x * kx * (c.flipH ? -1 : 1), Y = y * ky * (c.flipV ? -1 : 1), cs = Math.cos(rot), sn = Math.sin(rot);
  return [valueAt(c, 'x', t) + ax + X * cs - Y * sn, valueAt(c, 'y', t) + ay + X * sn + Y * cs];
}

// ---- 立体の回転と四隅の変形。クリップの中心を原点とした、拡大前の座標での 3x3 の行列。いらなければ null
const QUAD = ['qx0', 'qy0', 'qx1', 'qy1', 'qx2', 'qy2', 'qx3', 'qy3'];
// 立体の回転だけ。アンカーポイントを軸にする（箱を回す切り替えの間は、画面の真ん中）
export function spinOf(p, c, t, w, h, k, n, d) {
  const v = (id) => valueAt(c, id, t), rx = v('rx') + (n?.rx || 0) + (d?.rx || 0), ry = v('ry') + (n?.ry || 0) + (d?.ry || 0);
  if (!rx && !ry) return null;
  const far = v('persp') ? (p.height * 150) / v('persp') / Math.max(1e-4, k) : 0, m = turn(rx, ry, far, (d?.pivot || 0) / Math.max(1e-4, k)), a = d?.pivot ? null : anchorOf(c, t, w, h);
  return a ? mul(mul([1, 0, a[0], 0, 1, a[1], 0, 0, 1], m), [1, 0, -a[0], 0, 1, -a[1], 0, 0, 1]) : m;
}
export function deepOf(p, c, t, w, h, k, n, d) {
  const q = QUAD.map((id) => valueAt(c, id, t) / 100), bent = q.some((x) => x);
  let m = spinOf(p, c, t, w, h, k, n, d);
  if (!m && !bent) return null;
  m ||= [1, 0, 0, 0, 1, 0, 0, 0, 1];
  if (bent) { const z = toQuad(w, h, [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, y], i) => [(x + q[i * 2]) * w, (y + q[i * 2 + 1]) * h])); if (z) m = mul(m, z); }
  return m;
}
// 画面上の四隅（左上から時計回り）。立体や変形も入れた、つかんで動かす表示用
export function cornersOf(p, c, t) {
  const b = boxOf(p, c, t), s = sizeOf(p, c, t), n = nudge(p, c, t), k = (valueAt(c, 'scale', t) / 100) * n.scale, m = deepOf(p, c, t, s.w, s.h, k, n), cs = Math.cos(b.rot), sn = Math.sin(b.rot), fx = c.flipH ? -1 : 1, fy = c.flipV ? -1 : 1;
  const at = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { let x = (i * s.w) / 2, y = (j * s.h) / 2; if (m) [x, y] = apply(m, x, y); x *= k * n.sx * fx; y *= k * n.sy * fy; return [b.x + x * cs - y * sn, b.y + x * sn + y * cs]; });
  return Object.assign(at, { bent: !!m });
}
// テキストと図形は一度絵にしてから使う（縁・影・半透明が重なって濃くならないように）
const cache = new Map();
function vector(p, c, t, k) {
  const { w, h, L } = sizeOf(p, c, t);
  if (isText(c) && animated(c)) { const m = moveText(p, c, t, k, L); if (m) return m; }
  if (c.type === 'card') return { img: c.img, pad: 0, res: c.img.width / w, w, h };
  if (c.type === 'draw') { const img = celImage(c, c.cels[celAt(p, c, t)]); return { img, pad: 0, res: img.width / w, w, h }; }
  if (c.type === 'particle' || c.type === 'wave' || c.type === 'deco') { // 毎コマ変わるので覚えない
    const res = Math.min(k, 4096 / w, 4096 / h), [img, g] = stage(7, w * res, h * res);
    g.save(); g.scale(res, res);
    if (c.type === 'deco') drawDeco(g, p, c, t, w, h);
    else if (c.type === 'wave') drawWave(g, p, c, Math.floor(c.start + t + 1e-6), w, h);
    else { const u = p.height / 1080; g.translate(w / 2, h / 2); g.scale(u, u); drawParticles(g, c, particlesAt(c, (t + (c.lead || 0)) / p.fps, w / u, h / u), c.ptColor); }
    g.restore();
    return { img, pad: 0, res, w, h };
  }
  const line = c.type === 'shape' && OPEN.includes(c.shape);
  const sw = valueAt(c, 'strokeW', t), pad = Math.ceil(isText(c) ? edgeOf(c, t) + L.size * 0.35 : line ? sw * 2.5 + 1 : sw / 2 + 1);
  // 拡大のたびに描き直さないよう、細かさは段階で上げる
  const res = Math.min(1.3 ** Math.ceil(Math.log(Math.max(0.05, k)) / Math.log(1.3)), 4096 / (w + pad * 2), 4096 / (h + pad * 2));
  const ids = isText(c) ? ['size', 'spacing', 'line', 'wrap', 'reveal', 'strokeW', 'rubyS', 'st2W', 'st3W', 'tgA'] : ['w', 'h', 'strokeW', 'radius', 'trimA', 'trimB', 'trimO'];
  const key = JSON.stringify([c.type, c.text, c.font, c.bold, c.italic, c.align, c.color, c.stroke, c.st2, c.st3, c.tg2, c.tg3, c.bg, c.shape, c.fill, c.dash, c.headA, c.headB, c.path, res, ...ids.map((i) => valueAt(c, i, t))]);
  let r = cache.get(key);
  if (r) cache.delete(key);
  else {
    const img = canvas((w + pad * 2) * res, (h + pad * 2) * res), g = img.getContext('2d');
    g.scale(res, res); g.translate(pad, pad);
    if (isText(c)) drawText(g, c, t, L);
    else {
      const a = valueAt(c, 'trimA', t), b = valueAt(c, 'trimB', t), part = b - a < 100;
      if (!line) shapePath(g, c, w, h, valueAt(c, 'radius', t));
      if (c.fill && !line) { g.globalAlpha = part ? Math.max(0, (b - a - 70) / 30) : 1; g.fillStyle = c.fill; g.fill(); g.globalAlpha = 1; } // 線を描いている途中の塗りは、終わりぎわにふわっと出す
      if (line || part || c.dash) drawLine(g, c, w, h, { a, b, off: valueAt(c, 'trimO', t), sw, color: c.stroke || '#ffffff', r: valueAt(c, 'radius', t) });
      else if (sw > 0) { g.strokeStyle = c.stroke || '#ffffff'; g.lineWidth = sw; g.lineJoin = 'round'; g.stroke(); }
    }
    r = { img, pad, res, w, h };
  }
  cache.set(key, r); // 最近使ったものを後ろへ
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  return r;
}

// ---- クロマキー（指定の色を透明にする）
let gl;
function chroma(img, w, h, color, tol, soft) {
  if (!gl) {
    const cv = canvas(w, h), G = cv.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true });
    const sh = (t, s) => { const o = G.createShader(t); G.shaderSource(o, s); G.compileShader(o); return o; };
    const pr = G.createProgram();
    G.attachShader(pr, sh(G.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x,1.-a.y);gl_Position=vec4(a*2.-1.,0,1);}'));
    G.attachShader(pr, sh(G.FRAGMENT_SHADER, `precision mediump float;varying vec2 v;uniform sampler2D s;uniform vec3 k;uniform float t,f;
      vec2 cc(vec3 c){return vec2(-.169*c.r-.331*c.g+.5*c.b,.5*c.r-.419*c.g-.081*c.b);}
      void main(){vec4 c=texture2D(s,v);vec3 q=c.a>0.?c.rgb/c.a:c.rgb;float d=distance(cc(q),cc(k));float a=smoothstep(t,t+f+.001,d);
      float m=max(k.r,max(k.g,k.b));
      if(k.g==m)q.g=mix(min(q.g,max(q.r,q.b)),q.g,smoothstep(t+f,t+f+.2,d));else if(k.b==m)q.b=mix(min(q.b,max(q.r,q.g)),q.b,smoothstep(t+f,t+f+.2,d));
      gl_FragColor=vec4(q,1.)*a*c.a;}`));
    G.linkProgram(pr); G.useProgram(pr);
    G.bindBuffer(G.ARRAY_BUFFER, G.createBuffer());
    G.bufferData(G.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), G.STATIC_DRAW);
    G.enableVertexAttribArray(0); G.bindAttribLocation(pr, 0, 'a'); G.vertexAttribPointer(G.getAttribLocation(pr, 'a'), 2, G.FLOAT, false, 0, 0);
    G.bindTexture(G.TEXTURE_2D, G.createTexture());
    for (const [a, b] of [[G.TEXTURE_WRAP_S, G.CLAMP_TO_EDGE], [G.TEXTURE_WRAP_T, G.CLAMP_TO_EDGE], [G.TEXTURE_MIN_FILTER, G.LINEAR]]) G.texParameteri(G.TEXTURE_2D, a, b);
    G.pixelStorei(G.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl = { cv, G, u: (n) => G.getUniformLocation(pr, n) };
  }
  const { cv, G, u } = gl;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  G.viewport(0, 0, w, h);
  G.texImage2D(G.TEXTURE_2D, 0, G.RGBA, G.RGBA, G.UNSIGNED_BYTE, img);
  G.uniform3fv(u('k'), [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255));
  G.uniform1f(u('t'), (tol / 100) * 0.7); G.uniform1f(u('f'), (soft / 100) * 0.5);
  G.drawArrays(G.TRIANGLE_STRIP, 0, 4);
  return cv;
}

const stages = [];
function stage(i, w, h) {
  const s = stages[i] ||= canvas(w, h);
  w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h));
  if (s.width !== w || s.height !== h) { s.width = w; s.height = h; }
  const g = s.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.imageSmoothingEnabled = true; g.clearRect(0, 0, w, h);
  return [s, g];
}

// 勢いのある切り替え。前半は前のクリップ、後半は次のクリップが動き、いちばん速いところで入れ替わる
const RUSH = Object.fromEntries(['zoomFly', 'zoomBack', 'whipL', 'whipR', 'whipU', 'whipD', 'twirl', 'glitch', 'flash', 'pixel', 'flipX', 'flipY', 'cube'].map((k) => [k, 1]));
function rush(d, p, type, role, k, prev, over) {
  const W = p.width, H = p.height, two = role === 'under' || (role === 'in' && prev), going = role === 'in' ? 1 : -1; // going: 1 = 来る側、-1 = 去る側
  if (type === 'cube') { const e = k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2, a = role === 'under' ? -90 * e : going * 90 * (1 - e); d.ry += a; d.pivot = W / 2; if (Math.abs(a) >= 89.9) d.alpha = 0; return; }
  const u = role === 'under' ? Math.max(0, 1 - k * 2) : two ? Math.max(0, k * 2 - 1) : k; // 0 = 入れ替わるところ、1 = ふつう
  if (two) d.alpha *= role === 'under' ? +(k < 0.5) : +(k >= 0.5); else if (!type.startsWith('flip')) d.alpha *= Math.min(1, u * 2.5);
  const w = (1 - u) ** 2, view = (x, y, z, r) => { d.view = [x, y, z, r]; };
  if (type === 'zoomFly') { view(0, 0, going < 0 ? 1 + 2 * w : 1 / (1 + 1.6 * w), 0); d.zb += 1.3 * w; }
  else if (type === 'zoomBack') { view(0, 0, going < 0 ? 1 / (1 + 1.6 * w) : 1 + 2 * w, 0); d.zb += 1.3 * w; }
  else if (type === 'whipL') { view(going * W * w, 0, 1, 0); d.dx += W * 0.45 * w; }
  else if (type === 'whipR') { view(-going * W * w, 0, 1, 0); d.dx += W * 0.45 * w; }
  else if (type === 'whipU') { view(0, going * H * w, 1, 0); d.dy += H * 0.45 * w; }
  else if (type === 'whipD') { view(0, -going * H * w, 1, 0); d.dy += H * 0.45 * w; }
  else if (type === 'twirl') { view(0, 0, 1 + 0.25 * w, -going * 2.2 * w); d.sb += 1.1 * w; }
  else if (type === 'glitch') d.gl += 1.7 * (1 - u);
  else if (type === 'flash') d.wh += w;
  else if (type === 'pixel') d.cell += H * 0.14 * w;
  else if (type === 'flipX') d.ry += going * 90 * w;
  else if (type === 'flipY') d.rx += going * 90 * w;
}
// ---- 切り替えの見え方。k は 0（見えない）→ 1（完全に見える）
function transition(g, p, q, list, still) {
  const d = { x: 0, y: 0, scale: 1, rot: 0, alpha: 1, blur: 0, rx: 0, ry: 0, pivot: 0, gl: 0, zb: 0, sb: 0, dx: 0, dy: 0, wh: 0, cell: 0, view: null };
  for (const { role, type, k, over, prev } of list) {
    const e = 1 - (1 - k) ** 3, W = p.width, H = p.height;
    if (RUSH[type]) { rush(d, p, type, role, k, prev, over); continue; }
    if (role === 'under') {
      if (type === 'pushL') d.x -= W * e; else if (type === 'pushR') d.x += W * e;
      else if (type === 'black') d.alpha *= Math.max(0, 1 - 2 * k);
      else if (type === 'blur') { d.blur += k * W * 0.03; d.alpha *= still || over.type ? 1 - k : 1; }
      else if (still || over.type) d.alpha *= 1 - k; // 全画面でないものは、重ねるだけだと残って見えるので薄くする
      continue;
    }
    if (type === 'fade') d.alpha *= k;
    else if (type === 'black') d.alpha *= role === 'in' && prev ? Math.max(0, 2 * k - 1) : k;
    else if (type === 'slideL') d.x -= W * (1 - e); else if (type === 'slideR') d.x += W * (1 - e);
    else if (type === 'slideU') d.y -= H * (1 - e); else if (type === 'slideD') d.y += H * (1 - e);
    else if (type === 'pushL') d.x += W * (1 - e) * (role === 'out' ? -1 : 1); else if (type === 'pushR') d.x -= W * (1 - e) * (role === 'out' ? -1 : 1);
    else if (type === 'zoom') { d.scale *= 0.3 + 0.7 * e; d.alpha *= Math.min(1, k * 2); }
    else if (type === 'spin') { d.scale *= e; d.rot -= Math.PI * (1 - e); d.alpha *= Math.min(1, k * 2); }
    else if (type === 'blur') { d.blur += (1 - k) * W * 0.03; d.alpha *= k; }
    else {
      g.beginPath();
      const w = W * q, h = H * q;
      if (type === 'clock') { g.moveTo(w / 2, h / 2); g.arc(w / 2, h / 2, Math.hypot(w, h), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); g.closePath(); }
      else if (type === 'blind') for (let i = 0; i < 10; i++) g.rect(0, (h / 10) * i, w, (h / 10) * k);
      else if (type === 'split') g.rect((w / 2) * (1 - k), 0, w * k, h);
      else if (type === 'diag') { const s = (w + h) * k; g.moveTo(0, 0); g.lineTo(s, 0); g.lineTo(0, s); g.closePath(); }
      else if (type === 'wipeR') g.rect(0, 0, W * q * k, H * q);
      else if (type === 'wipeL') g.rect(W * q * (1 - k), 0, W * q * k, H * q);
      else if (type === 'wipeD') g.rect(0, 0, W * q, H * q * k);
      else if (type === 'circle') g.arc((W * q) / 2, (H * q) / 2, (Math.hypot(W, H) / 2) * q * k, 0, Math.PI * 2);
      g.clip();
    }
  }
  return d;
}

// ---- 画面と同じ大きさの作業用レイヤー。使い終わったら返して使い回す
const free = { false: [], true: [] };
function layer(like, deep = false) { // deep: 何枚も足し合わせるときに色がずれないよう、細かい精度で持つ
  const { width, height } = like.canvas;
  let g = free[deep].pop();
  if (!g) { const cv = canvas(width, height); g = (deep && cv.getContext('2d', { colorType: 'float16' })) || cv.getContext('2d'); g.deep = deep; }
  if (g.canvas.width !== width || g.canvas.height !== height) { g.canvas.width = width; g.canvas.height = height; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.clearRect(0, 0, width, height); g.solid = false;
  return g;
}
const done = (g) => { if (free[g.deep].length < 6) free[g.deep].push(g); };
function blit(g, src, { alpha = 1, op = 'source-over', filter = 'none' } = {}) {
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = alpha; g.globalCompositeOperation = op; g.filter = filter; g.drawImage(src.canvas, 0, 0); g.restore();
}

// ---- マスク。g の座標は、クリップの中心が原点・1 = プロジェクトの 1px
function maskPath(g, c, t, w, h) {
  const v = (id) => valueAt(c, id, t), mw = (v('maskW') / 100) * w, mh = (v('maskH') / 100) * h;
  g.translate((v('maskX') / 100) * w, (v('maskY') / 100) * h);
  g.rotate((v('maskR') * Math.PI) / 180);
  g.translate(-mw / 2, -mh / 2);
  if (c.mask === 'path') { g.beginPath(); (c.maskPath || []).forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * mw, y * mh)); g.closePath(); } else shapePath(g, { shape: c.mask }, mw, mh, 0);
}
function applyMask(g, c, t, w, h, zoom, place) {
  const m = layer(g), soft = valueAt(c, 'maskF', t) * zoom;
  if (soft > 0.3) m.filter = `blur(${soft / 2}px)`;
  place(m); maskPath(m, c, t, w, h);
  m.fillStyle = '#fff'; m.fill();
  blit(g, m, { op: c.maskInv ? 'destination-out' : 'destination-in' });
  done(m);
}

function effects(c, t, q, extra = 0, n = {}) {
  const v = (id) => valueAt(c, id, t) + (id === 'bright' ? n.bright || 0 : id === 'hue' ? n.hue || 0 : 0), f = [], blur = v('blur') * q + extra;
  for (const [id, fn, unit] of [['bright', 'brightness', '%'], ['contrast', 'contrast', '%'], ['sat', 'saturate', '%'], ['hue', 'hue-rotate', 'deg']]) if (v(id) !== base({}, id)) f.push(`${fn}(${v(id)}${unit})`);
  if (blur > 0.05) f.push(`blur(${blur}px)`);
  const color = f.join(' ');
  if (v('shadow') > 0) {
    const s = (v('shadowD') * q) / Math.SQRT2, rgb = [1, 3, 5].map((i) => parseInt((c.shadowColor || '#000000').slice(i, i + 2), 16));
    f.push(`drop-shadow(${s}px ${s}px ${v('shadowB') * q}px rgba(${rgb.join()},${v('shadow') / 100}))`);
  }
  const glow = Math.min(100, v('glow') + (n.glow || 0));
  return { filter: f.join(' ') || 'none', glow, glowFilter: `${color} blur(${(4 + glow * 0.3) * q}px)` };
}
// 動く効果（gl.js の effect に渡す値）。何も使っていなければ null。u は 1080p での 1px が canvas の何 px か
const FX = ['fxGl', 'fxRgb', 'fxWave', 'fxVhs', 'fxZoom', 'fxSpin', 'fxDir', 'fxTwist', 'fxBulge', 'fxNoise', 'fxVig'];
function lively(p, c, t, n, d, u, q) {
  const v = (id) => valueAt(c, id, t), on = FX.some((id) => v(id)), sec = (c.start + t) / p.fps;
  if (!on && !n.gl && !n.zb && !n.wh && !d.gl && !d.zb && !d.sb && !d.dx && !d.dy && !d.wh && !d.view && d.cell * q <= 1) return null;
  const a = (v('fxDirA') * Math.PI) / 180, l = v('fxDir') * u;
  return { unit: u, time: sec, seed: c.layer % 17, gl: v('fxGl') / 100 + n.gl + d.gl, rgb: v('fxRgb') * 0.4 * u, wave: v('fxWave') * 0.8 * u, wl: v('fxWaveL') * u, wp: (sec * v('fxWaveS') * Math.PI * 2) % (Math.PI * 200), vhs: v('fxVhs') / 100, zb: v('fxZoom') / 100 + n.zb + d.zb, sb: (v('fxSpin') / 100) * 1.2 + d.sb,
    dx: Math.cos(a) * l + d.dx * q, dy: Math.sin(a) * l + d.dy * q, twist: (v('fxTwist') / 100) * 6, bulge: (v('fxBulge') / 100) * 0.9, noise: (v('fxNoise') / 100) * 0.7, vig: v('fxVig') / 100, wh: n.wh + d.wh, cell: d.cell * q, view: d.view && [d.view[0] * q, d.view[1] * q, d.view[2], d.view[3]] };
}
// ---- 連続複製と残像。奥に描くものから順に返す。なければ null
function copies(p, it) {
  const { c, t } = it, v = (id) => valueAt(c, id, t), n = Math.round(v('rpN')), e = Math.round(v('ecN')), out = [];
  if (n <= 1 && !e) return null;
  const round = v('rpC') > 0 || c.keys?.rpC, gap = v('ecT');
  for (let i = n - 1; i >= 0; i--) {
    const j = c.rpMid ? i - (n - 1) / 2 : i, a = (i / n) * 360, m = { x: j * v('rpX'), y: j * v('rpY'), r: j * v('rpR'), s: (v('rpS') / 100) ** i, a: (v('rpO') / 100) ** i, dt: -i * v('rpT') * p.fps };
    if (round) { m.x += Math.sin((a * Math.PI) / 180) * v('rpC'); m.y -= Math.cos((a * Math.PI) / 180) * v('rpC'); if (!c.rpUp) m.r += a; }
    for (let q = Math.min(e, Math.floor(500 / n)); q >= 0; q--) { const dt = m.dt - q * gap; out.push({ ...it, t: t + dt, mod: { ...m, dt, a: m.a * (q ? (v('ecO') / 100) * (1 - q / (e + 1)) : 1) } }); }
  }
  return out;
}
const blendOf = (c) => (BLENDS[c.blend] ? c.blend : 'source-over');

// 四角 (x, y, w, h) を、端から v = [左, 上, 右, 下] の割合だけ消す。四角の外側も一緒に消す
function hide(g, v, x, y, w, h) {
  const B = 1e5;
  if (v[0]) g.clearRect(-B, -B, x + w * v[0] + B, B * 2);
  if (v[1]) g.clearRect(-B, -B, B * 2, y + h * v[1] + B);
  if (v[2]) g.clearRect(x + w * (1 - v[2]), -B, B, B * 2);
  if (v[3]) g.clearRect(-B, y + h * (1 - v[3]), B * 2, B);
}
const one1 = { x: 0, y: 0, r: 0, s: 1, a: 1, dt: 0 };
// getImage(clip) は video / 画像を返す。q はプロジェクトの px → canvas の px の倍率、z は外側のグループの拡大率
function drawCore(g, p, it, q, getImage, z, plain) {
  const { c, t, trans, mod = one1 } = it, v = (id) => valueAt(c, id, t);
  g.save();
  const d = transition(g, p, q, trans, (c.of || kindOf(p, c)) !== 'video');
  const n = nudge(p, c, t), alpha = Math.min(1, (v('opacity') / 100) * d.alpha * n.alpha * mod.a), k = (v('scale') / 100) * d.scale * n.scale * mod.s, op = plain ? 'source-over' : blendOf(c);
  // 端から広がる登場で隠す割合 [左, 上, 右, 下]。反転しているときは、画面で見た向きに合わせる
  const veil = n.cl || n.ct || n.cr || n.cb ? [c.flipH ? n.cr : n.cl, c.flipV ? n.cb : n.ct, c.flipH ? n.cl : n.cr, c.flipV ? n.ct : n.cb] : null;
  if (alpha <= 0 || k <= 0 || Math.abs(n.sx * n.sy) < 1e-5 || (veil && (veil[0] + veil[2] >= 1 || veil[1] + veil[3] >= 1))) { g.restore(); return; }
  const fine = k * (resized(c) ? Math.max(1, v('rsX') / 100, v('rsY') / 100) : 1); // 絵の細かさ。リサイズで伸ばすぶんも細かく描く
  const size = hasAnchor(c) && sizeOf(p, c, t), an = size && anchorOf(c, t, size.w, size.h), [ax, ay] = markOf(c, an);
  const place = (o) => {
    o.translate((p.width / 2 + v('x') + d.x + n.x + mod.x + (c.px || 0) + ax) * q, (p.height / 2 + v('y') + d.y + n.y + mod.y + (c.py || 0) + ay) * q);
    o.rotate(((v('rotation') + n.rot + mod.r) * Math.PI) / 180 + d.rot);
    o.scale(q * k * n.sx * (c.flipH ? -1 : 1), q * k * n.sy * (c.flipV ? -1 : 1));
    if (an) o.translate(-an[0], -an[1]);
  };
  const fx = effects(c, t, q * z, (d.blur + n.blur) * q * z, n), lv = lively(p, c, t, n, d, (q * z * p.height) / 1080, q), gr = gradeAt(p, c, t), T = g.getTransform();
  const W = g.canvas.width, H = g.canvas.height, spot = () => { g.save(); place(g); const m = g.getTransform(); g.restore(); return m; };
  // 動く効果を掛けてから、画面に置く。src は画面と同じ大きさの絵
  const put = (src, l, w, h) => {
    const keep = () => { if (src !== l.canvas) { l.setTransform(1, 0, 0, 1, 0, 0); l.clearRect(0, 0, W, H); l.drawImage(src, 0, 0); } }; // GPU の絵は、次に使う前に写す
    if (gr) { keep(); src = tint(l.canvas, gr, gr.tone && toneBytes(gr.tone)); }
    if (lv) {
      const m = spot(); keep();
      src = effect(l.canvas, { ...lv, cx: m.e, cy: m.f, rad: Math.max(1, (Math.hypot(w, h) / 2) * q * k * z) });
    }
    blit(g, { canvas: src }, { alpha, op, filter: fx.filter });
    if (fx.glow > 0) blit(g, { canvas: src }, { alpha: (alpha * fx.glow) / 100, op: 'lighter', filter: fx.glowFilter });
  };

  if (c.type === 'group') {
    const inner = (o) => { place(o); o.translate(-p.width / 2 - (c.px || 0), -p.height / 2 - (c.py || 0)); o.scale(1 / q, 1 / q); drawList(o, p, it.children, q, getImage, z * fine); };
    const deep = deepOf(p, c, t, c.pw, c.ph, k, n, d);
    if (alpha === 1 && op === 'source-over' && fx.filter === 'none' && !fx.glow && !c.mask && !lv && !gr && !deep && !veil && !it.children.some((k) => k.c.type === 'adjust')) { const m = g.mark; g.mark = null; inner(g); g.mark = m; } // 何も掛けないなら直接描く（速い）。mark は中身 1 つ分の範囲になってしまうので、書かせない
    else {
      const l = layer(g), base0 = g.getTransform();
      l.setTransform(base0); l.save(); inner(l); l.restore();
      if (c.mask) applyMask(l, c, t, c.pw, c.ph, q * k * z, (m) => { m.setTransform(base0); place(m); });
      if (veil) { l.save(); l.setTransform(base0); place(l); hide(l, veil, -c.pw / 2, -c.ph / 2, c.pw, c.ph); l.restore(); }
      let src = l.canvas;
      if (deep) { const m = spot(), M = from2d(m); src = warp(src, mul(mul(mul(M, deep), from2d(m.inverse())), [W, 0, 0, 0, H, 0, 0, 0, 1]), W, H); }
      put(src, l, c.pw, c.ph);
      done(l);
    }
    g.restore();
    return;
  }

  let img, w, h, pad = 0, fw, fh, ex = 0; const wide = isEndless(p, c);
  if (wide && c.type === 'deco') { ({ w, h } = sizeOf(p, c, t)); fw = w; fh = h; }
  else if (c.type && c.type !== 'flip') {
    const r = vector(p, c, t, q * fine * z);
    ({ img, pad, w, h } = r); ex = r.ex || 0; // ex: 文字のアニメがはみ出すために広げたぶん
    fw = img.width / r.res; fh = img.height / r.res; // 端数の切り上げで伸びないように、実際の絵の大きさを使う
  } else {
    img = mediaOf(p, c)?.psd ? puppet(p, c, c.start + t) : getImage(c, t);
    if (!img) { g.restore(); return; }
    ({ w, h } = sizeOf(p, c, t));
    fw = w; fh = h;
  }
  const hair = swaysAt(p, c, t, w, h)?.filter((l) => !l.on || !hasLayer(p, c, l.on)); // PSD のレイヤーを揺らす分は、puppet で済んでいる
  if (hair?.length) {
    const r = bend(img, -pad, -pad, fw, fh, hair, q * fine * z);
    if (r) { const [s, sg] = stage(6, r.cv.width, r.cv.height); sg.drawImage(r.cv, 0, 0); img = s; pad += r.m; ex += r.m; fw += r.m * 2; fh += r.m * 2; }
  }

  // 線のぷるぷる。画面に出る細かさの絵にしてから歪ませる。文字と図形は、はみ出すぶんだけまわりを広げる
  const boil = BOIL_KINDS.includes(kindOf(p, c)) && boilAt(p, c, t);
  if (boil) {
    const more = isText(c) || c.type === 'shape' ? Math.ceil(boil.amp * 1.4) + 1 : 0, bw = fw + more * 2, bh = fh + more * 2, e = q * fine * z, m = Math.min(1, 4096 / bw / e, 4096 / bh / e) * e;
    const [s, sg] = stage(8, Math.max(1, Math.round(bw * m)), Math.max(1, Math.round(bh * m))), mx = s.width / bw, my = s.height / bh;
    sg.imageSmoothingQuality = 'high'; sg.drawImage(img, more * mx, more * my, fw * mx, fh * my);
    const r = shiver(s, bw, bh, boil, !more); sg.clearRect(0, 0, s.width, s.height); sg.drawImage(r, 0, 0);
    img = s; pad += more; ex += more; fw = bw; fh = bh;
  }

  // 切り抜き・モザイク・クロマキーは、別の canvas で済ませてから置く
  let crop = ['cropL', 'cropT', 'cropR', 'cropB'].map((i) => v(i) / 100), radius = c.type === 'shape' || wide ? 0 : v('radius'); const mosaic = v('mosaic'), deep = deepOf(p, c, t, w, h, k, n, d);
  // どこまでも続く背景。いま映っている範囲だけを、もようや並べた絵でうめる
  if (wide) {
    const e = q * k * z;
    if (img && c.chroma) { const m = Math.min(1, 4096 / fw / e, 4096 / fh / e) * e, sw = Math.max(1, Math.round(fw * m)), sh = Math.max(1, Math.round(fh * m)); let [s, sg] = stage(0, sw, sh); sg.drawImage(img, 0, 0, sw, sh); const r = chroma(s, sw, sh, c.chroma, v('keyTol'), v('keySoft')); [s, sg] = stage(1, sw, sh); sg.drawImage(r, 0, 0); img = s; }
    // o の座標はクリップの真ん中が原点。box = [左, 上, 右, 下]
    const cut = crop, fill = (o, box, zoom, res) => { if (c.type !== 'deco') return tile(o, img, c.endless, { w, h, fw, fh, pad, crop: cut, box, res }); o.save(); o.translate(-w / 2, -h / 2); drawDeco(o, p, c, t, w, h, [box[0] + w / 2, box[1] + h / 2, box[2] + w / 2, box[3] + h / 2], zoom); o.restore(); };
    if (deep) { // 立体に傾けると果てまで見えるので、まわり 1.5 画面ぶんまでにする
      const m = Math.max(p.width, p.height) * 1.5, bw = w + m * 2, bh = h + m * 2, r = Math.min(e, 4096 / bw, 4096 / bh), [s, sg] = stage(9, bw * r, bh * r); sg.save(); sg.scale(r, r); sg.translate(w / 2 + m, h / 2 + m); fill(sg, [-w / 2 - m, -h / 2 - m, w / 2 + m, h / 2 + m], e / q, r); sg.restore();
      img = s; pad = ex = m; fw = bw; fh = bh; crop = [0, 0, 0, 0];
    } else {
      const blur = (v('blur') + d.blur + n.blur) * q * z, M = blur > 0.05 ? Math.min(600, Math.ceil(blur * 3)) : 0; // M: ぼかしても画面の端が透けないように、外側まで描く幅
      const look = (o, m) => { const [CW, CH] = [o.canvas.width, o.canvas.height]; o.save(); o.setTransform(new DOMMatrix().translate(m, m).multiply(T)); const T2 = o.getTransform(); place(o); const now = o.getTransform(), back = now.inverse(), at = [[0, 0], [CW, 0], [CW, CH], [0, CH]].map(([x, y]) => back.transformPoint({ x, y })), xs = at.map((a) => a.x), ys = at.map((a) => a.y), size = Math.sqrt(Math.abs(now.a * now.d - now.b * now.c)); fill(o, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], size / q, size); o.restore(); return T2; };
      if (!M && alpha === 1 && op === 'source-over' && fx.filter === 'none' && !fx.glow && !c.mask && !lv && !gr && mosaic < 1) { look(g, 0); g.restore(); return; } // 何も掛けないなら直接描く（速い）
      const l = layer(g), [s, sg] = M ? stage(9, W + M * 2, H + M * 2) : [l.canvas, l], base0 = look(sg, M);
      if (mosaic >= 1) { const u = (mosaic + 1) * e, [a, ag] = stage(2, s.width / u, s.height / u); ag.imageSmoothingQuality = 'high'; ag.drawImage(s, 0, 0, a.width, a.height); sg.clearRect(0, 0, s.width, s.height); sg.imageSmoothingEnabled = false; sg.drawImage(a, 0, 0, a.width, a.height, 0, 0, s.width, s.height); sg.imageSmoothingEnabled = true; }
      if (c.mask) applyMask(sg, c, t, w, h, e, (m) => { m.setTransform(base0); place(m); });
      if (M) { l.filter = `blur(${blur}px)`; l.drawImage(s, -M, -M); l.filter = 'none'; fx.filter = fx.filter.replace(/(^| )blur\([^)]*\)/, '').trim() || 'none'; fx.glowFilter = fx.glowFilter.replace(/(^| )blur\([^)]*\)(?= blur)/, '').trim(); }
      put(l.canvas, l, w, h); done(l); g.restore(); return;
    }
  }
  if (deep || veil || (c.chroma && !wide) || c.mask || crop.some((n) => n > 0) || radius > 0 || mosaic >= 1) {
    const e = q * fine * z, m = Math.min(1, 4096 / fw / e, 4096 / fh / e) * e, sw = Math.max(1, Math.round(fw * m)), sh = Math.max(1, Math.round(fh * m));
    let [s, sg] = stage(0, sw, sh);
    sg.drawImage(img, 0, 0, sw, sh);
    if (c.chroma && !wide) { const r = chroma(s, sw, sh, c.chroma, v('keyTol'), v('keySoft')); [s, sg] = stage(1, sw, sh); sg.drawImage(r, 0, 0); }
    if (mosaic >= 1) {
      const bw = Math.max(1, Math.round(fw / (mosaic + 1))), bh = Math.max(1, Math.round(fh / (mosaic + 1)));
      const [a, ag] = stage(2, bw, bh); ag.imageSmoothingQuality = 'high'; ag.drawImage(s, 0, 0, bw, bh);
      [s, sg] = stage(3, sw, sh); sg.imageSmoothingEnabled = false; sg.drawImage(a, 0, 0, bw, bh, 0, 0, sw, sh);
    }
    if (radius > 0 || crop.some((n) => n > 0)) {
      const [o, og] = stage(4, sw, sh);
      const ox = (ex / fw) * sw, oy = (ex / fh) * sh, iw = sw - ox * 2, ih = sh - oy * 2;
      const x = ox + crop[0] * iw, y = oy + crop[1] * ih, cw = Math.max(0, iw * (1 - crop[0] - crop[2])), ch = Math.max(0, ih * (1 - crop[1] - crop[3]));
      og.save(); og.beginPath(); og.roundRect(x, y, cw, ch, (radius / 100) * Math.min(cw, ch) / 2); og.clip(); og.drawImage(s, 0, 0); og.restore();
      s = o; sg = og;
    }
    if (c.mask) {
      const [mk, mg] = stage(5, sw, sh), soft = v('maskF') * m;
      mg.save();
      if (soft > 0.3) mg.filter = `blur(${soft / 2}px)`;
      mg.scale(sw / fw, sh / fh); mg.translate(w / 2 + pad, h / 2 + pad); maskPath(mg, c, t, w, h); mg.fillStyle = '#fff'; mg.fill(); mg.restore();
      sg.save(); sg.globalCompositeOperation = c.maskInv ? 'destination-out' : 'destination-in'; sg.drawImage(mk, 0, 0); sg.restore();
    }
    if (veil) { const ox = (ex / fw) * sw, oy = (ex / fh) * sh, iw = sw - ox * 2, ih = sh - oy * 2; hide(sg, veil, ox + crop[0] * iw, oy + crop[1] * ih, iw * (1 - crop[0] - crop[2]), ih * (1 - crop[1] - crop[3])); }
    img = s;
  }
  if (deep || lv || gr) {
    const l = layer(g); let src = l.canvas;
    if (deep) src = warp(img, mul(mul(from2d(spot()), deep), [fw, 0, -w / 2 - pad, 0, fh, -h / 2 - pad, 0, 0, 1]), W, H);
    else { l.save(); l.setTransform(T); place(l); l.imageSmoothingQuality = 'high'; l.drawImage(img, -w / 2 - pad, -h / 2 - pad, fw, fh); l.restore(); }
    put(src, l, w, h); done(l); g.restore();
    return;
  }
  place(g);
  if (g.mark && !fx.glow && !/blur|shadow/.test(fx.filter)) { // 絵が画面のどこに収まるか（モーションブラーが、そこだけを写すのに使う）
    const m = g.getTransform(), x = -w / 2 - pad, y = -h / 2 - pad, l = [[x, y], [x + fw, y], [x, y + fh], [x + fw, y + fh]], xs = l.map((k) => m.a * k[0] + m.c * k[1] + m.e), ys = l.map((k) => m.b * k[0] + m.d * k[1] + m.f);
    const a = Math.max(0, Math.floor(Math.min(...xs)) - 2), b = Math.max(0, Math.floor(Math.min(...ys)) - 2); g.mark = [a, b, Math.min(W, Math.ceil(Math.max(...xs)) + 2) - a, Math.min(H, Math.ceil(Math.max(...ys)) + 2) - b];
  }
  g.imageSmoothingQuality = 'high';
  g.globalAlpha = alpha; g.globalCompositeOperation = op; g.filter = fx.filter;
  g.drawImage(img, -w / 2 - pad, -h / 2 - pad, fw, fh);
  if (fx.glow > 0) {
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = (alpha * fx.glow) / 100; g.filter = fx.glowFilter;
    g.drawImage(img, -w / 2 - pad, -h / 2 - pad, fw, fh);
  }
  g.restore();
}

// ---- モーションブラー: シャッターが開いている間の位置を何枚も描いて平均する
function pose(p, it) {
  const v = (id) => valueAt(it.c, id, it.t), W = p.width, H = p.height, n = nudge(p, it.c, it.t);
  let x = v('x') + n.x, y = v('y') + n.y, s = (v('scale') / 100) * n.scale, r = ((v('rotation') + n.rot) * Math.PI) / 180;
  for (const { role, type, k } of it.trans) {
    const e = 1 - (1 - k) ** 3, m = role === 'under' ? e : 1 - e;
    if (/^(slide|push)[LR]/.test(type) && (role !== 'under' || type[0] === 'p')) x += (type.endsWith('L') ? -1 : 1) * W * m;
    if (/^slide[UD]/.test(type) && role !== 'under') y += (type.endsWith('U') ? -1 : 1) * H * m;
    if (type === 'zoom' && role !== 'under') s *= 0.3 + 0.7 * e;
    if (type === 'spin' && role !== 'under') { s *= e; r -= Math.PI * (1 - e); }
  }
  if (hasAnchor(it.c)) { const z = sizeOf(p, it.c, it.t), [ax, ay] = shiftOf(it.c, anchorOf(it.c, it.t, z.w, z.h), s, s, r); x += ax; y += ay; }
  const m = it.c.rig && rigMat(p, it.c, it.c.start + it.t); // 親と一緒に動くぶん
  if (m) { [x, y] = at6(m, [x + W / 2 + (it.c.px || 0), y + H / 2 + (it.c.py || 0)]); s *= grow(m); r += Math.atan2(m[1], m[0]); }
  return [x, y, s, r];
}
// 親子付けの変形を掛ける。戻り値は拡大率
function ride(o, p, it, q) { const m = it.c.rig && rigMat(p, it.c, it.c.start + it.t); if (m) o.transform(m[0], m[1], m[2], m[3], m[4] * q, m[5] * q); return grow(m); }
const moving = (c) => c.tin || c.tout || nudges(c) || ['x', 'y', 'scale', 'rsX', 'rsY', 'rotation', 'anX', 'anY'].some((i) => c.keys?.[i]?.length > 1);
function drawBlur(g, p, it, q, getImage, z) {
  const { c } = it, open = valueAt(c, 'mb', it.t) / 100, f = c.start + it.t;
  if (!open || !(moving(c) || rigMoves(p, c))) return false;
  const at = (d) => {
    const t = Math.max(Math.min(0, it.t), it.t + d);
    if (it.mod?.dt) return { ...it, t };
    if (it.trans.some((r) => r.role === 'under')) return { ...it, t, trans: it.trans.map((r) => ({ ...r, k: Math.min(1, Math.max(0, r.k + d / Math.min(r.over.tin.dur, r.over.dur))) })) };
    const o = itemsAt({ ...p, hidden: [], clips: [c, ...(it.near ||= p.clips.filter((k) => k.layer === c.layer && k !== c && (k.start === c.start + c.dur || k.start + k.dur === c.start)))] }, f + d).find((k) => k.c === c);
    return o ? { ...o, children: it.children, mod: it.mod } : { ...it, t };
  };
  const a = pose(p, at(-open / 2)), b = pose(p, at(open / 2)), s = sizeOf(p, c, it.t), r = (Math.hypot(s.w, s.h) / 2) * Math.max(a[2], b[2]);
  const far = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), (Math.abs(a[2] - b[2]) * Math.hypot(s.w, s.h)) / 2, Math.abs(a[3] - b[3]) * r) * q * z;
  if (far < 1) return false; // 動いていないコマはそのまま描く
  const n = Math.min(c.type === 'group' ? 12 : 24, blurMax, Math.max(4, Math.ceil(far / 4)));
  const sum = layer(g, true), one = layer(g), T = g.getTransform(), full = [0, 0, g.canvas.width, g.canvas.height];
  for (let i = 0; i < n; i++) {
    one.setTransform(1, 0, 0, 1, 0, 0); if (i) one.clearRect(...one.mark); one.setTransform(T); one.mark = full;
    const e = at(open * ((i + 0.5) / n - 0.5)), k = ride(one, p, e, q); drawCore(one, p, e, q, getImage, z * k, true);
    const [x, y, w, h] = one.mark; if (w <= 0 || h <= 0) { one.mark = [0, 0, 0, 0]; continue; } // 画面の外
    sum.globalAlpha = 1 / n; sum.globalCompositeOperation = 'lighter'; sum.drawImage(one.canvas, x, y, w, h, x, y, w, h);
  }
  one.mark = null; blit(g, sum, { op: blendOf(c) });
  done(sum); done(one);
  return true;
}

// カメラの向き → 画面の変形。o は変形を掛ける相手（canvas か DOMMatrix）、q はプロジェクトの px → canvas の px
export function lookThrough(o, p, v, q = 1, turn = Math.PI / 180) {
  const x = (p.width / 2) * q, y = (p.height / 2) * q;
  o.translate(x, y); o.scale(v.zoom, v.zoom); o.rotate(-v.rot * turn); o.translate(-x - v.x * q, -y - v.y * q);
}
// 調整レイヤー。ここまでに描いた絵の全体に、効果を掛ける
function adjust(g, p, it, q, z) {
  const { c, t } = it, v = (id) => valueAt(c, id, t), W = g.canvas.width, H = g.canvas.height, T = g.getTransform(), alpha = (v('opacity') / 100) * it.trans.reduce((k, r) => k * (r.role === 'under' ? 1 - r.k : r.k), 1), u = q * z;
  if (alpha <= 0) return;
  const none = { gl: 0, zb: 0, sb: 0, dx: 0, dy: 0, wh: 0, cell: 0, view: null }, fx = effects(c, t, u), lv = lively(p, c, t, none, none, (u * p.height) / 1080, q), mosaic = v('mosaic'), gr = gradeAt(p, c, t);
  if (fx.filter === 'none' && !fx.glow && !lv && !gr && mosaic < 1) return;
  const a = layer(g), b = layer(g); a.drawImage(g.canvas, 0, 0); let src = a.canvas;
  const mid = new DOMPoint((p.width / 2) * q, (p.height / 2) * q).matrixTransform(T);
  if (mosaic >= 1) {
    const w = Math.max(1, Math.round(W / (mosaic + 1) / u)), h = Math.max(1, Math.round(H / (mosaic + 1) / u)), [s, sg] = stage(2, w, h);
    sg.imageSmoothingQuality = 'high'; sg.drawImage(src, 0, 0, w, h); a.clearRect(0, 0, W, H); a.imageSmoothingEnabled = false; a.drawImage(s, 0, 0, w, h, 0, 0, W, H); a.imageSmoothingEnabled = true;
  }
  if (gr) { src = tint(src, gr, gr.tone && toneBytes(gr.tone)); a.save(); a.setTransform(1, 0, 0, 1, 0, 0); a.globalCompositeOperation = 'copy'; a.drawImage(src, 0, 0); a.restore(); src = a.canvas; }
  if (lv) src = effect(src, { ...lv, cx: mid.x, cy: mid.y, rad: (Math.hypot(p.width, p.height) / 2) * u });
  blit(b, { canvas: src }, { filter: fx.filter });
  if (g.solid && fx.filter.includes('blur(')) for (let i = 0; i < 5; i++) b.drawImage(b.canvas, 0, 0); // ぼかすと画面の端が透ける。同じ絵を重ねて、色を変えずに透けをなくす
  if (fx.glow > 0) blit(b, { canvas: src }, { alpha: fx.glow / 100, op: 'lighter', filter: fx.glowFilter });
  const place = (m) => { m.setTransform(T); m.translate((p.width / 2) * q, (p.height / 2) * q); m.scale(q, q); };
  if (c.mask) applyMask(b, c, t, p.width, p.height, u, place);
  // 掛けたところだけ、元の絵と入れ替える（元の絵 × (1 − 濃さ) ＋ 効果のあとの絵 × 濃さ）
  const hole = layer(g); hole.fillStyle = '#fff'; hole.fillRect(0, 0, W, H); if (c.mask) applyMask(hole, c, t, p.width, p.height, u, place);
  blit(g, hole, { alpha, op: 'destination-out' }); blit(g, b, { alpha, op: 'lighter' });
  done(a); done(b); done(hole);
}
function drawList(g, p, items, q, getImage, z, cam) {
  const one = (o, it, plain) => {
    // どこまでも続く背景の切り替えと登場・退場は、できあがった画面を 1 枚の絵として動かす（背景そのものを動かしても、端が無いので出入りして見えない）
    if (isEndless(p, it.c) && isActing(it)) {
      const { c, t } = it, l = layer(o); l.setTransform(o.getTransform()); one(l, { ...it, c: bareOf(c), trans: [], near: [] }, true);
      o.save(); o.setTransform(1, 0, 0, 1, 0, 0); drawCore(o, p, { c: { type: 'card', of: kindOf(p, c), img: l.canvas, start: c.start, dur: c.dur, layer: c.layer, cin: c.cin, cout: c.cout, blend: c.blend }, t, trans: it.trans }, q, getImage, 1, plain); o.restore(); done(l); return;
    }
    const k = cam ? valueAt(it.c, 'cam', it.t) / 100 : 0, view = k > 0 && camFor(cam, k), n = view ? z * view.zoom : z;
    if (view) { o.save(); lookThrough(o, p, view, q); }
    for (const e of copies(p, it) || [it]) {
      if (it.c.mblur && drawBlur(o, p, e, q, getImage, n)) continue;
      if (!it.c.rig) { drawCore(o, p, e, q, getImage, n, plain); continue; }
      o.save(); const k = ride(o, p, e, q); drawCore(o, p, e, q, getImage, n * k, plain); o.restore();
    }
    if (view) o.restore();
  };
  // 切り抜きの土台。「下の形で切り抜く」が続くときは、同じ土台を使う
  let below = null;
  const seen = items.filter(({ c }) => { const k = kindOf(p, c); return !(k === 'audio' || k === 'camera' || k === 'missing' || (k === 'voice' && c.sub === false)); }), drawn = seen.filter(({ c }) => c.type !== 'adjust');
  const onlyShape = (it) => { for (let i = drawn.indexOf(it) + 1; i > 0 && drawn[i]?.c.matte; i++) if (drawn[i].c.matteHide) return true; return false; };
  for (const it of seen) {
    if (it.c.type === 'adjust') { adjust(g, p, it, q, z); continue; }
    const kind = kindOf(p, it.c);
    if (it.c.matte && below) {
      const a = layer(g), b = layer(g);
      a.setTransform(g.getTransform()); b.setTransform(g.getTransform());
      one(a, it, true); one(b, it.c.matteInk && isText(below.c) ? bare(below) : below, true);
      blit(a, it.c.matteL ? { canvas: luma(b.canvas) } : b, { op: it.c.matteInv ? 'destination-out' : 'destination-in' }); blit(g, a, { op: blendOf(it.c) });
      done(a); done(b); continue;
    }
    if (!onlyShape(it)) one(g, it);
    below = it;
  }
}

// 文字の塗りの形だけを土台にする（縁・背景・影・光を除く）
function bare(it) {
  const c = { ...it.c, bg: it.c.bg && '#00000000' }; for (const id of ['strokeW', 'st2W', 'st3W', 'shadow', 'glow']) { c[id] = 0; if (c.keys?.[id]) { c.keys = { ...c.keys }; delete c.keys[id]; } if (c.rep?.[id]) { c.rep = { ...c.rep }; delete c.rep[id]; } }
  return { ...it, c };
}
// カメラのブレを何枚で描くか（動いていなければ 0）
function camBlur(p, c, f, q) {
  const open = valueAt(c, 'mb', f - c.start) / 100, a = cameraAt(p, f - open / 2, c), b = cameraAt(p, f + open / 2, c), r = Math.hypot(p.width, p.height) / 2;
  const far = (Math.hypot(a.x - b.x, a.y - b.y) * b.zoom + Math.abs(a.zoom - b.zoom) * r + ((Math.abs(a.rot - b.rot) * Math.PI) / 180) * r) * q;
  return far < 1 ? 0 : Math.min(16, blurMax, Math.max(4, Math.ceil(far / 4)));
}
let blurMax = 24;
// quick: 再生中のプレビュー用。モーションブラーの重ねる枚数を減らす
export function renderFrame(g, p, f, q, getImage, quick) {
  blurMax = quick ? 7 : 24; freshSound();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none';
  if (g.bare) g.clearRect(0, 0, g.canvas.width, g.canvas.height); else { g.fillStyle = '#000'; g.fillRect(0, 0, g.canvas.width, g.canvas.height); } // bare: 背景が透明なまま描く
  g.solid = !g.bare;
  const items = itemsAt(p, f), c = cameraClip(p, f), n = c?.mblur ? camBlur(p, c, f, q) : 0;
  if (n < 2) { drawList(g, p, items, q, getImage, 1, cameraAt(p, f, c)); return; }
  // カメラのモーションブラー: シャッターが開いている間のカメラで何枚も描いて平均する
  const open = valueAt(c, 'mb', f - c.start) / 100, sum = layer(g, true), one = layer(g);
  for (let i = 0; i < n; i++) {
    one.setTransform(1, 0, 0, 1, 0, 0); if (g.bare) one.clearRect(0, 0, one.canvas.width, one.canvas.height); else { one.fillStyle = '#000'; one.fillRect(0, 0, one.canvas.width, one.canvas.height); }
    drawList(one, p, items, q, getImage, 1, cameraAt(p, f + open * ((i + 0.5) / n - 0.5), c));
    blit(sum, one, { alpha: 1 / n, op: 'lighter' });
  }
  blit(g, sum);
  done(sum); done(one);
}
