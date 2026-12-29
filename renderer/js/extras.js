// 範囲・目印・レイヤー・クリッピング・素材の作り直し・音の調整・スポイト・追尾の操作
import * as M from './model.js';
import { keptDuck } from './keep.js';
import * as A from './anim.js';
import { askDialog } from './dialogs.js';
import { Tracker, gray, smooth, thin } from './track.js';
import { BOIL_KINDS } from './boil.js';
import { attach } from './rig.js';
import { sizeOf } from './compositor.js';
import { micDialog } from './mic.js';

export const MARK_COLORS = ['#ffb765', '#ff6b5a', '#7fd06b', '#5bb8f0', '#c9a2ff', '#f0e06b'];
const $ = (id) => document.getElementById(id);

export function initExtras(o) { // o: { app, say, edit, selected, player, timeline, handles, openMenu, under, importFiles, probe, freeTop, name, settle }
  const { app, say, edit, selected, player, timeline, handles } = o;
  const p = () => app.project, media = (c) => M.mediaOf(p(), c), base = (f) => f.split(/[\\/]/).pop();
  const heard = (c) => ['video', 'audio', 'voice'].includes(M.kindOf(p(), c)) && !!media(c)?.hasAudio && !c.frz;
  const list = (test, none) => { const l = selected().filter(test); if (!l.length) say(none); return l; };

  // ---- 範囲とくり返し
  const setRange = (a, b) => edit(() => { p().range = [a, b]; });
  const range = {
    rangeIn: () => { const f = player.frame, b = p().range?.[1], t = M.totalFrames(p()); setRange(f, b > f ? b : Math.max(f + 1, t)); say('ここを範囲の始まりにしました。O で終わりを決めます'); },
    rangeOut: () => { const f = player.frame + 1, a = p().range?.[0] ?? 0; setRange(a < f ? a : 0, f); say('ここを範囲の終わりにしました。L でくり返し再生、書き出しでもこの範囲だけを選べます'); },
    rangeOff: () => { if (!p().range) return say('範囲は決まっていません'); edit(() => { delete p().range; }); say('範囲を消しました'); },
    loop: () => { app.loop = !app.loop; $('loopBtn').classList.toggle('on', app.loop); $('loopBtn').setAttribute('aria-pressed', app.loop); say(app.loop ? (p().range ? '選んだ範囲をくり返します' : '全体をくり返します（I と O で範囲を決められます）') : 'くり返しをやめました'); },
  };

  // ---- 目印
  const marks = () => p().marks || [];
  async function editMark(m, fresh) {
    const was = p(), r = await askDialog({ title: fresh ? '目印を付ける' : '目印を直す', label: '名前', value: m.name, colors: MARK_COLORS, color: m.color, note: 'クリップを動かすと、目印に吸い付きます。名前は空でもかまいません。', extra: fresh ? '' : 'この目印を消す' });
    if (!r || p() !== was) return;
    edit(() => { const l = marks().filter((k) => k.f !== m.f); p().marks = (r.extra ? l : [...l, { f: m.f, name: r.value, color: r.color }]).sort((a, b) => a.f - b.f); });
  }
  const mark = {
    mark: () => { player.pause(); const f = player.frame, m = marks().find((k) => k.f === f); return editMark(m || { f, name: '', color: MARK_COLORS[marks().length % MARK_COLORS.length] }, !m); },
    prevMark: () => jump(marks().findLast((m) => m.f < player.frame)), nextMark: () => jump(marks().find((m) => m.f > player.frame)),
  };
  const jump = (m) => { if (!marks().length) return say('目印はまだありません。P で付けられます'); if (!m) return; player.pause(); player.seek(m.f); timeline.follow(); if (m.name) say(`目印「${m.name}」`); };

  // ---- レイヤーの名前とロック
  const flip = (l, v) => (l.includes(v) ? l.filter((k) => k !== v) : [...l, v]);
  const layer = {
    lock(l) { edit(() => { p().locked = flip(p().locked || [], l); }); const on = p().locked.includes(l); if (on) app.select(app.selection); say(on ? `${M.layerName(p(), l)} をロックしました。選んだり動かしたりできなくなります` : `${M.layerName(p(), l)} のロックを外しました`); },
    async rename(l) { const was = p(), r = await askDialog({ title: 'レイヤーの名前', label: '名前', value: p().names?.[l] || '', note: '空にすると、番号に戻ります。' }); if (r && p() === was) edit(() => { const n = { ...p().names }; if (r.value) n[l] = r.value; else delete n[l]; p().names = n; }); },
    menu(l) {
      const off = p().hidden.includes(l), on = p().locked?.includes(l), ids = p().clips.filter((c) => c.layer === l).map((c) => c.id);
      return [[() => layer.rename(l), '名前を付ける...', ''], [() => layer.lock(l), on ? 'ロックを外す' : 'ロックする', ''], [() => app.toggleLayer(l), off ? '表示する' : '隠す', ''], null, [() => app.select(ids), 'このレイヤーを全部選ぶ', '']];
    },
  };

  // ---- 素材の差し替え・作り直し
  async function swap(ids, m) {
    let n = 0; edit(() => { for (const c of p().clips) if (ids.includes(c.id) && M.replaceMedia(p(), c, m)) n++; });
    say(n ? `${n} 個の中身を「${m.name}」に差し替えました。動きや効果はそのままです` : '音は音どうし、映像・画像は映像・画像どうしでだけ差し替えられます', !n); return n;
  }
  const own = (c) => !c.type && !!c.mediaId;
  async function replace() {
    const l = list(own, '差し替えるクリップ（動画・画像・音）を選んでください'); if (!l.length) return; const was = p(), ids = l.map((c) => c.id), f = await cmc.call('media:pick'); if (!f.length) return;
    const [m] = await o.importFiles(f.slice(0, 1)); if (m && p() === was) await swap(ids, m);
  }
  // 逆再生・ノイズ除去した素材を用意して、クリップにつなぐ
  let making = false;
  async function remake(clips, next, doing) {
    if (making) return say('前の処理が終わるまでお待ちください', true);
    making = true; player.pause(); const was = p(); let n = 0;
    try {
      for (const c of clips) {
        const w = { ...M.wantOf(c), ...next(c) }, steps = M.stepsOf(w), org = was.media.find((m) => m.id === (c.org ?? c.mediaId)); if (!org) continue;
        making = `${doing}（${++n} / ${clips.length}）`; say(making, false, true); const m = steps.length ? await made(org, steps) : org;
        if (p() !== was && !p().clips.some((k) => k.id === c.id)) return; // 別のプロジェクトに移った
        const now = p().clips.find((k) => k.id === c.id); if (!now || now.mediaId !== c.mediaId) continue; // 待っている間に変わった
        edit(() => { if (!p().media.some((k) => k.id === m.id)) p().media.push(m); M.remade(p(), now, w, m); });
      }
      o.loaded(p().media); return true;
    } finally { making = false; }
  }
  async function made(org, steps) { const m = await o.probe(await cmc.call('media:made', org.path, steps)); return { ...m, name: org.name, made: { from: org.path, steps } }; }
  cmc.onMade((r) => { if (typeof making === 'string') say(`${making} ${Math.floor(r * 100)}%`, false, true); });
  const isMovie = (c) => own(c) && ['video', 'audio'].includes(M.kindOf(p(), c)) && !c.frz;
  async function reverse() {
    const l = list(isMovie, '逆再生にする動画か音を選んでください'); if (!l.length) return; const on = !l[0].rev;
    if (await remake(l.filter((c) => !!c.rev !== on), (c) => { const [a, b] = M.usedRange(p(), c); return { rev: on ? { a, b } : null }; }, on ? '逆向きの動画を作っています' : '元に戻しています')) say(on ? '逆再生にしました。もう一度押すと元に戻ります' : '逆再生をやめました');
  }
  const noise = () => { const l = list((c) => isMovie(c) && heard(c), 'ノイズを減らす、音のある動画か音を選んでください'); if (!l.length) return;
    setTimeout(() => o.openMenu(...o.under('#propBody'), [[8, '弱く（声をできるだけ変えない）'], [15, 'ふつう'], [25, '強く'], [0, '元に戻す']].map(([n, t]) => [async () => { try { if (await remake(l, () => ({ nr: n }), 'ノイズを調べて減らしています')) say(n ? 'ノイズを減らしました。もう一度選べば、強さを変えたり戻したりできます' : '元の音に戻しました'); } catch (e) { say(e.message, true); } }, `${(l[0].nr || 0) === n ? '✓ ' : ''}${t}`, '']))); };
  // プロジェクトを開いたときに、消えていた素材を作り直す
  const restore = async (m) => ({ ...await made({ path: m.made.from, name: m.name }, m.made.steps) });

  async function freeze() {
    player.pause(); const f = player.frame, was = p(), l = was.clips.filter((c) => M.kindOf(was, c) === 'video' && !c.frz && !M.isLocked(was, c) && c.start <= f && M.endOf(c) > f); if (!l.length) return say('止めたいところに再生位置を合わせてください（動画だけ止められます）');
    const r = await askDialog({ title: 'その場で止める', label: '止める長さ (秒)', value: 1, number: [0.1, 600, 0.1], note: '再生位置の絵で止まり、続きは後ろへずれます。長さは、あとから端をドラッグして変えられます。', ok: '止める' }); if (!r || p() !== was) return;
    const m = edit(() => M.freeze(p(), f, app.selection, r.value)); app.select(m.map((c) => c.id)); say(`${r.value} 秒止めました`);
  }

  // ---- 音
  async function loud() {
    const sel = selected().filter(heard), l = sel.length ? sel : p().clips.filter((c) => heard(c) && !M.isLocked(p(), c)); if (!l.length) return say('音のあるクリップがありません');
    player.pause(); const was = p(), got = []; let quiet = 0;
    for (const [i, c] of l.entries()) { say(`音の大きさを調べています（${i + 1} / ${l.length}）`, false, true); const [a, b] = M.usedRange(p(), c), r = await cmc.call('media:loud', media(c).path, a, b); if (r) got.push([c.id, Math.round(Math.max(-40, Math.min(30, -16 - r.lufs, -1 - r.peak)) * 10) / 10]); else quiet++; }
    if (p() !== was) return say('途中で編集が変わったので、やめました', true);
    edit(() => { for (const [id, v] of got) { const c = p().clips.find((k) => k.id === id); if (v) c.lv = v; else delete c.lv; } });
    say(`${got.length} 個の音の大きさをそろえました${quiet ? `（${quiet} 個はほとんど無音なのでそのまま）` : ''}`);
  }
  const duck = () => { const l = list(heard, '下げたい曲（音のあるクリップ）を選んでから押してください'); if (!l.length) return; const on = !(l[0].duck > 0); edit(() => { for (const c of l) c.duck = on ? keptDuck() : 0; }); say(on ? '声が鳴っている間だけ、この曲を下げます。下げる量と、どの声に合わせるかは「声のときに下げる」で変えられます' : '声に合わせて下げるのをやめました'); };

  // ---- クリッピング
  const clipDown = () => {
    const l = list((c) => !['audio', 'camera', 'adjust', 'missing'].includes(M.kindOf(p(), c)), '切り抜かれるほう（上のクリップ）を選んでください'); if (!l.length) return; const on = !l[0].matte;
    edit(() => { for (const c of l) c.matte = on; });
    if (!on) return say('クリッピングをやめました');
    const c = l[0], has = p().clips.some((k) => k.layer < c.layer && k.parent === c.parent && !k.matte && !['audio', 'camera', 'adjust'].includes(M.kindOf(p(), k)) && k.start < M.endOf(c) && M.endOf(k) > c.start);
    say(has ? '下のオブジェクトの形で切り抜きました。上に重ねたものも続けて同じ形で切り抜けます。反転などは「効果」の「クリッピング」で' : '下のレイヤーに、形の元になるものを置いてください', !has);
  };

  // ---- 文字の中に絵や動画を入れる。文字の上に置いて、文字の塗りの形で切り抜く
  function fillWith(c, m) {
    edit(() => {
      const P = p(), up = c.layer + 1; if (up >= P.layers || !M.isFree(P, up, c.start, c.dur) || P.locked?.includes(up)) M.insertLayer(P, up);
      const k = M.addClip(P, m, c.start, up), t = Math.min(c.dur - 1, Math.max(0, player.frame - c.start)), z = sizeOf(P, c, t), s = A.valueAt(c, 'scale', t) / 100, n = sizeOf(P, k, 0); k.dur = m.kind === 'image' ? c.dur : Math.min(k.dur, c.dur);
      Object.assign(k, { x: A.valueAt(c, 'x', t), y: A.valueAt(c, 'y', t), matte: true, matteInk: true, volume: 0, scale: Math.max(1, Math.round(100 * s * Math.max(z.w / n.w, z.h / n.h))), ...(c.parent && { parent: c.parent }), ...(c.cam !== undefined && { cam: c.cam }) }); attach(P, k, c, P.fps ? c.start + t : 0, M.nameOf(P, c)); app.selection = [k.id];
    });
    say(`文字の中に「${m.name || base(m.path)}」を入れました。位置と大きさは、上に置いたクリップで変えられます`);
  }
  function textFill() {
    const c = selected().find((k) => k.type === 'text' || k.type === 'voice'); if (!c) return say('文字のクリップを選んでから押してください');
    const was = p(), had = p().media.filter((m) => ['image', 'video'].includes(m.kind) && !m.missing).slice(0, 12), pick = async () => { const f = await cmc.call('media:pick'); if (!f.length) return; const m = (await o.importFiles(f)).find((q) => ['image', 'video'].includes(q.kind)); if (p() !== was || !p().clips.includes(c)) return; if (m) fillWith(c, m); else say('画像か動画を選んでください', true); };
    if (!had.length) return pick(); const r = $('propBody').getBoundingClientRect(); setTimeout(() => o.openMenu(r.left + 20, r.top + 80, [...had.map((m) => [() => fillWith(c, m), m.name || base(m.path), '']), null, [pick, 'ファイルを選ぶ...', '']]));
  }

  // ---- 線のぷるぷる
  const boil = () => {
    const l = list((c) => BOIL_KINDS.includes(M.kindOf(p(), c)), '揺らす絵（画像・コマ描き・文字など）を選んでから押してください'); if (!l.length) return; const on = !l[0].boil;
    edit(() => { for (const c of l) c.boil = on; }); say(on ? '線が手描きのように揺れます。強さ・細かさ・切り替え間隔は「効果」の「線のぷるぷる」で変えられます' : '線のぷるぷるをやめました');
  };

  const addAdjust = () => { const top = Math.max(-1, ...p().clips.map((c) => c.layer)) + 1, c = edit(() => M.addAdjust(p(), player.frame, top)); app.select([c.id]); say('調整レイヤーを置きました。右の「効果」で変えた色やぼかしが、これより下の全部にかかります'); };

  // ---- 今のコマを画像に
  async function shot(clear) {
    player.pause(); if (!p().clips.length) return say('タイムラインに何もありません', true);
    if (!await o.settle(player.frame)) return say('コマの用意ができませんでした。もう一度試してください', true);
    const b = await player.still(clear).convertToBlob({ type: 'image/png' }), f = await cmc.call('image:save', `${o.name()}_${M.timecode(player.frame, p().fps).replace(/[:.]/g, '-')}`, new Uint8Array(await b.arrayBuffer())); if (f) say(`${base(f)} を保存しました`);
  }

  // ---- スポイト。id の色に使う
  function drop(id) {
    const l = selected(); if (!l.length) return; player.pause(); const ids = l.map((c) => c.id), each = (fn) => { for (const c of p().clips) if (ids.includes(c.id)) fn(c); };
    app.begin(); if (id === 'chroma') { each((c) => { c.chroma = null; }); app.live(); } // 消したあとの絵からは拾えないので、いったん戻す
    say('プレビューの上で、使いたい色のところをクリックしてください（Esc でやめる）');
    handles.startDrop((hex) => { if (!hex) { app.rollback(); return say('色を拾うのをやめました'); } each((c) => { c[id] = hex; }); app.commit(); say(`${hex} を使いました`); });
  }

  // ---- 追いかける
  const track = () => {
    const l = list((c) => handles.usable(c) && !M.isLocked(p(), c), '追いかけさせるもの（文字・スタンプなど）を選び、映っているところへ再生位置を合わせてください'); if (!l.length) return;
    if (l.length > 1) return say('追いかけさせるものは 1 つだけ選んでください（まとめて動かすときは、先にグループにします）');
    setTimeout(() => o.openMenu(...o.under('#propBody'), [[() => aim(l[0].id, false), '位置だけ合わせる', ''], [() => aim(l[0].id, true), '位置と大きさを合わせる', '']]));
  };
  function aim(id, size) {
    player.pause(); app.view = seen(id); player.stale = true; say('追いかけたいもの（顔・手など）を、プレビューの上で囲んでください（Esc でやめる）');
    handles.startAim(async (box) => { try { if (box) await follow(id, box, size); else say('追いかけるのをやめました'); } catch (e) { say(e.message, true); } finally { app.view = null; app.tracking = false; player.runs = null; player.stale = true; app.refresh(); } });
  }
  // 調べる間に映すもの。動画と画像だけにして、文字や効果に惑わされないようにする
  const seen = (id) => { const k = p(), me = k.clips.find((c) => c.id === id); return { ...k, clips: k.clips.filter((c) => c.id !== id && !(me.gid && c.parent === me.gid) && ['video', 'image', 'camera', 'group'].includes(M.kindOf(k, c)) && (c.type === 'camera' || c.layer < me.layer || c.parent)) }; };
  async function follow(id, [x0, y0, x1, y1], size) {
    const was = p(), c = was.clips.find((k) => k.id === id), from = player.frame, end = M.endOf(c), cv = $('screen'), k = Math.min(1, 480 / Math.max(cv.width, cv.height)), s = new OffscreenCanvas(Math.max(2, Math.round(cv.width * k)), Math.max(2, Math.round(cv.height * k))), g = s.getContext('2d', { willReadFrequently: true }), unit = was.width / s.width;
    const grab = async (f) => { if (!await o.settle(f)) throw new Error('コマの用意ができませんでした'); g.drawImage(cv, 0, 0, s.width, s.height); return gray(g.getImageData(0, 0, s.width, s.height)); };
    app.tracking = true; const t0 = performance.now(), T = new Tracker(await grab(from), (x0 + x1) / 2 / unit, (y0 + y1) / 2 / unit, Math.max(6, (x1 - x0) / unit), Math.max(6, (y1 - y0) / unit));
    if (T.plain) return say('そこは模様が少なくて追いかけられません。目や角など、はっきりしたところを囲んでください', true);
    const at = () => handles.into(handles.outer(c), [T.x * unit, T.y * unit]), a = at(), v = (n) => A.valueAt(c, n, from - c.start), start = [v('x'), v('y'), v('scale')], got = [[from - c.start, ...start]]; let miss = 0;
    for (let f = from + 1; f < end; f++) {
      if (!app.tracking) break;
      if (T.next(await grab(f))) { const q = at(); got.push([f - c.start, start[0] + q[0] - a[0], start[1] + q[1] - a[1], start[2] * (size ? T.k : 1)]); miss = 0; } else if (++miss > was.fps * 0.4) break;
      if (p() !== was) return; say(`追いかけています ${Math.floor(((f - from) / (end - from)) * 100)}%（Esc でここまでにする）`, false, true);
    }
    if (got.length < 2) return say('うまく追いかけられませんでした。もう少し大きめに囲んでみてください', true);
    const keys = thin(smooth(got), [unit * 0.6, unit * 0.6, 0.6]), last = got.at(-1)[0];
    app.view = null; edit(() => { for (const [i, n] of ['x', 'y', ...(size ? ['scale'] : [])].entries()) { const old = (c.keys?.[n] || []).filter((q) => q.t < got[0][0]); c.keys = { ...c.keys, [n]: [...old, ...keys.map((q) => ({ t: q[0], v: Math.round(q[i + 1] * 10) / 10, e: A.EASES.linear[1] }))] }; if (c.rep?.[n]) { c.rep = { ...c.rep }; delete c.rep[n]; } } });
    player.seek(from); const all = last + c.start >= end - 2; say(all ? `最後まで追いかけました（${((performance.now() - t0) / 1000).toFixed(0)} 秒）。位置を直すときは、キーフレームを動かしてください` : `${M.timecode(last + c.start, was.fps)} で見失いました。そこへ再生位置を合わせて、続きからもう一度囲めます`, !all);
  }

  const acts = {
    ...range, ...mark, replace, reverse, noise, freeze, loud, duck, clipDown, textFill, boil, addAdjust, track, shot: () => shot(false), shotClear: () => shot(true), mic: () => micDialog({ app, say, player, timeline, importFiles: o.importFiles, edit, freeTop: o.freeTop }),
    lockLayer: () => { const l = [...new Set(selected().map((c) => c.layer))]; if (l.length) for (const k of l) layer.lock(k); else if (p().locked?.length) { edit(() => { p().locked = []; }); say('全部のロックを外しました'); } else say('ロックするレイヤーのクリップを選んでください'); },
    nameLayer: () => { const c = selected()[0]; if (c) return layer.rename(c.layer); say('名前を付けるレイヤーのクリップを選んでください'); },
  };
  return { acts, layer, editMark, marks, drop, swap, restore, busy: () => !!making };
}
