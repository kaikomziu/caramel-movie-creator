// 絵の切り替え。clip = { type: 'flip', pics: [素材 id], flBy, flBeat, flN, flOrder, flSec, auLayer }。どの絵を出すかは時刻だけで決まる
import { countAt } from './beat.js';
import { talkLevel, loud } from './sound.js';

export const FLIP_BY = { beat: '拍ごと', frames: '決めたコマ数ごと', blink: 'まばたき（1 枚目が開いた目）', talk: '声・音に合わせる（1 枚目が閉じた口）' };
export const FLIP_ORDER = { loop: '順番にくり返す', turn: '行ったり来たり', random: 'ランダム', once: '1 回だけ（最後で止まる）' };
export const STEPS = { 0.25: '1/4 拍', 0.5: '半拍', '1.0': '1 拍', '2.0': '2 拍', '4.0': '4 拍', '8.0': '8 拍' }; // '1.0' と書くのは、整数の名前だと順番が変わるため
const rnd = (n, k) => { const x = Math.sin(n * 91.7 + k * 47.3 + 0.3) * 43758.5453; return x - Math.floor(x); };
const mod = (a, n) => ((a % n) + n) % n;
// くじ引き。同じ絵が続かないように、前とは必ず違うものにする
function dice(n, k, seed) { let v = Math.floor(rnd(0, seed) * k); if (n < 0) return v; for (let i = Math.max(1, n - 200); i <= n; i++) v = (v + 1 + Math.floor(rnd(i, seed) * (k - 1))) % k; return v; }

export function flipIndex(p, c, t, k) {
  if (k < 2) return 0;
  const lead = c.lead || 0, f = Math.floor(c.start + t + 1e-6), from = c.start - lead, by = c.flBy || 'beat';
  if (by === 'talk') { const v = c.auLayer === null || c.auLayer === undefined ? Math.max(talkLevel(p, f), loud(p, f, 'mid')) : talkLevel(p, f, `layer:${c.auLayer}`); return v < 0.12 ? 0 : Math.min(k - 1, 1 + Math.floor(((v - 0.12) / 0.6) * (k - 1))); }
  if (by === 'blink') { // 開いた目 → 途中 → 閉じた目 → 途中 → 開いた目。間はすこしずつ変える
    const every = Math.max(0.6, c.flSec || 3) * p.fps, at = f - from + every * 0.5, n = Math.floor(at / every), hold = Math.max(1, Math.round(p.fps / 24)), go = mod(at, every) - rnd(n, 7) * (every - hold * k * 2) * 0.5, s = Math.floor(go / hold);
    return go < 0 || s >= k * 2 - 2 + (k === 2) ? 0 : k === 2 ? 1 : s < k - 1 ? s + 1 : k * 2 - 3 - s;
  }
  const n = by === 'frames' ? Math.floor((f - from) / Math.max(1, c.flN || 5)) : countAt(p, f, c.flBeat || 1) - countAt(p, from, c.flBeat || 1), how = c.flOrder || 'loop';
  if (how === 'once') return Math.min(k - 1, Math.max(0, n));
  if (how === 'random') return dice(n, k, c.seed || 1);
  if (how === 'turn') { const m = mod(n, k * 2 - 2); return m < k ? m : k * 2 - 2 - m; }
  return mod(n, k);
}
export const picsOf = (p, c) => (c.pics || []).map((id) => p.media.find((m) => m.id === id)).filter((m) => m && !m.missing);
export function picOf(p, c, t) { const l = picsOf(p, c); return l[flipIndex(p, c, t, l.length)]; }
