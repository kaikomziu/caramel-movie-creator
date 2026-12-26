// 音に合わせて動かすための、音の大きさ。素材ごとに高さ別の強さを先に調べておき（src/spectrum.js）、時刻だけで決まる値を返す
import { itemEnd, srcTime, gainAt, audible, extOf } from './anim.js';

export const BANDS = 32, RATE = 60; // src/spectrum.js と同じ
export const spectra = new Map(); // 素材 id → Uint8Array（1 秒に 60 個 × 32 の高さ）
export const HEARS = { all: ['全体', 0, 32], low: ['低い音（ドラム・ベース）', 0, 9], mid: ['声・メロディー', 11, 23], high: ['高い音（シンバル）', 23, 32] };
const REACT = ['auS', 'auX', 'auY', 'auR', 'auG', 'auB', 'auO'];
// 立ち絵の口を、声に合わせて動かすか
export const talks = (c) => !!c.mouth?.[2];
export const reacts = (c) => REACT.some((id) => c[id] || c.keys?.[id]?.length);
export const needsSound = (p) => p.clips.some((c) => c.type === 'wave' || (c.type === 'flip' && c.flBy === 'talk') || reacts(c) || talks(c));
export const heard = (p) => p.media.filter((m) => m.hasAudio && !m.missing && p.clips.some((c) => c.mediaId === m.id));

let memo = new WeakMap(); // 同じコマで何度も使うので覚えておく
// フレーム f に鳴っている音の、高さ別の強さ（0〜1）。layer があれば、そのレイヤーの音だけ
export function levels(p, f, layer = null) {
  const key = `${f}|${layer}|${spectra.size}`; let m = memo.get(p);
  if (m?.key === key) return m.v;
  const out = new Float32Array(BANDS);
  for (const c of p.clips) {
    if (!c.mediaId || p.hidden.includes(c.layer) || (layer !== null && c.layer !== layer) || c.start > f || itemEnd(c) + extOf(p, c) <= f || !audible(c)) continue;
    const d = spectra.get(c.mediaId); if (!d?.length) continue;
    const t = f - c.start, g = Math.min(1.5, gainAt(p, c, t)), at = Math.floor(srcTime(p, c, t + 0.5) * RATE), from = Math.floor(c.in * RATE);
    if (g <= 0) continue;
    for (let j = 0; j < 14; j++) { // 鳴った瞬間に上がり、少しずつ下がる
      const row = at - j; if (row < from) break;
      const k = (g * 0.84 ** j) / 255; for (let i = 0; i < BANDS; i++) { const v = (d[row * BANDS + i] || 0) * k; if (v > out[i]) out[i] = v; }
    }
  }
  memo.set(p, { key, v: out });
  return out;
}
export const freshSound = () => { memo = new WeakMap(); }; // 描くたびに呼ぶ（音量などを変えたあとに、古い値を使わないように）
// しゃべっている強さ（0〜1）。音量つまみに関係なく、その声のいちばん大きいところを 1 とする
// who: 空 = セリフ全部、'who:名前' = その話し手、'layer:番号' = そのレイヤーの音
const tops = new WeakMap();
const mean = (d, row) => { let s = 0; for (let i = 0; i < BANDS; i++) s += d[row * BANDS + i] || 0; return s / BANDS; };
export function talkLevel(p, f, who = '') {
  let v = 0;
  for (const c of p.clips) {
    if (!c.mediaId || p.hidden.includes(c.layer) || c.start > f || itemEnd(c) <= f || !audible(c)) continue;
    if (who.startsWith('layer:') ? c.layer !== Number(who.slice(6)) : c.type !== 'voice' || (who && c.who !== who.slice(4))) continue;
    const d = spectra.get(c.mediaId); if (!d?.length) continue;
    if (!tops.has(d)) { const l = []; for (let r = 0; r * BANDS < d.length; r++) l.push(mean(d, r)); l.sort((a, b) => a - b); tops.set(d, Math.max(1, l[Math.floor(l.length * 0.97)])); }
    const at = Math.floor(srcTime(p, c, f - c.start) * RATE); let s = 0;
    for (let j = 0; j < 4; j++) s += mean(d, at + j);
    v = Math.max(v, s / 4 / tops.get(d));
  }
  return Math.min(1, v);
}
export function loud(p, f, band = 'all', layer = null) {
  const l = levels(p, f, layer), [, a, b] = HEARS[band] || HEARS.all; let s = 0;
  for (let i = a; i < b; i++) s += l[i];
  return Math.min(1, (s / (b - a)) * 1.25);
}
