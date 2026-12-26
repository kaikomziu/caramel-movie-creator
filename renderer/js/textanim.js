// 文字のアニメの計算（画面には触らない）。文字ごとに、位置・回転・大きさ・濃さ・ぼけを決める
// ain / aout = { type, dur: 1 つぶんのフレーム数, gap: 次までのずれ（フレーム）, order, unit }、aloop = { type, amp: %, hz, unit }
import { ease } from './anim.js';

export const UNITS = { char: '1 文字ずつ', word: 'ことばごと', line: '1 行ずつ' };
export const ORDERS = { fwd: '前から', back: '後ろから', center: '真ん中から', edge: '両端から', random: 'ばらばら' };

const rnd = (n, k) => { const x = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const soft = (k) => 1 - (1 - k) ** 3, BACK = [0.3, 1.5, 0.6, 1], full = (k, n) => Math.min(1, k * n);

// [出るときの名前, 消えるときの名前, (k: 0 = 見えない → 1 = ふつう, z: 文字の大きさ, i: 何番目, out: 消えるときか)]
export const TIN = {
  fade: ['ふわっと出る', 'ふわっと消える', (k) => ({ a: k })],
  type: ['パッと出る', 'パッと消える', (k, z, i, out) => ({ a: out ? +(k >= 1) : +(k > 0) })],
  rise: ['下から上がる', '下へ沈む', (k, z) => ({ y: z * 0.9 * (1 - soft(k)), a: full(k, 2) })],
  drop: ['落ちてはずむ', '上へ飛んでいく', (k, z, i, out) => ({ y: -z * 1.5 * (1 - (out ? soft(k) : ease('bounce', k))), a: full(k, 4) })],
  pop: ['ポンと出る', 'シュッと縮む', (k, z, i, out) => ({ s: out ? soft(k) : ease(BACK, k), a: full(k, 4) })],
  zoom: ['大きいところから', '大きくなって消える', (k) => ({ s: 1 + 2 * (1 - soft(k)), a: k })],
  left: ['左から', '左へ', (k, z) => ({ x: -2 * z * (1 - soft(k)), a: full(k, 2) })],
  right: ['右から', '右へ', (k, z) => ({ x: 2 * z * (1 - soft(k)), a: full(k, 2) })],
  spin: ['回りながら', '回りながら消える', (k) => ({ r: -180 * (1 - soft(k)), s: soft(k), a: full(k, 2) })],
  flip: ['くるっとめくれる', 'くるっと裏返る', (k) => ({ sx: soft(k), a: full(k, 4) })],
  blur: ['ぼけから', 'ぼけて消える', (k, z) => ({ b: z * 0.35 * (1 - k), a: k })],
  scatter: ['ばらばらから集まる', 'ばらばらに散る', (k, z, i) => { const e = 1 - soft(k); return { x: (rnd(i, 1) - 0.5) * 6 * z * e, y: (rnd(i, 2) - 0.5) * 5 * z * e, r: (rnd(i, 3) - 0.5) * 360 * e, a: full(k, 1.5) }; }],
};
// ずっと動く。w: 進み具合（1 周 = 2π）、m: 強さ（1 = 100%）、n: 時刻のコマ（ふるえ用）
export const TLOOP = {
  wave: ['波打つ', (w, i, m, z) => ({ y: Math.sin(w - i * 0.6) * z * 0.22 * m })],
  jump: ['順にはねる', (w, i, m, z) => ({ y: -(Math.max(0, Math.sin(w - i * 0.5)) ** 2) * z * 0.45 * m })],
  swing: ['ゆらゆら傾く', (w, i, m) => ({ r: Math.sin(w - i * 0.5) * 14 * m })],
  pulse: ['順にふくらむ', (w, i, m) => ({ s: 1 + Math.max(0, Math.sin(w - i * 0.5)) ** 2 * 0.3 * m })],
  shake: ['ぶるぶるふるえる', (w, i, m, z, n) => ({ x: (rnd(n, i * 2 + 1) - 0.5) * z * 0.12 * m, y: (rnd(n, i * 2 + 2) - 0.5) * z * 0.12 * m, r: (rnd(n, i + 77) - 0.5) * 8 * m })],
  twinkle: ['またたく', (w, i, m) => ({ a: 1 - Math.min(1, 0.75 * m) * (0.5 + 0.5 * Math.sin(w - i * 1.3)) })],
  rainbow: ['虹色に流れる', (w, i, m) => ({ color: `hsl(${((((w / Math.PI) * 180 - i * 22 * m) % 360) + 360) % 360} 95% 62%)` })],
};
export const newIn = (type, fps) => ({ type, dur: Math.max(1, Math.round(fps * 0.4)), gap: fps * 0.05, order: 'fwd', unit: 'char' });
export const newLoop = (type) => ({ type, amp: 100, hz: type === 'rainbow' ? 0.5 : 1, unit: 'char' });
export const animated = (c) => !!(c.ain || c.aout || c.aloop);
// フレームレートが変わったとき
export function scaleText(c, k) { for (const id of ['ain', 'aout']) if (c[id]) c[id] = { ...c[id], dur: Math.max(1, Math.round(c[id].dur * k)), gap: c[id].gap * k }; }

// 何番目に動くか
export function rank(i, n, order) {
  const mid = Math.abs(i - (n - 1) / 2), low = n % 2 ? 0 : 0.5;
  if (order === 'back') return n - 1 - i;
  if (order === 'center') return mid - low;
  if (order === 'edge') return (n - 1) / 2 - mid;
  if (order === 'random') { const v = rnd(i, n); let r = 0; for (let j = 0; j < n; j++) { const q = rnd(j, n); if (q < v || (q === v && j < i)) r++; } return r; }
  return i;
}
// count: { char, word, line } の数。出る・消えるにかかる長さ（クリップに収まるように縮める）
export function spans(c, count) {
  const one = (a) => { if (!a) return null; const n = count[a.unit] || 1; let top = 0; if (n > 1) top = a.order === 'center' || a.order === 'edge' ? Math.floor((n - 1) / 2) : n - 1; return { a, n, all: top * a.gap + a.dur }; };
  const i = one(TIN[c.ain?.type] && c.ain), o = one(TIN[c.aout?.type] && c.aout), k = Math.min(1, c.dur / Math.max(1, (i?.all || 0) + (o?.all || 0)));
  for (const s of [i, o]) if (s) { s.dur = s.a.dur * k; s.gap = s.a.gap * k; s.all *= k; }
  return { in: i, out: o };
}

// 時刻 t での動き。動いていなければ null。f はプロジェクトの始まりからのフレーム（分割しても続きから動くように）
// 返すもの: move(unit ごとの番号) → [{ unit, x, y, r, s, sx, a, b, color }]、back = 背景の濃さ
export function textMove(c, t, f, fps, size, count) {
  const sp = spans(c, count), on = [];
  let back = 1;
  const at = t + 0.5, no = (id, u) => id[u] + (c.li?.[u] || 0); // li: ばらす前に何番目だったか
  if (sp.in && at < sp.in.all) { on.push((id) => { const { a, n, dur, gap } = sp.in, i = id[a.unit]; return { unit: a.unit, ...TIN[a.type][2](Math.min(1, Math.max(0, (at - rank(i, n, a.order) * gap) / dur)), size, no(id, a.unit), false) }; }); back = Math.min(1, at / sp.in.dur); }
  const from = sp.out ? c.dur - sp.out.all : Infinity;
  if (at > from) { on.push((id) => { const { a, n, dur, gap } = sp.out, i = id[a.unit]; return { unit: a.unit, ...TIN[a.type][2](1 - Math.min(1, Math.max(0, (at - from - rank(i, n, a.order) * gap) / dur)), size, no(id, a.unit), true) }; }); back *= Math.min(1, Math.max(0, (c.dur - at) / sp.out.dur)); }
  const l = c.aloop, L = l && TLOOP[l.type];
  if (L) { const s = (f / fps) * l.hz; on.push((id) => ({ unit: l.unit, ...L[1](s * Math.PI * 2, no(id, l.unit), l.amp / 100, size, Math.floor(s * 12)) })); }
  return on.length ? { back, move: (id) => on.map((fn) => fn(id)) } : null;
}
