// プロジェクトのデータと、カット編集の計算（画面には触らない）
// 時間は start / dur がフレーム数、in（素材のどこから使うか）は秒
import { plainOf } from './ruby.js';
import { shiftKeys, scaleKeys, srcTime, timeAt, curveMean, valueAt } from './anim.js';
import { scaleClip } from './clipanim.js';
import { rename } from './rig.js';
import { PARTICLES } from './particles.js';
import { DECOS } from './deco.js';
import { scaleText } from './textanim.js';

export const FPS_LIST = [24, 25, 30, 50, 60, 120];
export const MIN_LAYERS = 20;

export const newProject = () => ({ version: 1, width: 1920, height: 1080, fps: 60, layers: MIN_LAYERS, hidden: [], media: [], clips: [] });
export const newId = () => Math.random().toString(36).slice(2, 10);
export const endOf = (c) => c.start + c.dur;
export const totalFrames = (p) => p.clips.filter((c) => !isOver(c)).reduce((m, c) => Math.max(m, endOf(c)), 0);
export const mediaOf = (p, c) => p.media.find((m) => m.id === c.mediaId);

// 種類: video / audio / image / text / shape（素材がなければ missing）
// 時間を持たない種類（カメラと調整レイヤー）は、全体の長さに数えない
export const isOver = (c) => c.type === 'camera' || c.type === 'adjust';
export const layerName = (p, l) => p.names?.[l] || `Layer${l + 1}`;
export const isLocked = (p, c) => !!p.locked?.includes(c.layer);
export const kindOf = (p, c) => { if (c.type) return c.type; const m = mediaOf(p, c); return !m || m.missing ? 'missing' : m.kind; };
export const isStill = (p, c) => (!!c.type && c.type !== 'voice') || mediaOf(p, c)?.kind === 'image';
export const SHAPES = { rect: '四角', ellipse: '丸', triangle: '三角', star: '星', hexagon: '六角形', heart: 'ハート', arrow: '矢印', stroke: '線・矢印', pen: '手描きの線' };
export const isLine = (c) => c.shape === 'stroke' || c.shape === 'pen'; // 塗りのない、線だけの図形
export const nameOf = (p, c) => (c.type === 'camera' ? 'カメラ' : c.type === 'adjust' ? '調整レイヤー' : c.type === 'group' ? `グループ（${p.clips.filter((k) => k.parent === c.gid).length} 個）` : c.type === 'text' || c.type === 'voice' ? (c.type === 'voice' && c.who ? `${c.who}: ` : '') + plainOf(c.text).replace(/\s+/g, ' ') || '（空のテキスト）' : c.type === 'shape' ? SHAPES[c.shape] : c.type === 'particle' ? PARTICLES[c.ptKind]?.name || '粒' : c.type === 'wave' ? '音の波形' : c.type === 'deco' ? DECOS[c.dcKind]?.name || '飾り' : c.type === 'flip' ? `絵の切り替え（${c.pics.length} 枚）` : c.type === 'draw' ? `コマ描き（${c.cels.length} コマ）` : mediaOf(p, c)?.name ?? '?');

// 素材の残りから決まる最大の長さ
export function maxDur(p, c) {
  const m = mediaOf(p, c);
  if (!m || m.kind === 'image' || c.type === 'voice') return Infinity; // ボイスは、声が終わったあとも字幕を出しておける
  return Math.max(1, Math.round(timeAt(p, c, m.duration)));
}

export function isFree(p, layer, start, dur, ignore = []) {
  return start >= 0 && layer >= 0 && layer < p.layers &&
    !p.clips.some((c) => c.layer === layer && !ignore.includes(c.id) && c.start < start + dur && endOf(c) > start);
}

export function addClip(p, media, start, layer = 0) {
  const dur = media.kind === 'image' ? p.fps * 5 : Math.max(1, Math.round(media.duration * p.fps));
  return place(p, { mediaId: media.id }, dur, start, layer);
}
export function addText(p, start, layer = 0) {
  return place(p, { type: 'text', text: 'テキスト', font: 'Yu Gothic UI', bold: true, color: '#ffffff', stroke: '#000000', strokeW: 6, align: 'center', size: Math.round(p.height / 10) }, p.fps * 3, start, layer);
}
// セリフ。素材（読み上げた音声）と字幕を 1 つのクリップで持つ。同じ話し手の前のセリフがあれば、見た目と声の設定を引き継ぐ
export const TEXT_DECO = ['rubyS', 'st2', 'st2W', 'st3', 'st3W', 'tg2', 'tg3', 'tgA'];
export const VOICE_STYLE = ['font', 'bold', 'italic', 'color', 'stroke', 'strokeW', ...TEXT_DECO, 'bg', 'align', 'size', 'spacing', 'line', 'wrap', 'x', 'y', 'scale', 'rsX', 'rsY', 'rotation', 'anX', 'anY', 'opacity', 'volume', 'sub', 'shadow', 'shadowColor', 'shadowD', 'shadowB', 'glow', 'blend', 'cam', 'ain', 'aout', 'aloop', 'cin', 'cout', 'cloop'];
let kept = () => null; // ほかのプロジェクトで最後に使った見た目。keep.js が渡す
export const giveKept = (f) => { kept = f; };
export function addVoice(p, media, v, start, layer = 0) {
  const before = p.clips.filter((c) => c.type === 'voice' && c.who === v.who).sort((a, b) => b.start - a.start);
  const from = before.find((c) => c.start <= start) || before[0] || kept(p, `v:${v.who}`);
  const hue = [...v.who].reduce((n, ch) => (n * 31 + ch.codePointAt(0)) % 360, 7);
  const c = place(p, { type: 'voice', mediaId: media.id, ...v }, Math.max(1, Math.ceil(media.duration * p.fps)), start, layer);
  Object.assign(c, { font: 'Yu Gothic UI', bold: true, color: '#ffffff', stroke: hsl(hue), strokeW: Math.round(p.height / 180), align: 'center', size: Math.round(p.height / 15), wrap: Math.round(p.width * 0.9), y: Math.round(p.height * 0.38), sub: true, cam: 0 }); // 字幕はカメラで動かさない
  if (from) for (const k of VOICE_STYLE) if (from[k] !== undefined) c[k] = from[k];
  return c;
}
const hsl = (h) => `#${[0, 8, 4].map((n) => { const k = (n + h / 30) % 12, a = 0.65 * 0.38; return Math.round(255 * (0.38 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('')}`;
// 声を作り直したあと。長さを声に合わせていたクリップは、新しい長さに合わせる
export function setVoice(p, c, media) {
  const old = mediaOf(p, c), oldEnd = endOf(c), fit = !old || Math.abs(c.dur - Math.ceil(old.duration * p.fps)) <= 1;
  if (!p.media.some((m) => m.id === media.id)) p.media.push(media);
  c.mediaId = media.id; c.in = 0;
  if (!fit) return;
  c.dur = Math.max(1, Math.ceil(media.duration * p.fps));
  const next = Math.min(Infinity, ...p.clips.filter((k) => k.layer === c.layer && k.start >= oldEnd).map((k) => k.start));
  if (endOf(c) > next) shiftAfter(p, c.layer, oldEnd, next - endOf(c));
}
// 自動字幕。1 つのレイヤーにまとめて並べる。前の自動字幕があれば、その見た目を使う
export const CAPTION_STYLE = VOICE_STYLE.filter((k) => !['volume', 'sub'].includes(k));
export function addCaptions(p, segs, above = 0) {
  const old = p.clips.find((c) => c.cap && !c.tr) || kept(p, 'cap'), list = [];
  let last = 0;
  for (const s of segs) {
    const start = Math.max(last, Math.round(s.start * p.fps)), end = Math.round(s.end * p.fps);
    if (end <= start) continue;
    list.push([s.text, start, end - start]); last = end;
  }
  if (!list.length) return [];
  let l = above;
  while (l < p.layers && !isFree(p, l, list[0][1], last - list[0][1])) l++;
  return list.map(([text, start, dur]) => {
    const c = place(p, { type: 'text', text, cap: true }, dur, start, l);
    Object.assign(c, { font: 'Yu Gothic UI', bold: true, color: '#ffffff', stroke: '#000000', strokeW: Math.round(p.height / 180), align: 'center', size: Math.round(p.height / 18), wrap: Math.round(p.width * 0.9), y: Math.round(p.height * 0.38), cam: 0 });
    if (old) for (const k of CAPTION_STYLE) if (old[k] !== undefined) c[k] = structuredClone(old[k]);
    return c;
  });
}
export function addShape(p, shape, start, layer = 0) {
  const s = Math.round(p.height / 3);
  if (isLine({ shape })) return place(p, { type: 'shape', shape, fill: null, stroke: '#ff5a45', strokeW: Math.max(2, Math.round(p.height / 90)), w: Math.round(p.width / 3), h: shape === 'pen' ? s : 1, headB: shape === 'stroke', ...(shape === 'pen' && { path: [] }) }, p.fps * 3, start, layer);
  return place(p, { type: 'shape', shape, fill: '#d68534', stroke: '#ffffff', w: shape === 'rect' || shape === 'arrow' ? Math.round(s * 1.5) : s, h: s }, p.fps * 3, start, layer);
}
export function addParticle(p, kind, start, layer = 0) { return place(p, { type: 'particle', ptKind: kind, seed: 1 + Math.floor(Math.random() * 999), w: p.width, h: p.height }, p.fps * (kind === 'cracker' ? 4 : 5), start, layer); }
export function addWave(p, start, layer = 0) {
  const c = place(p, { type: 'wave', wvKind: 'bars', wvN: 32, fill: '#ffd9a8', w: Math.round(p.width * 0.7), h: Math.round(p.height * 0.25) }, Math.max(p.fps * 3, (totalFrames(p) || 0) - start), start, layer);
  c.y = Math.round(p.height * 0.3); return c;
}
// 背景と飾り。背景は、動画があればそのすぐ手前、なければいちばん奥に置く
export function addDeco(p, kind, start, layer = 0) {
  const k = DECOS[kind], dur = k.back ? Math.max(p.fps * 5, totalFrames(p) - start) : p.fps * 3;
  if (k.back) { layer = Math.max(-1, ...p.clips.filter((c) => c.start < start + dur && endOf(c) > start && kindOf(p, c) === 'video').map((c) => c.layer)) + 1; if (layer < p.layers && !isFree(p, layer, start, dur)) insertLayer(p, layer); }
  return place(p, { type: 'deco', dcKind: kind, seed: 1 + Math.floor(Math.random() * 999), fill: '#d68534', fill2: '#ffe3bf', ...(k.hit && { dcBeat: !!p.beat, dcStep: '1.0' }), w: p.width, h: p.height, ...(k.back && { endless: 'tile' }), ...k.set }, dur, start, layer);
}
// レイヤーを 1 つ間に入れる。レイヤーの番号で指しているものも直す
export function insertLayer(p, l) {
  for (const c of p.clips) {
    if (c.layer >= l) c.layer++;
    if (Number.isInteger(c.auLayer) && c.auLayer >= l) c.auLayer++;
    const m = /^layer:(\d+)$/.exec(c.talk || ''); if (m && Number(m[1]) >= l) c.talk = `layer:${Number(m[1]) + 1}`;
    const d = /^layer:(\d+)$/.exec(c.duckBy || ''); if (d && Number(d[1]) >= l) c.duckBy = `layer:${Number(d[1]) + 1}`;
  }
  p.hidden = p.hidden.map((k) => (k >= l ? k + 1 : k)); p.layers++;
  if (p.locked) p.locked = p.locked.map((k) => (k >= l ? k + 1 : k));
  if (p.names) p.names = Object.fromEntries(Object.entries(p.names).map(([k, n]) => [Number(k) >= l ? Number(k) + 1 : k, n]));
}
export const addFlip = (p, pics, start, layer = 0) => place(p, { type: 'flip', pics, flBy: p.beat ? 'beat' : 'frames', flBeat: '1.0', flN: Math.max(1, Math.round(p.fps / 6)), flOrder: 'loop', seed: 1 + Math.floor(Math.random() * 999) }, p.fps * 5, start, layer);
// 並んでいる画像のクリップを、1 つの「絵の切り替え」にまとめる
export function toFlip(p, ids) {
  const l = p.clips.filter((c) => ids.includes(c.id) && kindOf(p, c) === 'image' && !mediaOf(p, c).psd).sort((a, b) => a.start - b.start || a.layer - b.layer); if (l.length < 2) return null;
  const a = l[0], end = Math.max(...l.map(endOf)); p.clips = p.clips.filter((c) => !l.includes(c));
  const f = addFlip(p, l.map((c) => c.mediaId), a.start, a.layer); p.clips = p.clips.filter((c) => c !== f);
  const { id, mediaId: _m, in: _i, start: _s, dur: _d, layer: _l, ...look } = a; Object.assign(f, look, { type: 'flip', dur: end - a.start }); let n = a.layer; while (n < p.layers && !isFree(p, n, f.start, f.dur)) n++; p.layers = Math.max(p.layers, n + 1); f.layer = n; p.clips.push(f); return f;
}
export const addDraw = (p, start, layer = 0) => place(p, { type: 'draw', cw: p.width, ch: p.height, drFps: 12, cels: [{ n: 1, s: [] }] }, p.fps * 3, start, layer);

// テキストをばらす。見た目と動きは、まとめ役のグループに移すので、全体の絵は変わらない
// parts: compositor.js の partsOf の結果。when(何番目, 数) は、出るのを遅らせるフレーム数
const LETTERS = ['font', 'bold', 'italic', 'color', 'stroke', 'strokeW', ...TEXT_DECO, 'size', 'spacing', 'line', 'aloop'];
const ONLY_TEXT = [...LETTERS, 'text', 'bg', 'align', 'wrap', 'reveal', 'ain', 'aout', 'cap', 'sub', 'who', 'voice', 'yomi', 'mediaId', 'cropL', 'cropR', 'cropT', 'cropB', 'radius', 'mosaic', 'tin', 'tout'];
export function burst(p, c, parts, when = () => 0) {
  if (!parts.list.length) return null;
  const gid = newId(), g = structuredClone(c), voice = c.type === 'voice', made = [];
  for (const id of ONLY_TEXT) { if (id !== 'tin' && id !== 'tout') delete g[id]; if (g.keys) delete g.keys[id]; if (g.rep) delete g.rep[id]; }
  if (g.rep && !Object.keys(g.rep).length) delete g.rep;
  Object.assign(g, { id: newId(), type: 'group', gid, px: 0, py: 0, pw: parts.w, ph: parts.h, in: 0, volume: 100 });
  if (voice) c.sub = false; else p.clips = p.clips.filter((k) => k !== c); // セリフは声を残して、字幕だけをばらす
  let l = c.layer; while (l < p.layers && !isFree(p, l, c.start, c.dur)) l++; p.layers = Math.max(p.layers, l + 1); g.layer = l; p.clips.push(g);
  const put = (data, late = 0, early = 0) => { late = Math.min(c.dur - 1, Math.max(0, Math.round(late))); const k = place(p, data, Math.max(1, Math.round(c.dur - late - early)), c.start + late, g.layer + 1); k.parent = gid; made.push(k); return k; };
  if (c.bg) { const r = put({ type: 'shape', shape: 'rect', fill: c.bg, stroke: '#ffffff', strokeW: 0, w: parts.w, h: parts.h }); r.radius = Math.min(100, (parts.size * 24) / Math.min(parts.w, parts.h)); }
  const style = Object.fromEntries(LETTERS.filter((id) => c[id] !== undefined && c[id] !== null).map((id) => [id, structuredClone(c[id])])); style.size = parts.size; style.spacing = parts.gap;
  const letters = parts.list.map((q, i) => { const k = put({ type: 'text', text: q.s, ...structuredClone(style), align: 'center' }, q.late || when(i, parts.list.length), q.early); k.li = q.li; for (const id of ['ain', 'aout']) { const s = parts.spans[id === 'ain' ? 'in' : 'out']; if (s) k[id] = { ...c[id], dur: Math.max(1, Math.round(s.dur)), gap: s.gap }; } k.x = q.x; k.y = q.y; return k; });
  return { group: g, letters, made };
}
// 2D カメラ。最初の 1 つは全体に、2 つ目からは再生位置から後ろに置く
export function addCamera(p, frame, layer) {
  const total = totalFrames(p) || p.fps * 5, first = !p.clips.some((c) => c.type === 'camera'), start = first || frame >= total - 1 ? 0 : frame;
  if (first) for (const c of p.clips) if (c.type === 'voice') c.cam ??= 0; // 字幕は画面に固定しておく
  return place(p, { type: 'camera' }, total - start, start, layer);
}
export const addAdjust = (p, frame, layer) => { const total = totalFrames(p) || p.fps * 5, start = frame >= total - 1 ? 0 : frame; return place(p, { type: 'adjust' }, total - start, start, layer); };
function place(p, data, dur, start, layer) {
  start = Math.max(0, Math.round(start));
  let l = Math.max(0, layer);
  while (l < p.layers && (p.locked?.includes(l) || !isFree(p, l, start, dur))) l++;
  if (l >= p.layers) p.layers = l + 1;
  const c = { id: newId(), ...data, layer: l, start, dur, in: 0, x: 0, y: 0, scale: 100, opacity: 100, volume: 100 };
  p.clips.push(c);
  return c;
}

// 選んだクリップを 1 つのグループにまとめる。box は中身の範囲（中心からの位置と大きさ）
export function group(p, ids, box) {
  const list = p.clips.filter((c) => ids.includes(c.id));
  if (!list.length) return null;
  const start = Math.min(...list.map((c) => c.start)), dur = Math.max(...list.map(endOf)) - start, gid = newId();
  const parent = list.every((c) => c.parent === list[0].parent) ? list[0].parent : undefined;
  const g = place(p, { type: 'group', gid, ...box, ...(parent && { parent }) }, dur, start, Math.max(...list.map((c) => c.layer)) + 1);
  for (const c of list) c.parent = gid;
  return g;
}
export function ungroup(p, ids) {
  const gone = p.clips.filter((c) => ids.includes(c.id) && c.type === 'group');
  p.clips = p.clips.filter((c) => !gone.includes(c));
  tidy(p);
  return gone.length;
}
// なくなったグループを指しているクリップを、外側のグループか外に戻す
export function tidy(p) {
  const live = new Set(p.clips.filter((c) => c.type === 'group').map((c) => c.gid));
  for (const c of p.clips) if (c.parent && !live.has(c.parent)) delete c.parent;
}
// グループを選んだとき、中身（入れ子も）を含めた id
export function withMembers(p, ids) {
  const out = new Set(ids);
  for (let n = -1; n !== out.size;) {
    n = out.size;
    const gids = p.clips.filter((c) => out.has(c.id) && c.type === 'group').map((c) => c.gid);
    for (const c of p.clips) if (gids.includes(c.parent)) out.add(c.id);
  }
  return [...out];
}
// 複製したクリップ同士のグループのつながりを、新しい番号に付け替える
export function regroup(list) {
  rename(list, newId);
  const map = new Map(list.filter((c) => c.type === 'group').map((c) => [c.gid, newId()]));
  for (const c of list) { if (c.type === 'group') c.gid = map.get(c.gid); if (map.has(c.parent)) c.parent = map.get(c.parent); }
}

// カットの対象: 選択中で再生位置にかかるもの。なければ再生位置にかかるもの全部
export function targetsAt(p, frame, ids) {
  const at = p.clips.filter((c) => c.start < frame && endOf(c) > frame && !isLocked(p, c));
  const sel = at.filter((c) => ids.includes(c.id));
  return sel.length ? sel : at;
}

export function split(p, frame, ids) {
  const right = [];
  for (const c of targetsAt(p, frame, withMembers(p, ids))) {
    const d = frame - c.start;
    const r = { ...c, id: newId(), start: frame, dur: c.dur - d, in: isStill(p, c) ? 0 : srcTime(p, c, d), tin: null, ain: null, cin: null };
    shiftKeys(r, d); // キーフレームは切る前と同じ時刻に残す
    c.dur = d;
    c.tout = null; c.aout = null; c.cout = null;
    p.clips.push(r);
    right.push(r);
  }
  // グループを分けたら、後ろ半分の中身は新しいグループに入れる
  for (const r of right) if (r.type === 'group') { const gid = newId(); for (const c of p.clips) if (c.parent === r.gid && c.start >= frame) c.parent = gid; r.gid = gid; }
  return right;
}

function shiftAfter(p, layer, from, by) {
  for (const c of p.clips) if (c.layer === layer && c.start >= from) c.start -= by;
}

// グループを切るときの、再生位置にかかっていない中身
function innerOf(p, t, len) {
  const g = t.filter((c) => c.type === 'group'), all = withMembers(p, g.map((c) => c.id));
  return { all, inner: p.clips.filter((c) => all.includes(c.id) && !t.includes(c)), by: Math.max(0, ...g.map(len)) };
}

// 再生位置より前を捨てる
export function cutLeft(p, frame, ids, ripple) {
  const t = targetsAt(p, frame, withMembers(p, ids)), { all, inner, by } = innerOf(p, t, (c) => frame - c.start);
  p.clips = p.clips.filter((c) => !(inner.includes(c) && endOf(c) <= frame));
  if (ripple) for (const l of new Set(inner.filter((c) => c.start >= frame && !t.some((k) => k.layer === c.layer)).map((c) => c.layer))) shiftAfter(p, l, frame, by);
  for (const c of t) {
    const d = frame - c.start, oldEnd = endOf(c);
    if (!isStill(p, c)) c.in = srcTime(p, c, d);
    shiftKeys(c, d);
    c.dur -= d;
    // グループの中身は、グループと同じだけ前へ動かす
    const s = all.includes(c.id) ? by : d;
    if (ripple) { shiftAfter(p, c.layer, oldEnd, s); c.start = frame - s; } else c.start = frame;
  }
  return t;
}

// 再生位置より後ろを捨てる
export function cutRight(p, frame, ids, ripple) {
  const t = targetsAt(p, frame, withMembers(p, ids)), { inner } = innerOf(p, t, () => 0);
  p.clips = p.clips.filter((c) => !(inner.includes(c) && c.start >= frame));
  for (const c of t) {
    const oldEnd = endOf(c), d = oldEnd - frame;
    c.dur -= d;
    if (ripple) shiftAfter(p, c.layer, oldEnd, d);
  }
  return t;
}

export function remove(p, ids, ripple) {
  ids = withMembers(p, ids);
  const gone = p.clips.filter((c) => ids.includes(c.id)).sort((a, b) => b.start - a.start);
  p.clips = p.clips.filter((c) => !ids.includes(c.id));
  if (ripple) for (const c of gone) shiftAfter(p, c.layer, endOf(c), c.dur);
  tidy(p);
  return gone.length;
}

// 指定レイヤーのすき間を詰める
export function closeGaps(p, layers) {
  let moved = 0;
  for (const l of layers) {
    if (p.locked?.includes(l)) continue;
    let at = 0;
    for (const c of p.clips.filter((k) => k.layer === l).sort((a, b) => a.start - b.start)) {
      if (c.start !== at) { c.start = at; moved++; }
      at = endOf(c);
    }
  }
  return moved;
}

// 端のドラッグ。side は 'l' か 'r'。素材の長さと隣のクリップを超えない
export function trimTo(p, orig, side, frame) {
  const c = { ...orig };
  const others = p.clips.filter((k) => k.layer === c.layer && k.id !== c.id);
  if (side === 'l') {
    const img = isStill(p, c);
    let min = img ? 0 : Math.max(0, c.start + Math.ceil(timeAt(p, c, 0) - 1e-6));
    for (const o of others) if (endOf(o) <= orig.start) min = Math.max(min, endOf(o));
    const s = Math.min(endOf(orig) - 1, Math.max(min, frame));
    if (!img) c.in = Math.max(0, srcTime(p, orig, s - orig.start));
    shiftKeys(c, s - orig.start);
    c.dur = endOf(orig) - s;
    c.start = s;
  } else {
    let max = c.start + maxDur(p, c);
    for (const o of others) if (o.start >= endOf(orig)) max = Math.min(max, o.start);
    c.dur = Math.max(1, Math.min(max, frame) - c.start);
  }
  return c;
}

// 速さを変える。使う範囲はそのままで長さが変わり、後ろに重なるぶんは押し出す
export function setSpeed(p, c, speed) {
  if (c.frz) return;
  const old = c.speed || 1, oldEnd = endOf(c);
  // とても速くすると長さが数コマに丸まるので、等速での長さを覚えておき、戻したときに同じ長さになるようにする
  const len = c.full?.dur === c.dur && c.full.speed === old ? c.full.len : c.dur * old;
  c.speed = speed;
  const dur = Math.max(1, Math.round(len / speed));
  scaleKeys(c, dur / c.dur);
  c.dur = Math.min(dur, maxDur(p, c));
  c.full = { dur: c.dur, speed, len };
  const next = Math.min(Infinity, ...p.clips.filter((k) => k.layer === c.layer && k.start >= oldEnd).map((k) => k.start));
  if (endOf(c) > next) shiftAfter(p, c.layer, oldEnd, next - endOf(c));
}

// 速度カーブを付ける・直す・外す（pts が null）。使う範囲はそのままで長さが変わる
export function setCurve(p, c, pts) {
  if (c.frz) return;
  const oldEnd = endOf(c), sp = c.speed || 1, keep = c.span, len = keep?.dur === c.dur && keep.sp === sp && keep.in === c.in ? keep.len : (srcTime(p, c, c.dur) - c.in) * p.fps; // len: 等速で使うフレーム数。丸めが積もらないように覚えておく
  const dur = Math.max(1, Math.round(len / sp / (pts ? curveMean(pts) : 1)));
  delete c.curve; scaleKeys(c, dur / c.dur);
  if (pts) c.curve = { a: 0, len: dur, pts: pts.map((q) => [...q]) };
  c.dur = Math.min(dur, maxDur(p, c)); delete c.full; c.span = { dur: c.dur, sp, in: c.in, len };
  const next = Math.min(Infinity, ...p.clips.filter((k) => k.layer === c.layer && k !== c && k.start >= oldEnd).map((k) => k.start));
  if (endOf(c) > next) shiftAfter(p, c.layer, oldEnd, next - endOf(c));
}

export function changeFps(p, fps) {
  const k = fps / p.fps;
  for (const c of p.clips) {
    const s = Math.round(c.start * k), e = Math.round(endOf(c) * k);
    c.start = s;
    c.dur = Math.max(1, e - s);
    delete c.full; delete c.span;
    scaleKeys(c, k); scaleText(c, k); scaleClip(c, k); for (const n of ['flN', 'blN']) if (c[n]) c[n] = Math.max(1, Math.round(c[n] * k));
    for (const t of ['tin', 'tout']) if (c[t]) c[t] = { ...c[t], dur: Math.max(1, Math.round(c[t].dur * k)) };
  }
  if (p.marks) p.marks = p.marks.map((m) => ({ ...m, f: Math.round(m.f * k) }));
  if (p.range) p.range = [Math.round(p.range[0] * k), Math.max(Math.round(p.range[0] * k) + 1, Math.round(p.range[1] * k))];
  p.fps = fps;
}

// ---- 一時停止。再生位置の絵を secs 秒止め、続きを後ろへ送る。止めているあいだは音も出ない
export function freeze(p, frame, ids, secs) {
  const n = Math.max(1, Math.round(secs * p.fps)), made = [];
  const list = p.clips.filter((c) => kindOf(p, c) === 'video' && !c.frz && !isLocked(p, c) && c.start <= frame && endOf(c) > frame), sel = list.filter((c) => ids.includes(c.id));
  for (const c of sel.length ? sel : list) {
    const at = frame - c.start, still = { ...structuredClone(c), id: newId(), frz: true, in: srcTime(p, c, at), start: frame, dur: n, tin: null, tout: null, cin: null, cout: null };
    for (const id of ['curve', 'speed', 'full', 'span']) delete still[id];
    if (at) { const end = endOf(c), [r] = splitOne(p, c, at); r.start += n; for (const k of p.clips) if (k !== r && k.layer === c.layer && k.start >= end) k.start += n; } else { still.tin = c.tin; still.cin = c.cin; for (const k of p.clips) if (k.layer === c.layer && k.start >= frame) k.start += n; c.tin = null; c.cin = null; }
    shiftKeys(still, at); // 動きは止めた時刻の値で止める
    for (const id of Object.keys(still.keys || {})) still[id] = valueAt(still, id, 0);
    delete still.keys; delete still.rep;
    p.clips.push(still); made.push(still);
  }
  return made;
}
function splitOne(p, c, d) {
  const r = { ...structuredClone(c), id: newId(), start: c.start + d, dur: c.dur - d, in: srcTime(p, c, d), tin: null, ain: null, cin: null };
  shiftKeys(r, d); c.dur = d; c.tout = null; c.aout = null; c.cout = null; p.clips.push(r); return [r];
}
// ---- 素材だけを取りかえる。位置・動き・効果・長さは残す
export function replaceMedia(p, c, m) {
  const was = kindOf(p, c), sound = was === 'audio' || (was === 'missing' && mediaOf(p, c)?.kind === 'audio');
  if (c.type || (m.kind === 'audio') !== sound) return false;
  c.mediaId = m.id; delete c.rev; delete c.nr; delete c.org; delete c.lv; delete c.full; delete c.span;
  if (m.kind === 'image') { c.in = 0; for (const id of ['curve', 'speed', 'frz']) delete c[id]; return true; }
  if (c.frz) { c.in = Math.min(c.in, Math.max(0, m.duration - 0.05)); return true; }
  const use = srcTime(p, c, c.dur) - c.in; if (c.in + use > m.duration) c.in = Math.max(0, m.duration - use);
  c.dur = Math.min(c.dur, maxDur(p, c)); return true;
}
// ---- 逆再生とノイズ除去。元の素材（c.org）から作り直した素材を使う
// want: { nr: 減らす dB, rev: { a, b } 逆向きにした秒の範囲 }。null なら元のまま
export const wantOf = (c) => ({ nr: c.nr || 0, rev: c.rev || null });
export const stepsOf = (w) => [...(w.nr ? [{ how: 'clean', nr: w.nr }] : []), ...(w.rev ? [{ how: 'rev', a: w.rev.a, b: w.rev.b }] : [])];
export const usedRange = (p, c) => [c.in, Math.min(mediaOf(p, c).duration, srcTime(p, c, c.dur))];
export function remade(p, c, w, m) {
  const org = c.org ?? c.mediaId, end = srcTime(p, c, c.dur);
  if (w.rev && !c.rev) c.in = 0; else if (!w.rev && c.rev) c.in = Math.max(0, c.rev.b - end);
  c.mediaId = m.id; delete c.full; delete c.span;
  for (const [k, v] of [['nr', w.nr], ['rev', w.rev], ['org', m.id === org ? null : org]]) if (v) c[k] = v; else delete c[k];
  c.dur = Math.max(1, Math.min(c.dur, maxDur(p, c)));
}

export const nearestFps = (f) => FPS_LIST.reduce((a, b) => (Math.abs(b - f) < Math.abs(a - f) ? b : a));

export function timecode(frame, fps) {
  const cs = Math.floor((frame / fps) * 100 + 1e-6);
  const z = (n) => String(n).padStart(2, '0');
  return `${z(Math.floor(cs / 360000))}:${z(Math.floor(cs / 6000) % 60)}:${z(Math.floor(cs / 100) % 60)}.${z(cs % 100)}`;
}

// 読み込んだプロジェクトファイルの形を確かめる
export function normalize(raw) {
  if (!raw || !Array.isArray(raw.clips) || !Array.isArray(raw.media)) throw new Error('CMC のプロジェクトファイルではありません');
  if (raw.version > 1) throw new Error('新しいバージョンの CMC で作られたプロジェクトです');
  const p = { ...newProject(), ...raw };
  if (!FPS_LIST.includes(p.fps)) throw new Error('フレームレートが正しくありません');
  return p;
}
