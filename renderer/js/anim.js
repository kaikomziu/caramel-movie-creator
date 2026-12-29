// キーフレーム・緩急・切り替えの計算（画面には触らない。書き出しの音声処理からも使う）
// キーフレームは clip.keys[項目] = [{ t: クリップ先頭からのフレーム, v: 値, e: 次のキーまでの緩急, o / i: 道すじの曲がり（出る側 / 入る側。x と y だけ） }]
// くり返しは clip.rep[項目] = 'loop' | 'turn' | 'add'（最後のキーのあと、どう続けるか）

import { plainOf } from './ruby.js';
import { duckAt } from './duck.js';

// 項目: [名前, 最小, 最大, 刻み, 初期値]
export const PROPS = {
  x: ['X', -4000, 4000, 1, 0], y: ['Y', -4000, 4000, 1, 0], scale: ['拡大率', 0, 1000, 0.1, 100], rotation: ['回転', -3600, 3600, 0.1, 0], opacity: ['不透明度', 0, 100, 1, 100],
  rsX: ['横の大きさ (%)', 1, 1000, 0.5, 100], rsY: ['縦の大きさ (%)', 1, 1000, 0.5, 100],
  anX: ['アンカー X (%)', -500, 500, 0.5, 0], anY: ['アンカー Y (%)', -500, 500, 0.5, 0],
  volume: ['音量', 0, 200, 1, 100],
  size: ['文字の大きさ', 1, 1000, 1, 100], spacing: ['文字の間隔', -100, 300, 1, 0], line: ['行の間隔', 50, 300, 1, 130], wrap: ['折り返す幅', 0, 8000, 10, 0], reveal: ['表示する文字', 0, 100, 0.1, 100],
  w: ['幅', 1, 8000, 1, 400], h: ['高さ', 1, 8000, 1, 400], strokeW: ['縁の太さ', 0, 200, 0.5, 0],
  cropL: ['左を隠す', 0, 100, 0.1, 0], cropR: ['右を隠す', 0, 100, 0.1, 0], cropT: ['上を隠す', 0, 100, 0.1, 0], cropB: ['下を隠す', 0, 100, 0.1, 0], radius: ['角の丸み', 0, 100, 0.5, 0],
  blur: ['ぼかし', 0, 200, 0.5, 0], mosaic: ['モザイク', 0, 200, 1, 0], bright: ['明るさ', 0, 300, 1, 100], contrast: ['コントラスト', 0, 300, 1, 100], sat: ['鮮やかさ', 0, 300, 1, 100], hue: ['色合い', -180, 180, 1, 0],
  glow: ['光る強さ', 0, 100, 1, 0], shadow: ['影の濃さ', 0, 100, 1, 0], shadowD: ['影の距離', 0, 200, 1, 12], shadowB: ['影のぼけ', 0, 100, 1, 10], maskX: ['マスク X (%)', -200, 200, 0.5, 0], maskY: ['マスク Y (%)', -200, 200, 0.5, 0], maskW: ['マスクの幅 (%)', 0, 400, 0.5, 60], maskH: ['マスクの高さ (%)', 0, 400, 0.5, 60], maskR: ['マスクの回転', -3600, 3600, 0.5, 0], maskF: ['ふちのぼかし', 0, 300, 1, 0],
  rubyS: ['ふりがなの大きさ (%)', 10, 100, 1, 45], tgA: ['グラデーションの向き', -360, 360, 1, 90], st2W: ['2 本目の縁の太さ', 0, 200, 0.5, 0], st3W: ['3 本目の縁の太さ', 0, 200, 0.5, 0],
  temp: ['色温度', -100, 100, 1, 0], tint: ['色かぶり', -100, 100, 1, 0], shLift: ['暗いところ', -100, 100, 1, 0], hiLift: ['明るいところ', -100, 100, 1, 0], vib: ['自然な鮮やかさ', -100, 100, 1, 0], fade: ['色あせ', 0, 100, 1, 0], lutA: ['LUT の強さ', 0, 100, 1, 100],
  mb: ['ブラーの強さ', 0, 200, 1, 50],
  cam: ['カメラの効き (%)', 0, 300, 5, 100], shake: ['ゆれの大きさ', 0, 500, 1, 0], shakeHz: ['ゆれの速さ', 0.1, 30, 0.1, 2],
  wx: ['横のゆれ', 0, 2000, 1, 0], wy: ['縦のゆれ', 0, 2000, 1, 0], wr: ['回転のゆれ', 0, 360, 0.5, 0], ws: ['大きさのゆれ (%)', 0, 100, 1, 0], wo: ['ちらつき (%)', 0, 100, 1, 0], whz: ['ゆれの速さ', 0.1, 30, 0.1, 1],
  rx: ['縦に回す（立体）', -3600, 3600, 0.5, 0], ry: ['横に回す（立体）', -3600, 3600, 0.5, 0], persp: ['遠近の強さ', 0, 300, 1, 100],
  qx0: ['左上 X (%)', -300, 300, 0.5, 0], qy0: ['左上 Y (%)', -300, 300, 0.5, 0], qx1: ['右上 X (%)', -300, 300, 0.5, 0], qy1: ['右上 Y (%)', -300, 300, 0.5, 0], qx2: ['右下 X (%)', -300, 300, 0.5, 0], qy2: ['右下 Y (%)', -300, 300, 0.5, 0], qx3: ['左下 X (%)', -300, 300, 0.5, 0], qy3: ['左下 Y (%)', -300, 300, 0.5, 0],
  fxGl: ['グリッチ', 0, 100, 1, 0], fxRgb: ['色ずれ', -100, 100, 1, 0], fxWave: ['波のゆがみ', 0, 100, 1, 0], fxWaveL: ['波の長さ', 10, 1000, 5, 200], fxWaveS: ['波の速さ', -10, 10, 0.1, 1], fxVhs: ['古いビデオ', 0, 100, 1, 0], fxZoom: ['放射状のぼけ', 0, 100, 1, 0], fxSpin: ['回転のぼけ', 0, 100, 1, 0], fxDir: ['流れるぼけ', 0, 300, 1, 0], fxDirA: ['流れる向き', -180, 180, 1, 0],
  fxTwist: ['うずまき', -100, 100, 1, 0], fxBulge: ['ふくらみ', -100, 100, 1, 0], fxNoise: ['ざらつき', 0, 100, 1, 0], fxVig: ['まわりを暗く', 0, 100, 1, 0],
  ecN: ['残像の数', 0, 20, 1, 0], ecT: ['残像の間隔 (コマ)', 1, 30, 1, 2], ecO: ['残像の濃さ', 0, 100, 1, 50],
  rpN: ['複製の数', 1, 100, 1, 1], rpX: ['横のずれ', -4000, 4000, 1, 0], rpY: ['縦のずれ', -4000, 4000, 1, 0], rpC: ['円の半径', 0, 4000, 1, 0], rpR: ['回転のずれ', -360, 360, 0.5, 0], rpS: ['大きさの変化 (%)', 0, 200, 1, 100], rpO: ['濃さの変化 (%)', 0, 100, 1, 100], rpT: ['時間のずれ (秒)', 0, 5, 0.01, 0],
  auS: ['大きくする (%)', -100, 300, 1, 0], auY: ['はねる', -2000, 2000, 1, 0], auX: ['ゆれる', 0, 2000, 1, 0], auR: ['傾く', 0, 180, 1, 0], auG: ['光る', 0, 100, 1, 0], auB: ['明るくする', 0, 200, 1, 0], auO: ['鳴ったときだけ見える (%)', 0, 100, 1, 0],
  trimA: ['線の始まり (%)', 0, 100, 0.5, 0], trimB: ['線の終わり (%)', 0, 100, 0.5, 100], trimO: ['線をずらす (%)', -1000, 1000, 0.5, 0],
  swA: ['揺れの強さ (%)', 0, 400, 5, 100], swW: ['風（左 − / 右 ＋）', -150, 150, 1, 0],
  blA: ['揺れの強さ', 0, 100, 1, 20], blF: ['揺れの細かさ', 0, 100, 1, 50],
  keyTol: ['消す範囲', 0, 100, 0.5, 30], keySoft: ['境目のなめらかさ', 0, 100, 0.5, 10],
};
export const base = (c, id) => c[id] ?? PROPS[id][4];

export const EASES = {
  linear: ['一定', [0, 0, 1, 1]], in: ['加速', [0.6, 0, 0.9, 0.5]], out: ['減速', [0.1, 0.5, 0.4, 1]], smooth: ['なめらか', [0.65, 0, 0.35, 1]], sharp: ['キレよく', [0.9, 0, 0.1, 1]],
  back: ['行きすぎ', [0.3, 1.5, 0.6, 1]], hold: ['止める', 'hold'], bounce: ['はずむ', 'bounce'], elastic: ['ゴム', 'elastic'],
};

export function ease(e, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (e === 'hold') return 0;
  if (e === 'elastic') return 1 - 2 ** (-10 * x) * Math.cos((x * 10 * Math.PI) / 1.5);
  if (e === 'bounce') {
    const n = 7.5625, d = 2.75;
    if (x < 1 / d) return n * x * x;
    if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
    if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
    return n * (x -= 2.625 / d) * x + 0.984375;
  }
  if (!Array.isArray(e)) return x;
  const [x1, y1, x2, y2] = e;
  const B = (a, b, t) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  let lo = 0, hi = 1, t = x;
  for (let i = 0; i < 24; i++) { if (B(x1, x2, t) < x) lo = t; else hi = t; t = (lo + hi) / 2; }
  return B(y1, y2, t);
}

export const REPEATS = { loop: 'はじめから', turn: '行ったり来たり', add: '続きから積み重ねる' };
const FREE = ['x', 'y', 'rotation', 'maskR']; // 積み重ねるとき、上限なく進んでよい項目
export function valueAt(c, id, t) {
  const k = c.keys?.[id];
  if (!k?.length) return base(c, id);
  const a = k[0], z = k[k.length - 1], rep = c.rep?.[id], [, min, max] = PROPS[id];
  let more = 0;
  if (rep && t > z.t && z.t > a.t) {
    const len = z.t - a.t, n = Math.floor((t - a.t) / len), at = t - a.t - n * len;
    if (rep === 'add') more = n * (z.v - a.v);
    t = a.t + (rep === 'turn' && n % 2 ? len - at : at);
  }
  const v = more + inside(c, id, k, t);
  return more && FREE.includes(id) ? v : Math.min(max, Math.max(min, v)); // 行きすぎる緩急でも範囲を超えない
}
function inside(c, id, k, t) {
  if (t <= k[0].t) return k[0].v;
  if (t >= k[k.length - 1].t) return k[k.length - 1].v;
  let i = 0;
  while (k[i + 1].t <= t) i++;
  const a = k[i], b = k[i + 1], u = ease(a.e, (t - a.t) / (b.t - a.t));
  if (id !== 'x' && id !== 'y') return a.v + (b.v - a.v) * u;
  // 道すじの曲線。相手（x なら y）にも同じ時刻のキーがあれば、曲がり方によらず同じ速さで進むようにする
  const l = c.keys[id === 'x' ? 'y' : 'x'], j = l ? l.findIndex((q) => q.t === a.t) : -1, oa = l?.[j], ob = l?.[j + 1], pair = !!oa && ob?.t === b.t;
  if (!a.o && !b.i && !(pair && (oa.o || ob.i))) return a.v + (b.v - a.v) * u;
  return bez(a.v, a.v + (a.o || 0), b.v + (b.i || 0), b.v, pair ? evenly(a, b, oa, ob, u) : u);
}
const bez = (p, q, r, s, u) => { const w = 1 - u; return w * w * w * p + 3 * w * w * u * q + 3 * w * u * u * r + u * u * u * s; };
const lengths = new WeakMap(), STEPS = 48;
function evenly(a, b, c, d, u) { // 進んだ長さの割合 → 曲線の媒介変数
  if (u <= 0 || u >= 1) return u;
  let m = lengths.get(a);
  if (!m || m.b !== b || m.c !== c || m.d !== d) {
    const at = (w) => [bez(a.v, a.v + (a.o || 0), b.v + (b.i || 0), b.v, w), bez(c.v, c.v + (c.o || 0), d.v + (d.i || 0), d.v, w)], sum = [0];
    for (let n = 1, p = at(0); n <= STEPS; n++) { const q = at(n / STEPS); sum.push(sum[n - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])); p = q; }
    lengths.set(a, m = { b, c, d, sum });
  }
  const goal = u * m.sum[STEPS];
  if (!goal) return u;
  let n = 1; while (n < STEPS && m.sum[n] < goal) n++;
  return (n - 1 + (goal - m.sum[n - 1]) / (m.sum[n] - m.sum[n - 1] || 1)) / STEPS;
}

export function setKey(c, id, t, v, e) {
  const list = [...(c.keys?.[id] || [])], i = list.findIndex((k) => k.t === t);
  if (i >= 0) list[i] = { ...list[i], v, e: e ?? list[i].e };
  else {
    const before = list.filter((k) => k.t < t).pop();
    list.push({ t, v, e: e ?? before?.e ?? EASES.linear[1] });
    list.sort((a, b) => a.t - b.t);
  }
  c.keys = { ...c.keys, [id]: list };
}

// ---- 道すじの曲線。点は X か Y のキーがある時刻
export const pathTimes = (c) => [...new Set([...(c.keys?.x || []), ...(c.keys?.y || [])].map((k) => k.t))].sort((a, b) => a - b);
export const keyAt = (c, id, t) => c.keys?.[id]?.find((k) => k.t === t);
export const curved = (c) => ['x', 'y'].some((id) => c.keys?.[id]?.some((k) => k.o || k.i));
// X と Y の両方に、同じ時刻のキーをそろえる
function pairUp(c, ts = pathTimes(c)) {
  const was = { ...c };
  for (const id of ['x', 'y']) for (const t of ts) if (!keyAt(c, id, t)) setKey(c, id, t, valueAt(was, id, t), keyAt(was, id === 'x' ? 'y' : 'x', t)?.e);
}
// 1 つの点の曲がりを変える。side は 'o'（出る側）か 'i'（入る側）、v は点からの [x, y]
export function setBend(c, t, side, v) {
  pairUp(c, pathTimes(c));
  ['x', 'y'].forEach((id, n) => { c.keys = { ...c.keys, [id]: c.keys[id].map((k) => (k.t === t ? { ...k, [side]: v[n] } : k)) }; });
}
export function bendOf(c, t, side) { return ['x', 'y'].map((id) => keyAt(c, id, t)?.[side] || 0); }
// 前後の点へ、なめらかにつながる向きにする
function smoothPoint(c, ts, i) {
  const P = (n) => ['x', 'y'].map((id) => keyAt(c, id, ts[n]).v), p = P(i), a = P(i - 1), b = P(i + 1), d = [b[0] - a[0], b[1] - a[1]], n = Math.hypot(...d) || 1;
  const to = (q, k) => d.map((v) => (v / n) * (Math.hypot(q[0] - p[0], q[1] - p[1]) / 3) * k);
  setBend(c, ts[i], 'o', to(b, 1)); setBend(c, ts[i], 'i', to(a, -1));
}
export function smoothPath(c) {
  const ts = pathTimes(c), n = ts.length;
  if (n < 2) return false;
  pairUp(c, ts);
  const P = (i) => ['x', 'y'].map((id) => keyAt(c, id, ts[i]).v);
  if (n === 2) { // 2 点だけなら、ふくらんだ弧にする
    const [a, b] = [P(0), P(1)], d = [b[0] - a[0], b[1] - a[1]], up = d[0] < 0 ? -1 : 1, s = [d[1] * 0.35 * up, -d[0] * 0.35 * up];
    setBend(c, ts[0], 'o', [d[0] / 3 + s[0], d[1] / 3 + s[1]]); setBend(c, ts[1], 'i', [-d[0] / 3 + s[0], -d[1] / 3 + s[1]]);
    return true;
  }
  for (let i = 1; i < n - 1; i++) smoothPoint(c, ts, i);
  const end = (i, j, side, near) => { const p = P(i), q = P(j), h = bendOf(c, ts[j], near); setBend(c, ts[i], side, [0, 1].map((m) => (q[m] + h[m] - p[m]) / 2)); };
  end(0, 1, 'o', 'i'); end(n - 1, n - 2, 'i', 'o');
  return true;
}
export function straightPath(c) { for (const id of ['x', 'y']) if (c.keys?.[id]) c.keys = { ...c.keys, [id]: c.keys[id].map(({ o, i, ...k }) => k) }; }
// 曲がった道すじの途中に点を足したとき、角にならないようにする
export function smoothNew(c, t) {
  const ts = pathTimes(c), i = ts.indexOf(t);
  if (i < 1 || i > ts.length - 2 || !curved(c)) return;
  pairUp(c, ts); smoothPoint(c, ts, i);
}
export function removeKey(c, id, t) {
  const list = c.keys?.[id];
  if (!list) return;
  const rest = list.filter((k) => k.t !== t), keys = { ...c.keys };
  if (rest.length) keys[id] = rest;
  else { c[id] = list[0].v; delete keys[id]; if (c.rep?.[id]) { c.rep = { ...c.rep }; delete c.rep[id]; } } // 最後の 1 つを消したら、その値で固定する
  c.keys = keys;
}
// キーがある項目はキーを、ない項目は値そのものを変える
export function setValue(c, id, t, v) {
  v = Math.min(PROPS[id][2], Math.max(PROPS[id][1], v));
  if (c.keys?.[id]?.length) setKey(c, id, Math.min(c.dur - 1, Math.max(0, t)), v);
  else c[id] = v;
}
export const mapKeys = (c, fn) => { if (c.keys) c.keys = Object.fromEntries(Object.entries(c.keys).map(([id, l]) => [id, fn(l, id)])); };
// 始まりが d フレーム後ろへずれたとき（分割・左を切るなど）。速度カーブ・粒・飾り・絵の切り替えも、続きから動くようにする
const TIMED = ['particle', 'deco', 'flip', 'draw']; // 時刻だけで絵が決まるもの
export function shiftKeys(c, d) {
  mapKeys(c, (l) => l.map((k) => ({ ...k, t: k.t - d })));
  if (c.curve) c.curve = { ...c.curve, a: c.curve.a + d };
  if (TIMED.includes(c.type)) c.lead = (c.lead || 0) + d;
}
export function scaleKeys(c, k) { // 同じ時刻に重なったら後のほうを残す
  mapKeys(c, (l) => [...new Map(l.map((q) => [Math.round(q.t * k), { ...q, t: Math.round(q.t * k) }])).values()]);
  if (c.curve) c.curve = { ...c.curve, a: c.curve.a * k, len: c.curve.len * k };
  if (c.lead) c.lead *= k;
}
export const keyTimes = (c) => [...new Set(Object.values(c.keys || {}).flatMap((l) => l.map((k) => k.t)))].filter((t) => t >= 0 && t < c.dur).sort((a, b) => a - b);
// 選んだ時刻（ts）のキーを、to(t) の時刻へ動かす。行き先にあったほかのキーは置き換える
export function moveKeys(c, orig, ts, to) {
  c.keys = Object.fromEntries(Object.entries(orig).map(([id, l]) => {
    const mine = l.filter((k) => ts.has(k.t)).map((k) => ({ ...k, t: to(k.t) })), at = new Set(mine.map((k) => k.t));
    return [id, [...new Map([...l.filter((k) => !ts.has(k.t) && !at.has(k.t)), ...mine].map((k) => [k.t, k])).values()].sort((a, b) => a.t - b.t)];
  }));
}
// 選んだキーの並びを、時間を逆にする
export function reverseKeys(c, ts) {
  const lo = Math.min(...ts), hi = Math.max(...ts), back = (e) => (Array.isArray(e) ? [1 - e[2], 1 - e[3], 1 - e[0], 1 - e[1]] : e);
  c.keys = Object.fromEntries(Object.entries(c.keys || {}).map(([id, l]) => {
    const mine = l.filter((k) => ts.has(k.t)), rest = l.filter((k) => !ts.has(k.t));
    const turned = mine.map(({ o, i, ...k }, n) => ({ ...k, t: lo + hi - k.t, e: n ? back(mine[n - 1].e) : mine.at(-1).e, ...(i && { o: i }), ...(o && { i: o }) })), at = new Set(turned.map((k) => k.t));
    return [id, [...rest.filter((k) => !at.has(k.t)), ...turned].sort((a, b) => a.t - b.t)];
  }));
}
export function setRepeat(c, id, how) {
  c.rep = { ...c.rep }; if (how) c.rep[id] = how; else delete c.rep[id];
  if (!Object.keys(c.rep).length) delete c.rep;
}

// ---- 切り替え。tin はクリップの始まり、tout は終わり: { type, dur }
// 直前にぴったり付いたクリップがあれば、そのクリップを tin の間だけ延ばして下に敷く
export const TRANS = { fade: 'フェード', black: '暗転', slideL: '左からすべる', slideR: '右からすべる', slideU: '上からすべる', slideD: '下からすべる', pushL: '左へ押し出す', pushR: '右へ押し出す', wipeR: '左から開く', wipeL: '右から開く', wipeD: '上から開く', circle: '丸く開く', zoom: 'ズーム', spin: '回転', blur: 'ぼかし',
  zoomFly: 'ズームで飛び込む', zoomBack: 'ズームで引く', whipL: '左へ流れる（ぶれ）', whipR: '右へ流れる（ぶれ）', whipU: '上へ流れる（ぶれ）', whipD: '下へ流れる（ぶれ）', twirl: 'ぐるっと回る（ぶれ）', glitch: 'グリッチ', flash: '白く光る', pixel: 'モザイク',
  flipX: '横にめくる（立体）', flipY: '縦にめくる（立体）', cube: '箱を回す（立体）', clock: '時計回りに開く', blind: 'ブラインド', split: '真ん中から開く', diag: '斜めに開く' };
const end = (c) => c.start + c.dur;
export const prevOf = (p, c) => p.clips.find((k) => k.layer === c.layer && k !== c && end(k) === c.start);
export const nextOf = (p, c) => p.clips.find((k) => k.layer === c.layer && k !== c && k.start === end(c));
export const itemEnd = end;
export const inLen = (c) => (c.tin ? Math.min(c.tin.dur, c.dur) : 0);
export const outLen = (p, c) => (c.tout && !nextOf(p, c)?.tin ? Math.min(c.tout.dur, c.dur) : 0);
export const extOf = (p, c) => { const n = nextOf(p, c); return n ? inLen(n) : 0; };
// 音を鳴らせる速さか。ブラウザの再生が 1/16〜16 倍までなので、書き出しもそれに合わせる（プレビューと違う音にしない）
export const audible = (c) => { if (c.frz) return false; const s = c.speed || 1, v = c.curve ? c.curve.pts.map((q) => q[1] * s) : [s]; return Math.min(...v) >= 1 / 16 && Math.max(...v) <= 16; };
// frz: 止めた絵。ずっと同じ時刻を見せる
export const srcTime = (p, c, t) => c.frz ? c.in : c.in + (c.curve ? (flow(c.curve, c.curve.a + t) - flow(c.curve, c.curve.a)) / p.fps : t / p.fps) * (c.speed || 1);

// ---- 速度カーブ。c.curve = { a: いまの始まりがカーブの何フレーム目か, len: カーブ全体のフレーム数, pts: [[場所 0〜1, 速さ]] }。速さ (倍) にさらに掛かる
export const CURVE_MIN = 0.1, CURVE_MAX = 10;
export const CURVES = {
  montage: ['速い→ゆっくり→速い', [[0, 3], [0.35, 3], [0.5, 0.4], [0.65, 0.4], [0.8, 3], [1, 3]]], hero: ['ここぞでスロー', [[0, 1], [0.35, 2.5], [0.5, 0.25], [0.7, 0.25], [0.85, 2], [1, 1]]], bullet: ['一瞬だけスロー', [[0, 5], [0.4, 5], [0.5, 0.3], [0.6, 0.3], [0.7, 5], [1, 5]]],
  jump: ['一瞬だけ早送り', [[0, 0.6], [0.4, 0.6], [0.5, 6], [0.6, 0.6], [1, 0.6]]], fastIn: ['だんだんゆっくり', [[0, 4], [0.45, 3], [1, 0.5]]], fastOut: ['だんだん速く', [[0, 0.5], [0.55, 1], [1, 4]]], pulse: ['速い・遅いをくり返す', [[0, 2.5], [0.25, 0.5], [0.5, 2.5], [0.75, 0.5], [1, 2.5]]], flat: ['まっすぐから作る', [[0, 1], [0.5, 1], [1, 1]]],
};
// 始まりから x フレーム進んだときまでに、素材を何フレームぶん使うか。点の間はなめらかにつなぐ
function flow({ len, pts }, x) {
  const u = x / len, z = pts.length - 1;
  if (u <= 0) return x * pts[0][1];
  let sum = 0;
  for (let i = 0; i < z; i++) {
    const [x0, v0] = pts[i], [x1, v1] = pts[i + 1], w = x1 - x0; if (w <= 0) continue;
    const k = Math.min(1, (u - x0) / w); if (k <= 0) return sum * len;
    sum += w * (v0 * k + (v1 - v0) * (k ** 3 - k ** 4 / 2));
  }
  return (sum + Math.max(0, u - 1) * pts[z][1]) * len;
}
export function curveAt(pts, u) { // 場所 u（0〜1）での速さ
  if (u <= 0) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) { const [x0, v0] = pts[i], [x1, v1] = pts[i + 1]; if (u < x1) { const k = (u - x0) / (x1 - x0); return v0 + (v1 - v0) * k * k * (3 - 2 * k); } }
  return pts.at(-1)[1];
}
export const speedAt = (c, t) => (c.speed || 1) * (c.curve ? curveAt(c.curve.pts, (c.curve.a + t) / c.curve.len) : 1);
export const curveMean = (pts) => flow({ len: 1, pts }, 1);
// いまクリップが使っている範囲だけのカーブ（分割したあとに直すとき用）
export function curvePts(c) {
  if (!c.curve) return null;
  const { a, len, pts } = c.curve, from = a / len, to = (a + c.dur) / len, inner = pts.filter(([x]) => x > from + 1e-3 && x < to - 1e-3).map(([x, v]) => [(x - from) / (to - from), v]);
  return [[0, curveAt(pts, from)], ...inner, [1, curveAt(pts, to)]];
}
export const LATE = 0.4871; // 素材のどのコマを映すか決めるとき、時刻に足すコマ数。切りのよい速さで、ちょうど境目に来ない端数にする
// 素材の時刻 s 秒になるフレーム（小数）
export function timeAt(p, c, s) {
  if (c.frz) return s <= c.in ? -Infinity : Infinity; // 止めた絵は、いくらでも延ばせる
  if (!c.curve) return ((s - c.in) * p.fps) / (c.speed || 1);
  const far = ((Math.abs(s - c.in) * p.fps) / (c.speed || 1)) / Math.min(...c.curve.pts.map((q) => q[1])) + 1; let lo = -far, hi = far;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (srcTime(p, c, m) < s) lo = m; else hi = m; }
  return hi;
}
// a の続きがそのまま b になっているか（切っただけのクリップ）
export const flows = (p, a, b) => !a.frz === !b.frz && (a.speed || 1) === (b.speed || 1) && !a.curve === !b.curve && Math.abs(srcTime(p, a, a.dur) - b.in) < 0.25 / p.fps && (!a.curve || (Math.abs(a.curve.a + a.dur - b.curve.a) < 1e-6 && a.curve.len === b.curve.len && JSON.stringify(a.curve.pts) === JSON.stringify(b.curve.pts)));

// フレーム f で描くもの（奥から順）。role: in=現れる途中 out=消える途中 under=次のクリップの下敷き
// グループに入っているクリップは、グループの children に入る。f は小数でもよい（モーションブラー用）
export function itemsAt(p, f) {
  const out = [], groups = new Map();
  const add = (it) => { if (it.c.type === 'group') { it.children = []; const l = groups.get(it.c.gid); if (l) l.push(it); else groups.set(it.c.gid, [it]); } out.push(it); };
  for (const c of p.clips.filter((k) => k.start <= f && end(k) > f && !p.hidden.includes(k.layer)).sort((a, b) => a.layer - b.layer)) {
    const t = f - c.start, i = inLen(c), o = c.tout ? outLen(p, c) : 0;
    const trans = [];
    if (t < i) {
      const k = Math.min(1, (t + 0.5) / i), prev = prevOf(p, c);
      if (prev) add({ c: prev, t: prev.dur + t, trans: [{ role: 'under', type: c.tin.type, k, over: c }] });
      trans.push({ role: 'in', type: c.tin.type, k, prev: !!prev });
    }
    if (o && t >= c.dur - o) trans.push({ role: 'out', type: c.tout.type, k: Math.max(0, Math.min(1, (c.dur - t - 0.5) / o)) });
    add({ c, t, trans });
  }
  if (!groups.size) return out;
  // グループの範囲外では、中身はふつうに表示する
  return out.filter((it) => { const g = it.c.parent && groups.get(it.c.parent); if (!g || g.includes(it)) return true; for (const k of g) k.children.push(it); return false; });
}
export const flat = (items) => items.flatMap((it) => (it.children ? [it, ...flat(it.children)] : [it]));

// 速さの違う波を重ねて、くり返しに見えないゆれにする（同じ時刻なら必ず同じ値）
const noise = (w, k) => (Math.sin(w * 0.73 + k * 5.1) + 0.6 * Math.sin(w * 1.31 + k * 2.3) + 0.35 * Math.sin(w * 2.17 + k * 9.7)) / 1.95;
// ---- 自動のゆれ。プロジェクトの時刻とレイヤーで決めるので、分割しても続きから動き、レイヤーごとに違うゆれになる
export const WOBBLE = ['wx', 'wy', 'wr', 'ws', 'wo', 'whz'];
export const wobbles = (c) => WOBBLE.some((id) => id !== 'whz' && (c[id] || c.keys?.[id]?.length));
const still = { x: 0, y: 0, rot: 0, scale: 1, alpha: 1 };
export function wobble(p, c, t) {
  if (!wobbles(c)) return still;
  const v = (id) => valueAt(c, id, t), w = ((c.start + t) / p.fps) * v('whz') * Math.PI * 2, n = (k) => noise(w, k + c.layer * 3.7);
  return { x: v('wx') * n(1), y: v('wy') * n(2), rot: v('wr') * n(3), scale: Math.max(0, 1 + (v('ws') / 100) * n(4)), alpha: 1 - (v('wo') / 100) * (0.5 + 0.5 * n(5)) };
}

// ---- 2D カメラ。レイヤーのいちばん手前にあるカメラが効く。x, y は見ている場所（画面の中心から）、zoom は倍率、rot は度
const rest = { x: 0, y: 0, zoom: 1, rot: 0 };
function lens(p, c, t) {
  const v = (id) => valueAt(c, id, t), a = v('shake'), w = (t / p.fps) * v('shakeHz') * Math.PI * 2;
  const n = (k) => noise(w, k);
  return { x: v('x') + a * n(1), y: v('y') + a * n(2), zoom: Math.max(0.01, v('scale') / 100), rot: v('rotation') + (a / p.height) * 12 * n(3) };
}
const mix = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, zoom: a.zoom * (b.zoom / a.zoom) ** k, rot: a.rot + (b.rot - a.rot) * k });
export const cameraClip = (p, f) => p.clips.filter((c) => c.type === 'camera' && c.start <= f && end(c) > f && !p.hidden.includes(c.layer)).sort((a, b) => b.layer - a.layer)[0];
export function cameraAt(p, f, c = cameraClip(p, Math.floor(f + 1e-6))) {
  if (!c) return null;
  const t = Math.max(0, f - c.start), i = inLen(c), o = outLen(p, c), prev = i && prevOf(p, c), k = EASES.smooth[1];
  let l = lens(p, c, t);
  // 切り替えを付けると、前のカメラ（なければ元の画面）からなめらかに移る
  if (t < i) l = mix(prev?.type === 'camera' ? lens(p, prev, prev.dur + t) : rest, l, ease(k, t / i));
  if (o && t > c.dur - o) l = mix(rest, l, ease(k, (c.dur - t) / o));
  return l;
}
// クリップごとの効き方。cam が 0 なら画面に固定、100 より大きいと手前にあるように大きく動く（視差）
export function camFor(cam, k) { return { x: cam.x * k, y: cam.y * k, zoom: cam.zoom ** k, rot: cam.rot * Math.min(1, k) }; }

// 「音量をそろえる」で決めた直し（dB）を倍率に
export const lvOf = (c) => (c.lv ? 10 ** (c.lv / 20) : 1);
// 音の大きさ（1 = 100%）。切り替えの間は音もなめらかにつなぐ
export function gainAt(p, c, t) {
  let g = (valueAt(c, 'volume', t) / 100) * lvOf(c);
  const i = inLen(c), o = outLen(p, c), x = extOf(p, c);
  if (t < i) g *= t / i;
  if (t > c.dur) g *= x ? Math.max(0, 1 - (t - c.dur) / x) : 0;
  else if (o && t > c.dur - o) g *= (c.dur - t) / o;
  return c.duck > 0 ? g * duckAt(p, c, c.start + t) : g;
}
export const gainMoves = (p, c) => !!(c.keys?.volume?.length || inLen(c) || outLen(p, c) || extOf(p, c) || c.duck > 0);

// ---- 動きのひな形。押すとキーフレームが入り、あとから自由に直せる
const E = Object.fromEntries(Object.entries(EASES).map(([k, v]) => [k, v[1]]));
export const MOTIONS = {
  pop: ['ポンと出る', (c, s) => { const v = valueAt(c, 'scale', s.fps); setKey(c, 'scale', 0, 0, E.back); setKey(c, 'scale', s.sec(0.4), v); }, 'clip'],
  drop: ['落ちてはずむ', (c, s) => { const v = valueAt(c, 'y', s.fps); setKey(c, 'y', 0, v - s.h * 0.6, E.bounce); setKey(c, 'y', s.sec(0.9), v); }, 'clip'],
  camR: ['右へ見わたす', (c, s) => { const v = valueAt(c, 'x', 0); setKey(c, 'x', 0, v - s.w * 0.12, E.smooth); setKey(c, 'x', c.dur - 1, v + s.w * 0.12); }, 'camera'],
  camL: ['左へ見わたす', (c, s) => { const v = valueAt(c, 'x', 0); setKey(c, 'x', 0, v + s.w * 0.12, E.smooth); setKey(c, 'x', c.dur - 1, v - s.w * 0.12); }, 'camera'],
  camU: ['上へ見上げる', (c, s) => { const v = valueAt(c, 'y', 0); setKey(c, 'y', 0, v + s.h * 0.12, E.smooth); setKey(c, 'y', c.dur - 1, v - s.h * 0.12); }, 'camera'],
  punch: ['ぐっと寄る（再生位置から）', (c, s) => { const v = valueAt(c, 'scale', s.at), z = Math.min(c.dur - 1, s.at + s.sec(0.2)); if (z > s.at) { setKey(c, 'scale', s.at, v, E.out); setKey(c, 'scale', z, v * 1.35, E.smooth); } }, 'camera'],
  hand: ['手持ちカメラ', (c, s) => { c.shake = Math.round(s.h * 0.012); c.shakeHz = 0.8; }, 'camera'],
  quake: ['ドンとゆれる（再生位置から）', (c, s) => { const z = Math.min(c.dur - 1, s.at + s.sec(0.6)); c.shakeHz = 12; if (s.at > 0) setKey(c, 'shake', s.at - 1, valueAt(c, 'shake', s.at - 1), 'hold'); setKey(c, 'shake', s.at, s.h * 0.04, E.out); if (z > s.at) setKey(c, 'shake', z, 0); }, 'camera'],
  tilt: ['ゆっくり傾く', (c) => { const v = valueAt(c, 'rotation', 0); setKey(c, 'rotation', 0, v - 3, E.smooth); setKey(c, 'rotation', c.dur - 1, v + 3); }, 'camera'],
  zoomIn: ['ゆっくり拡大', (c) => { const v = valueAt(c, 'scale', 0); setKey(c, 'scale', 0, v, E.linear); setKey(c, 'scale', c.dur - 1, v * 1.25); }],
  zoomOut: ['ゆっくり縮小', (c) => { const v = valueAt(c, 'scale', 0); setKey(c, 'scale', 0, v * 1.25, E.linear); setKey(c, 'scale', c.dur - 1, v); }],
  flow: ['横に流れる', (c, s) => { const v = valueAt(c, 'x', 0); setKey(c, 'x', 0, v + s.w * 0.08, E.linear); setKey(c, 'x', c.dur - 1, v - s.w * 0.08); }],
  float: ['ふわふわ', (c, s) => { const v = valueAt(c, 'y', 0); for (let t = 0, i = 0; t < c.dur; t += s.sec(1), i++) setKey(c, 'y', t, v + (i % 2 ? -1 : 1) * s.h * 0.02, E.smooth); }],
  pulse: ['ドクドク', (c, s) => { const v = valueAt(c, 'scale', 0); for (let t = 0, i = 0; t < c.dur; t += s.sec(0.35), i++) setKey(c, 'scale', t, i % 2 ? v * 1.12 : v, E.smooth); }],
  shake: ['ゆれる（再生位置から）', (c, s) => {
    const x = valueAt(c, 'x', s.at), y = valueAt(c, 'y', s.at), n = 12;
    for (let i = 0; i <= n; i++) {
      const t = s.at + i * s.sec(0.04), a = i === n ? 0 : s.h * 0.025 * (1 - i / n);
      if (t < c.dur) { setKey(c, 'x', t, x + a * (i % 2 ? 1 : -1), E.linear); setKey(c, 'y', t, y + a * (i % 4 < 2 ? 0.7 : -0.7), E.linear); }
    }
  }],
  spin: ['1 回転（再生位置から）', (c, s) => { const v = valueAt(c, 'rotation', s.at); setKey(c, 'rotation', s.at, v, E.smooth); setKey(c, 'rotation', Math.max(s.at + 1, Math.min(c.dur - 1, s.at + s.sec(1))), v + 360); }],
  blink: ['点滅', (c, s) => { const v = valueAt(c, 'opacity', 0); for (let t = 0, i = 0; t < c.dur; t += s.sec(0.2), i++) setKey(c, 'opacity', t, i % 2 ? 0 : v, 'hold'); }, 'clip'],
  draw: ['線が描かれる', (c, s) => { if (!valueAt(c, 'strokeW', 0)) c.strokeW = Math.max(2, Math.round(s.h / 110)); setKey(c, 'trimB', 0, 0, E.smooth); setKey(c, 'trimB', Math.min(c.dur - 1, s.sec(1)), 100); }, 'shape'],
  erase: ['線が消えていく', (c, s) => { if (!valueAt(c, 'strokeW', 0)) c.strokeW = Math.max(2, Math.round(s.h / 110)); setKey(c, 'trimA', Math.max(0, c.dur - 1 - s.sec(1)), 0, E.smooth); setKey(c, 'trimA', c.dur - 1, 100); }, 'shape'],
  runner: ['光が線を回る', (c, s) => { if (!valueAt(c, 'strokeW', 0)) c.strokeW = Math.max(2, Math.round(s.h / 110)); c.trimA = 0; c.trimB = 25; setKey(c, 'trimO', 0, 0, E.linear); setKey(c, 'trimO', s.sec(2), 100); setRepeat(c, 'trimO', 'loop'); }, 'shape'],
  turn3d: ['立体に 1 回転（再生位置から）', (c, s) => { const v = valueAt(c, 'ry', s.at); setKey(c, 'ry', s.at, v, E.smooth); setKey(c, 'ry', Math.max(s.at + 1, Math.min(c.dur - 1, s.at + s.sec(1))), v + 360); }, 'clip'],
  type: ['1 文字ずつ出る', (c, s) => { setKey(c, 'reveal', 0, 0, E.linear); setKey(c, 'reveal', Math.min(c.dur - 1, s.sec(Math.max(0.3, [...plainOf(c.text)].length * 0.08))), 100); }, 'text'],
};
// そのクリップに使えるひな形か
export const motionFits = (id, c) => { if (c.type === 'adjust') return false; const k = MOTIONS[id][2]; return !k || (k === 'shape' ? c.type === 'shape' : k === 'text' ? c.type === 'text' || c.type === 'voice' : (k === 'camera') === (c.type === 'camera')); };
export function applyMotion(p, c, id, at) {
  MOTIONS[id][1](c, { fps: p.fps, w: p.width, h: p.height, at: Math.min(c.dur - 1, Math.max(0, at)), sec: (n) => Math.max(1, Math.round(n * p.fps)) });
}

// ffmpeg だけで書き出せる、動かないふつうの映像かどうか
const PLAIN = new Set(['x', 'y', 'scale', 'opacity', 'volume']);
export const isPlain = (c) => !c.type && !c.endless && !c.frz && !c.sway?.length && !c.boil && !c.cin && !c.cout && !c.cloop && !c.curve && !c.parent && !c.rig && !c.tone && !c.lut && !c.chroma && !c.mask && !c.matte && !c.flipH && !c.flipV && (!c.blend || c.blend === 'source-over') &&
  !Object.entries(c.keys || {}).some(([id, l]) => id !== 'volume' && l.length) &&
  Object.keys(PROPS).every((id) => PLAIN.has(id) || /^(shadow[DB]|key|mask.|mb$|cam$|shake|whz|sw[AW]$|bl[AF]$)/.test(id) || base(c, id) === PROPS[id][4]);
