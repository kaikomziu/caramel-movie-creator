// 図形のふちを点の並びにして、一部だけ描く（線が描かれるアニメ）。音の波形の絵もここ
import { levels, BANDS, HEARS } from './sound.js';

const ring = (n, inner) => Array.from({ length: inner ? n * 2 : n }, (_, i) => { const a = (i / (inner ? n * 2 : n)) * Math.PI * 2 - Math.PI / 2, k = inner && i % 2 ? inner : 1; return [0.5 + 0.5 * k * Math.cos(a), 0.5 + 0.5 * k * Math.sin(a)]; });
export const POLY = { triangle: [[0.5, 0], [1, 1], [0, 1]], star: ring(5, 0.45), hexagon: ring(6), arrow: [[0, 0.3], [0.6, 0.3], [0.6, 0], [1, 0.5], [0.6, 1], [0.6, 0.7], [0, 0.7]] };
export const OPEN = ['stroke', 'pen']; // 端のある線
const bez = (p, u) => { const v = 1 - u; return [0, 1].map((i) => v ** 3 * p[0][i] + 3 * v * v * u * p[1][i] + 3 * v * u * u * p[2][i] + u ** 3 * p[3][i]); };
function outline(c, w, h, r) {
  if (c.shape === 'stroke') return [[0, h / 2], [w, h / 2]];
  if (c.shape === 'pen') return smooth((c.path || []).map(([x, y]) => [x * w, y * h]));
  if (c.shape === 'ellipse') return Array.from({ length: 129 }, (_, i) => { const a = (i / 128) * Math.PI * 2 - Math.PI / 2; return [w / 2 + (w / 2) * Math.cos(a), h / 2 + (h / 2) * Math.sin(a)]; });
  if (c.shape === 'heart') { const L = [[w / 2, h], [-w * 0.35, h * 0.45], [w * 0.12, -h * 0.25], [w / 2, h * 0.22]], R = [[w / 2, h * 0.22], [w * 0.88, -h * 0.25], [w * 1.35, h * 0.45], [w / 2, h]]; return [L, R].flatMap((p) => Array.from({ length: 49 }, (_, i) => bez(p, i / 48))); }
  const poly = POLY[c.shape]; if (poly) return [...poly, poly[0]].map(([x, y]) => [x * w, y * h]);
  const q = (r / 100) * Math.min(w, h) / 2, out = []; // 角の丸い四角。左上から時計回り
  for (const [x, y, a] of [[w - q, q, -90], [w - q, h - q, 0], [q, h - q, 90], [q, q, 180]]) for (let i = 0; i <= (q ? 12 : 0); i++) { const b = ((a + (q ? i * 7.5 : 45)) * Math.PI) / 180; out.push([x + q * Math.cos(b), y + q * Math.sin(b)]); }
  return [[q, 0], ...out, [q, 0]];
}
function smooth(p) { // 手描きの点を、なめらかにつなぐ
  if (p.length < 3) return p;
  const out = [p[0]], mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let from = p[0];
  for (let i = 1; i < p.length - 1; i++) { const to = i === p.length - 2 ? p[i + 1] : mid(p[i], p[i + 1]); for (let n = 1; n <= 6; n++) { const u = n / 6, v = 1 - u; out.push([v * v * from[0] + 2 * v * u * p[i][0] + u * u * to[0], v * v * from[1] + 2 * v * u * p[i][1] + u * u * to[1]]); } from = to; }
  return out;
}
// 長さ a〜b の部分を取り出す
function cutLine(pts, sum, a, b) {
  const at = (s) => { let i = 1; while (i < pts.length - 1 && sum[i] < s) i++; const k = (s - sum[i - 1]) / (sum[i] - sum[i - 1] || 1); return [i, [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]]; };
  const [i, p] = at(a), [j, q] = at(b); return [p, ...pts.slice(i, j), q];
}
// o = { a, b, off: % , sw, color, r }
export function drawLine(g, c, w, h, o) {
  const pts = outline(c, w, h, o.r), open = OPEN.includes(c.shape); if (pts.length < 2) return;
  const sum = [0]; for (let i = 1; i < pts.length; i++) sum.push(sum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const all = sum.at(-1), span = Math.min(1, (o.b - o.a) / 100); if (span <= 0 || !all || !(o.sw > 0)) return;
  let s = (((o.a + o.off) / 100) % 1 + 1) % 1; if (span >= 1 && open) s = 0;
  const e = s + span, list = e <= 1 + 1e-9 ? [cutLine(pts, sum, s * all, Math.min(1, e) * all)] : open ? [cutLine(pts, sum, s * all, all), cutLine(pts, sum, 0, (e - 1) * all)] : [[...cutLine(pts, sum, s * all, all), ...cutLine(pts, sum, 0, (e - 1) * all).slice(1)]];
  g.strokeStyle = g.fillStyle = o.color; g.lineWidth = o.sw; g.lineJoin = 'round'; g.lineCap = c.dash ? 'butt' : 'round';
  if (c.dash) g.setLineDash([o.sw * 2.4, o.sw * 1.6]);
  const size = o.sw * 3.2, heads = [];
  const head = (l) => { // 矢印の先。線は矢印の付け根で止める
    const tip = l.at(-1); let i = l.length - 1, left = size * 0.8, back = tip;
    while (i > 0) { const d = Math.hypot(l[i - 1][0] - back[0], l[i - 1][1] - back[1]); if (d >= left) { const k = left / d; back = [back[0] + (l[i - 1][0] - back[0]) * k, back[1] + (l[i - 1][1] - back[1]) * k]; break; } left -= d; back = l[--i]; }
    const n = Math.hypot(tip[0] - back[0], tip[1] - back[1]); if (n < 0.01) return l;
    const grow = Math.min(1, n / (size * 0.8)), u = [(tip[0] - back[0]) / n, (tip[1] - back[1]) / n]; heads.push([tip, u, size * grow]); return [...l.slice(0, i), back];
  };
  if (open && c.headB) list[list.length - 1] = head(list.at(-1));
  if (open && c.headA) list[0] = head([...list[0]].reverse()).reverse();
  for (const l of list) { g.beginPath(); l.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p)); if (span >= 1 && !open) g.closePath(); g.stroke(); }
  g.setLineDash([]);
  for (const [t, u, n] of heads) { g.beginPath(); g.moveTo(...t); g.lineTo(t[0] - u[0] * n - u[1] * n * 0.55, t[1] - u[1] * n + u[0] * n * 0.55); g.lineTo(t[0] - u[0] * n + u[1] * n * 0.55, t[1] - u[1] * n - u[0] * n * 0.55); g.fill(); }
}
// ---- 音の波形
export const WAVES = { bars: 'バー（下から）', mid: 'バー（まん中から）', dots: '積み重なる点', line: 'なめらかな線', area: '山', ring: '丸く並べる' };
export function drawWave(g, p, c, f, w, h) {
  const l = levels(p, f, Number.isInteger(c.auLayer) ? c.auLayer : null), [, a, b] = HEARS[c.auBand] || HEARS.all, n = Math.max(3, Math.min(128, Math.round(c.wvN || 32))), amp = (c.wvAmp ?? 100) / 100, kind = c.wvKind || 'bars';
  const val = Array.from({ length: n }, (_, i) => { const x = a + ((i + 0.5) / n) * (b - a) - 0.5, j = Math.floor(x), k = x - j, at = (m) => l[Math.min(b - 1, Math.max(a, m))]; return Math.min(1, (at(j) * (1 - k) + at(j + 1) * k) * amp); });
  let fill = c.fill || '#ffffff'; if (c.fill2) { const gr = kind === 'ring' ? g.createLinearGradient(0, 0, w, h) : g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, fill); gr.addColorStop(1, c.fill2); fill = gr; }
  g.fillStyle = g.strokeStyle = fill; g.lineJoin = g.lineCap = 'round';
  const step = w / n, bw = step * 0.66, low = Math.min(bw, h * 0.02), bar = (x, y, bh) => { g.beginPath(); g.roundRect(x, y, bw, bh, Math.min(bw, bh) / 2 * 0.8); g.fill(); };
  if (kind === 'bars') val.forEach((v, i) => { const y = Math.max(low, v * h); bar(i * step + (step - bw) / 2, h - y, y); });
  else if (kind === 'mid') val.forEach((v, i) => { const y = Math.max(low, v * h); bar(i * step + (step - bw) / 2, (h - y) / 2, y); });
  else if (kind === 'dots') { const m = 12, dh = h / m; val.forEach((v, i) => { for (let j = 0; j < Math.max(1, Math.round(v * m)); j++) g.fillRect(i * step + (step - bw) / 2, h - (j + 0.82) * dh, bw, dh * 0.64); }); }
  else if (kind === 'line' || kind === 'area') {
    const lw = Math.max(1, h * 0.02), Y = (v) => h - lw - v * (h - lw * 2), P = val.map((v, i) => [i * step + step / 2, Y(v)]);
    g.beginPath(); g.moveTo(kind === 'area' ? 0 : P[0][0], kind === 'area' ? h : P[0][1]); if (kind === 'area') g.lineTo(0, P[0][1]);
    for (let i = 0; i < n - 1; i++) g.quadraticCurveTo(...P[i], (P[i][0] + P[i + 1][0]) / 2, (P[i][1] + P[i + 1][1]) / 2);
    g.lineTo(...P[n - 1]); if (kind === 'area') { g.lineTo(w, P[n - 1][1]); g.lineTo(w, h); g.closePath(); g.fill(); } else { g.lineWidth = lw; g.stroke(); }
  } else { const R = Math.min(w, h) / 2, r = R * 0.55; g.lineWidth = Math.max(1, ((Math.PI * 2 * r) / n) * 0.55); val.forEach((v, i) => { const t = ((i + 0.5) / n) * Math.PI * 2 - Math.PI / 2, z = r + Math.max(0.03, v) * (R - r - g.lineWidth); g.beginPath(); g.moveTo(w / 2 + Math.cos(t) * r, h / 2 + Math.sin(t) * r); g.lineTo(w / 2 + Math.cos(t) * z, h / 2 + Math.sin(t) * z); g.stroke(); }); }
}
