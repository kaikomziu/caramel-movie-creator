// 髪揺れ・なびき。根元から毛先へ引いた線に沿って、絵を曲げる。線の根元は動かず、毛先ほど大きく動く
// clip.sway = [{ pts: 絵の幅と高さを 1 とした点（根元が先頭）, kind, w: 曲げる幅（絵の高さに対する %）, amp: 毛先の角度, hz: 速さ, lag: 毛先の遅れ, fol: 動きについてくる強さ（%）, by: 拍に合わせるときの間隔, on: PSD のレイヤー }]
// 書き換えるときは必ず新しいオブジェクトにする。揺れは時刻とキーフレームだけで決まる（プレビューと書き出しで同じ絵にするため）
import { anchorOf, shiftOf } from './anchor.js';
import { valueAt } from './anim.js';
import { nudge, nudges } from './clipanim.js';
import { rigAt, rigMoves, mul6 } from './rig.js';
import { beatOf } from './beat.js';
import { mesh } from './gl.js';

export const SWAYS = {
  long: ['長い髪', { w: 12, amp: 14, hz: 0.45, lag: 0.35, fol: 100 }], bangs: ['前髪・横の髪', { w: 8, amp: 7, hz: 0.6, lag: 0.2, fol: 70 }], tail: ['しっぽ', { w: 10, amp: 28, hz: 0.7, lag: 0.45, fol: 100 }],
  ribbon: ['耳・リボン', { w: 8, amp: 9, hz: 1, lag: 0.15, fol: 80 }], cloth: ['服のすそ・マント', { w: 18, amp: 10, hz: 0.4, lag: 0.5, fol: 90 }], soft: ['ぷるぷる', { w: 12, amp: 0, hz: 1, lag: 0.05, fol: 160 }],
};
export const SWAY_BY = { '': '自由（下の速さ）', '1.0': '1 拍で行って戻る', '2.0': '2 拍で行って戻る', '4.0': '4 拍で行って戻る' };
export const newSway = (pts, kind = 'long') => ({ pts, kind, ...SWAYS[kind][1], by: '', on: '' });
export const EDGE = 1.7; // 幅のこの倍のところまでで、なめらかに動かなくなる

const N = 24, curves = new WeakMap();
// 点をなめらかにつなぎ、同じ間隔の N + 1 個にする
export function curveOf(pts, w, h, n = N) {
  const p = pts.map(([x, y]) => [x * w, y * h]), at = (i) => p[Math.min(p.length - 1, Math.max(0, i))], fine = [];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], gap = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const lean = (u, v) => { const x = (v[0] - u[0]) / 2, y = (v[1] - u[1]) / 2, k = Math.min(1, gap / (Math.hypot(x, y) || 1)); return [x * k, y * k]; }, m = lean(a, c), n = lean(b, d); // 点の間隔が偏っていても、行きすぎて折り返さないようにする
    for (let k = 0; k < 16; k++) { const t = k / 16, t2 = t * t, t3 = t2 * t; fine.push([0, 1].map((j) => (2 * t3 - 3 * t2 + 1) * b[j] + (t3 - 2 * t2 + t) * m[j] + (3 * t2 - 2 * t3) * c[j] + (t3 - t2) * n[j])); }
  }
  fine.push(at(p.length - 1));
  const sum = [0]; for (let i = 1; i < fine.length; i++) sum.push(sum[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const len = sum.at(-1), out = []; let j = 1;
  for (let i = 0; i <= n; i++) { const g = (len * i) / n; while (j < sum.length - 1 && sum[j] < g) j++; const u = (g - sum[j - 1]) / (sum[j] - sum[j - 1] || 1); out.push([0, 1].map((k) => fine[j - 1][k] + (fine[j][k] - fine[j - 1][k]) * Math.min(1, u))); }
  return Object.assign(out, { len });
}
function curve(o, w, h) { let c = curves.get(o.pts); if (!c || c.w !== w || c.h !== h) { c = Object.assign(curveOf(o.pts, w, h), { w, h }); curves.set(o.pts, c); } return c; }

// クリップの中心からの場所 → 画面、の変形（グループの動きも入れる）。[a, b, c, d, e, f]
function spot(p, c, groups, f, w, h) {
  const one = (k, t, w, h) => {
    const v = (id) => valueAt(k, id, t), n = nudge(p, k, t), s = (v('scale') / 100) * n.scale, r = ((v('rotation') + n.rot) * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r), sx = s * n.sx * (k.flipH ? -1 : 1), sy = s * n.sy * (k.flipV ? -1 : 1), [ax, ay] = shiftOf(k, anchorOf(k, t, w, h), s * n.sx, s * n.sy, r);
    return [cs * sx, sn * sx, -sn * sy, cs * sy, v('x') + n.x + (k.px || 0) + ax, v('y') + n.y + (k.py || 0) + ay];
  };
  const up = (k, m) => { const r = k.rig && rigAt(p, k, f); return r ? mul6(r, m) : m; }; // 親と一緒に動くぶん
  let m = up(c, one(c, f - c.start, w, h));
  for (const g of groups) { const o = one(g, f - g.start, g.pw, g.ph), x = m[4] - g.px, y = m[5] - g.py; m = [o[0] * m[0] + o[2] * m[1], o[1] * m[0] + o[3] * m[1], o[0] * m[2] + o[2] * m[3], o[1] * m[2] + o[3] * m[3], o[0] * x + o[2] * y + o[4], o[1] * x + o[3] * y + o[5]]; m = up(g, m); }
  return m;
}
const RATE = 60, BACK = 150; // 2.5 秒前から数える。それより前の動きは、もう収まっている
// 動きに遅れてついてくる分。根元をばねで追いかける点を考え、根元とのずれを角度にする。戻り値は (何秒前か) → 角度
function chase(track, a, z, soft) {
  const w = Math.PI * 2 * (1.9 - 1.1 * Math.min(1, soft)), dt = 1 / RATE, to = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]], out = [];
  let y, v = [0, 0, 0], old, turn = 0, last;
  for (const m of track) {
    const r = to(m, a), e = to(m, z), dx = e[0] - r[0], dy = e[1] - r[1], q = Math.atan2(dy, dx), l2 = Math.max(1, dx * dx + dy * dy);
    if (last !== undefined) turn += Math.atan2(Math.sin(q - last), Math.cos(q - last)); last = q;
    const x = [r[0], r[1], turn]; if (!y) { y = [...x]; old = x; }
    for (let i = 0; i < 3; i++) { v[i] += (w * w * (x[i] - y[i]) + 2 * 0.22 * w * (0.15 * ((x[i] - old[i]) / dt) - v[i])) * dt; y[i] += v[i] * dt; }
    old = x;
    const b = ((dx * (y[1] - x[1]) - dy * (y[0] - x[0])) / l2 + (y[2] - x[2])) * (m[0] * m[3] - m[1] * m[2] < 0 ? -1 : 1);
    out.push(1.2 * Math.tanh((b * 1.6) / 1.2)); // 根元から少しずつ曲がるぶん、毛先のずれは角度の半分ほどになるので増やす。急に飛んでも、折れ曲がらないようにする
  }
  return (sec) => { const i = Math.max(0, out.length - 1 - sec * RATE), j = Math.floor(i); return out[j] + ((out[j + 1] ?? out[j]) - out[j]) * (i - j); };
}
// いまの曲がり方。w h は絵の大きさ、unit はその 1 がプロジェクトの何 px か（拡大率 100% のとき）。動かないなら null
export function swaysAt(p, c, t, w, h, unit = 1) {
  if (!c.sway?.length) return null;
  const power = valueAt(c, 'swA', t) / 100, wind = valueAt(c, 'swW', t) / 100, f = c.start + t, sec = f / p.fps; if (!power && !wind) return null;
  const groups = []; for (let k = c; k.parent;) { const g = p.clips.find((q) => q.type === 'group' && q.gid === k.parent && q.start <= f && q.start + q.dur > f); if (!g || groups.includes(g)) break; groups.push(g); k = g; }
  const live = [c, ...groups].some((k) => nudges(k) || rigMoves(p, k) || ['x', 'y', 'scale', 'rsX', 'rsY', 'rotation', 'anX', 'anY'].some((id) => k.keys?.[id]?.length > 1)); let track;
  const now = spot(p, c, groups, f, w * unit, h * unit), det = now[0] * now[3] - now[1] * now[2] < 0 ? -1 : 1;
  return c.sway.map((o, i) => {
    const A = curve(o, w, h), tip = A[N], root = A[0], loc = ([x, y]) => [(x - w / 2) * unit, (y - h / 2) * unit];
    let follow = null;
    if (live && power && o.fol) { track ||= Array.from({ length: BACK + 1 }, (_, k) => spot(p, c, groups, f - ((BACK - k) / RATE) * p.fps, w * unit, h * unit)); follow = chase(track, loc(root), loc(tip), o.lag); }
    // 風は、画面の右（マイナスは左）へ流す
    const [a, b] = loc(root), [d, e] = loc(tip), dx = now[0] * (d - a) + now[2] * (e - b), dy = now[1] * (d - a) + now[3] * (e - b), blow = (-dy / (Math.hypot(dx, dy) || 1)) * wind * det;
    const B = beatOf(p), turns = o.by ? ((sec - B.at) * B.bpm) / 60 / Number(o.by) : sec * o.hz + i * 0.17, amp = (o.amp * Math.PI) / 180;
    const angle = (s) => {
      const u = (turns - o.lag * s * 0.6) * Math.PI * 2, swing = o.by ? Math.sin(u) : 0.8 * Math.sin(u) + 0.3 * Math.sin(u * 1.618 + i * 2.1 + 1);
      const gust = blow * (0.95 + 0.12 * Math.sin((sec * 2.3 - s * 0.9) * Math.PI * 2 + i)); // 吹かれている間は、こまかくはためく
      return s * (power * (amp * swing + (follow ? (o.fol / 100) * follow(o.lag * s * 0.3) : 0)) + gust);
    };
    const to = [[...root]], turn = []; for (let k = 0; k <= N; k++) turn.push(angle(k / N));
    for (let k = 0; k < N; k++) { const q = (turn[k] + turn[k + 1]) / 2, x = A[k + 1][0] - A[k][0], y = A[k + 1][1] - A[k][1], cs = Math.cos(q), sn = Math.sin(q); to.push([to[k][0] + x * cs - y * sn, to[k][1] + x * sn + y * cs]); }
    return { from: A, to, turn, w: Math.max(1e-3, (o.w / 100) * h), on: o.on || '' };
  });
}
// 場所 (x, y) の行き先。いちばん近い線の場所と一緒に動かし、幅の外では動かさない
export function moved(l, x, y) {
  const { from: A, to: B, turn, w } = l; let best = Infinity, at = 0, u = 0;
  for (let k = 0; k < N; k++) { const ax = A[k][0], ay = A[k][1], dx = A[k + 1][0] - ax, dy = A[k + 1][1] - ay, q = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), ex = x - ax - dx * q, ey = y - ay - dy * q, d = ex * ex + ey * ey; if (d < best) { best = d; at = k; u = q; } }
  const far = Math.sqrt(best); if (far >= w * EDGE) return null;
  const v = Math.max(0, (far / w - 1) / (EDGE - 1)), k = 1 - v * v * (3 - 2 * v), r = turn[at] + (turn[at + 1] - turn[at]) * u, cs = Math.cos(r), sn = Math.sin(r);
  const mix = (P, j) => P[at][j] + (P[at + 1][j] - P[at][j]) * u, ox = x - mix(A, 0), oy = y - mix(A, 1);
  return [k * (mix(B, 0) + ox * cs - oy * sn - x), k * (mix(B, 1) + ox * sn + oy * cs - y)];
}
const boxes = (l) => { const e = l.w * EDGE, X = l.from.map((q) => q[0]), Y = l.from.map((q) => q[1]); return [Math.min(...X) - e, Math.min(...Y) - e, Math.max(...X) + e, Math.max(...Y) + e]; };
let sheet;
// 絵 img（場所 x y、大きさ w h）を曲げる。res は 1 あたりの px。戻り値の cv は、まわりを m だけ広げた絵（次に GPU を使うまでに写すこと）。曲げるところがなければ null
export function bend(img, x, y, w, h, lines, res) {
  const use = lines.map((l) => [l, boxes(l)]).filter(([, b]) => b[0] < x + w && b[2] > x && b[1] < y + h && b[3] > y); if (!use.length) return null;
  const big = Math.max(w, h); let k = Math.min(res, 4000 / big);
  // まわりに透明な 2px を付けて、ふちがぎざぎざにならないようにする
  const sw = Math.max(1, Math.round(w * k)), sh = Math.max(1, Math.round(h * k)), kx = sw / w, ky = sh / h, x0 = x - 2 / kx, y0 = y - 2 / ky, W = w + 4 / kx, H = h + 4 / ky;
  sheet ||= new OffscreenCanvas(1, 1); if (sheet.width !== sw + 4 || sheet.height !== sh + 4) { sheet.width = sw + 4; sheet.height = sh + 4; }
  const g = sheet.getContext('2d'); g.clearRect(0, 0, sw + 4, sh + 4); g.imageSmoothingQuality = 'high'; g.drawImage(img, 2, 2, sw, sh);
  const cell = Math.max(big / 72, Math.min(...use.map(([l]) => Math.min(l.w / 3, l.from.len / 10)))), nx = Math.max(4, Math.min(72, Math.ceil(W / cell))), ny = Math.max(4, Math.min(72, Math.ceil(H / cell))), at = new Float32Array((nx + 1) * (ny + 1) * 4);
  let far = 0;
  for (let j = 0, n = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const px = x0 + (W * i) / nx, py = y0 + (H * j) / ny; let dx = 0, dy = 0;
    for (const [l, b] of use) if (px > b[0] && px < b[2] && py > b[1] && py < b[3]) { const d = moved(l, px, py); if (d) { dx += d[0]; dy += d[1]; } }
    const qx = px + dx, qy = py + dy; far = Math.max(far, x - qx, qx - x - w, y - qy, qy - y - h);
    at[n++] = qx; at[n++] = qy; at[n++] = i / nx; at[n++] = j / ny;
  }
  const m = Math.ceil(far / (big / 24)) * (big / 24); k = Math.min(1, 4096 / ((big + m * 2) * Math.max(kx, ky))); // 広げる量は段階にして、毎コマ作り直さないようにする
  const cw = Math.round((w + m * 2) * kx * k), ch = Math.round((h + m * 2) * ky * k);
  for (let n = 0; n < at.length; n += 4) { at[n] = ((at[n] - x + m) / (w + m * 2)) * 2 - 1; at[n + 1] = 1 - ((at[n + 1] - y + m) / (h + m * 2)) * 2; }
  return { cv: mesh(sheet, at, nx, ny, cw, ch), m };
}
