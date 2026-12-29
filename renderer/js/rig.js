// パーツの親子付け。親が動く・回る・大きさが変わると、子も一緒に動く。画面には触らない
// 親の clip.rn: 親としての名前。分割すると両方に残るので、切ったあとの続きにも付いていく
// 子の clip.rig: { to: 親の rn, m: 付けたときの親の姿勢の逆 }。いまの親の姿勢 × m を、子の置き場所にそのまま掛ける（付けた瞬間は動かない）
// 座標は画面の真ん中を原点にする（プロジェクトの大きさを変えてもずれない）。行列は canvas と同じ [a, b, c, d, e, f]
import { valueAt } from './anim.js';
import { nudge, nudges } from './clipanim.js';
import { anchorOf, markOf, hasAnchor } from './anchor.js';

let sizeOf = null; // 絵の大きさ。compositor.js が渡す（ここから読み込むと、画面のない検査で使えなくなる）
export const giveSize = (f) => { sizeOf = f; };
export const mul6 = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export const at6 = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const undo6 = (m) => { const d = m[0] * m[3] - m[1] * m[2], a = m[3] / d, b = -m[1] / d, c = -m[2] / d, e = m[0] / d; return [a, b, c, e, -(a * m[4] + c * m[5]), -(b * m[4] + e * m[5])]; };
export const grow = (m) => (m ? Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) : 1);

// f に映っている親。映っていなければ、いちばん近い時刻のもの
export function bossOf(p, c, f) {
  if (!c.rig) return null;
  let best = null, far = Infinity;
  for (const k of p.clips) if (k.rn === c.rig.to && k !== c) { const d = f < k.start ? k.start - f : f >= k.start + k.dur ? f - k.start - k.dur + 1 : 0; if (d < far) { best = k; far = d; } }
  return best;
}
// クリップの絵の置き方（親の分は入れない）
function own(p, c, f) {
  const on = f >= c.start && f < c.start + c.dur, t = on ? f - c.start : f < c.start ? 0 : c.dur - 1, v = (id) => valueAt(c, id, t), n = nudge(p, c, t); // 映っていない間は、端の姿勢のまま
  const s = Math.max(1e-3, (v('scale') / 100) * n.scale), r = ((v('rotation') + n.rot) * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r), sx = s * (Math.abs(n.sx) < 1e-3 ? 1e-3 : n.sx) * (c.flipH ? -1 : 1), sy = s * (Math.abs(n.sy) < 1e-3 ? 1e-3 : n.sy) * (c.flipV ? -1 : 1);
  const z = hasAnchor(c) && sizeOf ? sizeOf(p, c, t) : null, a = z && anchorOf(c, t, z.w, z.h), [ax, ay] = markOf(c, a), m = [cs * sx, sn * sx, -sn * sy, cs * sy, v('x') + n.x + (c.px || 0) + ax, v('y') + n.y + (c.py || 0) + ay];
  return a ? mul6(m, [1, 0, 0, 1, -a[0], -a[1]]) : m;
}
const world = (p, c, f, deep = 0) => { const m = own(p, c, f), up = rigAt(p, c, f, deep + 1); return up ? mul6(up, m) : m; };
// 子に掛ける変形（画面の真ん中が原点）。親がいなければ null
export function rigAt(p, c, f, deep = 0) {
  const b = deep < 30 && bossOf(p, c, f); // 輪になっていても止まるように
  return b ? mul6(world(p, b, f, deep), c.rig.m) : null;
}
// 同じ変形を、画面の左上が原点の座標で
export function rigMat(p, c, f) {
  const m = c.rig && rigAt(p, c, f); if (!m) return null; const x = p.width / 2, y = p.height / 2;
  return [m[0], m[1], m[2], m[3], m[4] + x - m[0] * x - m[2] * y, m[5] + y - m[1] * x - m[3] * y];
}
// 親をさかのぼって並べる（近い順）
export function bosses(p, c, f = c.start) { const out = []; for (let k = c; (k = bossOf(p, k, f)) && !out.includes(k) && k !== c;) out.push(k); return out; }
const MOVES = ['x', 'y', 'scale', 'rsX', 'rsY', 'rotation', 'anX', 'anY'];
export const rigMoves = (p, c) => !!c.rig && bosses(p, c).some((k) => p.clips.some((q) => q.rn === k.rn && (nudges(q) || MOVES.some((id) => q.keys?.[id]?.length > 1))));

const line = (p, c) => { const out = new Set(); const go = (k) => { if (!k.rig || out.has(k.rig.to)) return; out.add(k.rig.to); for (const q of p.clips) if (q.rn === k.rig.to) go(q); }; go(c); return out; }; // 先祖の名前
// b を c の親にできるか
export const canBoss = (p, c, b) => b !== c && !(c.rn && b.rn === c.rn) && (b.parent || '') === (c.parent || '') && !['camera', 'adjust'].includes(b.type) && !['camera', 'adjust'].includes(c.type) && !(c.rn && line(p, b).has(c.rn));

export function attach(p, c, b, f, name) {
  if (!canBoss(p, c, b)) return false;
  if (c.rig) detach(p, c, f);
  b.rn ||= name; c.rig = { to: b.rn, m: undo6(world(p, b, f)) };
  return true;
}
// 親から外す。f のコマで見えている場所・向き・大きさは、そのまま残す
export function detach(p, c, f) {
  const m = rigAt(p, c, f); delete c.rig; if (!m) return;
  const t = Math.min(c.dur - 1, Math.max(0, f - c.start)), mark = () => { if (!hasAnchor(c) || !sizeOf) return [0, 0]; const z = sizeOf(p, c, t); return markOf(c, anchorOf(c, t, z.w, z.h)); };
  const was = mark(), px = c.px || 0, py = c.py || 0, x = valueAt(c, 'x', t), y = valueAt(c, 'y', t), to = at6(m, [x + px + was[0], y + py + was[1]]), back = m[0] * m[3] - m[1] * m[2] < 0, turn = (Math.atan2(back ? -m[1] : m[1], back ? -m[0] : m[0]) * 180) / Math.PI, k = grow(m), r = (v) => Math.round(v * 1e3) / 1e3;
  if (back) c.flipH = !c.flipH;
  const now = mark(), change = (id, fn) => { if (c.keys?.[id]?.length) c.keys = { ...c.keys, [id]: c.keys[id].map((q) => ({ ...q, v: r(fn(q.v)) })) }; else c[id] = r(fn(c[id] ?? (['scale', 'rsX', 'rsY'].includes(id) ? 100 : 0))); };
  const dx = to[0] - px - now[0] - x, dy = to[1] - py - now[1] - y;
  const kx = Math.hypot(m[0], m[1]) / k, ky = Math.hypot(m[2], m[3]) / k; // 親が縦と横で違う大きさなら、傾いていない子にはその比率も残す
  if (Math.abs(kx - ky) > 1e-3 && Math.abs(Math.sin((valueAt(c, 'rotation', t) * Math.PI) / 180)) < 1e-3) { change('rsX', (v) => v * kx); change('rsY', (v) => v * ky); }
  change('x', (v) => v + dx); change('y', (v) => v + dy); change('scale', (v) => v * k); change('rotation', (v) => (back ? turn - v : v + turn));
}
// 貼り付けた複製どうしのつながりを、新しい名前に付け替える（親ごと複製したときは、複製の親に付く）
export function rename(list, newId) {
  const map = new Map(list.filter((c) => c.rn).map((c) => [c.rn, newId()]));
  for (const c of list) { if (c.rn) c.rn = map.get(c.rn); if (c.rig && map.has(c.rig.to)) c.rig = { ...c.rig, to: map.get(c.rig.to) }; }
}
