// AI（MCP）から呼べる道具。TOOLS に 1 つ足せば増やせる。時間は秒で受け取り、ここでフレームに直す
import * as M from './model.js';
import * as A from './anim.js';
import { SHAPES } from './model.js';

const str = { type: 'string' }, num = { type: 'number' }, ids = { type: 'array', items: str }, bool = { type: 'boolean' };
const obj = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const TEXTS = ['text', 'font', 'color', 'stroke', 'bg', 'align', 'fill', 'blend', 'yomi', 'shadowColor', 'chroma', 'st2', 'st3', 'tg2', 'tg3'], FLAGS = ['bold', 'italic', 'flipH', 'flipV', 'sub', 'boil'];
const COLOR = ['color', 'stroke', 'bg', 'fill', 'shadowColor', 'chroma', 'st2', 'st3', 'tg2', 'tg3'];
const r3 = (n) => Math.round(n * 1000) / 1000;

// h: { app, voice, importFiles, settle, canvas, selected }
export function makeTools(h) {
  const { app } = h, P = () => app.project, F = (s) => Math.round(Number(s) * P().fps), S = (f) => r3(f / P().fps);
  const clip = (id) => { const c = P().clips.find((k) => k.id === id); if (!c) throw new Error(`クリップ ${id} がありません。get_project で確かめてください`); return c; };
  const time = (s, name = '時間') => { const f = F(s); if (!Number.isFinite(f) || f < 0 || f > 1e8) throw new Error(`${name}が正しくありません`); return f; };
  const brief = (c) => ({ id: c.id, kind: M.kindOf(P(), c), name: M.nameOf(P(), c).slice(0, 80), layer: c.layer, start: S(c.start), end: S(M.endOf(c)), ...(c.parent && { group: c.parent }) });
  const put = (made) => { app.selection = made.map((c) => c.id); return { clips: made.map(brief) }; };
  // 項目を確かめてから入れる
  function setAll(c, set) {
    for (const [k, v] of Object.entries(set)) {
      if (A.PROPS[k]) { const [, lo, hi] = A.PROPS[k]; if (typeof v !== 'number' || !(v >= lo && v <= hi)) throw new Error(`${k} は ${lo}〜${hi} の数です`); A.setValue(c, k, 0, v); if (c.keys?.[k]) { c.keys = { ...c.keys }; delete c.keys[k]; c[k] = v; } }
      else if (FLAGS.includes(k)) c[k] = !!v;
      else if (TEXTS.includes(k)) { if (v !== null && typeof v !== 'string') throw new Error(`${k} は文字です`); if (v !== null && COLOR.includes(k) && !/^#[0-9a-f]{6}$/i.test(v)) throw new Error(`${k} は #rrggbb で指定してください`); c[k] = v; }
      else throw new Error(`${k} という項目はありません。使える項目: ${[...Object.keys(A.PROPS), ...TEXTS, ...FLAGS].join(', ')}`);
    }
  }
  function move(c, q) { // 時間とレイヤー。重なるときは断る
    const speed = q.speed; if (speed !== undefined) { if (!(speed >= 0.01 && speed <= 1000) || !['video', 'audio'].includes(M.kindOf(P(), c))) throw new Error('速さは動画と音だけ、0.01〜1000 倍です'); M.setSpeed(P(), c, speed); }
    const start = q.start === undefined ? c.start : time(q.start, 'start'), layer = q.layer ?? c.layer;
    if (q.in !== undefined) { if (!(q.in >= 0)) throw new Error('in は 0 以上の秒です'); c.in = q.in; }
    const dur = Math.max(1, Math.min(q.duration === undefined ? c.dur : time(q.duration, 'duration'), M.maxDur(P(), c)));
    if (!Number.isInteger(layer) || layer < 0 || layer > 199) throw new Error('layer は 0〜199 の整数です');
    P().layers = Math.max(P().layers, layer + 1);
    if (!M.isFree(P(), layer, start, dur, [c.id])) throw new Error(`レイヤー ${layer} のその時間には、別のクリップがあります`);
    Object.assign(c, { start, layer, dur });
  }
  const free = (q) => q.layer ?? 0, edit = (fn) => { app.begin(); try { const r = fn(); app.commit(); return r; } catch (e) { app.rollback(); throw e; } }; // 途中で失敗したら、全部なかったことにする

  const TOOLS = {
    get_project: ['いま開いているプロジェクトの全体（画面の大きさ・素材・クリップの一覧）を返す', obj({ from: { ...num, description: 'この秒より後だけ' }, to: { ...num, description: 'この秒より前だけ' } }), (q) => {
      const p = P(), a = q.from === undefined ? 0 : F(q.from), b = q.to === undefined ? Infinity : F(q.to), l = p.clips.filter((c) => c.start < b && M.endOf(c) > a).sort((x, y) => x.start - y.start || x.layer - y.layer);
      return { file: app.file, width: p.width, height: p.height, fps: p.fps, duration: S(M.totalFrames(p)), playhead: S(app.frame), selected: app.selection, hiddenLayers: p.hidden, media: p.media.filter((m) => !m.voice).map((m) => ({ id: m.id, name: m.name, kind: m.kind, duration: m.duration, width: m.width, height: m.height, missing: m.missing })), clips: l.slice(0, 500).map(brief), ...(l.length > 500 && { note: `${l.length} 個のうち、はじめの 500 個。from / to で範囲をしぼれます` }) };
    }],
    get_clip: ['クリップ 1 つの設定を全部返す。keys の t は、クリップの先頭からの秒', obj({ id: str }, ['id']), ({ id }) => { const c = clip(id), { start, dur, keys, ...o } = c; return { ...o, start: S(start), duration: S(dur), keys: Object.fromEntries(Object.entries(keys || {}).map(([k, l]) => [k, l.map((x) => ({ t: S(x.t), v: x.v }))])) }; }],
    see_frame: ['その時刻の画面を画像で返す', obj({ time: num }, ['time']), async ({ time: s }) => {
      const p = P(), f = Math.min(time(s), Math.max(0, M.totalFrames(p) - 1)), back = app.frame; app.pause();
      try {
        if (!await h.settle(f)) throw new Error('画面を用意できませんでした。もう一度試してください');
        const src = h.canvas, k = Math.min(1, 960 / src.width), cv = new OffscreenCanvas(Math.round(src.width * k), Math.round(src.height * k)); cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
        const u = new Uint8Array(await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768));
        return { image: btoa(t), text: `${S(f)} 秒` };
      } finally { app.seek(back); }
    }],
    import_media: ['このパソコンにあるファイルを素材に入れる（タイムラインには置かない）', obj({ paths: ids }, ['paths']), async ({ paths }) => { const got = await h.importFiles(paths); if (!got.length) throw new Error('読み込めるファイルがありませんでした'); return { media: got.map((m) => ({ id: m.id, name: m.name, kind: m.kind, duration: m.duration })) }; }],
    add_media_clip: ['素材をタイムラインに置く。重なるときは空いている上のレイヤーに置く', obj({ media: { ...str, description: '素材の id' }, start: num, layer: { type: 'integer' }, in: { ...num, description: '素材の何秒目から使うか' }, duration: num }, ['media', 'start']), (q) => {
      const m = P().media.find((k) => k.id === q.media); if (!m || m.missing) throw new Error('その素材はありません');
      return edit(() => { const p = P(), at = time(q.start), c = M.addClip(p, m, at, free(q)); p.clips = p.clips.filter((k) => k !== c); c.in = Math.max(0, q.in || 0); c.dur = Math.max(1, Math.min(q.duration === undefined ? c.dur : time(q.duration), M.maxDur(p, c))); let l = free(q); while (l < p.layers && !M.isFree(p, l, at, c.dur)) l++; p.layers = Math.max(p.layers, l + 1); c.layer = l; p.clips.push(c); return put([c]); });
    }],
    add_text: ['文字を置く。{漢字|かんじ} と書くとふりがなが付く。<font=フォント名>文字</font> で途中のフォントを変えられる。set で大きさや色なども決められる', obj({ text: str, start: num, duration: num, layer: { type: 'integer' }, set: { type: 'object' } }, ['text', 'start', 'duration']), (q) => edit(() => { const c = M.addText(P(), time(q.start), q.layer ?? 0); c.text = q.text; setAll(c, q.set || {}); const p = P(); p.clips = p.clips.filter((k) => k !== c); c.dur = Math.max(1, time(q.duration)); let l = q.layer ?? 0; while (l < p.layers && !M.isFree(p, l, c.start, c.dur)) l++; p.layers = Math.max(p.layers, l + 1); c.layer = l; p.clips.push(c); return put([c]); })],
    add_subtitles: ['字幕をまとめて置く', obj({ lines: { type: 'array', items: obj({ start: num, end: num, text: str }, ['start', 'end', 'text']) } }, ['lines']), ({ lines }) => edit(() => { const l = M.addCaptions(P(), [...lines].sort((a, b) => a.start - b.start), Math.max(-1, ...P().clips.map((c) => c.layer)) + 1); if (!l.length) throw new Error('字幕がありません'); return put(l); })],
    add_shape: ['図形を置く', obj({ shape: { type: 'string', enum: Object.keys(SHAPES).filter((k) => k !== 'pen' && k !== 'stroke') }, start: num, duration: num, layer: { type: 'integer' }, set: { type: 'object' } }, ['shape', 'start', 'duration']), (q) => edit(() => { const c = M.addShape(P(), q.shape, time(q.start), q.layer ?? 0); setAll(c, q.set || {}); move(c, { duration: q.duration }); return put([c]); })],
    list_voices: ['読み上げに使える話し手の一覧', obj({}), async () => { await h.voice.load(); return { voices: [...h.voice.options].map(([id, o]) => ({ id, name: o.who, style: o.style, engine: o.engineName })) }; }],
    add_voice: ['セリフ（読み上げの声と字幕）を、start から順に置く', obj({ voice: { ...str, description: 'list_voices の id' }, lines: ids, start: num }, ['voice', 'lines', 'start']), async (q) => { const o = h.voice.options.get(q.voice); if (!o) throw new Error('その話し手はいません。list_voices で確かめてください'); app.pause(); app.seek(time(q.start)); await h.voice.add(q.lines.filter((t) => t.trim()).slice(0, 100).map((text) => ({ text, o }))); return { clips: h.selected().map(brief) }; }],
    update_clips: ['クリップの時間や設定を変える。set の数の項目はキーフレームを消して一定の値にする。途中で失敗したら全部元のまま', obj({ clips: { type: 'array', items: obj({ id: str, start: num, duration: num, layer: { type: 'integer' }, in: num, speed: num, set: { type: 'object', description: 'x, y, scale(%), rsX / rsY（横と縦の倍率 %。縦横を別々に変えるとき）, rotation, anX / anY（回転と拡大の中心。絵の真ん中からのずれ、幅と高さの %）, opacity(%), volume(%), size, color, text など' } }, ['id']) } }, ['clips']), ({ clips }) => {
      const redo = [], out = edit(() => put(clips.map((q) => { const c = clip(q.id); setAll(c, q.set || {}); move(c, q); if (c.type === 'voice' && (q.set?.text || q.set?.yomi)) redo.push(c.id); return c; }))); app.remake(redo); return out;
    }],
    set_keyframes: ['1 つの項目の動きを決める（前のキーフレームは置き換わる）。t はクリップの先頭からの秒', obj({ id: str, prop: { type: 'string', enum: Object.keys(A.PROPS) }, keys: { type: 'array', items: obj({ t: num, v: num, ease: { type: 'string', enum: Object.keys(A.EASES) } }, ['t', 'v']) } }, ['id', 'prop', 'keys']), (q) => edit(() => {
      const c = clip(q.id), [, lo, hi] = A.PROPS[q.prop] || []; if (lo === undefined) throw new Error('その項目はありません');
      c.keys = { ...c.keys }; delete c.keys[q.prop];
      for (const k of q.keys) { const t = time(k.t, 't'); if (t >= c.dur) throw new Error(`t は ${S(c.dur)} 秒より前にしてください`); if (!(k.v >= lo && k.v <= hi)) throw new Error(`${q.prop} は ${lo}〜${hi} です`); A.setKey(c, q.prop, t, k.v, A.EASES[k.ease || 'smooth'][1]); }
      return put([c]);
    })],
    add_motion: ['動きのひな形を付ける', obj({ ids, motion: { type: 'string', enum: Object.keys(A.MOTIONS), description: Object.entries(A.MOTIONS).map(([k, v]) => `${k}=${v[0]}`).join(', ') } }, ['ids', 'motion']), (q) => edit(() => { const l = q.ids.map(clip); for (const c of l) { if (!A.MOTIONS[q.motion] || !A.motionFits(q.motion, c)) throw new Error('その動きは、このクリップには付けられません'); A.applyMotion(P(), c, q.motion, 0); } return put(l); })],
    split: ['その時刻で分ける。ids がなければ、かかっているもの全部', obj({ time: num, ids }, ['time']), (q) => edit(() => { const l = M.split(P(), time(q.time), (q.ids || []).map((id) => clip(id).id)); if (!l.length) throw new Error('その時刻に分けられるクリップがありません'); return put(l); })],
    delete_clips: ['クリップを消す。ripple なら後ろを詰める', obj({ ids, ripple: bool }, ['ids']), (q) => edit(() => ({ deleted: M.remove(P(), q.ids.map((id) => clip(id).id), !!q.ripple) }))],
    undo: ['1 つ前の状態に戻す', obj({}), () => { if (!app.undo.length) throw new Error('戻せるものがありません'); h.undo(); return { ok: true }; }],
  };
  const list = () => Object.entries(TOOLS).map(([name, [description, inputSchema]]) => ({ name, description, inputSchema, annotations: { readOnlyHint: /^(get|see|list)_/.test(name), destructiveHint: name === 'delete_clips', openWorldHint: false } }));
  return async (name, args) => {
    if (name === null) return list();
    const t = Object.hasOwn(TOOLS, name) && TOOLS[name]; if (!t) throw new Error(`${name} という道具はありません`);
    for (const k of t[1].required) if (args[k] === undefined) throw new Error(`${k} が必要です`);
    for (const [k, v] of Object.entries(args)) { const s = t[1].properties[k]; if (!s) throw new Error(`${k} という指定はありません`); const ok = { string: typeof v === 'string', number: Number.isFinite(v), integer: Number.isInteger(v), boolean: typeof v === 'boolean', array: Array.isArray(v), object: v && typeof v === 'object' && !Array.isArray(v) }[s.type]; if (!ok) throw new Error(`${k} の形が正しくありません`); }
    if (!/^(get|list)_/.test(name) && h.busy()) throw new Error('本人が操作中です。少し待ってから試してください');
    return t[2](args);
  };
}
