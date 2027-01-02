// AviUtl ExEdit2 のプロジェクト（.aup2）とオブジェクト（.object）の読み書き（画面には触らない）
// 形式は UTF-8 の INI。フレームとレイヤーは 0 から。最後のフレームも含む
import { plainOf } from './ruby.js';
import { mediaOf, kindOf, endOf, totalFrames } from './model.js';
import { valueAt, srcTime, EASES } from './anim.js';
import { baked } from './anchor.js';
import { pointsOf, plainSize, straight, lost, noteLost, noteSound } from './items.js';

const VERSION = 2011700; // 形式を確かめた AviUtl2 の版（2.1.17）
const BLEND = { 'source-over': '通常', lighter: '加算', multiply: '乗算', screen: 'スクリーン', overlay: 'オーバーレイ', lighten: '比較(明)', darken: '比較(暗)', difference: '差分' };
const SHAPE = { rect: '四角形', ellipse: '円', triangle: '三角形', star: '星型', hexagon: '六角形' };
const hex = (c) => String(c || '#ffffff').slice(1).toLowerCase();
const f2 = (n) => (Math.round(n * 100) / 100 || 0).toFixed(2), f3 = (n) => (Math.round(n * 1000) / 1000 || 0).toFixed(3);

// linesOf(c) は、折り返したあとの文字（行ごと）
export function toAviutl(p, { project = true, linesOf = (c) => plainOf(c.text).split('\n'), sizeOf = plainSize(p) } = {}) {
  const L = lost(), objs = [], clips = p.clips.filter((c) => !p.hidden.includes(c.layer)).sort((a, b) => a.layer - b.layer || a.start - b.start), top = Math.max(-1, ...clips.map((c) => c.layer)) + 1;
  const extra = []; // 声の置き場所。クリップより上のレイヤーの、空いているところ
  const spare = (c) => { let i = 0; while (extra[i]?.some(([a, b]) => a < endOf(c) && b > c.start)) i++; (extra[i] ||= []).push([c.start, endOf(c)]); return top + i; };
  const add = (c, layer, frames, ...fx) => objs.push([['layer', layer], ['frame', frames.map((t) => c.start + t).join()]], fx.filter(Boolean));
  const sound = (c, m) => [[['effect.name', '音声ファイル'], ['再生位置', `${f3(c.in)},${f3(srcTime(p, c, c.dur))},再生範囲,0`], ['再生速度', f2((c.speed || 1) * 100)], ['ファイル', m.path], ['トラック', 0], ['ループ再生', 0]], [['effect.name', '音声再生'], ['音量', f2(valueAt(c, 'volume', 0))], ['左右', '0.00']]];
  for (const c of clips) {
    const kind = kindOf(p, c), m = mediaOf(p, c);
    if (['camera', 'adjust', 'group', 'particle', 'wave', 'deco', 'flip', 'draw', 'missing'].includes(kind)) { L.add({ camera: 'カメラ', adjust: '調整レイヤー', group: 'グループの動き', particle: '粒', wave: '音の波形', deco: '背景・飾り', flip: '絵の切り替え', draw: 'コマ描き', missing: '見つからない素材' }[kind]); continue; }
    if (m?.psd) { L.add('PSD 立ち絵'); continue; }
    if (kind === 'audio') { if (c.keys?.volume?.length > 1) L.add('音量の動き'); if (c.curve) L.add('速度カーブ'); noteSound(L, c); add(c, c.layer, [0, c.dur - 1], ...sound(c, m)); continue; }
    if (kind === 'voice') { add(c, spare(c), [0, c.dur - 1], ...sound(c, m)); if (c.sub === false) continue; }
    if (kind === 'shape' && !SHAPE[c.shape]) { L.add('線・手描き・矢印などの図形'); continue; }
    noteLost(L, c, ['フェード', 'ぼかし・モザイク', '光・影', '色の調整', '反転', '切り抜き・角の丸み']);
    if (c.glow || c.radius) L.add('光る・角の丸み');
    const [read, fine] = baked(c, sizeOf), pts = pointsOf(c, ['x', 'y', 'scale', 'rsX', 'rsY', 'rotation', 'opacity', 'volume'], read, straight, fine), moves = pts.length > 2 || ['x', 'y', 'scale', 'rsX', 'rsY', 'rotation', 'opacity', 'volume'].some((id) => c.keys?.[id]?.length > 1);
    const tr = (id, fmt, fn = (v) => v) => { const v = pts.map(([, q]) => fmt(fn(q[id], q))); return moves && new Set(v).size > 1 ? `${v.join()},直線移動,0` : v[0]; };
    const native = m?.width && kind !== 'voice' ? Math.min(p.width / m.width, p.height / m.height) : 1;
    let src;
    if (kind === 'video') src = [['effect.name', '動画ファイル'], ['再生位置', `${f3(c.in)},${f3(srcTime(p, c, c.dur))},再生範囲,0`], ['再生速度', f2((c.speed || 1) * 100)], ['ファイル', m.path], ['トラック', 0], ['ループ再生', 0], ['音声付き', m.hasAudio ? 1 : 0]];
    else if (kind === 'image') src = [['effect.name', '画像ファイル'], ['ファイル', m.path], ['表示番号', '0'], ['再生速度', '100.00'], ['ループ再生', 0], ['連番ファイル', 0]];
    else if (kind === 'shape') {
      const w = valueAt(c, 'w', 0), h = valueAt(c, 'h', 0), s = Math.max(w, h);
      src = [['effect.name', '図形'], ['図形の種類', SHAPE[c.shape]], ['サイズ', f2(s)], ['縦横比', f2(w < h ? (1 - w / h) * 100 : (h / w - 1) * 100)], ['ライン幅', c.fill ? '4000.00' : f2(valueAt(c, 'strokeW', 0))], ['色', hex(c.fill || c.stroke)], ['角を丸くする', 0]];
    } else src = [['effect.name', 'テキスト'], ['サイズ', f2(valueAt(c, 'size', 0))], ['字間', f2(valueAt(c, 'spacing', 0))], ['行間', f2(0)], ['表示速度', '0.00'], ['フォント', c.font || 'Yu Gothic UI'], ['文字色', hex(c.color)], ['影・縁色', hex(c.stroke || '#000000')], ['文字装飾', '標準文字'],
      ['文字揃え', { left: '左寄せ[中]', right: '右寄せ[中]' }[c.align] || '中央揃え[中]'], ['B', c.bold ? 1 : 0], ['I', c.italic ? 1 : 0], ['テキスト', linesOf(c).join('\\n')], ['文字毎に個別オブジェクト', 0], ['自動スクロール', 0], ['移動座標上に表示', 0], ['オブジェクトの長さを自動調節', 0]];
    const v = (id) => valueAt(c, id, 0), fx = (name, ...kv) => [['effect.name', name], ...kv];
    const line = (kind === 'text' || kind === 'voice' || (kind === 'shape' && c.fill)) && v('strokeW') > 0, sh = (v('shadowD') || 0) / Math.SQRT2;
    if (c.bg && src[0][1] === 'テキスト') L.add('文字の背景');
    const draw = [['effect.name', kind === 'video' ? '映像再生' : '標準描画'], ['X', tr('x', f2)], ['Y', tr('y', f2)], ['Z', '0.00'], ['Group', 1], ['中心X', '0.00'], ['中心Y', '0.00'], ['中心Z', '0.00'], ['Group3', 1], ['X軸回転', '0.00'], ['Y軸回転', '0.00'], ['Z軸回転', tr('rotation', f2)], ['Group2', 1],
      ['拡大率', tr('scale', f3, (x, q) => (x * native * Math.max(q.rsX, q.rsY)) / 100)], ['縦横比', tr('rsX', f3, (x, q) => (x < q.rsY ? (1 - x / q.rsY) * 100 : (q.rsY / x - 1) * 100))], ['透明度', tr('opacity', f2, (x) => 100 - x)], ['合成モード', BLEND[c.blend] || '通常'], ...(kind === 'video' ? [['音量', tr('volume', f2)], ['左右', '0.00']] : [])];
    const crop = m?.width && kind !== 'voice' && ['cropT', 'cropB', 'cropL', 'cropR'].map((id, i) => (v(id) / 100) * (i < 2 ? m.height : m.width));
    const fadeIn = c.tin?.type === 'fade' ? c.tin.dur : 0, fadeOut = c.tout?.type === 'fade' ? c.tout.dur : 0;
    add(c, c.layer, moves ? pts.map(([t]) => t) : [0, c.dur - 1], src, draw,
      crop?.some((n) => n > 0) && fx('クリッピング', ['上', f2(crop[0])], ['下', f2(crop[1])], ['左', f2(crop[2])], ['右', f2(crop[3])], ['中心の位置を変更', 0]),
      (c.flipH || c.flipV) && fx('反転', ['上下反転', c.flipV ? 1 : 0], ['左右反転', c.flipH ? 1 : 0], ['輝度反転', 0], ['色相反転', 0], ['透明度反転', 0]),
      line && fx('縁取り', ['サイズ', f2(v('strokeW'))], ['ぼかし', '0.00'], ['縁色', hex(c.stroke || '#000000')], ['パターン画像', '']),
      (['bright', 'contrast', 'sat'].some((id) => v(id) !== 100) || v('hue')) && fx('色調補正', ['明るさ', f2(v('bright'))], ['コントラスト', f2(v('contrast'))], ['色相', f2(v('hue'))], ['輝度', '100.00'], ['彩度', f2(v('sat'))], ['飽和する', 0]),
      v('blur') > 0 && fx('ぼかし', ['範囲', f2(v('blur') * 2)], ['縦横比', '0.00'], ['光の強さ', '0.00'], ['サイズ固定', 0]),
      v('mosaic') >= 1 && fx('モザイク', ['サイズ', f2(v('mosaic') + 1)], ['タイル風', 0]),
      v('shadow') > 0 && fx('ドロップシャドウ', ['X', f2(sh)], ['Y', f2(sh)], ['濃さ', f2(v('shadow'))], ['拡散', f2(v('shadowB'))], ['影色', hex(c.shadowColor || '#000000')], ['影を別オブジェクトで描画', 0]),
      (fadeIn || fadeOut) && fx('フェード', ['イン', f2(fadeIn / p.fps)], ['アウト', f2(fadeOut / p.fps)]));
  }
  const kv = (l) => l.map(([k, v]) => `${k}=${v}`).join('\r\n'), body = objs.length ? pairs(objs).map(([head, fx], i) => [`[${i}]`, kv(head), ...fx.flatMap((e, j) => [`[${i}.${j}]`, kv(e)])].join('\r\n')).join('\r\n') : '';
  const head = ['[project]', `version=${VERSION}`, 'file=', 'display.scene=0', 'preview.scene=0', '[scene.0]', 'scene=0', 'name=Root', `video.width=${p.width}`, `video.height=${p.height}`, `video.rate=${p.fps}`, 'video.scale=1', 'audio.rate=48000', 'cursor.frame=0', 'cursor.layer=0', 'display.frame=0', 'display.layer=0', 'display.zoom=10000', 'display.order=0'].join('\r\n');
  return { text: `${project ? `${head}\r\n` : ''}${body}\r\n`, lost: L.list(), count: objs.length / 2, total: totalFrames(p) };
}
const pairs = (l) => Array.from({ length: l.length / 2 }, (_, i) => [l[i * 2], l[i * 2 + 1]]);

// ---- 読み込み
const back = (map, v) => Object.keys(map).find((k) => map[k] === v);
// 「0.00,100.00,直線移動,0」→ 数と移動方法
function track(s) {
  const a = String(s ?? '').split(','), v = [];
  while (a.length && a[0] !== '' && Number.isFinite(Number(a[0]))) v.push(Number(a.shift()));
  return { v, mode: a[0] || '', curve: curveOf(a) };
}
// 「直線移動(時間制御),0|x1,y1,x2,y2」のカーブ。前の 2 つは始点から、後ろの 2 つは終点から戻る向きの取っ手とみなす。点を足したカーブは読まない
function curveOf(a) {
  if (!/時間制御/.test(a[0] || '')) return null;
  const q = a.slice(1).join().split('|')[1]?.split(',').map(Number);
  if (q?.length !== 4 || !q.every(Number.isFinite)) return null;
  const x = (n) => Math.min(1, Math.max(0, n)); return [x(q[0]), q[1], x(1 - q[2]), 1 - q[3]];
}
const easeOf = (mode) => (/瞬間/.test(mode) ? 'hold' : /加減速|補間|時間制御/.test(mode) ? EASES.smooth[1] : EASES.linear[1]);
export function fromAviutl(text) {
  const L = lost(), scenes = [{ objs: new Map(), info: {} }]; let cur = null, project = {};
  for (const raw of text.replace(/^\ufeff/, '').split(/\r\n|\n/)) {
    const h = /^\[(.+)\]$/.exec(raw);
    if (h) {
      let m;
      if (h[1] === 'project') cur = project;
      else if (/^scene\.\d+$/.test(h[1])) { if (!Object.keys(scenes[0].info).length) scenes[0].info = cur = {}; else { cur = {}; scenes.push({ objs: new Map(), info: cur }); } }
      else if ((m = /^(\d+|Object)(?:\.(\d+))?$/.exec(h[1]))) { const o = scenes.at(-1).objs, k = m[1]; if (!o.has(k)) o.set(k, { head: {}, fx: [] }); cur = m[2] === undefined ? o.get(k).head : (o.get(k).fx[m[2]] = {}); }
      else cur = null;
      continue;
    }
    const i = raw.indexOf('='); if (cur && i > 0) cur[raw.slice(0, i)] = raw.slice(i + 1);
  }
  const sc = scenes.find((s) => s.info.scene !== undefined && s.info.scene === project['display.scene']) || scenes[0];
  if (!scenes.some((s) => s.objs.size) && !Object.keys(project).length) throw new Error('AviUtl2 のファイルではありません');
  if (scenes.filter((s) => s.objs.size).length > 1) L.add('ほかのシーン');
  const n = (v, d) => { const q = track(v).v[0]; return q === undefined ? d : q; }, items = [];
  for (const { head, fx: all } of sc.objs.values()) {
    const fx = all.filter(Boolean), src = fx[0] || {}, name = src['effect.name'], fr = String(head.frame || '').split(',').map(Number), start = fr[0], dur = fr.at(-1) - start + 1;
    if (!fr.every(Number.isInteger) || dur < 1) continue;
    const kind = { 動画ファイル: 'video', 画像ファイル: 'image', 音声ファイル: 'audio', テキスト: 'text', 図形: 'shape' }[name];
    if (!kind) { L.add(name || '空のオブジェクト'); continue; }
    if (['video', 'image', 'audio'].includes(kind) && !src['ファイル']) { L.add('ファイルのないオブジェクト'); continue; }
    const o = { kind, file: src['ファイル'], start, dur, layer: Number(head.layer) || 0, set: {}, keys: {}, native: kind === 'video' || kind === 'image' };
    if (kind === 'video' || kind === 'audio') { o.in = n(src['再生位置'], 0); o.speed = n(src['再生速度'], 100) / 100; if (!(o.speed > 0)) { L.add('逆再生・停止'); o.speed = 1; } }
    if (kind === 'text') {
      const deco = src['文字装飾'] || '', al = src['文字揃え'] || '';
      if (/<[#s@?/!]/.test(src['テキスト'] || '')) L.add('文字の制御タグ');
      Object.assign(o.set, { text: (src['テキスト'] || '').replace(/\\n/g, '\n').replace(/<\/\/.*?\/\/>|<[#s@/!]?[^<>\n]*>/g, (t) => (/^<([#s@/!]|\?)/.test(t) ? '' : t)), size: n(src['サイズ'], 34), spacing: n(src['字間'], 0), font: src['フォント'] || 'Yu Gothic UI', color: `#${src['文字色'] || 'ffffff'}`, bold: src.B === '1', italic: src.I === '1', align: /左/.test(al) ? 'left' : /右寄せ/.test(al) ? 'right' : 'center' });
      if (/縁取り/.test(deco)) Object.assign(o.set, { stroke: `#${src['影・縁色'] || '000000'}`, strokeW: Math.max(1, Math.round(o.set.size * (/太/.test(deco) ? 0.1 : /細/.test(deco) ? 0.03 : 0.06))) });
      if (/影付き/.test(deco)) Object.assign(o.set, { shadow: /薄/.test(deco) ? 50 : 100, shadowD: Math.round(o.set.size * 0.06), shadowB: 0, shadowColor: `#${src['影・縁色'] || '000000'}` });
      if (/縦書/.test(al)) L.add('縦書き');
    }
    if (kind === 'shape') {
      const t = src['図形の種類'], shape = t === '背景' ? 'rect' : back(SHAPE, t), s = n(src['サイズ'], 100), a = n(src['縦横比'], 0) / 100, lw = n(src['ライン幅'], 4000);
      if (!shape) { L.add(`図形: ${t}`); continue; }
      const full = t === '背景'; Object.assign(o.set, { shape, w: s * (a > 0 ? 1 - a : 1), h: s * (a < 0 ? 1 + a : 1), ...(lw >= s / 2 || full ? { fill: `#${src['色'] || 'ffffff'}`, strokeW: 0 } : { fill: null, stroke: `#${src['色'] || 'ffffff'}`, strokeW: lw }) });
      if (full) o.cover = true;
    }
    const ts = fr.map((f) => f - start);
    const move = (id, s, fn = (v) => v) => { // 中間点ごとの値 → キーフレーム
      const { v, mode, curve } = track(s); if (!v.length) return;
      if (/ランダム|反復|移動量|回転\)/.test(mode)) L.add(`移動方法: ${mode}`);
      if (v.length < 2 || new Set(v).size < 2) { o.set[id] = fn(v[0]); return; }
      const at = v.length === ts.length ? ts : [ts[0], ts.at(-1)];
      o.keys[id] = at.map((t, i) => ({ t, v: fn(v[Math.min(i, v.length - 1)]), e: (v.length === 2 && curve) || easeOf(mode) })); o.set[id] = fn(v[0]);
    };
    for (const e of fx.slice(1)) {
      const k = e['effect.name'];
      if (k === '標準描画' || k === '映像再生') {
        move('x', e.X); move('y', e.Y); move('scale', e['拡大率']); move('rotation', e['Z軸回転']); move('opacity', e['透明度'], (v) => 100 - v); if (e['音量'] !== undefined) move('volume', e['音量'], (v) => Math.min(200, v));
        const b = e['合成モード']; if (b && b !== '通常') { const q = back(BLEND, b); if (q) o.set.blend = q; else L.add(`合成モード: ${b}`); }
        if (['Z', 'X軸回転', 'Y軸回転'].some((q) => track(e[q]).v.some((v) => v))) L.add('Z 座標・立体の回転');
        if (track(e['縦横比']).v.some((v) => v)) { move('rsX', e['縦横比'], (v) => Math.max(1, 100 - Math.max(0, v))); move('rsY', e['縦横比'], (v) => Math.max(1, 100 + Math.min(0, v))); } // ＋ は横、− は縦が縮む
      } else if (k === '音声再生') move('volume', e['音量'], (v) => Math.min(200, v));
      else if (k === 'ぼかし') move('blur', e['範囲'], (v) => v / 2);
      else if (k === 'モザイク') move('mosaic', e['サイズ'], (v) => Math.max(0, v - 1));
      else if (k === '反転') { o.set.flipH = e['左右反転'] === '1'; o.set.flipV = e['上下反転'] === '1'; }
      else if (k === '縁取り' && (kind === 'text' || kind === 'shape')) Object.assign(o.set, { stroke: `#${e['縁色'] || '000000'}`, strokeW: n(e['サイズ'], 3) });
      else if (k === '色調補正') { move('bright', e['明るさ']); move('contrast', e['コントラスト']); move('hue', e['色相']); move('sat', e['彩度']); }
      else if (k === 'ドロップシャドウ') Object.assign(o.set, { shadow: n(e['濃さ'], 40), shadowD: Math.min(200, Math.hypot(n(e.X, 0), n(e.Y, 0))), shadowB: Math.min(100, n(e['拡散'], 10)), shadowColor: `#${e['影色'] || '000000'}` });
      else if (k === '震える') { // 自動のゆれにする。間隔（コマ）ごとに向きが変わる速さ
        move('wx', e['振幅']); move('wy', e['振幅']); move('wr', e['角度']);
        const f = Number(sc.info['video.rate']) / (Number(sc.info['video.scale']) || 1) || 30; o.set.whz = Math.min(30, Math.max(0.1, f / Math.max(1, n(e['間隔'], 1)) / 2));
      }
      else if (k === 'フェード') { const f = Number(sc.info['video.rate']) / (Number(sc.info['video.scale']) || 1) || 30, a = Math.round(n(e['イン'], 0) * f), b = Math.round(n(e['アウト'], 0) * f); if (a) o.set.tin = { type: 'fade', dur: a }; if (b) o.set.tout = { type: 'fade', dur: b }; }
      else if (k === 'クリッピング' && (kind === 'video' || kind === 'image')) o.crop = ['左', '上', '右', '下'].map((q) => n(e[q], 0));
      else if (k) L.add(k);
    }
    items.push(o);
  }
  const rate = Number(sc.info['video.rate']) / (Number(sc.info['video.scale']) || 1);
  const size = sc.info['video.width'] ? { width: Number(sc.info['video.width']), height: Number(sc.info['video.height']), fps: rate } : null;
  if (size) for (const o of items) if (o.cover) Object.assign(o.set, { w: size.width, h: size.height });
  return { size, items, lost: L.list() };
}
