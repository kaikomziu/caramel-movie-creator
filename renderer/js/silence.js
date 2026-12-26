// 無音のところを見つけて、切って詰める計算（画面には触らない）
import * as M from './model.js';
import { shiftKeys, mapKeys, srcTime } from './anim.js';

const PEAKS = 50; // 波形は 1 秒に 50 個（src/media.js と同じ）
export const hasSound = (p, c) => ['video', 'audio'].includes(M.kindOf(p, c)) && !!M.mediaOf(p, c)?.hasAudio;

// 切る対象。選んだもの。何も選んでいなければ、音のあるクリップが 1 つのレイヤーだけにあるときだけ、その全部
export function soundTargets(p, ids) {
  const list = p.clips.filter((c) => hasSound(p, c) && !c.frz && !M.isLocked(p, c)), sel = list.filter((c) => ids.includes(c.id));
  if (sel.length) return sel;
  return ids.length || new Set(list.map((c) => c.layer)).size > 1 ? [] : list;
}

// 無音の範囲 [始まり, 終わり) をフレームで返す。対象が複数あるときは、全部が黙っているところだけ
// db: これより小さい音は無音とみなす  min: この秒数より短い無音は残す  pad: 声の前後に残す秒数  keep: 切ってはいけないクリップ
export function findSilence(p, clips, peaksOf, { db, min, pad, keep = [] }) {
  if (!clips.length) return { ranges: [], sound: false };
  const from = Math.min(...clips.map((c) => c.start)), n = Math.max(...clips.map(M.endOf)) - from;
  const st = new Uint8Array(n), th = 256 * 10 ** (db / 20); // 0 = 何もない 1 = 無音 2 = 音がある
  let sound = false;
  for (const c of clips) {
    const pk = peaksOf(c), at = (f) => srcTime(p, c, f) * PEAKS;
    for (let f = 0; f < c.dur; f++) {
      const i = c.start - from + f, a = Math.floor(at(f) + 1e-6), b = Math.max(a + 1, Math.ceil(at(f + 1) - 1e-6));
      let on = false;
      for (let q = a; q < b && !on; q++) on = pk[q] >= th;
      if (on) { st[i] = 2; sound = true; } else if (!st[i]) st[i] = 1;
    }
  }
  for (const c of keep) st.fill(2, Math.max(0, c.start - from), Math.max(0, Math.min(n, M.endOf(c) - from)));
  const ranges = [], need = Math.max(1, Math.round(min * p.fps)), gap = Math.round(pad * p.fps);
  for (let i = 0; i < n;) {
    if (st[i] !== 1) { i++; continue; }
    let j = i; while (j < n && st[j] === 1) j++;
    // 声に接している側だけ、少し間を残す
    const a = i + (st[i - 1] === 2 ? gap : 0), b = j - (st[j] === 2 ? gap : 0);
    if (j - i >= need && b > a) ranges.push([a + from, b + from]);
    i = j;
  }
  return { ranges, sound };
}

// 時間の範囲を取りのぞいて詰める。all なら、ほかのレイヤーも同じだけ詰めて、ずれないようにする
export function cutTime(p, ids, ranges, all) {
  const map = (f) => ranges.reduce((n, [a, b]) => (f > a ? n - (Math.min(f, b) - a) : n), f);
  const layers = new Set(p.clips.filter((c) => ids.includes(c.id)).map((c) => c.layer)), out = [];
  for (const c of p.clips) {
    if (!all && !layers.has(c.layer)) { out.push(c); continue; }
    const s = map(c.start), end = M.endOf(c), e = map(end), kind = M.kindOf(p, c);
    if (e <= s) continue;
    if (e - s === c.dur) { c.start = s; out.push(c); continue; }
    if (ids.includes(c.id) || kind === 'video') { // 映像は同じところを切る
      const o = structuredClone(c), segs = [];
      let at = c.start;
      for (const [a, b] of ranges) { if (b <= at || a >= end) continue; if (a > at) segs.push([at, a]); at = Math.max(at, b); }
      if (at < end) segs.push([at, end]);
      segs.forEach(([a, b], i) => {
        const k = i ? { ...structuredClone(o), id: M.newId() } : c, d = a - o.start;
        k.start = map(a); k.dur = b - a; k.in = M.isStill(p, o) ? o.in : srcTime(p, o, d);
        delete k.full;
        shiftKeys(k, d);
        if (a !== o.start) k.tin = k.ain = k.cin = null;
        if (b !== end) k.tout = k.aout = k.cout = null;
        out.push(k);
      });
    } else { // 文字や画像は時間を縮める。BGM などの音は切らずに、終わりだけ短くする
      if (M.isStill(p, c)) { const from = c.start; mapKeys(c, (l) => [...new Map(l.map((q) => { const t = map(from + q.t) - s; return [t, { ...q, t }]; })).values()]); }
      c.start = s; c.dur = e - s;
      delete c.full;
      out.push(c);
    }
  }
  p.clips = out;
  M.tidy(p);
  return map;
}
