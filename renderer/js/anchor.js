// アンカーポイント（回転・拡大・立体の中心）。画面には触らない
// clip.anX / anY は、絵の幅と高さを 100 としたときの、絵の真ん中からのずれ（%）。左右反転すると、絵と一緒に裏返る
// x と y の意味は変えない（回転 0・拡大率 100% のときの絵の真ん中）。だから、アンカーが画面で見える場所は「x, y ＋ ずれ」になる
import { valueAt, setKey, setValue } from './anim.js';

export const SPOTS = [[-50, -50, '左上'], [0, -50, '上'], [50, -50, '右上'], [-50, 0, '左'], [0, 0, '真ん中'], [50, 0, '右'], [-50, 50, '左下'], [0, 50, '下'], [50, 50, '右下']];
export const hasAnchor = (c) => !!(c.anX || c.anY || c.keys?.anX?.length || c.keys?.anY?.length);
// 絵の真ん中からのずれ（px。拡大と反転の前）。真ん中のままなら null
export function anchorOf(c, t, w, h) {
  if (!hasAnchor(c)) return null;
  const x = (valueAt(c, 'anX', t) / 100) * w, y = (valueAt(c, 'anY', t) / 100) * h;
  return x || y ? [x, y] : null;
}
const flip = (c, a) => [a[0] * (c.flipH ? -1 : 1), a[1] * (c.flipV ? -1 : 1)];
// アンカーを中心に sx・sy 倍して rot（ラジアン）回したとき、絵の真ん中がどれだけ動くか
export function shiftOf(c, a, sx, sy, rot) {
  if (!a) return [0, 0];
  const [x, y] = flip(c, a), cs = Math.cos(rot), sn = Math.sin(rot);
  return [x - (x * sx * cs - y * sy * sn), y - (x * sx * sn + y * sy * cs)];
}
// 画面で見えるアンカーの、x, y からのずれ
export const markOf = (c, a) => (a ? flip(c, a) : [0, 0]);

// fn でアンカーや反転を変えても、いまの絵の場所が動かないように、x と y を直す。centerOf(c, t) は絵の真ん中の場所
export function hold(c, t, centerOf, fn) {
  const was = centerOf(c, t); fn(); const now = centerOf(c, t);
  const keys = [...(c.keys?.anX || []), ...(c.keys?.anY || [])], others = [...new Set(keys.map((k) => k.t))].filter((k) => k !== t);
  for (const [i, id] of [[0, 'x'], [1, 'y']]) {
    const d = was[i] - now[i], r = (v) => Math.round(v * 1e4) / 1e4; if (Math.abs(d) < 1e-3) continue;
    if (others.length) { // アンカーが動くときは、同じ時刻に x と y のキーも打つ。前後のキーのところの絵は動かさない
      const v = valueAt(c, id, t);
      if (!c.keys?.[id]?.length) for (const k of others) setKey(c, id, k, v, keys.find((q) => q.t === k).e);
      setKey(c, id, t, r(v + d), keys.find((q) => q.t === t)?.e);
    } else if (c.keys?.[id]?.length) c.keys = { ...c.keys, [id]: c.keys[id].map((k) => ({ ...k, v: r(k.v + d) })) }; // 道すじの形はそのまま、全体をずらす
    else c[id] = r((c[id] ?? 0) + d);
  }
}
// at: { anX, anY }（片方だけでもよい）
export function setAnchor(c, t, at, centerOf) {
  hold(c, t, centerOf, () => { for (const [id, v] of Object.entries(at)) setValue(c, id, t, Math.round(Math.min(500, Math.max(-500, v)) * 100) / 100); });
}

// アンカーを持たない形式へ書き出すための値の読み方。x と y に、中心がずれたぶんを足しておく。[読み方, 細かく分けて書くか]
export function baked(c, sizeOf) {
  if (!hasAnchor(c)) return [valueAt, false];
  const read = (k, id, t) => {
    const v = valueAt(k, id, t); if (id !== 'x' && id !== 'y') return v;
    const { w, h } = sizeOf(k, t), s = valueAt(k, 'scale', t) / 100;
    return v + shiftOf(k, anchorOf(k, t, w, h), (s * valueAt(k, 'rsX', t)) / 100, (s * valueAt(k, 'rsY', t)) / 100, (valueAt(k, 'rotation', t) * Math.PI) / 180)[id === 'x' ? 0 : 1];
  };
  return [read, ['rotation', 'scale', 'rsX', 'rsY', 'anX', 'anY'].some((id) => c.keys?.[id]?.length > 1 || c.rep?.[id])];
}
