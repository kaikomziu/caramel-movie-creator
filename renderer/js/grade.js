// 色の仕上げ: 色温度・暗部と明部・トーンカーブ・LUT。値を作るだけで、描くのは gl.js の grade
// clip.tone = { m, r, g, b }: それぞれ [[もとの明るさ, 変えたあと], ...]（0〜1、両はしを含む）。変えていない色は持たない
// clip.lut = LUT の id。中身は project.luts = [{ id, name, n, data }]（n × n × n の色を base64 で）に入れるので、別の PC でも同じ色になる
import { valueAt } from './anim.js';

export const GRADES = ['temp', 'tint', 'shLift', 'hiLift', 'vib', 'fade'];
const LUT_MAX = 33;
// なめらかで、行きすぎない曲線（単調な 3 次補間）。256 個の値（0〜1）
export function toneTable(pts) {
  const l = [...pts].sort((a, b) => a[0] - b[0]).filter((q, i, a) => !i || q[0] - a[i - 1][0] > 1e-6), n = l.length, out = new Float32Array(256); if (n < 2) return out.map((_v, i) => i / 255);
  const d = [], m = []; for (let i = 0; i < n - 1; i++) d.push((l[i + 1][1] - l[i][1]) / (l[i + 1][0] - l[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  for (let i = 0; i < n - 1; i++) { if (!d[i]) { m[i] = m[i + 1] = 0; continue; } const a = m[i] / d[i], b = m[i + 1] / d[i], s = Math.hypot(a, b); if (s > 3) { m[i] = (3 * a * d[i]) / s; m[i + 1] = (3 * b * d[i]) / s; } }
  for (let k = 0, i = 0; k < 256; k++) {
    const x = k / 255; while (i < n - 2 && x > l[i + 1][0]) i++;
    if (x <= l[0][0]) { out[k] = l[0][1]; continue; } if (x >= l[n - 1][0]) { out[k] = l[n - 1][1]; continue; }
    const h = l[i + 1][0] - l[i][0], t = (x - l[i][0]) / h, t2 = t * t, t3 = t2 * t;
    out[k] = Math.min(1, Math.max(0, (2 * t3 - 3 * t2 + 1) * l[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * l[i + 1][1] + (t3 - t2) * h * m[i + 1]));
  }
  return out;
}
export const flat = (pts) => !pts || pts.every(([x, y]) => Math.abs(x - y) < 1e-4) && pts.length < 3;
const tables = new WeakMap();
// 全体のカーブを通してから、色ごとのカーブを通す。256 × 1 の絵（RGBA）
export function toneBytes(tone) {
  let b = tables.get(tone); if (b) return b;
  const id = [[0, 0], [1, 1]], [m, r, g, u] = ['m', 'r', 'g', 'b'].map((k) => toneTable(tone[k] || id)), pick = (t, v) => { const x = v * 255, i = Math.floor(x); return t[i] + ((t[i + 1] ?? t[i]) - t[i]) * (x - i); }; b = new Uint8Array(1024);
  for (let i = 0; i < 256; i++) { const v = m[i]; b.set([pick(r, v) * 255 + 0.5, pick(g, v) * 255 + 0.5, pick(u, v) * 255 + 0.5, 255], i * 4); }
  tables.set(tone, b); return b;
}

// .cube を読む。3D はそのまま（細かすぎるものは 33 に減らす）、1D は 3D に直す。{ n, bytes }
export function parseCube(text) {
  let size = 0, one = false; const lo = [0, 0, 0], hi = [1, 1, 1], v = [];
  for (const raw of text.split(/\r?\n/)) {
    const s = raw.trim(); if (!s || s[0] === '#') continue; const q = s.split(/\s+/), k = q[0].toUpperCase();
    if (k === 'LUT_3D_SIZE') { size = Number(q[1]); one = false; } else if (k === 'LUT_1D_SIZE') { size = Number(q[1]); one = true; } else if (k === 'DOMAIN_MIN' || k === 'DOMAIN_MAX') { for (let i = 0; i < 3; i++) (k === 'DOMAIN_MIN' ? lo : hi)[i] = Number(q[i + 1]); } else if (k === 'LUT_3D_INPUT_RANGE' || k === 'LUT_1D_INPUT_RANGE') { lo.fill(Number(q[1])); hi.fill(Number(q[2])); } else if (/^[-+.\d]/.test(s)) { for (let i = 0; i < 3; i++) v.push(Number(q[i])); }
  }
  const need = one ? size : size ** 3; if (!Number.isInteger(size) || size < 2 || size > (one ? 65536 : 256) || v.length < need * 3 || v.some(Number.isNaN) || lo.some((a, i) => !(hi[i] > a))) throw new Error('この LUT は読めません（.cube の 3D か 1D の LUT を選んでください）');
  const n = one ? LUT_MAX : Math.min(LUT_MAX, size), bytes = new Uint8Array(n * n * n * 3), pos = (i, a) => Math.min(size - 1, Math.max(0, ((i / (n - 1) - lo[a]) / (hi[a] - lo[a])) * (size - 1)));
  const at1 = (x, a) => { const i = Math.floor(x), j = Math.min(size - 1, i + 1); return v[i * 3 + a] + (v[j * 3 + a] - v[i * 3 + a]) * (x - i); };
  let o = 0;
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) { // 赤がいちばん速く変わる並び
    const p = [pos(r, 0), pos(g, 1), pos(b, 2)];
    for (let a = 0; a < 3; a++) {
      let x = 0; if (one) x = at1(p[a], a); else {
        const i = p.map(Math.floor), f = p.map((q, k) => q - i[k]);
        for (let c = 0; c < 8; c++) { const w = [0, 1, 2].reduce((m, k) => m * (c >> k & 1 ? f[k] : 1 - f[k]), 1); if (w) { const [X, Y, Z] = i.map((q, k) => Math.min(size - 1, q + (c >> k & 1))); x += w * v[((Z * size + Y) * size + X) * 3 + a]; } }
      }
      bytes[o++] = Math.round(Math.min(1, Math.max(0, x)) * 255);
    }
  }
  return { n, bytes };
}
export const pack = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
const luts = new Map();
export function lutOf(p, id) {
  const l = p.luts?.find((q) => q.id === id); if (!l) return null; let u = luts.get(l.id + l.data.length);
  if (!u) { const s = atob(l.data), bytes = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i); if (bytes.length !== l.n ** 3 * 3) return null; u = { id: l.id, n: l.n, bytes }; luts.set(l.id + l.data.length, u); }
  return u;
}
// 使っていない LUT を捨てる
export const tidyLuts = (p) => { const on = new Set(p.clips.map((c) => c.lut)); if (p.luts) p.luts = p.luts.filter((l) => on.has(l.id)); if (!p.luts?.length) delete p.luts; };

export const graded = (c) => !!c.tone || !!c.lut || GRADES.some((id) => c[id] || c.keys?.[id]?.length);
// 描くときに渡す値。何も掛けていなければ null
export function gradeAt(p, c, t) {
  if (!graded(c)) return null; const v = (id) => valueAt(c, id, t) / 100, lut = c.lut && lutOf(p, c.lut), amount = lut ? v('lutA') : 0, o = { tone: c.tone || null, lut: amount > 0 ? lut : null, amount };
  let on = !!o.tone || !!o.lut; for (const id of GRADES) { o[id] = v(id); on ||= !!o[id]; } return on ? o : null;
}

// ひな形。[名前, 値]
const curve = (...q) => [[0, 0], ...q, [1, 1]];
export const GRADE_LIST = {
  cinema: ['映画風（青い影とオレンジの肌）', () => ({ contrast: 106, vib: 10, tone: { m: curve([0.25, 0.21], [0.75, 0.79]), r: curve([0.25, 0.2], [0.7, 0.75]), b: [[0, 0.05], [0.3, 0.35], [0.75, 0.69], [1, 0.93]] } })],
  film: ['フィルム風', () => ({ temp: 10, fade: 35, sat: 92, tone: { m: curve([0.25, 0.22], [0.75, 0.8]), g: curve([0.3, 0.31]), b: [[0, 0.04], [0.5, 0.49], [1, 0.94]] } })],
  old: ['古い写真', () => ({ temp: 45, tint: 8, fade: 60, sat: 60, hiLift: -15 })], sunset: ['夕焼け', () => ({ temp: 60, tint: 12, vib: 30, hiLift: -20 })], night: ['夜の青', () => ({ temp: -60, bright: 82, sat: 80, shLift: -10, tone: { b: [[0, 0.04], [0.5, 0.56], [1, 1]] } })],
  fresh: ['さわやか', () => ({ temp: -10, shLift: 35, vib: 35, bright: 104 })], pastel: ['パステル', () => ({ fade: 55, shLift: 45, sat: 85, bright: 106 })], vivid: ['くっきり鮮やか', () => ({ vib: 55, contrast: 110, tone: { m: curve([0.25, 0.2], [0.75, 0.82]) } })],
  bleach: ['銀残し（渋い色）', () => ({ sat: 45, contrast: 122, hiLift: 15 })], mono: ['白黒', () => ({ sat: 0 })], noir: ['白黒くっきり', () => ({ sat: 0, tone: { m: curve([0.3, 0.17], [0.7, 0.85]) } })], cyber: ['ネオン（紫と水色）', () => ({ tint: 35, vib: 45, tone: { r: curve([0.3, 0.27], [0.75, 0.8]), g: curve([0.3, 0.22], [0.8, 0.84]), b: [[0, 0.12], [0.4, 0.5], [1, 1]] } })],
};
