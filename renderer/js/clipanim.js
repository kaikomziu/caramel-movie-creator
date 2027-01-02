// 登場・退場・ずっと動くアニメ。画像・動画・図形など、文字以外にも付けられる。ここで自動のゆれと音への反応も 1 つにまとめる
// cin / cout = { type, dur: フレーム, amp: % }、cloop = { type, amp: %, hz }
import { ease, valueAt, wobble, wobbles } from './anim.js';
import { loud, reacts } from './sound.js';

const soft = (k) => 1 - (1 - k) ** 3, BACK = [0.3, 1.5, 0.6, 1], full = (k, n) => Math.min(1, k * n), wave = (k, n) => Math.cos(k * Math.PI * 2 * n) * (1 - k) ** 2;
const even = (k) => k * k * (3 - 2 * k); // ゆっくり始まって、ゆっくり止まる
const rnd = (n, k) => { const x = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

// [登場の名前, 退場の名前, (k: 0 = 見えない → 1 = ふつう, W, H, m: 強さ, out: 退場か, n: フレーム)]
// x y: ずれ  s sx sy: 大きさ  r: 回転  rx ry: 立体の回転  a: 濃さ  b: ぼけ  gl: グリッチ  zb: 放射ぼけ  cl ct cr cb: 左・上・右・下から隠す割合（0〜1。形はゆがまない）
export const CIN = {
  fade: ['ふわっと出る', 'ふわっと消える', (k) => ({ a: k })],
  pop: ['ポンと出る', 'シュッと縮む', (k, W, H, m, out) => ({ s: out ? soft(k) : ease(BACK, k), a: full(k, 5) })],
  near: ['大きいところから', '大きくなって消える', (k, W, H, m) => ({ s: 1 + m * (1 - soft(k)), a: k })],
  far: ['小さいところから', '遠ざかる', (k) => ({ s: soft(k), a: full(k, 2) })],
  up: ['下からすっと', '下へすっと', (k, W, H, m) => ({ y: H * 0.25 * m * (1 - soft(k)), a: full(k, 1.6) })],
  down: ['上からすっと', '上へすっと', (k, W, H, m) => ({ y: -H * 0.25 * m * (1 - soft(k)), a: full(k, 1.6) })],
  left: ['左からすっと', '左へすっと', (k, W, H, m) => ({ x: -W * 0.25 * m * (1 - soft(k)), a: full(k, 1.6) })],
  right: ['右からすっと', '右へすっと', (k, W, H, m) => ({ x: W * 0.25 * m * (1 - soft(k)), a: full(k, 1.6) })],
  drop: ['落ちてはずむ', '落ちていく', (k, W, H, m, out) => ({ y: out ? H * 1.3 * (1 - k) ** 2 : -H * 1.1 * (1 - ease('bounce', k)) })],
  roll: ['転がってくる', '転がっていく', (k, W, H, m) => ({ x: -W * 1.1 * (1 - soft(k)), r: -360 * m * (1 - soft(k)) })],
  spin: ['回りながら', '回りながら消える', (k, W, H, m) => ({ r: -360 * m * (1 - soft(k)), s: soft(k), a: full(k, 3) })],
  flipX: ['くるっと横にめくる（立体）', '横にめくれる（立体）', (k, W, H, m, out) => ({ ry: 90 * (1 - (out ? soft(k) : ease(BACK, k))), a: full(k, 6) })],
  flipY: ['くるっと縦にめくる（立体）', '縦にめくれる（立体）', (k, W, H, m, out) => ({ rx: -90 * (1 - (out ? soft(k) : ease(BACK, k))), a: full(k, 6) })],
  coin: ['コインのように回る（立体）', 'コインのように消える（立体）', (k, W, H, m) => ({ ry: 720 * m * (1 - soft(k)), s: soft(k), a: full(k, 4) })],
  fall: ['手前に倒れてくる（立体）', '奥へ倒れる（立体）', (k, W, H, m) => ({ rx: 75 * (1 - soft(k)), y: H * 0.3 * m * (1 - soft(k)), a: full(k, 2) })],
  swing: ['ぶら下がってゆれる', 'ゆれて消える', (k, W, H, m) => ({ r: 40 * m * wave(k, 1.75), a: full(k, 4) })],
  jelly: ['ぷるんと出る', 'つぶれて消える', (k, W, H, m, out) => (out ? { sx: 1 + (1 - k) * 0.6, sy: k } : { sx: Math.max(0, 1 - wave(k, 2)), sy: Math.max(0, 1 + 0.9 * wave(k, 2) - 1.9 * (1 - full(k, 5))), a: full(k, 8) })],
  open: ['横に開く', '横に閉じる', (k) => ({ sx: soft(k) })],
  tv: ['テレビがつく', 'テレビが消える', (k) => ({ sx: full(k, 2), sy: Math.max(0.012, soft(Math.max(0, k * 2 - 1))), wh: k < 1 ? 0.9 * (1 - k) : 0 })],
  showL: ['左から広がる', '左へ縮んで消える', (k) => ({ cr: 1 - even(k) })],
  showR: ['右から広がる', '右へ縮んで消える', (k) => ({ cl: 1 - even(k) })],
  showU: ['上から広がる', '上へ縮んで消える', (k) => ({ cb: 1 - even(k) })],
  showD: ['下から広がる', '下へ縮んで消える', (k) => ({ ct: 1 - even(k) })],
  blur: ['ぼけから', 'ぼけて消える', (k, W, H, m) => ({ b: W * 0.04 * m * (1 - k), a: k })],
  rush: ['勢いよく迫る', '勢いよく去る', (k, W, H, m) => ({ s: 1 + 1.2 * m * (1 - soft(k)), zb: 0.9 * m * (1 - k), a: full(k, 2) })],
  glitch: ['グリッチ', 'グリッチで消える', (k, W, H, m, out, n) => ({ gl: 1.1 * m * (1 - k), a: k < 0.7 && rnd(Math.floor(n / 2), 3) > 0.35 + k ? 0 : 1 })],
  slam: ['ドンと叩きつける', '手前へ飛んで消える', (k, W, H, m, out, n) => { const u = Math.min(1, k / 0.4), q = k > 0.4 ? ((1 - k) / 0.6) ** 2 : 0; return out ? { s: 1 + 2.5 * m * (1 - soft(k)), a: full(k, 2) } : { s: 1 + 2.5 * m * (1 - u) ** 2, a: full(u, 2), x: (rnd(n, 7) - 0.5) * H * 0.05 * m * q, y: (rnd(n, 8) - 0.5) * H * 0.05 * m * q }; }],
  peek: ['ひょっこり下から', 'ひょいと下へ隠れる', (k, W, H, m, out) => ({ y: H * 1.1 * (1 - (out ? soft(k) : ease(BACK, k))), r: 8 * m * (1 - soft(k)) })],
  skid: ['すべってきて止まる', '勢いをつけて走り去る', (k, W, H, m, out) => (out ? { x: W * 1.2 * (1 - k) ** 2, r: 12 * m * Math.sin((1 - k) * Math.PI) } : { x: -W * 1.2 * (1 - soft(k)), r: -14 * m * Math.sin(k * Math.PI) * (1 - k) - 6 * m * wave(Math.max(0, k * 2 - 1), 1) * +(k > 0.5) * (1 - k) })],
  stretch: ['びゅんと伸びて飛んでくる', 'びゅんと伸びて飛んでいく', (k, W, H, m) => { const e = 1 - soft(k); return { x: -W * 1.2 * e, sx: 1 + 1.5 * m * e, sy: 1 / (1 + 0.8 * m * e) }; }],
  spiral: ['渦を巻いて', '渦に吸い込まれる', (k, W, H, m) => { const e = 1 - soft(k), w = e * Math.PI * 3 * m; return { x: Math.sin(w) * H * 0.5 * e, y: (Math.cos(w) - 1) * H * 0.25 * e, r: -360 * m * e, s: soft(k), a: full(k, 3) }; }],
  leaf: ['ひらひら舞い降りる', 'ひらひら落ちていく', (k, W, H, m, out) => { const e = 1 - k, w = Math.sin(e * Math.PI * 4) * e; return { y: (out ? 1 : -1) * H * 0.8 * e, x: w * W * 0.12 * m, r: w * 35 * m, a: full(k, 4) }; }],
  flash: ['光って現れる', '光って消える', (k, W, H, m) => ({ wh: (1 - k) * Math.min(1, m), g: 90 * m * (1 - k), a: full(k, 5) })],
  door: ['ドアのように開く（立体）', 'ドアのように閉じる（立体）', (k, W, H, m) => ({ ry: -88 * (1 - soft(k)), x: -W * 0.12 * m * (1 - soft(k)), a: full(k, 8) })],
  tumble: ['くるくる転げ落ちる（立体）', 'くるくる飛び去る（立体）', (k, W, H, m) => { const e = 1 - soft(k); return { rx: 360 * m * e, ry: 180 * m * e, y: -H * 0.7 * e, s: 0.4 + 0.6 * soft(k), a: full(k, 3) }; }],
  prism: ['虹色に光りながら', '虹色に光って消える', (k, W, H, m) => ({ hue: 360 * m * (1 - k), g: 50 * m * (1 - k), s: 0.7 + 0.3 * soft(k), a: full(k, 2) })],
  blink: ['チカチカつく', 'チカチカ消える', (k) => ({ a: k >= 1 || Math.floor(k * 7) % 2 ? 1 : 0 })],
};
export const CLOOP = {
  float: ['ふわふわ浮く', (w, m, W, H) => ({ y: Math.sin(w) * H * 0.025 * m })],
  sway: ['ゆらゆら傾く', (w, m) => ({ r: Math.sin(w) * 6 * m })],
  breathe: ['ゆっくり大きく小さく', (w, m) => ({ s: 1 + Math.sin(w) * 0.06 * m })],
  beat: ['ドクドク', (w, m) => { const u = (((w / (Math.PI * 2)) % 1) + 1) % 1; return { s: 1 + 0.18 * m * (Math.exp(-u * 9) + 0.6 * (u > 0.28 ? Math.exp(-(u - 0.28) * 9) : 0)) }; }],
  bounce: ['はずむ', (w, m, W, H) => { const u = Math.abs(Math.sin(w / 2)); return { y: -u * H * 0.08 * m, sx: 1 + 0.08 * m * (1 - u) ** 4, sy: 1 - 0.08 * m * (1 - u) ** 4 }; }],
  jelly: ['ぷるぷる', (w, m) => ({ sx: 1 + Math.sin(w) * 0.07 * m, sy: 1 - Math.sin(w) * 0.07 * m })],
  shake: ['ふるえる', (w, m, W, H, n) => ({ x: (rnd(n, 1) - 0.5) * H * 0.02 * m, y: (rnd(n, 2) - 0.5) * H * 0.02 * m, r: (rnd(n, 3) - 0.5) * 2 * m })],
  spin: ['回り続ける', (w) => ({ r: (w * 180) / Math.PI })],
  coin: ['コインのように回る（立体）', (w) => ({ ry: (w * 180) / Math.PI })],
  tilt: ['立体にゆれる', (w, m) => ({ ry: Math.sin(w) * 18 * m, rx: Math.cos(w * 0.7) * 10 * m })],
  orbit: ['円をえがく', (w, m, W, H) => ({ x: Math.cos(w) * H * 0.05 * m, y: Math.sin(w) * H * 0.05 * m })],
  blink: ['点滅する', (w, m) => ({ a: Math.sin(w) >= 0 ? 1 : Math.max(0, 1 - m) })],
  glow: ['光が強くなったり弱くなったり', (w, m) => ({ g: (0.5 + 0.5 * Math.sin(w)) * 70 * m })],
  hue: ['色が流れる', (w) => ({ hue: ((((w * 180) / Math.PI) % 360) + 360) % 360 })],
  glitch: ['ときどきグリッチ', (w, m) => { const u = (((w / (Math.PI * 2)) % 1) + 1) % 1; return { gl: u < 0.22 ? 0.7 * m : 0 }; }],
};
export const newCin = (type, fps) => ({ type, dur: Math.max(1, Math.round(fps * (['drop', 'swing', 'jelly', 'coin', 'roll', 'slam', 'skid', 'spiral', 'leaf', 'tumble', 'peek', 'showL', 'showR', 'showU', 'showD'].includes(type) ? 1 : 0.6))), amp: 100 });
export const newCloop = (type) => ({ type, amp: 100, hz: ['spin', 'coin', 'orbit', 'tilt', 'float', 'hue', 'glow', 'breathe'].includes(type) ? 0.4 : 1 });
export function scaleClip(c, k) { for (const id of ['cin', 'cout']) if (c[id]) c[id] = { ...c[id], dur: Math.max(1, Math.round(c[id].dur * k)) }; }

const still = Object.freeze({ x: 0, y: 0, rot: 0, scale: 1, sx: 1, sy: 1, alpha: 1, blur: 0, rx: 0, ry: 0, glow: 0, bright: 0, hue: 0, gl: 0, zb: 0, wh: 0, cl: 0, ct: 0, cr: 0, cb: 0 });
// リサイズ（横と縦の倍率）を使っているか。動きではないので、nudges には入れない
export const resized = (c) => ['rsX', 'rsY'].some((id) => (c[id] ?? 100) !== 100 || c.keys?.[id]?.length);
export const nudges = (c) => !!(c.cin || c.cout || c.cloop) || wobbles(c) || reacts(c);
// 時刻 t に、キーフレームの動きへ足すもの全部
export function nudge(p, c, t) {
  const wide = resized(c) ? { sx: valueAt(c, 'rsX', t) / 100, sy: valueAt(c, 'rsY', t) / 100 } : null;
  if (!nudges(c)) return wide ? { ...still, ...wide } : still;
  const o = { ...still, ...wobble(p, c, t) }, W = p.width, H = p.height, f = c.start + t;
  const put = (d) => {
    o.x += d.x || 0; o.y += d.y || 0; o.rot += d.r || 0; o.scale *= Math.max(0, d.s ?? 1); o.sx *= d.sx ?? 1; o.sy *= d.sy ?? 1; o.alpha *= d.a ?? 1; o.blur += d.b || 0;
    o.rx += d.rx || 0; o.ry += d.ry || 0; o.glow += d.g || 0; o.hue += d.hue || 0; o.gl += d.gl || 0; o.zb += d.zb || 0; o.wh += d.wh || 0;
    for (const s of ['cl', 'ct', 'cr', 'cb']) if (d[s]) o[s] = Math.max(o[s], d[s]);
  };
  if (wide) put(wide);
  const a = CIN[c.cin?.type] && c.cin, z = CIN[c.cout?.type] && c.cout, l = CLOOP[c.cloop?.type] && c.cloop;
  const fit = Math.min(1, c.dur / Math.max(1, (a?.dur || 0) + (z?.dur || 0))), at = t + 0.5; // 短いクリップでは縮めて収める
  if (a && at < a.dur * fit) put(CIN[a.type][2](Math.max(0, at / (a.dur * fit)), W, H, (a.amp ?? 100) / 100, false, Math.floor(f)));
  if (z && at > c.dur - z.dur * fit) put(CIN[z.type][2](Math.max(0, (c.dur - at) / (z.dur * fit)), W, H, (z.amp ?? 100) / 100, true, Math.floor(f)));
  if (l) { const s = (f / p.fps) * l.hz; put(CLOOP[l.type][1](s * Math.PI * 2, l.amp / 100, W, H, Math.floor(s * 12))); }
  if (reacts(c)) {
    const v = (id) => valueAt(c, id, t), e = loud(p, Math.floor(f + 1e-6), c.auBand, Number.isInteger(c.auLayer) ? c.auLayer : null), n = Math.floor((f / p.fps) * 15);
    put({ s: 1 + (v('auS') / 100) * e, x: (rnd(n, 5) - 0.5) * 2 * v('auX') * e, y: -v('auY') * e, r: v('auR') * e * (Math.floor(f / p.fps * 2) % 2 ? 1 : -1), g: v('auG') * e, a: 1 - (v('auO') / 100) * (1 - e) });
    o.bright += v('auB') * e;
  }
  return o;
}
