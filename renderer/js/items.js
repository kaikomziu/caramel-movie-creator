// ほかのソフトから読んだもの（item）を、クリップにする。aviutl.js と fcpxml.js が同じ形で返す
// item: { kind: video/audio/image/text/shape, file, start, dur（フレーム）, layer, in（秒）, speed, native（拡大率 100% = 素材の元の大きさ）, set: { 項目: 値 }, keys: { 項目: [{ t, v, e }] } }
import { hasRuby, fontsOf } from './ruby.js';
import * as M from './model.js';
import { graded } from './grade.js';
import { FPS_LIST } from './model.js';

// ふつうのフレームレートでないときは、いちばん近いものに直す。時刻も合わせて変える
export function fitFps(fps, items) {
  if (FPS_LIST.includes(fps)) return fps;
  const to = M.nearestFps(fps), k = Math.abs(to / fps - 1) < 0.002 ? 1 : to / fps; // 29.97 と 30 は同じとみなす
  if (k !== 1) for (const o of items) { const e = Math.round((o.start + o.dur) * k); o.start = Math.round(o.start * k); o.dur = Math.max(1, e - o.start); for (const l of Object.values(o.keys || {})) for (const q of l) q.t = Math.round(q.t * k); }
  return to;
}
// found は「小文字にした場所 → 素材」。素材がないものは、場所だけ覚えた「見つからない素材」にする
export function placeItems(p, items, found, at = 0) {
  const made = [];
  for (const o of [...items].sort((a, b) => a.layer - b.layer || a.start - b.start)) {
    const start = at + o.start; let c, m;
    if (o.kind === 'text') { c = M.addText(p, start, o.layer); c.strokeW = 0; }
    else if (o.kind === 'shape') c = M.addShape(p, o.set.shape || 'rect', start, o.layer);
    else {
      m = found.get(o.file.toLowerCase()); if (!m) continue;
      if (!p.media.some((k) => k.id === m.id)) p.media.push(m);
      c = M.addClip(p, m.duration || m.kind === 'image' ? m : { ...m, duration: o.dur / p.fps }, start, o.layer);
    }
    // 置いたあとで長さを決める。重なるときは空いているレイヤーへ
    p.clips = p.clips.filter((k) => k !== c);
    Object.assign(c, structuredClone(o.set || {}));
    if (m && m.kind !== 'image') { c.in = Math.max(0, o.in || 0); if (o.speed && o.speed !== 1) c.speed = o.speed; }
    if (o.kind === 'audio' && m.kind === 'video') c.opacity = 0; // 音だけに使っている動画。映像は見せない
    if (Object.keys(o.keys || {}).length) c.keys = structuredClone(o.keys);
    if (o.native && m?.width) { // 元の大きさを 100% とする拡大率 → 画面に収めた大きさを 100% とする拡大率
      const k = 1 / Math.min(p.width / m.width, p.height / m.height); c.scale *= k;
      if (c.keys?.scale) c.keys.scale = c.keys.scale.map((q) => ({ ...q, v: q.v * k }));
    }
    if (m && o.crop) { const [l, t, r, b] = o.crop; Object.assign(c, { cropL: (l / m.width) * 100, cropT: (t / m.height) * 100, cropR: (r / m.width) * 100, cropB: (b / m.height) * 100 }); }
    c.dur = Math.max(1, m && !m.missing ? Math.min(o.dur, M.maxDur(p, c)) : o.dur);
    let l = Math.max(0, o.layer); while (l < p.layers && !M.isFree(p, l, start, c.dur)) l++;
    p.layers = Math.max(p.layers, l + 1); c.layer = l; c.start = start;
    p.clips.push(c); made.push(c);
  }
  return made;
}
// 画面に触れないところで使う、拡大率 100% のときの大きさ（文字の大きさは測れないので、compositor.js の sizeOf を渡す）
export const plainSize = (p) => (c) => { const m = M.mediaOf(p, c); if (!m?.width || c.type) return { w: c.w || 0, h: c.h || 0 }; const s = Math.min(p.width / m.width, p.height / m.height); return { w: m.width * s, h: m.height * s }; };
// 動きのある項目を、直線でつなげる点に直す。直線でない緩急は細かく分ける
// fine: 直線でつなぐと形が変わる動き（真ん中でないところを軸にした回転など）。2 コマごとに分ける
export function pointsOf(c, ids, valueAt, linear, fine) {
  const ts = new Set([0, c.dur - 1]); if (fine) for (let t = 0; t < c.dur; t += 2) ts.add(t);
  for (const id of ids) {
    const l = c.keys?.[id] || []; if (l.length < 2 && !c.rep?.[id]) continue;
    if (c.rep?.[id]) for (let t = 0; t < c.dur; t += 4) ts.add(t);
    l.forEach((k, i) => {
      ts.add(k.t); const n = l[i + 1]; if (!n) return;
      if (k.e === 'hold') { ts.add(n.t - 1); return; }
      if (!linear(k, n)) { const s = Math.max(2, Math.ceil((n.t - k.t) / 10)); for (let t = k.t + s; t < n.t; t += s) ts.add(t); }
    });
  }
  return [...ts].filter((t) => t >= 0 && t < c.dur).sort((a, b) => a - b).map((t) => [t, Object.fromEntries(ids.map((id) => [id, valueAt(c, id, t)]))]);
}
export const straight = (k) => { const e = k.e; return !k.o && !k.i && (!e || (Array.isArray(e) && Math.abs(e[0] - e[1]) < 1e-6 && Math.abs(e[2] - e[3]) < 1e-6)); };
// 相手に移せないもの。名前ごとに数える
export function lost() { const m = new Map(); return { add: (n) => m.set(n, (m.get(n) || 0) + 1), list: () => [...m].map(([n, k]) => `${n}（${k} 個）`) }; }
export function noteSound(L, c) { if (c.duck) L.add('声のときに曲を下げる'); if (c.lv) L.add('音量そろえ'); }
// クリップで使っている機能のうち、移せないものを書きとめる
export function noteLost(L, c, also = []) {
  const has = (...ids) => ids.some((id) => c[id] || c.keys?.[id]?.length), say = (n, on) => { if (on && !also.includes(n)) L.add(n); };
  say('速度カーブ', c.curve); say('登場・退場などのアニメ', c.cin || c.cout || c.cloop || c.ain || c.aout || c.aloop); say('切り替え', (c.tin && c.tin.type !== 'fade') || (c.tout && c.tout.type !== 'fade'));
  say('フェード', c.tin?.type === 'fade' || c.tout?.type === 'fade');
  say('立体と変形', has('rx', 'ry', 'qx0', 'qy0', 'qx1', 'qy1', 'qx2', 'qy2', 'qx3', 'qy3')); say('動く効果', has('fxGl', 'fxRgb', 'fxWave', 'fxVhs', 'fxZoom', 'fxSpin', 'fxDir', 'fxTwist', 'fxBulge', 'fxNoise', 'fxVig')); say('残像・連続複製', has('ecN') || (c.rpN ?? 1) > 1 || c.keys?.rpN);
  say('自動のゆれ・音への反応', has('wx', 'wy', 'wr', 'ws', 'wo', 'auS', 'auY', 'auX', 'auR', 'auG', 'auB', 'auO')); noteSound(L, c); say('一時停止', c.frz); say('マスク', c.mask); say('親子付け', c.rig); say('クリッピング', c.matte); say('髪揺れ', c.sway?.length); say('線のぷるぷる', c.boil); say('どこまでも続く背景', c.endless); say('クロマキー', c.chroma); say('モーションブラー', c.mblur);
  say('ぼかし・モザイク', has('blur', 'mosaic')); say('光・影', has('glow', 'shadow')); say('色の調整', ['bright', 'contrast', 'sat'].some((k) => (c[k] ?? 100) !== 100 || c.keys?.[k]) || has('hue') || graded(c)); say('ふりがな', (c.type === 'text' || c.type === 'voice') && hasRuby(c.text)); say('途中で変えたフォント', (c.type === 'text' || c.type === 'voice') && fontsOf(c.text).length); say('文字の飾り（グラデーション・2 本目からの縁）', c.tg2 || has('st2W', 'st3W')); say('反転', c.flipH || c.flipV); say('切り抜き・角の丸み', has('cropL', 'cropR', 'cropT', 'cropB', 'radius'));
}
