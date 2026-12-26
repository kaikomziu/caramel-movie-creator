// 背景と飾り。時刻だけで決まるので、どこから再生しても同じ絵になる。DECOS に足せば増やせる
import { countAt, frameOf } from './beat.js';

const TAU = Math.PI * 2, rnd = (n, k) => { const x = Math.sin(n * 127.1 + k * 311.7 + 0.5) * 43758.5453; return x - Math.floor(x); };
const out3 = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3, back = (x) => { x = Math.min(1, Math.max(0, x)) - 1; return 1 + 2.7 * x * x * x + 1.7 * x * x; };
const shapes = {
  circle: (g, s) => { g.arc(0, 0, s / 2, 0, TAU); }, square: (g, s) => { g.rect(-s * 0.42, -s * 0.42, s * 0.84, s * 0.84); },
  tri: (g, s) => { for (let i = 0; i < 3; i++) g.lineTo(Math.sin((i * TAU) / 3) * s * 0.55, -Math.cos((i * TAU) / 3) * s * 0.55); g.closePath(); },
  star: (g, s) => { for (let i = 0; i < 10; i++) { const r = s * (i % 2 ? 0.25 : 0.55); g.lineTo(Math.sin((i * TAU) / 10) * r, -Math.cos((i * TAU) / 10) * r); } g.closePath(); },
  cross: (g, s) => { const a = s * 0.5, b = s * 0.14; for (const [x, y] of [[-b, -a], [b, -a], [b, -b], [a, -b], [a, b], [b, b], [b, a], [-b, a], [-b, b], [-a, b], [-a, -b], [-b, -b]]) g.lineTo(x, y); g.closePath(); },
  heart: (g, s) => { g.moveTo(0, s * 0.45); g.bezierCurveTo(-s * 0.85, -s * 0.1, -s * 0.38, -s * 0.72, 0, -s * 0.25); g.bezierCurveTo(s * 0.38, -s * 0.72, s * 0.85, -s * 0.1, 0, s * 0.45); g.closePath(); },
};
export const DECO_SHAPES = { mix: 'いろいろ', circle: '丸', square: '四角', tri: '三角', star: '星', cross: '十字', heart: 'ハート' };
const SOLID = ['circle', 'square', 'tri', 'star', 'cross'];
// 1 つの図形。線だけと塗りを混ぜる
function piece(g, c, x, y, s, r, id, hollow = rnd(id, 31) < 0.4) {
  if (s <= 0.2) return; const kind = shapes[c.dcShape] ? c.dcShape : SOLID[Math.floor(rnd(id, 30) * SOLID.length)];
  g.save(); g.translate(x, y); g.rotate(r); g.beginPath(); shapes[kind](g, s); const col = c.fill2 && rnd(id, 32) < 0.5 ? c.fill2 : c.fill;
  if (hollow) { g.strokeStyle = col; g.lineWidth = Math.max(1, s * 0.09); g.lineJoin = 'round'; g.stroke(); } else { g.fillStyle = col; g.fill(); } g.restore();
}
// 傾けたもようを、画面いっぱいに描くための座標
function tilt(o, fn, a = 0) { const { g, w, h } = o, d = Math.hypot(w, h) / 2 + 2; g.save(); g.translate(w / 2, h / 2); g.rotate(((o.a + a) * Math.PI) / 180); fn(d); g.restore(); }
const paper = ({ g, c, w, h }) => { if (c.fill2) { g.fillStyle = c.fill2; g.fillRect(0, 0, w, h); } };
const mod = (a, n) => ((a % n) + n) % n;

// o: { g, c, w, h, t: 秒（速さを掛けたあと）, u: 高さ 1080 のときの 1px, n: 量 (1 = 100%), s: 大きさ (1 = 100%), a: 傾き (度), hits: いま見えている「はじけ」[{ id, age }] }
// back: 背景（いちばん奥に置く）  set: 置いたときの値  use: 設定欄に出すもの（n 量・s 大きさ・v 速さ・a 傾き・shape 形・beat 拍・text 文字）
export const DECOS = {
  stripe: { name: 'ななめのしま', back: true, set: { dcA: 45 }, use: 'sva', draw(o) { const { g, c, u, s, t } = o, k = 90 * u * s; paper(o); g.fillStyle = c.fill; tilt(o, (d) => { for (let x = -d - k * 2 + mod(t * 80 * u, k * 2); x < d; x += k * 2) g.fillRect(x, -d, k, d * 2); }); } },
  dot: { name: '水玉', back: true, set: { dcA: 0 }, use: 'nsva', draw(o) { const { g, c, u, s, t, n } = o, k = 110 * u * s, r = Math.min(0.5, 0.24 * Math.sqrt(n)) * k, m = t * 50 * u; paper(o); g.fillStyle = c.fill; tilt(o, (d) => { g.beginPath(); const q = k / 2; for (let j = Math.floor((-d - m) / q) - 1; j * q + m < d + k; j++) for (let x = Math.floor(-d / k) * k - k + (j & 1 ? q : 0) + mod(m, k); x < d + k; x += k) { const y = j * q + m; g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); } g.fill(); }); } },
  check: { name: '市松もよう', back: true, set: { dcA: 0 }, use: 'sva', draw(o) { const { g, c, u, s, t } = o, k = 120 * u * s, m = mod(t * 60 * u, k * 2); paper(o); g.fillStyle = c.fill; tilt(o, (d) => { const z = Math.ceil(d / k / 2) * 2 + 2; for (let j = -z; j <= z; j++) for (let i = -z; i <= z; i++) if ((i + j) & 1) g.fillRect(i * k + m, j * k + m, k + 0.4, k + 0.4); }); } },
  grid: { name: '方眼', back: true, set: { dcA: 0, fill: '#ffffff', fill2: '#2b4c7e' }, use: 'nsva', draw(o) { const { g, c, u, s, t, n } = o, k = 90 * u * s, m = mod(t * 40 * u, k); paper(o); g.strokeStyle = c.fill; g.lineWidth = Math.max(0.5, 3 * u * n); tilt(o, (d) => { g.beginPath(); for (let x = -Math.ceil(d / k) * k - k + m; x < d + k; x += k) { g.moveTo(x, -d); g.lineTo(x, d); g.moveTo(-d, x); g.lineTo(d, x); } g.stroke(); }); } },
  rays: { name: '放射もよう', back: true, set: { dcA: 0 }, use: 'nva', draw(o) { const { g, c, t, n } = o, z = Math.max(2, Math.round(14 * n)); paper(o); g.fillStyle = c.fill; tilt(o, (d) => { g.beginPath(); for (let i = 0; i < z; i++) { const a = (i / z) * TAU, b = a + TAU / z / 2; g.moveTo(0, 0); g.lineTo(Math.cos(a) * d * 2, Math.sin(a) * d * 2); g.lineTo(Math.cos(b) * d * 2, Math.sin(b) * d * 2); g.closePath(); } g.fill(); }, t * 14); } },
  half: { name: '網点のグラデーション', back: true, set: { dcA: 0 }, use: 'nsva', draw(o) { const { g, c, u, s, t, n } = o, k = 46 * u * s, m = mod(t * 30 * u, k * 2); paper(o); g.fillStyle = c.fill; tilt(o, (d) => { const top = o.h / 2; g.beginPath(); for (let j = -Math.ceil(d / k); j * k < d + k * 2; j++) { const y = j * k, r = Math.min(0.75, Math.max(0, ((y + top) / (top * 2)) * 0.8 * n)) * k; if (r < 0.3) continue; for (let x = Math.floor(-d / k / 2) * k * 2 - k * 2 + (j & 1 ? k : 0) + m; x < d + k; x += k * 2) { g.moveTo(x + r * 1.2, y); g.arc(x, y, r * 1.2, 0, TAU); } } g.fill(); }); } },
  wave: { name: '波', back: true, use: 'nsv', draw(o) { const { g, c, w, h, u, s, t, n } = o; paper(o); g.fillStyle = c.fill; const base = g.globalAlpha; for (let i = 0; i < 3; i++) { g.globalAlpha = base * (0.4 + i * 0.3); g.beginPath(); g.moveTo(0, h); const y = h * (1 - 0.34 * n) + i * h * 0.1 * n, l = (420 + i * 130) * u * s, a = (42 - i * 6) * u * s; for (let x = 0; x <= w + 6 * u; x += 6 * u) g.lineTo(x, y + Math.sin((x / l) * TAU + t * (1.4 - i * 0.35) * (i & 1 ? -1 : 1) + i * 2) * a); g.lineTo(w, h); g.closePath(); g.fill(); } g.globalAlpha = base; } },
  grad: { name: '動くグラデーション', back: true, set: { dcA: 45 }, use: 'va', draw(o) { const { g, c, w, h, t } = o, a = ((o.a + t * 20) * Math.PI) / 180, d = Math.hypot(w, h) / 2, k = 0.5 + 0.25 * Math.sin(t * 0.8), q = g.createLinearGradient(w / 2 - Math.cos(a) * d, h / 2 - Math.sin(a) * d, w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d); q.addColorStop(0, c.fill); q.addColorStop(k, c.fill); q.addColorStop(1, c.fill2 || `${c.fill}00`); g.fillStyle = q; g.fillRect(0, 0, w, h); } },
  drift: { name: 'ただよう図形', back: true, set: { fill: '#ffffff', fill2: null }, use: 'nsv shape', draw(o) { const { g, c, w, h, u, s, t, n } = o, z = Math.round(26 * n); for (let i = 0; i < z; i++) { const id = i + c.seed * 53, far = 0.4 + rnd(id, 1), k = 70 * u * s * far, H = h + k * 2, y = mod(rnd(id, 2) * H - t * 60 * u * far, H) - k; piece(g, c, mod(rnd(id, 3) * w + Math.sin(t * 0.7 + id) * 30 * u, w + k) - k / 2, y, k, rnd(id, 4) * TAU + t * (rnd(id, 5) - 0.5) * 1.6, id); } } },
  focus: { name: '集中線', set: { fill: '#000000', fill2: null }, use: 'nsv', draw(o) { const { g, c, w, h, t, n, s } = o, step = Math.floor(t * 12 + 1e-6), z = Math.round(110 * n), R = Math.hypot(w, h) / 2; g.save(); g.translate(w / 2, h / 2); g.fillStyle = c.fill; g.beginPath(); for (let i = 0; i < z; i++) { const id = i + step * 997 + c.seed * 31, a = ((i + rnd(id, 1)) / z) * TAU, r = Math.min(0.97, (0.52 + 0.3 * rnd(id, 2)) * s), b = (0.003 + 0.016 * rnd(id, 3) ** 2) * (1 + 0.4 / Math.max(0.4, n)), X = Math.cos(a) * (w / h > 1 ? 1 : w / h), Y = Math.sin(a) * (w / h > 1 ? h / w : 1), k = Math.max(w, h) / 2 * 1.42; g.moveTo(X * k * r, Y * k * r); g.lineTo(Math.cos(a - b) * R * 1.5, Math.sin(a - b) * R * 1.5); g.lineTo(Math.cos(a + b) * R * 1.5, Math.sin(a + b) * R * 1.5); g.closePath(); } g.fill(); g.restore(); } },
  dash: { name: '流れる線', set: { fill: '#ffffff', fill2: null, dcA: 0 }, use: 'nsva', draw(o) { const { g, c, u, t, n, s } = o, z = Math.round(46 * n); g.fillStyle = c.fill; tilt(o, (d) => { g.beginPath(); for (let i = 0; i < z; i++) { const id = i + c.seed * 71, v = 1400 + 2600 * rnd(id, 1), l = (240 + 700 * rnd(id, 2)) * u, W = d * 2 + l * 2, x = d + l - mod(rnd(id, 3) * W + t * v * u, W), y = (rnd(id, 4) * 2 - 1) * d, b = (1.5 + 6 * rnd(id, 5) ** 2) * u * s; g.moveTo(x, y - b / 2); g.lineTo(x + l, y); g.lineTo(x, y + b / 2); g.closePath(); } g.fill(); }); } },
  burst: { name: '図形の飛び出し', hit: 1.1, use: 'nsv shape beat', draw(o) { const { g, c, w, h, u, n, s } = o, z = Math.round(18 * n); for (const { id: b, age } of o.hits) for (let i = 0; i < z; i++) { const id = i + b * 131 + c.seed * 17, a = ((i + rnd(id, 1) * 0.7) / z) * TAU, k = age / 1.1, r = out3(k) * (260 + 420 * rnd(id, 2)) * u; piece(g, c, w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 62 * u * s * (0.5 + rnd(id, 3)) * Math.min(1, k * 8) * (1 - Math.max(0, k - 0.45) / 0.55), rnd(id, 4) * TAU + k * 3 * (rnd(id, 5) - 0.5), id); } } },
  pop: { name: 'あちこちに出る図形', hit: 1.2, use: 'nsv shape beat', draw(o) { const { g, c, w, h, u, n, s } = o, z = Math.max(1, Math.round(5 * n)); for (const { id: b, age } of o.hits) for (let i = 0; i < z; i++) { const id = i + b * 151 + c.seed * 13, k = (age - rnd(id, 6) * 0.12) / 1.05; if (k <= 0 || k >= 1) continue; piece(g, c, (0.06 + 0.88 * rnd(id, 1)) * w, (0.08 + 0.84 * rnd(id, 2)) * h, 130 * u * s * (0.5 + rnd(id, 3)) * back(k * 4) * (1 - out3((k - 0.6) / 0.4)), (rnd(id, 4) - 0.5) * 1.4 + k * 0.6, id); } } },
  ring: { name: '広がる輪', hit: 1, use: 'nsv beat', draw(o) { const { g, c, w, h, u, n, s } = o; for (const { id, age } of o.hits) { const k = Math.min(1, age); g.beginPath(); g.arc(w / 2, h / 2, out3(k) * 520 * u * s, 0, TAU); g.lineWidth = 56 * u * n * (1 - k); if (g.lineWidth < 0.2 || k >= 1) continue; g.strokeStyle = c.fill2 && id & 1 ? c.fill2 : c.fill; g.stroke(); } } },
  frame: { name: '二重の枠', set: { fill: '#ffffff', fill2: null }, use: 'ns', draw(o) { const { g, c, w, h, u, n, s } = o, m = 36 * u * s, b = 10 * u * n; g.strokeStyle = c.fill; g.lineWidth = b; g.strokeRect(m, m, w - m * 2, h - m * 2); g.strokeStyle = c.fill2 || c.fill; g.lineWidth = b * 0.35; const q = m + b * 1.6; g.strokeRect(q, q, w - q * 2, h - q * 2); } },
  corner: { name: '四隅のかぎ', set: { fill: '#ffffff', fill2: null }, use: 'nsv', draw(o) { const { g, c, w, h, u, n, s, t } = o, m = (50 + Math.sin(t * 2.4) * 8) * u, l = 130 * u * s; g.strokeStyle = c.fill; g.lineWidth = 9 * u * n; g.beginPath(); for (const [x, y, i, j] of [[m, m, 1, 1], [w - m, m, -1, 1], [w - m, h - m, -1, -1], [m, h - m, 1, -1]]) { g.moveTo(x + i * l, y); g.lineTo(x, y); g.lineTo(x, y + j * l); } g.stroke(); } },
  bars: { name: '上下の帯', set: { fill: '#000000', fill2: null }, use: 's', draw(o) { const { g, c, w, h, s } = o, k = h * 0.12 * s; g.fillStyle = c.fill; g.fillRect(0, 0, w, k); g.fillRect(0, h - k, w, k); } },
  tape: { name: '流れる文字の帯', set: { dcText: 'CARAMEL', fill: '#d68534', fill2: '#ffffff', dcA: -8 }, use: 'nsva text', draw(o) {
    const { g, c, u, s, t, n } = o, k = 74 * u * s, z = Math.max(1, Math.round(2 * n)), word = `${c.dcText || ' '}　`; g.font = `bold ${k * 0.62}px "${String(c.font || 'Yu Gothic UI').replace(/["\\]/g, '')}", "Yu Gothic UI", sans-serif`; g.textBaseline = 'middle'; const l = Math.max(k, g.measureText(word).width);
    tilt(o, (d) => { for (let i = 0; i < z; i++) { const y = z === 1 ? 0 : (i / (z - 1) - 0.5) * (o.h - k * 2.4), m = mod(t * 160 * u, l) * (i & 1 ? 1 : -1); g.fillStyle = c.fill; g.fillRect(-d, y - k / 2, d * 2, k); g.fillStyle = c.fill2 || '#ffffff'; for (let x = -Math.ceil(d / l + 1) * l + m; x < d + l; x += l) g.fillText(word, x, y + k * 0.03); } }); } },
};
export const decoUses = (c, k) => { const u = (DECOS[c.dcKind] || DECOS.stripe).use; return k.length === 1 ? u.split(' ')[0].includes(k) : u.split(' ').slice(1).includes(k); };
// はじける飾りの、いま見えているぶん。拍に合わせるなら拍ごと、そうでなければ 1 秒ごと
function hitsOf(p, c, t, life, v) {
  const out = [], sec = t / p.fps;
  if (c.dcBeat) {
    const step = c.dcStep || 1, f = c.start - (c.lead || 0) + t, first = c.start - (c.lead || 0);
    for (let n = countAt(p, f, step); out.length < 40; n--) { const at = frameOf(p, n * step), age = ((f - at) / p.fps) * v; if (at < first || age >= life) break; if (age >= 0) out.unshift({ id: n, age }); }
  } else for (let n = Math.floor(sec * v); n >= 0 && sec * v - n < life; n--) out.unshift({ id: n, age: sec * v - n });
  return out;
}
// t はクリップの先頭からのフレーム（小数でもよい）。g の座標は左上が原点
export function drawDeco(g, p, c, t, w, h) {
  const k = DECOS[c.dcKind] || DECOS.stripe, v = (c.dcSpeed ?? 100) / 100, at = t + (c.lead || 0);
  k.draw({ g, c: { ...c, fill: c.fill || '#d68534', seed: c.seed || 1 }, w, h, t: (at / p.fps) * v, u: p.height / 1080, n: (c.dcN ?? 100) / 100, s: Math.max(0.05, (c.dcSize ?? 100) / 100), a: c.dcA || 0, hits: k.hit ? hitsOf(p, c, at, k.hit, Math.max(0.05, v)) : null });
}
