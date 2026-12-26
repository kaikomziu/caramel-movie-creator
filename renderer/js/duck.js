// 声が鳴っている間だけ、曲を下げる計算（画面には触らない。書き出しの音声処理からも使う）
// clip.duck = 下げる量 (dB)。clip.duckBy = '' なら、セリフとマイクで録音した声。'layer:番号' なら、そのレイヤーの音
// 声が出ているところは、波形（1 秒に 50 個）から調べて spoken に入れておく
import { srcTime, audible } from './anim.js';

const PEAKS = 50, FLOOR = 10; // これより小さい音（0〜255）は、声とみなさない
export const spoken = new Map(); // 素材 id → 波形
const isVoice = (c) => c.type === 'voice' || c.mic;
export const ducks = (p) => p.clips.some((c) => c.duck > 0);
// me を下げる声のクリップ
const sources = (p, me) => {
  const by = me.duckBy || '', l = by.startsWith('layer:') ? Number(by.slice(6)) : null;
  return p.clips.filter((c) => c !== me && c.id !== me.id && c.mediaId && !p.hidden.includes(c.layer) && !(c.duck > 0) && audible(c) && (l === null ? isVoice(c) : c.layer === l));
};
// 要る波形を先に調べる。read(素材) → 波形
export async function listen(p, read) {
  if (!ducks(p)) return;
  const need = new Set(p.clips.filter((c) => c.duck > 0).flatMap((c) => sources(p, c)).map((c) => c.mediaId));
  for (const m of p.media) if (need.has(m.id) && !m.missing && m.hasAudio !== false && !spoken.has(m.id)) spoken.set(m.id, await read(m));
}
const IN = 0.25, OUT = 0.6, GAP = 0.7; // 下がり始める早さ・戻る長さ・これより短い間では戻さない（秒）
// 声の出ている範囲 [始まり, 終わり]（フレーム）。近いものはつなぐ
export function speech(p, me) {
  const l = [];
  for (const c of sources(p, me)) {
    const d = spoken.get(c.mediaId); if (!d?.length) { l.push([c.start, c.start + c.dur]); continue; } // まだ調べていないときは、クリップ全体
    let from = null;
    for (let f = 0; f <= c.dur; f++) {
      const a = Math.floor(srcTime(p, c, f) * PEAKS), b = Math.max(a + 1, Math.floor(srcTime(p, c, f + 1) * PEAKS)); let on = false;
      if (f < c.dur) for (let i = a; i < b && !on; i++) on = d[i] > FLOOR;
      if (on) from ??= f; else if (from !== null) { l.push([c.start + from, c.start + f]); from = null; }
    }
  }
  l.sort((a, b) => a[0] - b[0]);
  const out = []; for (const [a, b] of l) { const z = out.at(-1); if (z && a - z[1] <= GAP * p.fps) z[1] = Math.max(z[1], b); else out.push([a, b]); }
  return out;
}
// 同じ内容なら計算し直さない。毎フレーム何度も呼ばれるので、数を混ぜて手早く見分ける
const memo = new Map();
function sign(p, me) {
  let h = p.fps; const mix = (n) => { h = (Math.imul(h ^ (n | 0), 16777619) + (h >>> 13)) | 0; };
  for (const c of p.clips) {
    if (!c.mediaId || !(isVoice(c) || me.duckBy)) continue;
    mix(c.start); mix(c.dur); mix(c.layer); mix(c.in * 1000); mix((c.speed || 1) * 1000); mix(c.duck > 0 ? 1 : 0); mix(spoken.get(c.mediaId)?.length ?? -1); mix(c.curve ? c.curve.pts.reduce((s, q) => s * 7 + q[0] * 997 + q[1] * 91, 1) : 0);
    for (let i = 0; i < c.mediaId.length; i += 3) mix(c.mediaId.charCodeAt(i));
  }
  for (const l of p.hidden) mix(l + 77); return h;
}
// フレーム f での倍率（1 = そのまま）
export function duckAt(p, me, f) {
  const key = `${me.id}|${me.duckBy || ''}|${me.layer}`, s = sign(p, me); let m = memo.get(key);
  if (m?.s !== s) { if (memo.size > 200) memo.clear(); memo.set(key, (m = { s, l: speech(p, me) })); }
  let k = 0; const a = IN * p.fps, b = OUT * p.fps;
  for (const [x, y] of m.l) { if (x - a > f) break; const v = f < x ? 1 - (x - f) / a : f <= y ? 1 : 1 - (f - y) / b; if (v > k) k = v; }
  return 10 ** (-(me.duck * k * k * (3 - 2 * k)) / 20);
}
