// 拍の計算（画面には触らない）
// project.beat = { bpm, at: 1 小節目の 1 拍目がタイムラインの何秒か, per: 1 小節の拍数, show: 線を出す, snap: 吸い付く }
import { split, endOf, withMembers } from './model.js';

export const BEAT0 = { bpm: 120, at: 0, per: 4, show: true, snap: true };
export const beatOf = (p) => p.beat || BEAT0;
// n 拍目（小数でもよい）のフレーム
export const frameOf = (p, n) => { const b = beatOf(p); return Math.round((b.at + (n * 60) / b.bpm) * p.fps); };
// フレーム f は、step 拍ごとに数えて何番目の区間か。境目は frameOf とぴったり同じになる
export function countAt(p, f, step = 1) {
  const b = beatOf(p); let n = Math.floor((((f + 0.5) / p.fps - b.at) * b.bpm) / 60 / step);
  while (frameOf(p, (n + 1) * step) <= f) n++;
  while (frameOf(p, n * step) > f) n--;
  return n;
}
// from 以上 to 以下にある拍 [{ f, n }]
export function beatsIn(p, from, to, step = 1) {
  const out = [];
  for (let n = countAt(p, from - 1, step) + 1; ; n++) { const f = frameOf(p, n * step); if (f > to) return out; if (f >= from && f !== out.at(-1)?.f) out.push({ f, n: n * step }); }
}
export const nearBeat = (p, f, step = 1) => { const n = countAt(p, f, step), a = frameOf(p, n * step), b = frameOf(p, (n + 1) * step); return f - a <= b - f ? a : b; };

// 選んだクリップを step 拍ごとに切る。できたクリップ全部の id を返す
export function cutAtBeats(p, ids, step) {
  const all = new Set(ids.filter((id) => { const c = p.clips.find((k) => k.id === id); return c && c.type !== 'camera' && c.type !== 'adjust' && !p.locked?.includes(c.layer); })), sel = p.clips.filter((c) => all.has(c.id));
  if (!sel.length) return { ids: [], cuts: 0 };
  const from = Math.min(...sel.map((c) => c.start)), to = Math.max(...sel.map(endOf)); let cuts = 0;
  for (const { f } of beatsIn(p, from + 1, to - 1, step)) {
    const now = p.clips.filter((c) => all.has(c.id) && c.start < f && endOf(c) > f).map((c) => c.id); if (!now.length) continue;
    const tops = new Set(now), inner = withMembers(p, now).filter((id) => !tops.has(id));
    // グループを選んでいるときは中身も切れる。選ぶのは外側だけにする
    const gids = new Set(p.clips.filter((c) => inner.includes(c.id)).map((c) => c.parent)), right = split(p, f, now);
    const nested = new Set(right.filter((c) => c.type === 'group').map((c) => c.gid));
    for (const c of right) if (!(c.parent && (gids.has(c.parent) || nested.has(c.parent)))) all.add(c.id);
    cuts++;
  }
  return { ids: [...all], cuts };
}

// ---- BPM の検出。d は src/spectrum.js の結果（1 秒 rate 回 × bands の高さ）
// 音の立ち上がりの並びを作り、いちばん合う間隔（BPM）と、いちばん合う始まりを探す
export function detectBeat(d, bands = 32, rate = 60) {
  const N = Math.floor(d.length / bands); if (N < rate * 4) return null;
  const all = new Float32Array(N), low = new Float32Array(N);
  for (let i = 1; i < N; i++) for (let b = 0; b < bands; b++) { const v = Math.max(0, d[i * bands + b] - d[(i - 1) * bands + b]); all[i] += v; if (b < 9) low[i] += v; }
  // まわりの平均より大きいところだけを残す
  const lift = (x) => { const o = new Float32Array(N), r = Math.round(rate * 0.4); let s = 0; const sum = [0]; for (const v of x) sum.push(s += v); for (let i = 0; i < N; i++) { const a = Math.max(0, i - r), z = Math.min(N, i + r + 1); o[i] = Math.max(0, x[i] - (sum[z] - sum[a]) / (z - a)); } const m = o.reduce((q, v) => q + v, 0) / N; if (m > 0) for (let i = 0; i < N; i++) o[i] = Math.min(o[i] / m, 12); return o; };
  const A = lift(all), L = lift(low), x = A.map((v, i) => v + L[i]); if (!x.some((v) => v)) return null;
  // 1) だいたいの速さ: 自己相関。1〜4 拍ぶん離れたところも似ているほど点が高い
  const far = Math.min(N - 1, Math.ceil(rate * 4.3)), ac = new Float32Array(far + 2), y = x.map((v, i) => (x[Math.max(0, i - 1)] + 2 * v + x[Math.min(N - 1, i + 1)]) / 4);
  for (let k = 0; k <= far; k++) { let s = 0; for (let i = k; i < N; i++) s += y[i] * y[i - k]; ac[k] = s / (N - k); }
  const mean = ac.subarray(Math.round(rate * 0.2)).reduce((s, v) => s + v, 0) / (far - rate * 0.2), at = (k) => { const i = Math.floor(k); return ac[i] + (ac[i + 1] - ac[i]) * (k - i) - mean; };
  const list = []; for (let b = 60; b <= 220; b += 0.5) { const k = (rate * 60) / b; let s = 0; for (let m = 1; m <= 4; m++) s += at(k * m) / (m === 3 ? 1.6 : 1); list.push([s * Math.exp(-0.5 * (Math.log2(b / 135) / 0.75) ** 2), b]); }
  list.sort((a, b) => b[0] - a[0]); const rough = list[0][1];
  // 2) 細かい速さ: 曲全体を通してずれない間隔を探す
  const fit = (b) => { let s = 0; for (const h of [1, 2, 4]) { const w = (2 * Math.PI * b * h) / 60 / rate, cw = Math.cos(w), sw = Math.sin(w); let c = 1, n = 0, re = 0, im = 0; for (let i = 0; i < N; i++) { re += x[i] * c; im += x[i] * n; const t = c * cw - n * sw; n = c * sw + n * cw; c = t; } s += Math.hypot(re, im) / N / (h === 1 ? 1 : 1.5); } return s; };
  let best = [0, rough]; const step = Math.max(0.01, Math.min(0.2, 6 / (N / rate)));
  for (let b = rough * 0.97; b <= rough * 1.03; b += step) { const s = fit(b); if (s > best[0]) best = [s, b]; }
  for (let w = step / 2; w > 0.002; w /= 2) for (const b of [best[1] - w, best[1] + w]) { const s = fit(b); if (s > best[0]) best = [s, b]; }
  let bpm = best[1]; for (const near of [Math.round(bpm), Math.round(bpm * 2) / 2]) if (Math.abs(near - bpm) < 0.35 && fit(near) > best[0] * 0.985) { bpm = near; break; } // 曲の速さは、ほとんどが切りのよい数
  bpm = Math.round(bpm * 100) / 100;
  // 3) 拍の場所: ずらしながら重ねて、いちばん立ち上がりが集まるところ
  const gap = (rate * 60) / bpm, comb = (o, q) => { let s = 0, n = 0; for (let t = o; t < N - 1; t += gap) { const i = Math.floor(t); s += q[i] + (q[i + 1] - q[i]) * (t - i); n++; } return n ? s / n : 0; };
  let ph = [-1, 0]; for (let o = 0; o < gap; o += 0.125) { const s = comb(o, A) + 1.5 * comb(o, L); if (s > ph[0]) ph = [s, o]; }
  // 4) 小節の頭: 4 拍のうち、低い音がいちばん強く入るところ（はずれることもあるので、画面で 1 拍ずつずらせる）
  const start = Math.max(0, x.findIndex((v, i) => v > 2 && i >= 1) - 2), first = Math.max(0, Math.ceil((start - ph[1]) / gap)); let bar = [-1, first];
  for (let k = 0; k < 4; k++) { let s = 0, n = 0; for (let t = ph[1] + (first + k) * gap; t < N - 1; t += gap * 4) { const i = Math.round(t); s += Math.max(L[i], L[i - 1] || 0, L[i + 1] || 0) * 1.5 + Math.max(A[i], A[i - 1] || 0, A[i + 1] || 0); n++; } if (n && s / n > bar[0] * (k ? 1.2 : 1)) bar = [s / n, first + k]; }
  const sharp = ph[0] / (comb((ph[1] + gap / 2) % gap, A) + 1.5 * comb((ph[1] + gap / 2) % gap, L) + 0.5);
  return { bpm, at: Math.max(0, (ph[1] + bar[1] * gap) / rate), sure: Math.min(1, sharp / 3) };
}
