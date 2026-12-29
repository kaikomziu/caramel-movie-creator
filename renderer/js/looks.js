// お気に入り。クリップの見た目・位置・動きを取り出して、別のクリップに付ける計算（画面には触らない）
import * as M from './model.js';
import * as A from './anim.js';
import { PRESETS } from './presets.js';
import { BOIL_KINDS } from './boil.js';
import { scaleText } from './textanim.js';
import { scaleClip } from './clipanim.js';

const TEXT = ['font', 'bold', 'italic', 'color', ...M.TEXT_DECO, 'bg', 'align', 'size', 'spacing', 'line', 'wrap'], ANIM = ['ain', 'aout', 'aloop'], SHAPE = ['fill', 'w', 'h'], TRIM = ['trimA', 'trimB', 'trimO', 'headA', 'headB', 'dash'], GRAIN = ['ptKind', 'ptN', 'ptSize', 'ptSpeed', 'ptWind', 'ptColor'], WAVE = ['wvKind', 'wvN', 'wvAmp', 'fill2'], DECO = ['dcKind', 'dcText', 'dcN', 'dcSize', 'dcSpeed', 'dcA', 'dcShape', 'dcBeat', 'dcStep'], FLIP = ['flBy', 'flBeat', 'flN', 'flSec', 'flOrder'], LINE = ['stroke', 'strokeW'], KEY = ['chroma', 'keyTol', 'keySoft'];
const CROP = ['cropL', 'cropR', 'cropT', 'cropB', 'radius'];
const ANY = ['endless', 'opacity', 'blend', 'mask', 'maskInv', 'maskPath', 'maskX', 'maskY', 'maskW', 'maskH', 'maskR', 'maskF', 'matte', 'matteInv', 'matteL', 'matteHide', 'matteInk', 'mblur', 'mb', 'cam', 'bright', 'contrast', 'sat', 'hue', 'temp', 'tint', 'shLift', 'hiLift', 'vib', 'fade', 'tone', 'lut', 'lutA', 'blur', 'glow', 'shadow', 'shadowColor', 'shadowD', 'shadowB', 'mosaic', ...PRESETS.fx.ids];
export const PARTS = { look: ['見た目', [...TEXT, ...SHAPE, ...LINE, ...KEY, ...CROP, ...ANY, 'headA', 'headB', 'dash', ...GRAIN, ...WAVE, ...DECO, ...FLIP]], place: ['位置と大きさ', ['x', 'y', 'scale', 'rsX', 'rsY', 'rotation', 'anX', 'anY', 'flipH', 'flipV', ...PRESETS.solid.ids]], motion: ['動き・切り替え', ['wx', 'wy', 'wr', 'ws', 'wo', 'whz', 'ain', 'aout', 'aloop', 'cin', 'cout', 'cloop', 'sway', 'swA', 'swW', 'boil', 'blA', 'blF', 'blN', 'trimA', 'trimB', 'trimO', ...PRESETS.echo.ids, ...PRESETS.repeat.ids, 'rpMid', 'rpUp', ...PRESETS.sound.ids, 'auBand']] };
const CAMERA = ['x', 'y', 'scale', 'rotation', 'shake', 'shakeHz', 'mblur', 'mb'];

const ADJUST = ['opacity', 'mask', 'maskInv', 'maskPath', 'maskX', 'maskY', 'maskW', 'maskH', 'maskR', 'maskF', 'bright', 'contrast', 'sat', 'hue', 'temp', 'tint', 'shLift', 'hiLift', 'vib', 'fade', 'tone', 'lut', 'lutA', 'blur', 'glow', 'mosaic', ...PRESETS.fx.ids];
// その項目が、その種類のクリップで使えるか
export function fits(id, kind) {
  if (kind === 'camera') return CAMERA.includes(id);
  if (kind === 'adjust') return ADJUST.includes(id);
  if (id === 'shake' || id === 'shakeHz') return false;
  const text = kind === 'text' || kind === 'voice', media = kind === 'video' || kind === 'image' || kind === 'flip';
  if (DECO.includes(id) || (kind === 'deco' && ['font', 'fill2'].includes(id))) return kind === 'deco';
  if (id === 'endless') return media || kind === 'deco';
  if (FLIP.includes(id)) return kind === 'flip';
  if (['sway', 'swA', 'swW'].includes(id)) return media || kind === 'draw' || kind === 'shape';
  if (['boil', 'blA', 'blF', 'blN'].includes(id)) return BOIL_KINDS.includes(kind);
  if (TEXT.includes(id) || ANIM.includes(id) || id === 'reveal') return text;
  if (GRAIN.includes(id)) return kind === 'particle';
  if (WAVE.includes(id)) return kind === 'wave';
  if (TRIM.includes(id)) return kind === 'shape';
  if (SHAPE.includes(id)) return kind === 'shape' || (kind === 'wave' || kind === 'deco' || (kind === 'particle' && id !== 'fill'));
  if (LINE.includes(id)) return text || kind === 'shape';
  if (KEY.includes(id)) return media;
  if (CROP.includes(id)) return media || text || (id === 'radius' && kind === 'shape');
  if (id === 'volume') return kind === 'video' || kind === 'voice';
  return true;
}
// 画面の大きさが違うプロジェクトでも同じ見え方になるように、px の項目は比率で直す
const WIDE = ['x', 'wx', 'wrap', 'rpX'], TALL = ['rpY', 'rpC', 'auX', 'auY', 'y', 'wy', 'size', 'spacing', 'strokeW', 'st2W', 'st3W', 'w', 'h', 'blur', 'mosaic', 'shadowD', 'shadowB'];
const REST = ['x', 'y', 'scale', 'rotation'];

export const fitPx = (id, v, kx, ky) => (typeof v !== 'number' ? v : WIDE.includes(id) ? v * kx : TALL.includes(id) ? v * ky : v);
export const canTake = (p, c) => !['audio', 'missing'].includes(M.kindOf(p, c));
export function takeLook(p, c, parts, t = 0) {
  const kind = M.kindOf(p, c), v = {}, mid = Math.floor(c.dur / 2);
  for (const id of [...parts.flatMap((k) => PARTS[k][1]), ...(kind === 'camera' && parts.includes('look') ? ['shake', 'shakeHz'] : [])]) {
    const x = c.keys?.[id]?.length ? A.valueAt(c, id, t) : c[id];
    if (fits(id, kind) && x !== undefined && x !== null) v[id] = x;
  }
  const o = { kind, w: p.width, h: p.height, fps: p.fps, dur: c.dur, parts: [...parts], v };
  if (parts.includes('motion')) Object.assign(o, { keys: c.keys || {}, rep: c.rep || null, tin: c.tin || null, tout: c.tout || null, rest: Object.fromEntries(REST.map((id) => [id, A.valueAt(c, id, mid)])) });
  if (v.lut) o.lut = p.luts?.find((l) => l.id === v.lut); // 別のプロジェクトでも使えるように、中身も持つ
  return structuredClone(o);
}

// parts で、付けるものをさらにしぼれる。付けられない種類なら false
export function applyLook(p, c, look, parts = look.parts) {
  const kind = M.kindOf(p, c);
  if (!canTake(p, c) || (kind === 'camera') !== (look.kind === 'camera')) return false;
  parts = parts.filter((k) => look.parts.includes(k));
  const kx = p.width / look.w, ky = p.height / look.h, k = p.fps / look.fps;
  const size = (id, v) => fitPx(id, v, kx, ky);
  const rest = Object.fromEntries(REST.map((id) => [id, A.valueAt(c, id, Math.floor(c.dur / 2))]));
  for (const id of [...parts.flatMap((q) => PARTS[q][1]), ...(kind === 'camera' && parts.includes('look') ? ['shake', 'shakeHz'] : [])]) {
    if (!fits(id, kind) || !fits(id, look.kind)) continue;
    if (look.v[id] === undefined) delete c[id]; else c[id] = structuredClone(id === 'flN' || id === 'blN' ? Math.max(1, Math.round(look.v[id] * k)) : size(id, look.v[id]));
  }
  if (c.lut && look.lut?.id === c.lut && !p.luts?.some((l) => l.id === c.lut)) p.luts = [...(p.luts || []), structuredClone(look.lut)];
  if (!parts.includes('motion')) return true;
  scaleText(c, k); scaleClip(c, k);
  const dur = look.dur * k, place = parts.includes('place'), keys = {};
  // 始まりの動きは始まりに、終わりの動きは終わりに合わせる。短くて入りきらないときは全体を縮める
  const ts = Object.values(look.keys).flat().map((q) => q.t * k), head = Math.max(0, ...ts.filter((t) => t <= dur / 2)), tail = Math.max(0, ...ts.filter((t) => t > dur / 2).map((t) => dur - t));
  const at = (t) => Math.round(head + tail >= c.dur ? (t * c.dur) / dur : t <= dur / 2 ? t : c.dur - (dur - t));
  // 位置を付けないときは、いまの場所を中心に同じだけ動かす
  const move = (id, v) => (place || !REST.includes(id) || kind === 'camera' ? size(id, v) : id === 'scale' ? (look.rest.scale ? (v / look.rest.scale) * rest.scale : v) : size(id, v - look.rest[id]) + rest[id]);
  for (const [id, l] of Object.entries(look.keys)) if (fits(id, kind)) keys[id] = [...new Map(l.map((q) => [at(q.t * k), { ...structuredClone(q), t: at(q.t * k), v: move(id, q.v), ...(q.o && { o: size(id, q.o) }), ...(q.i && { i: size(id, q.i) }) }])).values()].sort((a, b) => a.t - b.t);
  c.keys = keys;
  if (look.rep) c.rep = { ...look.rep }; else delete c.rep;
  for (const s of ['tin', 'tout']) c[s] = look[s] ? { ...look[s], dur: Math.max(1, Math.round(look[s].dur * k)) } : null;
  return true;
}
