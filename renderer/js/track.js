// 動くものを追いかける計算（画面には触らない）。白黒の絵の中で、覚えた模様にいちばん似ている場所を探す
// 絵は { w, h, d: 明るさの配列 }。場所は絵の中の px
const N = 22; // 模様は N × N 点で覚える
const at = ({ w, h, d }, x, y) => { x = Math.min(w - 1.001, Math.max(0, x)); y = Math.min(h - 1.001, Math.max(0, y)); const i = x | 0, j = y | 0, u = x - i, v = y - j, o = j * w + i; return (d[o] * (1 - u) + d[o + 1] * u) * (1 - v) + (d[o + w] * (1 - u) + d[o + w + 1] * u) * v; };
function sample(im, x, y, bw, bh) { const o = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) o[j * N + i] = at(im, x + ((i + 0.5) / N - 0.5) * bw, y + ((j + 0.5) / N - 0.5) * bh); return o; }
function norm(o) { let m = 0; for (const v of o) m += v; m /= o.length; let s = 0; for (let i = 0; i < o.length; i++) { o[i] -= m; s += o[i] ** 2; } s = Math.sqrt(s) || 1; for (let i = 0; i < o.length; i++) o[i] /= s; return { o, power: s / Math.sqrt(o.length) }; }
const like = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

export class Tracker {
  // 絵 im の (x, y) を中心にした bw × bh の範囲を覚える
  constructor(im, x, y, bw, bh) {
    Object.assign(this, { x, y, bw, bh, k: 1, vx: 0, vy: 0, lost: 0 });
    const t = norm(sample(im, x, y, bw, bh)); this.first = t.o; this.now = t.o; this.plain = t.power < 2.5; // plain: 模様がほとんどなくて、追えない
  }
  score(im, x, y, k) { const { o } = norm(sample(im, x, y, this.bw * k, this.bh * k)); return Math.max(like(o, this.now), like(o, this.first)); }
  // 次の絵で探す。見失ったら false
  next(im) {
    const reach = Math.max(10, Math.max(this.bw, this.bh) * this.k * 0.8) * (1 + this.lost * 0.5), px = this.x + this.vx, py = this.y + this.vy; let best = { s: -1, x: px, y: py, k: this.k };
    const go = (x, y, k) => { if (x < 0 || y < 0 || x > im.w || y > im.h) return; const s = this.score(im, x, y, k); if (s > best.s) best = { s, x, y, k }; };
    go(this.x, this.y, this.k); go(px, py, this.k);
    const rough = Math.max(1.5, Math.min(this.bw, this.bh) * this.k * 0.09);
    for (let y = -reach; y <= reach; y += rough) for (let x = -reach; x <= reach; x += rough) go(px + x, py + y, this.k);
    for (let d = rough / 2; d > 0.08; d /= 2) { const { x, y, k } = best; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) go(x + i * d, y + j * d, k); if (d < 2) for (const r of [1 - 0.02 * d, 1 + 0.02 * d]) go(best.x, best.y, Math.min(4, Math.max(0.25, best.k * r))); }
    if (best.s < 0.55) { this.lost++; this.vx *= 0.7; this.vy *= 0.7; return false; }
    this.vx = this.lost ? 0 : best.x - this.x; this.vy = this.lost ? 0 : best.y - this.y; this.lost = 0; Object.assign(this, { x: best.x, y: best.y, k: best.k });
    if (best.s < 0.97) { const fresh = norm(sample(im, this.x, this.y, this.bw * this.k, this.bh * this.k)).o, mix = new Float32Array(fresh.length); for (let i = 0; i < mix.length; i++) mix[i] = this.now[i] * 0.85 + fresh[i] * 0.15; this.now = norm(mix).o; } // 見え方が少しずつ変わるのに付いていく
    return true;
  }
}
export function gray(img) { const { width: w, height: h, data } = img, d = new Float32Array(w * h); for (let i = 0, j = 0; i < d.length; i++, j += 4) d[i] = data[j] * 0.299 + data[j + 1] * 0.587 + data[j + 2] * 0.114; return { w, h, d }; }
// 前後のコマとならして、細かい震えを取る。両端の近くは、ならす幅を狭める（始まりの位置を変えない）
export function smooth(list, n = 3) {
  return list.map((r, i) => { const w = Math.min(n, i, list.length - 1 - i); if (!w) return r; const o = [r[0]]; for (let k = 1; k < r.length; k++) { let s = 0, a = 0; for (let d = -w; d <= w; d++) { const q = w + 1 - Math.abs(d); s += list[i + d][k] * q; a += q; } o.push(s / a); } return o; });
}
// 毎コマの値 [[t, x, y, …]] から、まっすぐつないで eps 以上ずれないキーだけを残す
export function thin(list, eps) {
  const keep = new Set([0, list.length - 1]);
  const cut = (a, b) => { let far = 0, at = -1; for (let i = a + 1; i < b; i++) { const u = (list[i][0] - list[a][0]) / (list[b][0] - list[a][0]); let d = 0; for (let k = 1; k < list[i].length; k++) d = Math.max(d, Math.abs(list[a][k] + (list[b][k] - list[a][k]) * u - list[i][k]) / eps[k - 1]); if (d > far) { far = d; at = i; } } if (far > 1) { keep.add(at); cut(a, at); cut(at, b); } };
  if (list.length > 2) cut(0, list.length - 1); return [...keep].sort((a, b) => a - b).map((i) => list[i]);
}
