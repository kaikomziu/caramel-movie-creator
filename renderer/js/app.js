// 画面全体の組み立てと操作
import * as M from './model.js';
import { Player } from './player.js';
import { Timeline } from './timeline.js';
import * as A from './anim.js';
import { CIN } from './clipanim.js';
import { Props, propNames } from './props.js';
import { Panels } from './panels.js';
import { Palette, COMMANDS } from './palette.js';
import { Handles } from './handles.js';
import { settingsDialog, exportDialog, helpDialog, aboutDialog, scriptDialog, restoreDialog, silenceDialog, captionDialog, transDialog } from './dialogs.js';
import { Voice } from './voice.js';
import { soundTargets, findSilence, cutTime } from './silence.js';
import { PARTS, takeLook, applyLook, canTake, fits } from './looks.js';
import { initFonts, fontsDialog, installFiles } from './fonts.js';
import { loadUsed } from './fontface.js';
import { boxOf, cornersOf, isText, partsOf } from './compositor.js';
import { rigMat, at6 } from './rig.js';
import { PARTICLES } from './particles.js';
import { spectra, needsSound, heard } from './sound.js';
import { initLinks, isLink } from './links.js';
import { DECOS } from './deco.js';
import { cutAtBeats, beatOf } from './beat.js';
import { beatDialog } from './beatui.js';
import { CelEdit } from './celedit.js';
import { newSway } from './sway.js';
import { SWAY_KINDS } from './swaybox.js';
import { layerUnder } from './puppet.js';
import { loadPsd, psdOf, forget } from './puppet.js';
import { guess } from './psd.js';
import { initExtras } from './extras.js';
import { parseCube, pack, tidyLuts } from './grade.js';
import { initSubs } from './subs.js';
import { readOf } from './ruby.js';
import { initArrange } from './arrange.js';
import { initGuides } from './guides.js';
import { spoken, listen, ducks } from './duck.js';
import * as keep from './keep.js';
import * as T9 from './trans.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const base = (f) => f.split(/[\\/]/).pop();

const app = {
  project: M.newProject(), selection: [], peaks: new Map(), file: null, clipboard: [],
  undo: [], redo: [], saved: '', pending: null,
  snap: localStorage.getItem('snap') !== 'off', // 吸い付き
  selKeys: [], // タイムラインで選んだキーフレーム [{ id: クリップ, t }]
  get frame() { return player.frame; },
  get playing() { return player.playing; },
  session: M.newId(), // 自動保存の名前
  epoch: 0, // プロジェクトを開き直した回数
  select(ids) { handles.endInk(false); const free = ids.filter((id) => !M.isLocked(app.project, app.project.clips.find((c) => c.id === id) || {})); if (free.length < ids.length && !free.length) say('ロック中のレイヤーです。レイヤー名の右クリックで外せます'); app.selection = free; app.selKeys = []; refresh(true); },
  // a から b までだけ再生して、元の位置に戻る
  peek(a, b) { const back = app.peeking?.back ?? player.frame; player.pause(); player.seek(a); app.peeking = { to: b, back }; player.play(); },
  run: (id) => act(id), refresh: () => refresh(), freeTop: () => freeTop(), follow: () => timeline.follow(), loadPeaks: (m) => loadPeaks(m), remake: (ids) => { if (ids.length) voice.remake(ids); },
  findFonts: (w) => fontsDialog(say, w),
  keptVoice: keep.keptVoice,
  voicesReady: () => props.reload(), get voice() { return voice; },
  pause() { player.pause(); }, edit: (fn) => edit(fn), say: (t, e) => say(t, e),
  seek(f) { app.peeking = null; player.seek(f); },
  // 変更の前に begin、終わったら commit（1 回の操作 = 元に戻す 1 回分）
  begin() { app.pending ??= JSON.stringify(app.project); },
  commit() {
    if (app.pending && app.pending !== JSON.stringify(app.project)) { app.undo.push(app.pending); if (app.undo.length > 200) app.undo.shift(); app.redo = []; for (let n = app.undo.reduce((s, t) => s + t.length, 0); n > 1.5e8 && app.undo.length > 1;) n -= app.undo.shift().length; } // コマ描きの線が多いと大きくなるので、合計でも止める
    if (app.pending) keep.changed(app.project);
    app.pending = null;
    refresh();
  },
  rollback() { if (app.pending) app.project = JSON.parse(app.pending); app.pending = null; refresh(); },
  touch() { player.stale = true; timeline.draw(); props.draw(); handles.draw(); },
  live() { app.touch(); }, // 操作の途中の表示
  toggleLayer(l) { edit(() => { const h = app.project.hidden; app.project.hidden = h.includes(l) ? h.filter((k) => k !== l) : [...h, l]; }); },
  dropMedia, menu: showMenu,
  // コマ描き用
  outerOf: (c) => handles.outer(c), ptOf: (e) => handles.at(e), redrawOnly() { player.stale = true; }, redrawOver() { handles.draw(); }, busyInk(on) { handles.drag = on ? { ink: true } : null; },
};
const edit = (fn) => { app.begin(); try { return fn(); } finally { app.commit(); } };

let msgTimer;
function say(text, err, stay) { // stay: 処理が続いている間は消さない
  $('stMsg').textContent = text; $('stMsg').className = err ? 'err' : '';
  clearTimeout(msgTimer); if (!stay) msgTimer = setTimeout(() => { $('stMsg').textContent = ''; }, err ? 9000 : 4000);
}

// プレビューの細かさ。pick が 0 なら自動（再生が追いつかないときだけ粗くする）
const quality = { pick: Number(localStorage.getItem('pq') || 0), auto: 1 };
const player = new Player($('screen'), () => app.view || app.project, { // view: 追いかける間だけ映す、別の並び
  looping: () => app.loop && !app.peeking,
  onFrame(f) {
    $('tc').textContent = M.timecode(f, app.project.fps);
    $('seek').value = f;
    status();
    if (player.playing) timeline.follow();
    timeline.draw(true); subs.mark();
    props.update(player.playing);
    handles.draw(); cel.draw();
    if (app.peeking && player.playing && f >= app.peeking.to) player.pause();
  },
  onSlow() { if (quality.pick === 0 && quality.auto > 0.25) { quality.auto /= 2; layout(); } },
  onState(on) { if (on) paintMeter(); else { const k = app.peeking; app.peeking = null; if (k && player.frame >= k.to) setTimeout(() => { if (!player.playing) player.seek(k.back); }); props.update(); if (quality.auto < 1) { quality.auto = 1; layout(); } } handles.draw(); $('playIcon').setAttribute('d', on ? 'M3 1h4v14H3zM9 1h4v14H9z' : 'M3 1l11 7-11 7z'); },
  onError: (m) => makeProxy(m),
});
app.panels = new Panels();
const timeline = new Timeline(app);
const handles = app.handles = new Handles(app);
const props = new Props(app);
const cel = handles.cel = new CelEdit(app);
const voice = new Voice(app);

// ---- 素材 ----
const proxied = new Set();
// アプリ内で再生できない形式は、変換してから再生する
async function makeProxy(m) {
  if (m.psd) { say(`${m.name} を開けません`, true); return; }
  if (proxied.has(m.id)) { say(`${m.name} はプレビューできません（書き出しはできます）`, true); return; }
  proxied.add(m.id);
  const set = (v) => { const k = app.project.media.find((x) => x.id === m.id); if (k) { if (v) k.preparing = true; else delete k.preparing; } refresh(); };
  set(true);
  say(`${m.name} をプレビュー用に変換しています`);
  try { const src = await cmc.call('media:proxy', m.id); const k = app.project.media.find((x) => x.id === m.id); if (k) k.src = src; player.bad.delete(m.id); say(`${m.name} の準備ができました`); } catch (e) { say(`${m.name} をプレビューできません: ${e.message}`, true); }
  set(false);
  player.stale = true;
}

// 時間を動かしたときに使う軽い動画を、裏で用意する
const lighting = new Set();
function loadLight(m) {
  if (m.kind !== 'video' || m.missing || lighting.has(m.id)) return;
  lighting.add(m.id);
  cmc.call('media:rough', m.id, app.epoch).then((u) => { if (u && lighting.has(m.id) && !player.lights.has(m.id)) player.roughs.set(m.id, u); }, () => {}); // 先に、キーフレームだけの下書き
  cmc.call('media:light', m.id, app.epoch).then((u) => { if (u) { if (player.roughs.delete(m.id)) player.dropLite(m.id); player.lights.set(m.id, u); } else lighting.delete(m.id); }, () => {}); // 作れなくても、元の動画で動く
}
function loadPeaks(m) {
  if (!m.hasAudio || app.peaks.has(m.id)) return;
  app.peaks.set(m.id, []);
  cmc.call('media:peaks', m.path).then((p) => { app.peaks.set(m.id, p); timeline.draw(); }, () => {});
}

// 音に合わせて動くものがあるときだけ、音の高さ別の強さを調べる
const hearing = new Set();
function loadSpectra() {
  if (!needsSound(app.project)) return;
  for (const m of heard(app.project)) {
    if (spectra.has(m.id) || hearing.has(m.id)) continue;
    hearing.add(m.id); say('音を調べています');
    cmc.call('media:spectrum', m.path).then((d) => { spectra.set(m.id, d); player.stale = true; if (heard(app.project).every((k) => spectra.has(k.id))) say('音を調べ終わりました'); }, (e) => say(`音を調べられません: ${e.message}`, true)).finally(() => hearing.delete(m.id));
  }
}

// 声に合わせて曲を下げるものがあれば、声の波形を調べておく
let listening = null;
function loadDuck() { if (ducks(app.project)) listening ||= listen(app.project, (m) => cmc.call('media:peaks', m.path)).then(() => { player.stale = true; }, (e) => say(`声を調べられません: ${e.message}`, true)).finally(() => { listening = null; }); }

async function importFiles(paths) {
  const got = [];
  for (const f of paths) {
    try {
      say(`${base(f)} を読み込んでいます`);
      const m = await cmc.call('media:probe', f);
      const old = app.project.media.findIndex((k) => k.id === m.id);
      if (old < 0) app.project.media.push(m);
      loadPeaks(m); loadLight(m);
      got.push(app.project.media.find((k) => k.id === m.id));
    } catch (e) { say(`${base(f)}: ${e.message}`, true); }
  }
  if (got.length) say(`${got.length} 個の素材を読み込みました`);
  refresh();
  return got;
}

// 外部ソフトで素材が書き換わったとき。覚えているものを捨てて読み直す
async function renewMedia(id) {
  const m = app.project.media.find((k) => k.id === id); if (!m) return;
  try {
    const n = await cmc.call('media:probe', m.path); for (const k of ['width', 'height', 'duration', 'fps', 'preparing', 'missing']) delete m[k];
    Object.assign(m, n); player.renew(id); forget(id); app.peaks.delete(id); spectra.delete(id); spoken.delete(id); lighting.delete(id); proxied.delete(id);
    if (m.psd) await loadPsd(m);
    for (const c of app.project.clips) if (c.mediaId === id) c.dur = Math.min(c.dur, M.maxDur(app.project, c)); // 短くなったとき
    loadPeaks(m); loadLight(m); refresh(); say(`${m.name} の変更を反映しました`);
  } catch (e) { say(`${m.name} を読み直せません: ${e.message}`, true); }
}

async function placeFiles(paths, frame, layer) {
  if (paths.length === 1 && paths[0].toLowerCase().endsWith('.cmcproj')) return openProject(paths[0]);
  const link = paths.filter(isLink); if (link.length) { await links.importFrom(null, link[0]); return; } // 受け渡しのファイルは 1 つずつ
  const list = await importFiles(paths);
  if (!list.length) return;
  for (const m of list) if (m.psd) await loadPsd(m).catch(() => {});
  edit(() => {
    const p = app.project, first = !p.clips.length, v = list.find((m) => m.kind === 'video');
    if (first && v) { // 最初の動画に画面サイズとフレームレートを合わせる
      p.width = Math.min(7680, v.width & ~1); p.height = Math.min(7680, v.height & ~1); p.fps = M.nearestFps(v.fps || 60);
    }
    app.selection = list.map((m) => { const c = M.addClip(p, m, frame, layer); if (psdOf(m)) Object.assign(c, guess(psdOf(m))); frame = M.endOf(c); return c.id; });
    if (first) setTimeout(() => timeline.fit());
  });
  layout();
}

function dropMedia(dt, frame, layer) {
  const own = dt.getData('text/x-cmc');
  const paths = own ? JSON.parse(own) : [...dt.files].map((f) => cmc.pathOf(f)).filter(Boolean);
  const font = paths.filter((f) => /\.(ttf|otf|ttc|zip)$/i.test(f)), rest = paths.filter((f) => !font.includes(f));
  if (font.length) installFiles(font).then((n) => say(`${n.join('、')} を追加しました`), (e) => say(e.message, true));
  if (rest.length) placeFiles(rest, frame, layer);
}
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => { e.preventDefault(); dropMedia(e.dataTransfer, $('stage').contains(e.target) ? M.totalFrames(app.project) : player.frame, 0); });
const draggable = (row, path) => { row.draggable = true; row.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-cmc', JSON.stringify([path])); e.dataTransfer.effectAllowed = 'copy'; }); };

// ---- 左上のファイル一覧 ----
const nav = { list: [], at: -1, parent: null };
const sizeText = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(2)} GB`);
async function goDir(dir, push = true) {
  let r;
  try { r = await cmc.call('dir:list', dir); } catch (e) { say(`フォルダを開けません: ${e.message}`, true); $('dirPath').value = nav.list[nav.at] || ''; return; }
  if (push && nav.list[nav.at] !== r.dir) { nav.list = [...nav.list.slice(0, nav.at + 1), r.dir]; nav.at = nav.list.length - 1; }
  nav.parent = r.parent;
  $('dirPath').value = r.dir;
  $('dirBack').disabled = nav.at <= 0; $('dirFwd').disabled = nav.at >= nav.list.length - 1; $('dirUp').disabled = r.parent === r.dir;
  const box = $('files');
  box.replaceChildren(...r.items.map((f) => {
    const row = el('div', 'row file');
    row.title = f.name;
    row.append(el('span', `name k-${f.kind}`, f.name), el('span', '', f.kind === 'dir' ? '' : sizeText(f.size)), el('span', '', new Date(f.mtime).toLocaleDateString('ja-JP')));
    row.onclick = () => { box.querySelector('.sel')?.classList.remove('sel'); row.classList.add('sel'); };
    row.ondblclick = () => (f.kind === 'dir' ? goDir(f.path) : placeFiles([f.path], player.frame, 0));
    if (f.kind !== 'dir') draggable(row, f.path);
    return row;
  }));
  if (!r.items.length) box.append(el('div', 'empty', '読み込めるファイルがありません'));
  box.scrollTop = 0;
}
$('dirBack').onclick = () => goDir(nav.list[--nav.at], false);
$('dirFwd').onclick = () => goDir(nav.list[++nav.at], false);
$('dirUp').onclick = () => goDir(nav.parent);
$('dirPick').onclick = async () => { const d = await cmc.call('dir:pick'); if (d) goDir(d); };
$('dirPath').onkeydown = (e) => { if (e.key === 'Enter') { goDir(e.target.value.replace(/^"|"$/g, '')); e.target.blur(); } };

// ---- 一覧 ----
const selected = () => app.project.clips.filter((c) => app.selection.includes(c.id));

function drawLists() {
  const p = app.project;
  const shown = p.media.filter((m) => !m.voice && !m.made), sig = JSON.stringify([p.fps, shown]);
  if (sig !== lists.media) { lists.media = sig; $('mediaList').replaceChildren(...shown.map((m) => {
    const row = el('div', 'row');
    row.title = `${m.path}\nダブルクリックで再生位置に追加`;
    row.append(el('div', `name k-${m.missing ? 'missing' : m.kind}`, m.name),
      el('div', 'sub', m.missing ? 'ファイルが見つかりません' : [m.preparing && '変換中', m.duration && M.timecode(m.duration * p.fps, p.fps), m.width && `${m.width}×${m.height}`, m.kind === 'video' && m.fps && `${+m.fps.toFixed(2)}fps`].filter(Boolean).join('  ')));
    row.ondblclick = () => { if (!m.missing) placeFiles([m.path], player.frame, 0); };
    row.oncontextmenu = (e) => { e.preventDefault(); openMenu(e.clientX, e.clientY, [...(m.missing ? [] : [[() => placeFiles([m.path], player.frame, 0), '再生位置に追加', ''], ...(selected().some((c) => !c.type) ? [[() => extras.swap(app.selection, m), '選んだクリップの中身をこれにする', '']] : []), null]), ...links.menuFor(m), null, [() => cmc.call('reveal', m.path), 'フォルダーで表示', '']]); };
    draggable(row, m.path);
    return row;
  }));
  if (!shown.length) $('mediaList').append(el('div', 'empty', 'まだ素材がありません。')); }
  // 変わった行だけを作り直す
  const old = lists.rows, chosen = new Set(app.selection), rows = [];
  lists.rows = new Map();
  for (const c of [...p.clips].sort((a, b) => a.start - b.start || a.layer - b.layer)) {
    const kind = M.kindOf(p, c), name = M.nameOf(p, c), sub = `${M.layerName(p, c.layer)}  ${M.timecode(c.start, p.fps)} 〜 ${M.timecode(M.endOf(c), p.fps)}`, key = `${kind}|${name}|${sub}|${c.start}`;
    let row = old.get(c.id);
    if (row?.key !== key) { row = objRow(c.id, c.start, kind, name, sub); row.key = key; }
    row.classList.toggle('sel', chosen.has(c.id));
    lists.rows.set(c.id, row); rows.push(row);
  }
  const box = $('objList');
  if (rows.length !== box.children.length || rows.some((r, i) => box.children[i] !== r)) box.replaceChildren(...rows);
  if (!rows.length) box.append(el('div', 'empty', 'タイムラインは空です。'));
}
const lists = { media: null, rows: new Map() };
function objRow(id, start, kind, name, sub) {
    const row = el('div', 'row');
    row.append(el('div', `name k-${kind}`, name), el('div', 'sub', sub));
    row.onclick = (e) => { if (e.ctrlKey) app.select(app.selection.includes(id) ? app.selection.filter((i) => i !== id) : [...app.selection, id]); else { app.select([id]); player.seek(start); } };
    return row;
}

function status() {
  const p = app.project, t = M.totalFrames(p);
  $('stPos').textContent = `${M.timecode(player.frame, p.fps)} / ${M.timecode(t, p.fps)}  |  ${player.frame} / ${t}`;
  $('tcAll').textContent = `/ ${M.timecode(t, p.fps)}`; $('stInfo').textContent = `${p.width}x${p.height}  |  ${p.fps}fps  |  48khz`;
}
const content = () => JSON.stringify({ ...app.project, media: app.project.media.map((m) => ({ ...m, preparing: undefined, missing: undefined, src: undefined })) });
let dirtyTimer, autoTimer = 0, autoLine = Promise.resolve();
// 保存していない編集を控える。保存したら消える
function autosave() {
  clearTimeout(autoTimer); autoTimer = 0;
  const text = content(), id = app.session, file = app.file;
  if (text === app.saved || app.project.clips.length + app.project.media.length === 0) return autoLine;
  autoLine = autoLine.then(() => cmc.call('auto:save', id, file, JSON.parse(text))).catch((e) => say(`自動保存できませんでした: ${e.message}`, true));
  return autoLine;
}
function checkDirty() {
  const dirty = content() !== app.saved; $('saveBtn').classList.toggle('dirty', dirty);
  cmc.call('dirty', dirty);
  if (dirty) autoTimer ||= setTimeout(autosave, 3000);
  else { clearTimeout(autoTimer); autoTimer = 0; const id = app.session; autoLine = autoLine.then(() => cmc.call('auto:drop', id)).catch(() => {}); }
  cmc.call('title', `${dirty ? '*' : ''}${app.file ? base(app.file) : '無題'} - CaramelMovieCreator`);
}
// light: 選択だけが変わったとき
function refresh(light) {
  const p = app.project;
  app.selection = app.selection.filter((id) => p.clips.some((c) => c.id === id));
  $('seek').max = Math.max(0, M.totalFrames(p) - 1);
  $('dropHint').hidden = p.clips.length > 0;
  $('tc').textContent = M.timecode(player.frame, p.fps);
  if (light !== true) {
    // 保存の印は、続けて変えている間は待ってから正しく調べる（その間に閉じても確認が出るように、先に「変更あり」にしておく）
    cmc.call('dirty', true);
    clearTimeout(dirtyTimer); dirtyTimer = setTimeout(checkDirty, 120);
    loadSpectra(); loadDuck();
    loadUsed(p).then((fresh) => { if (fresh) { player.stale = true; handles.draw(); } });
  }
  $('undoBtn').disabled = !app.undo.length; $('redoBtn').disabled = !app.redo.length;
  drawLists(); props.draw(); cel.draw(); handles.draw(); status(); timeline.draw(); subs.draw();
  player.stale = true;
}

// プレビューの大きさ。画面に合わせて縮め、必要以上に細かく描かない
function layout() {
  const p = app.project, s = $('stage'), cv = $('screen');
  const k = Math.min((s.clientWidth - 8) / p.width, (s.clientHeight - 8) / p.height);
  cv.style.width = `${p.width * k}px`; cv.style.height = `${p.height * k}px`;
  const q = Math.min(1, k * devicePixelRatio) * (quality.pick || quality.auto);
  const w = Math.max(2, Math.round(p.width * q)), h = Math.max(2, Math.round(p.height * q));
  if (cv.width !== w || cv.height !== h) { // 大きさを変えると消えるので、次に描けるまで前の絵を残す
    const keep = new OffscreenCanvas(cv.width, cv.height); keep.getContext('2d').drawImage(cv, 0, 0);
    cv.width = w; cv.height = h; player.g.drawImage(keep, 0, 0, w, h);
  }
  player.stale = true;
  handles.draw();
}
new ResizeObserver(layout).observe($('stage'));

// 音量メーター
const meter = $('meter'), mg = meter.getContext('2d'), hold = [0, 0];
let meterOn = 0;
function paintMeter() {
  meterOn = 0;
  const h = meter.clientHeight;
  if (meter.height !== h) meter.height = h;
  const lv = player.levels();
  for (let i = 0; i < 2; i++) {
    hold[i] = Math.max(lv[i], hold[i] * 0.9);
    const y = (db) => h * Math.min(1, Math.max(0, -db / 60)), db = hold[i] > 0.001 ? 20 * Math.log10(hold[i]) : -60;
    const x = i * 8;
    for (const [a, b, dark, lit] of [[0, -3, '#4a1210', '#ff4a35'], [-3, -18, '#4a3a0c', '#f0b93a'], [-18, -60, '#123a14', '#4fc04f']]) {
      mg.fillStyle = dark; mg.fillRect(x, y(a), 7, y(b) - y(a));
      if (db > b) { mg.fillStyle = lit; const top = Math.max(y(a), y(db)); mg.fillRect(x, top, 7, y(b) - top); }
    }
    mg.fillStyle = '#0e0d0c'; mg.fillRect(x + 7, 0, 1, h);
  }
  if (player.playing || hold[0] > 0.001 || hold[1] > 0.001) meterOn ||= requestAnimationFrame(paintMeter); // 音が消えたら止まる
}
new ResizeObserver(() => { meterOn ||= requestAnimationFrame(paintMeter); }).observe(meter);

// ---- プロジェクト ----
async function okToDiscard() {
  if (content() === app.saved) return true;
  if (!await cmc.call('confirm', '保存していない変更があります。破棄しますか？（破棄しても、自動保存から戻せます）', '破棄する')) return false;
  await autosave();
  return true;
}
function replaceProject(p, file, session) {
  clearTimeout(autoTimer); autoTimer = 0; app.session = session || M.newId();
  player.pause(); player.reset(); proxied.clear(); handles.pen = null; handles.endHair(false); handles.endPick(null); handles.aimAnchor(false); cel.stop(); app.epoch++; lighting.clear(); app.rec?.stop(false); app.tracking = false;
  Object.assign(app, { project: p, file, selection: [], selKeys: [], undo: [], redo: [], pending: null });
  keep.opened(p);
  app.saved = session ? '' : content(); // 自動保存から戻したものは、まだ保存していない
  player.seek(0); layout(); refresh(); timeline.fit();
  for (const m of app.project.media) loadLight(m);
}
async function openProject(file) {
  if (!await okToDiscard()) return;
  const r = await cmc.call('project:open', file);
  if (r) await loadProject(r.data, r.path);
}
async function restore(id) {
  const r = await cmc.call('auto:load', id);
  await loadProject(r.project, r.file, id);
}
async function loadProject(data, file, session) {
  const p = M.normalize(data);
  p.media = p.media.filter((m) => !(m.voice || m.made) || p.clips.some((c) => c.mediaId === m.id)); // 作り直す前の声は捨てる
  let lost = 0;
  for (const m of p.media) {
    try {
      const n = await cmc.call('media:probe', m.path);
      for (const c of p.clips) { if (c.mediaId === m.id) c.mediaId = n.id; if (c.org === m.id) c.org = n.id; if (c.pics) c.pics = c.pics.map((k) => (k === m.id ? n.id : k)); }
      Object.assign(m, n, m.made && { name: m.name });
      loadPeaks(m);
    } catch {
      if (m.made) { try { say(`${m.name} を作り直しています`, false, true); const n = await extras.restore(m); for (const c of p.clips) if (c.mediaId === m.id) c.mediaId = n.id; Object.assign(m, n); loadPeaks(m); } catch { m.missing = true; lost++; } continue; } // 逆再生などは元の素材から作り直せる
      // 読み上げの声は、文字から作り直せる
      const cs = m.voice ? p.clips.filter((c) => c.mediaId === m.id && c.voice) : [];
      try { if (!cs.length) throw 0; const n = await voice.make(cs[0].yomi || readOf(cs[0].text), cs[0].voice); for (const c of cs) c.mediaId = n.id; Object.assign(m, n); loadPeaks(m); } catch { m.missing = true; lost++; }
    }
  }
  replaceProject(p, file, session);
  say(lost ? `${lost} 個の素材が見つかりません` : session ? '続きから編集できます。保存は Ctrl+S' : `${base(file)} を開きました`, lost > 0);
}
async function save(as) {
  const text = content();
  const f = await cmc.call('project:save', as ? null : app.file, JSON.parse(text));
  if (!f) return;
  app.file = f; app.saved = text;
  refresh(); say(`${base(f)} を保存しました`);
}
function step(from, to) {
  if (!from.length || app.pending) return;
  to.push(JSON.stringify(app.project));
  const media = app.project.media;
  app.project = JSON.parse(from.pop()); app.selKeys = [];
  // 読み込んだ素材は、元に戻しても一覧に残す
  app.project.media = media; keep.changed(app.project);
  layout(); refresh();
}

// ---- 操作 ----
// テキストと図形は、再生位置にあるものより手前に置く
const freeTop = () => app.project.clips.filter((c) => c.start <= player.frame && M.endOf(c) > player.frame).reduce((m, c) => Math.max(m, c.layer + 1), 0);
const addShape = (s) => { if (M.isLine({ shape: s })) return drawLine(s); const c = edit(() => keep.dress(app.project, M.addShape(app.project, s, player.frame, freeTop()))); app.select([c.id]); };
const shapeMenu = () => openMenu(...under('#addBtn'), Object.entries(M.SHAPES).map(([k, t]) => [() => addShape(k), t, '']));
// 線と手描きは、置いてすぐプレビューに引いてもらう
function drawLine(shape, old) {
  player.pause(); app.begin(); const c = old || keep.dress(app.project, M.addShape(app.project, shape, player.frame, freeTop()));
  app.selection = [c.id]; handles.startInk(c.id); app.live(); say(c.shape === 'pen' ? 'プレビューの上をドラッグして、線を描いてください（Esc でやめる）' : 'プレビューの上を、始まりから終わりまでドラッグしてください（Shift でまっすぐ・Esc でやめる）');
}
const particleMenu = () => openMenu(...under('#addBtn'), Object.entries(PARTICLES).map(([k, v]) => [() => { const c = edit(() => M.addParticle(app.project, k, player.frame, freeTop())); app.select([c.id]); }, v.name, '']));
// ---- 文字PV・絵の切り替え・コマ描き
const under = (q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.bottom]; };
const decoMenu = () => openMenu(...under('#addBtn'), Object.entries(DECOS).flatMap(([k, v], i, a) => [...(i && a[i - 1][1].back && !v.back ? [null] : []), [() => { const c = edit(() => M.addDeco(app.project, k, player.frame, freeTop())); app.select([c.id]); }, v.name, v.back ? '背景' : '']]));
const beatMenu = () => { const { per } = beatOf(app.project); openMenu(...under('#cutMore'), [[0.5, '半拍ごとに切る'], [1, '1 拍ごとに切る'], [2, '2 拍ごとに切る'], [per, '1 小節ごとに切る'], [per * 2, '2 小節ごとに切る']].map(([n, t]) => [() => cutBeats(n), t, ''])); };
function cutBeats(step) {
  player.pause(); const ids = app.selection, r = edit(() => cutAtBeats(app.project, ids, step)); if (!r.cuts) return say('切れるところがありません。クリップを選んでから押してください');
  app.select(r.ids); say(`${r.cuts} か所で切りました`);
}
const burstMenu = () => { const [x, y] = under('#propBody'); openMenu(x, y, [[() => burstText('char'), '1 文字ずつばらす', ''], [() => burstText('word'), 'ことばごとにばらす', ''], [() => burstText('line'), '1 行ずつばらす', ''], null, [() => burstText('char', 'beat'), '1 文字ずつ、拍に合わせて出す', ''], [() => burstText('char', 'even'), '1 文字ずつ、同じ間隔で順に出す', '']]); };
function burstText(unit, how) {
  const p = app.project, l = selected().filter(isText); if (!l.length) return say('ばらすテキストを選んでください'); player.pause(); let n = 0; const ids = [];
  edit(() => {
    for (const c of l) {
      const parts = partsOf(p, c, Math.min(c.dur - 1, Math.max(0, player.frame - c.start)), unit), one = (60 / beatOf(p).bpm) * p.fps;
      const r = M.burst(p, c, parts, how === 'beat' ? (i) => i * one : how === 'even' ? (i, k) => (i * c.dur * 0.7) / k : undefined); if (r) { n += r.letters.length; ids.push(...r.letters.map((k) => k.id)); }
    }
  });
  if (!n) return say('ばらせる文字がありません'); app.select(ids); say(`${n} 個に分けました。全体はグループなので、まとめて動かすことも、1 つずつ動かすこともできます`);
}
// 髪揺れ。引いた線をクリップに足す（again なら、いまの線を引き直す）
const hairy = () => { const c = selected().find((k) => SWAY_KINDS.includes(M.kindOf(app.project, k))); if (!c) say('揺らす絵（画像・動画・コマ描きなど）を選んでから押してください'); return c; };
const swayPeek = () => { const c = hairy(); if (!c) return; const a = player.frame >= c.start && player.frame < M.endOf(c) - app.project.fps ? player.frame : c.start; app.peek(a, Math.min(M.endOf(c) - 1, a + app.project.fps * 4)); };
function swayLine(again) {
  const c = hairy(); if (!c) return; player.pause(); app.selection = [c.id]; if (c.start > player.frame || M.endOf(c) <= player.frame) player.seek(c.start); refresh();
  if (app.project.hidden.includes(c.layer)) return say('このレイヤーは隠れています。レイヤー名を押すと出ます', true);
  handles.startHair(c.id, (k, pts) => {
    const m = M.mediaOf(app.project, k), on = m?.psd ? layerUnder(m, k, pts) : '', i = Math.min(app.swayAt || 0, (k.sway?.length || 1) - 1);
    edit(() => { if (again && k.sway?.length) k.sway = k.sway.map((o, j) => (j === i ? { ...o, pts, on: on || o.on } : o)); else { k.sway = [...(k.sway || []), { ...newSway(pts), on }]; app.swayAt = k.sway.length - 1; } });
    refresh(); swayPeek(); say(on ? `「${on.split('/').at(-1).replace(/^[*!]/, '')}」のレイヤーが揺れます。紫の点をドラッグすると、線を直せます` : '線に沿って揺れます。紫の点をドラッグすると、線を直せます');
  });
  say('揺らすところの根元から毛先へ、プレビューの上をドラッグしてください（Esc でやめる）');
}
const pickImages = async () => { const f = await cmc.call('media:pick'); return f.length ? (await importFiles(f)).filter((m) => m.kind === 'image' && !m.psd) : []; };
function cut(fn, ...a) {
  player.pause();
  const r = edit(() => fn(app.project, player.frame, app.selection, ...a));
  if (!r.length) say('再生位置にカットできるクリップがありません');
  return r;
}
const edges = () => [...new Set([0, ...app.project.clips.flatMap((c) => [c.start, M.endOf(c)])])].sort((a, b) => a - b);
const move = (n) => { player.pause(); player.seek(player.frame + n); };
const ACT = {
  play: () => (player.playing ? player.pause() : player.play()),
  stop: () => { player.pause(); player.seek(0); timeline.box.scrollLeft = 0; },
  prev: () => move(-1), next: () => move(1), prev10: () => move(-10), next10: () => move(10),
  prevEdge: () => { player.pause(); player.seek(edges().filter((f) => f < player.frame).pop() ?? 0); timeline.follow(); },
  nextEdge: () => { player.pause(); player.seek(edges().find((f) => f > player.frame) ?? player.frame); timeline.follow(); },
  home: () => { player.seek(0); timeline.follow(); },
  end: () => { player.pause(); player.seek(Math.max(0, M.totalFrames(app.project) - 1)); timeline.follow(); },
  split: () => cut(M.split),
  cutL: () => cut(M.cutLeft, false), cutR: () => cut(M.cutRight, false),
  cutLR: () => { // 詰めたあとは、残った部分の先頭に再生位置を合わせる
    const hit = M.targetsAt(app.project, player.frame, app.selection), s = hit.length ? Math.min(...hit.map((c) => c.start)) : player.frame;
    cut(M.cutLeft, true); player.seek(s);
  },
  cutRR: () => cut(M.cutRight, true),
  del: () => { if (app.selKeys.length) return ACT.delKey(); if (app.selection.length) edit(() => M.remove(app.project, app.selection, false)); else say('クリップを選んでから削除してください'); },
  delR: () => { if (app.selection.length) edit(() => M.remove(app.project, app.selection, true)); else say('クリップを選んでから削除してください'); },
  delKey: () => {
    const l = app.selKeys; app.selKeys = [];
    edit(() => { for (const { id, t } of l) { const c = app.project.clips.find((x) => x.id === id); for (const q of Object.keys(c?.keys || {})) A.removeKey(c, q, t); } });
  },
  copyKeys: () => { // 選んだキーフレームを、いちばん早いものからの時間で覚える
    const from = Math.min(...app.selKeys.map((k) => app.project.clips.find((c) => c.id === k.id).start + k.t));
    app.keyClip = [...new Set(app.selKeys.map((k) => k.id))].map((id) => {
      const c = app.project.clips.find((q) => q.id === id), ts = new Set(app.selKeys.filter((k) => k.id === id).map((k) => k.t));
      return Object.fromEntries(Object.entries(c.keys || {}).map(([q, l]) => [q, l.filter((k) => ts.has(k.t)).map((k) => ({ ...k, t: k.t + c.start - from }))]).filter(([, l]) => l.length));
    });
    app.lastCopy = 'keys'; say(`キーフレームを ${app.selKeys.length} か所コピーしました。クリップを選んで Ctrl+V で、再生位置から貼り付けます`);
  },
  pasteKeys: () => {
    const p = app.project, l = selected().filter((c) => c.start <= player.frame && M.endOf(c) > player.frame), got = [];
    if (!l.length) return say('貼り付けるクリップを選んで、再生位置をその中に合わせてください');
    edit(() => l.forEach((c, i) => {
      const src = structuredClone(app.keyClip[i % app.keyClip.length]), at = player.frame - c.start, kind = M.kindOf(p, c);
      for (const [id, keys] of Object.entries(src)) {
        if (kind === 'audio' ? id !== 'volume' : !fits(id, kind)) continue;
        const add = keys.map((k) => ({ ...k, t: k.t + at })).filter((k) => k.t < c.dur), ts = new Set(add.map((k) => k.t));
        if (!add.length) continue;
        c.keys = { ...c.keys, [id]: [...(c.keys?.[id] || []).filter((k) => !ts.has(k.t)), ...add].sort((a, b) => a.t - b.t) };
        for (const t of ts) if (!got.some((k) => k.id === c.id && k.t === t)) got.push({ id: c.id, t });
      }
    }));
    app.selKeys = got; timeline.draw(); say(got.length ? `キーフレームを ${got.length} か所貼り付けました` : 'この種類のクリップには貼り付けられません', !got.length);
  },
  turnKeys: () => {
    const ids = [...new Set(app.selKeys.map((k) => k.id))];
    edit(() => { for (const id of ids) { const c = app.project.clips.find((k) => k.id === id), ts = new Set(app.selKeys.filter((k) => k.id === id).map((k) => k.t)), lo = Math.min(...ts), hi = Math.max(...ts); A.reverseKeys(c, ts); app.selKeys = app.selKeys.map((k) => (k.id === id ? { id, t: lo + hi - k.t } : k)); } });
    say('動きを逆にしました');
  },
  key: () => { // 位置・大きさ・回転・不透明度をまとめて打つ
    const l = selected().filter((c) => c.start <= player.frame && M.endOf(c) > player.frame);
    if (!l.length) return say('再生位置にあるクリップを選んでから打ってください');
    edit(() => { for (const c of l) for (const id of M.kindOf(app.project, c) === 'audio' ? ['volume'] : M.kindOf(app.project, c) === 'adjust' ? ['opacity'] : ['x', 'y', 'scale', 'rotation', 'opacity']) A.setKey(c, id, player.frame - c.start, A.valueAt(c, id, player.frame - c.start)); });
    say('キーフレームを打ちました');
  },
  group: () => {
    const p = app.project, l = selected().filter((c) => !['missing', 'camera', 'adjust'].includes(M.kindOf(p, c)));
    if (!l.length) return say('まとめるクリップを選んでください（Ctrl+クリックで複数選べます）');
    let a = [Infinity, Infinity, -Infinity, -Infinity];
    for (const c of l) if (M.kindOf(p, c) !== 'audio') {
      const b = boxOf(p, c, Math.min(c.dur - 1, Math.max(0, player.frame - c.start))), x = (Math.abs(Math.cos(b.rot)) * b.w + Math.abs(Math.sin(b.rot)) * b.h) / 2, y = (Math.abs(Math.sin(b.rot)) * b.w + Math.abs(Math.cos(b.rot)) * b.h) / 2;
      const m = c.rig && rigMat(p, c, player.frame); if (m) for (const q of cornersOf(p, c, Math.min(c.dur - 1, Math.max(0, player.frame - c.start)))) { const [u, v] = at6(m, q); a = [Math.min(a[0], u), Math.min(a[1], v), Math.max(a[2], u), Math.max(a[3], v)]; } // 親に付いているもの
      else a = [Math.min(a[0], b.x - x), Math.min(a[1], b.y - y), Math.max(a[2], b.x + x), Math.max(a[3], b.y + y)];
    }
    if (a[0] === Infinity) return say('音だけではグループにできません');
    const g = edit(() => M.group(p, l.map((c) => c.id), { px: (a[0] + a[2] - p.width) / 2, py: (a[1] + a[3] - p.height) / 2, pw: Math.max(1, a[2] - a[0]), ph: Math.max(1, a[3] - a[1]) }));
    app.select([g.id]); say('グループにしました。まとめて動きや効果を付けられます');
  },
  ungroup: () => say(edit(() => M.ungroup(app.project, app.selection)) ? 'グループを解きました' : 'グループを選んでください'),
  drawMask: () => handles.startPen(),
  lutPick: async () => {
    const was = app.project, ids = app.selection.slice(), got = await cmc.call('lut:pick'); if (!got || app.project !== was) return;
    const { n, bytes } = parseCube(got.text), data = pack(bytes), id = (was.luts || []).find((l) => l.data === data)?.id || M.newId(), on = selected().filter((c) => ids.includes(c.id) && fits('lut', M.kindOf(was, c)));
    edit(() => { for (const c of on) c.lut = id; tidyLuts(was); if (!was.luts?.some((l) => l.id === id)) was.luts = [...(was.luts || []), { id, name: got.name, n, data }]; }); say(on.length ? `LUT「${got.name}」を掛けました。強さは「LUT の強さ」で変えられます` : `LUT「${got.name}」を読み込みました。クリップの「効果」→「色」で選べます`);
  },
  subs: () => subs.toggle(),
  addShape: () => setTimeout(shapeMenu),
  addParticle: () => setTimeout(particleMenu),
  addDeco: () => setTimeout(decoMenu),
  beat: () => beatDialog({ app, player, say }),
  cutBeat: () => { if (!app.project.beat) { say('先に拍を決めてください'); return ACT.beat(); } if (!selected().length) return say('切り分けるクリップを選んでから押してください'); setTimeout(beatMenu); },
  burst: () => { if (selected().some(isText)) setTimeout(burstMenu); else say('ばらすテキストを選んでください'); },
  addFlip: async () => {
    const got = edit(() => M.toFlip(app.project, app.selection)); if (got) { app.select([got.id]); return say(`${got.pics.length} 枚を 1 つにまとめました。切り替え方は右の設定で変えられます`); }
    const p = app.project, l = await pickImages(); if (!l.length || app.project !== p) return; const c = edit(() => M.addFlip(p, l.map((m) => m.id), player.frame, freeTop())); app.select([c.id]); say(`${l.length} 枚を置きました。切り替え方は右の設定で変えられます`);
  },
  swayLine: () => swayLine(), swayRedo: () => swayLine(true), swayPeek,
  swayAll: () => { const c = hairy(); if (!c) return; edit(() => { c.sway = [...(c.sway || []), { ...newSway([[0.5, 0], [0.5, 0.25], [0.5, 0.5], [0.5, 0.75], [0.5, 1]]), w: 200 }]; app.swayAt = c.sway.length - 1; }); refresh(); swayPeek(); say('上のはしを根元にして、全体が揺れます。紫の点で根元と向きを変えられます'); },
  flipMore: async () => { const id = selected().find((c) => c.type === 'flip')?.id; if (!id) return; const l = await pickImages(), c = app.project.clips.find((k) => k.id === id); if (l.length && c) edit(() => { c.pics = [...c.pics, ...l.map((m) => m.id)]; }); },
  drawCels: () => { if (cel.on) return cel.stop(); const c = selected().find((k) => k.type === 'draw') || edit(() => M.addDraw(app.project, player.frame, freeTop())); if (app.project.hidden.includes(c.layer)) return say('このレイヤーは隠れています。レイヤー名を押すと出ます', true); cel.start(c.id); },
  addWave: () => { const c = edit(() => M.addWave(app.project, player.frame, freeTop())); app.select([c.id]); if (!heard(app.project).length) say('波形を置きました。動画か音楽を入れると、その音に合わせて動きます'); },
  redraw: () => { const c = selected().find((k) => k.type === 'shape' && M.isLine(k)); if (!c) return say('「線・矢印」か「手描きの線」を選んでから押してください'); if (c.start > player.frame || M.endOf(c) <= player.frame) player.seek(c.start); drawLine(c.shape, c); },
  anchor: () => { const on = !handles.spot; if (on && !handles.sel()) return say('アンカーポイントを動かすクリップを 1 つ選んで、映っているところへ再生位置を合わせてください', true); if (on) handles.bend = false; handles.aimAnchor(on); refresh(); say(on ? 'プレビューをドラッグすると、回転と拡大の中心が動きます。端と真ん中に吸い付きます（Alt で切る）。Y か Esc で終わり' : 'アンカーポイントの移動を終わりました'); },
  bend: () => { handles.bend = !handles.bend; handles.draw(); say(handles.bend ? 'プレビューの四隅をドラッグすると変形します。もう一度押すと終わります' : '四隅の変形を終わりました'); },
  importPlace: async () => { const f = await cmc.call('media:pick'); if (f.length) await placeFiles(f, player.frame, 0); },
  palette: () => palette.show(), foldL: () => app.panels.fold('l'), foldR: () => app.panels.fold('r'), resetPanels: () => { app.panels.reset(); say('パネルの広さを元に戻しました'); },
  snap: () => { app.snap = !app.snap; localStorage.setItem('snap', app.snap ? 'on' : 'off'); $('snapBtn').classList.toggle('on', app.snap); say(app.snap ? '切れ目や再生位置に吸い付きます' : '吸い付きを切りました'); },
  voice: () => { props.tab('voice'); $('say').focus(); },
  script: () => scriptDialog(voice, say),
  fonts: () => fontsDialog(say),
  sameLook: () => {
    const c = selected().find((k) => k.type === 'voice');
    if (!c) return;
    edit(() => { for (const k of app.project.clips) if (k !== c && k.type === 'voice' && k.who === c.who) for (const id of M.VOICE_STYLE) if (!k.keys?.[id]) { if (c[id] === undefined) delete k[id]; else k[id] = c[id]; } });
    say(`${c.who} の全セリフにそろえました`);
  },
  addCamera: () => { const c = edit(() => M.addCamera(app.project, player.frame, freeTop())); app.select([c.id]); say('カメラを置きました。プレビューをドラッグで向き、ホイールでズーム。「動き」に専用のひな形があります'); },
  plainText: () => { let n = 0; edit(() => { for (const c of selected()) if (keep.plain(app.project, c)) n++; }); say(n ? 'はじめの見た目に戻しました。次に置くテキストも、この見た目になります' : 'テキストを選んでから押してください', !n); },
  addText: () => {
    const c = edit(() => keep.dress(app.project, M.addText(app.project, player.frame, freeTop())));
    app.select([c.id]);
    requestAnimationFrame(() => document.querySelector('textarea[data-opt=text]')?.select());
  },
  silence: async () => {
    const p = app.project, t = soundTargets(p, app.selection);
    if (!t.length) return say('音のあるクリップを選んでから押してください');
    player.pause();
    say('音を調べています');
    const peaks = new Map();
    for (const c of t) if (!peaks.has(c.mediaId)) peaks.set(c.mediaId, await cmc.call('media:peaks', M.mediaOf(p, c).path));
    if (app.project !== p) return;
    say('');
    const of = (c) => peaks.get(c.mediaId), from = Math.min(...t.map((c) => c.start)), n = Math.max(...t.map(M.endOf)) - from, level = new Uint8Array(n);
    for (const c of t) for (let f = 0; f < c.dur; f++) { const i = c.start - from + f; level[i] = Math.max(level[i], of(c)[Math.floor(A.srcTime(p, c, f) * 50)] || 0); }
    const ids = t.map((c) => c.id), voices = p.clips.filter((c) => c.type === 'voice');
    silenceDialog({ fps: p.fps, wave: { from, n, level },
      find: (o) => findSilence(p, t, of, { ...o, keep: o.all ? voices : [] }), // 読み上げのセリフは切らない
      cut: (ranges, all) => { const map = edit(() => { const q = app.project, m = cutTime(q, ids, ranges, all); if (all && q.marks) q.marks = q.marks.map((k) => ({ ...k, f: m(k.f) })).filter((k, i, l) => !l.slice(0, i).some((j) => j.f === k.f)); if (all && q.range) { const r = q.range.map(m); if (r[1] > r[0]) q.range = r; else delete q.range; } return m; }); app.selection = []; player.seek(map(player.frame)); refresh(); say(`無音を ${ranges.length} か所切って詰めました`); } });
  },
  caption: () => {
    const p = app.project, t = soundTargets(p, app.selection);
    if (!t.length) return say('声の入っているクリップを選んでから押してください');
    player.pause();
    const from = Math.min(...t.map((c) => c.start)), to = Math.max(...t.map(M.endOf)), olds = p.clips.filter((c) => c.cap && c.start < to && M.endOf(c) > from).map((c) => c.id);
    captionDialog({ secs: (to - from) / p.fps, old: olds.length, run: async ({ model, lang, replace }) => {
      const segs = await cmc.call('caption:run', JSON.parse(content()), t.map((c) => c.id), { model, lang });
      if (!segs.length) throw new Error('声が見つかりませんでした');
      const made = edit(() => {
        const l = M.addCaptions(app.project, segs, Math.max(...t.map((c) => c.layer)) + 1);
        if (replace) { app.project.clips = app.project.clips.filter((c) => !olds.includes(c.id)); M.tidy(app.project); }
        return l;
      });
      app.select(made.map((c) => c.id)); player.seek(made[0].start);
      say(`字幕を ${made.length} 個入れました。全部選んであるので、右の設定で見た目をまとめて変えられます`);
    } }).catch((e) => say(e.message, true));
  },
  trans: () => {
    const p = app.project, t = T9.targets(p, app.selection), ids = t.map((c) => c.id);
    if (!t.length) return say('翻訳する字幕がありません。先に字幕やセリフを入れてください', true);
    player.pause(); const live = () => ids.map((id) => app.project.clips.find((c) => c.id === id)).filter(Boolean);
    transDialog({ count: t.length, picked: t.some((c) => app.selection.includes(c.id)), langs: T9.LANGS,
      back: p.clips.some((c) => (c.src !== undefined && ids.includes(c.id)) || (c.tr && ids.includes(c.of))) && (() => { const n = edit(() => T9.restore(app.project, live())); app.select([]); say(`${n} 個を元の文に戻しました`); }),
      run: async ({ to, both }) => {
        const texts = await cmc.call('trans:run', t.map(T9.wordsOf), to); if (app.project !== p) return;
        const made = edit(() => T9.put(app.project, live(), texts, to, both, (c) => boxOf(app.project, c, Math.floor(c.dur / 2)).h));
        app.select(made.map((c) => c.id)); player.seek(made[0].start); say(`${T9.LANGS[to]}の字幕を ${made.length} 個入れました。全部選んであるので、右の設定で見た目をまとめて変えられます`);
      } }).catch((e) => say(e.message, true));
  },
  copyLook: () => {
    const c = selected()[0];
    if (!c || !canTake(app.project, c)) return say('見た目をコピーするクリップを選んでください');
    app.look = takeLook(app.project, c, Object.keys(PARTS), props.time(c)); say(`「${M.nameOf(app.project, c)}」の見た目と動きをコピーしました`);
  },
  pasteLook: () => { if (app.look) useLook(app.look, ['look'], '見た目'); else say('先に見た目をコピーしてください（Ctrl+Shift+C）'); },
  pasteMotion: () => { if (app.look) useLook(app.look, ['motion'], '動き'); else say('先に見た目をコピーしてください（Ctrl+Shift+C）'); },
  restore: async () => {
    await autosave();
    const { items } = await cmc.call('auto:list'), id = await restoreDialog(items.filter((k) => k.id !== app.session));
    if (id && await okToDiscard()) await restore(id);
  },
  gaps: () => { const s = selected(); const n = edit(() => M.closeGaps(app.project, [...new Set((s.length ? s : app.project.clips).map((c) => c.layer))])); say(n ? 'すき間を詰めました' : 'すき間はありません'); },
  undo: () => step(app.undo, app.redo), redo: () => step(app.redo, app.undo),
  selectAll: () => { if (app.selKeys.length) { app.selKeys = selected().flatMap((c) => A.keyTimes(c).map((t) => ({ id: c.id, t }))); timeline.draw(); } else app.select(app.project.clips.map((c) => c.id)); },
  copy: () => { if (app.selKeys.length) return ACT.copyKeys(); const ids = M.withMembers(app.project, app.selection); app.clipboard = structuredClone(app.project.clips.filter((c) => ids.includes(c.id))); if (app.clipboard.length) app.lastCopy = 'clips'; if (app.clipboard.length) say(`${app.clipboard.length} 個をコピーしました`); },
  paste: () => {
    if (app.lastCopy === 'keys') return ACT.pasteKeys();
    if (!app.clipboard.length) return;
    const s = Math.min(...app.clipboard.map((c) => c.start)), src = structuredClone(app.clipboard);
    edit(() => {
      M.regroup(src);
      app.selection = src.sort((a, b) => a.start - b.start).map((c) => {
        const start = c.start - s + player.frame;
        let layer = c.layer;
        while (layer < app.project.layers && (app.project.locked?.includes(layer) || !M.isFree(app.project, layer, start, c.dur))) layer++;
        app.project.layers = Math.max(app.project.layers, layer + 1);
        const n = { ...structuredClone(c), id: M.newId(), start, layer };
        app.project.clips.push(n);
        return n.id;
      });
      M.tidy(app.project);
    });
  },
  zoomIn: () => timeline.zoom(1.25), zoomOut: () => timeline.zoom(0.8), zoomFit: () => timeline.fit(),
  new: async () => { if (await okToDiscard()) replaceProject(M.newProject(), null); },
  open: () => openProject(), save: () => save(false), saveAs: () => save(true),
  import: async () => { const f = await cmc.call('media:pick'); if (f.length) await importFiles(f); },
  export: () => {
    player.pause();
    if (!app.project.clips.length) return say('タイムラインに動画を置いてから書き出してください', true);
    exportDialog(JSON.parse(content()), app.file ? base(app.file).replace(/\.cmcproj$/i, '') : `${(M.mediaOf(app.project, app.project.clips.find((c) => c.mediaId) ?? {})?.name ?? '無題').replace(/\.[^.]+$/, '')}_CMC`);
  },
  settings: () => settingsDialog(app.project, (s) => {
    player.pause();
    const t = player.frame / app.project.fps;
    edit(() => { M.changeFps(app.project, s.fps); app.project.width = s.width; app.project.height = s.height; });
    player.seek(t * s.fps); layout(); refresh();
  }),
  help: helpDialog, about: aboutDialog,
};
// ---- ほかのソフトとの連携
const nameNow = () => (app.file ? base(app.file).replace(/\.cmcproj$/i, '') : '無題');
// f のコマが正確に出るまで待つ
async function settle(f) { player.drawnFrame = -1; player.exact = true; try { app.seek(f); } finally { player.exact = false; } for (const t = performance.now(); performance.now() - t < 10000;) { if (player.drawnFrame === f && !needsWait()) return true; await new Promise((r) => setTimeout(r, 4)); } return false; }
const needsWait = () => needsSound(app.project) && heard(app.project).some((m) => hearing.has(m.id));
const links = initLinks({ app, say, edit, importFiles, replaceProject, okToDiscard, nameOf: nameNow, layout, fit: () => timeline.fit(), renewMedia, selected, settle, canvas: $('screen'), undo: () => step(app.undo, app.redo), loaded: (m) => { loadPeaks(m); loadLight(m); }, busy: () => $('dlg').open || !!app.pending || !!timeline.drag || !!handles.drag });
Object.assign(ACT, links.acts);
const extras = app.extras = initExtras({ app, say, edit, selected, player, timeline, handles, openMenu, under, importFiles, freeTop, settle, name: nameNow, probe: (f) => cmc.call('media:probe', f), loaded: (l) => { for (const m of l) { loadPeaks(m); loadLight(m); } } });
Object.assign(ACT, extras.acts);
const subs = initSubs({ app, say, edit, player, box: $('subs') });
const arrange = initArrange({ app, say, edit, selected, player, handles, props });
const guides = initGuides({ app, say, edit, handles, openMenu });
Object.assign(ACT, arrange.acts, guides.acts);
async function act(id) {
  if ($('dlg').open || palette.open || timeline.drag || handles.drag || app.tracking) return;
  if (app.rec) { if (id === 'play' || id === 'mic' || id === 'stop') app.rec.stop(true); return; } // 録音中は、止めるだけ
  handles.endDrop(null); handles.endAim(false); handles.endPick(null);
  if (handles.pen) handles.endPen(); if (handles.ink) handles.endInk(false);
  hideMenu();
  try { await ACT[id]?.(); } catch (e) { say(e.message, true); }
}
cmc.onMenu(act);
for (const b of document.querySelectorAll('[data-act]')) b.addEventListener('click', () => { act(b.dataset.act); b.blur(); });

const KEYS = {
  'C+k': 'palette', 'C+b': 'subs', n: 'snap', f: 'freeze', i: 'rangeIn', o: 'rangeOut', 'S+i': 'rangeOff', l: 'loop', p: 'mark', 'S+ArrowUp': 'prevMark', 'S+ArrowDown': 'nextMark', r: 'mic', a: 'addAdjust', u: 'clipDown', y: 'anchor', j: 'rigPick', h: 'guides', 'C+S+e': 'shot', ' ': 'play', ArrowLeft: 'prev', ArrowRight: 'next', 'S+ArrowLeft': 'prev10', 'S+ArrowRight': 'next10', ArrowUp: 'prevEdge', ArrowDown: 'nextEdge', Home: 'home', End: 'end',
  b: 'beat', 'S+b': 'cutBeat', d: 'drawCels', s: 'split', q: 'cutL', w: 'cutR', 'S+q': 'cutLR', 'S+w': 'cutRR', Delete: 'del', 'S+Delete': 'delR', g: 'gaps', m: 'silence', k: 'key', t: 'addText', c: 'addCamera', v: 'voice', 'C+g': 'group', 'C+S+g': 'ungroup', F1: 'help',
  'C+z': 'undo', 'C+y': 'redo', 'C+S+z': 'redo', 'C+a': 'selectAll', 'C+S+c': 'copyLook', 'C+S+v': 'pasteLook', 'C+c': 'copy', 'C+v': 'paste', 'C+n': 'new', 'C+o': 'open', 'C+s': 'save', 'C+S+s': 'saveAs', 'C+i': 'import', 'C+e': 'export',
  'C+0': 'zoomFit', 'C+-': 'zoomOut', 'C+=': 'zoomIn', 'C+;': 'zoomIn', 'C++': 'zoomIn', 'C+S++': 'zoomIn',
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && cel.on && $('ctx').hidden && !$('dlg').open) { if (!cel.cancel()) cel.stop(); return; }
  if (e.key === 'Escape' && app.rec) { app.rec.stop(false); return; }
  if (e.key === 'Escape' && app.tracking) { app.tracking = false; return; }
  if (e.key === 'Escape' && handles.spot && !handles.drag && !$('dlg').open && $('ctx').hidden && !e.target.matches('input, textarea, select')) { act('anchor'); return; }
  if (e.key === 'Escape') { handles.endDrop(null); handles.endAim(false); handles.endPick(null); hideMenu(); timeline.cancel(); handles.cancel(); handles.endPen(false); handles.endInk(false); handles.endHair(false); }
  if (e.key === 'Enter' && handles.pen) { handles.endPen(); return; }
  if ($('dlg').open || palette.open || e.isComposing || e.altKey) return;
  const typing = e.target.matches('input:not([type=range]):not([type=checkbox]), select, textarea');
  if (typing && e.key === 'Enter' && (e.target.tagName !== 'TEXTAREA' || e.ctrlKey)) { e.target.blur(); return; }
  if (typing && !(e.ctrlKey && 'sonek'.includes(e.key.toLowerCase()))) return;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (cel.on && !typing && !e.ctrlKey && !handles.drag && cel.key(key)) { e.preventDefault(); return; }
  const id = KEYS[`${e.ctrlKey ? 'C+' : ''}${e.shiftKey ? 'S+' : ''}${key}`];
  if (cel.on && id && !/^(play|prev|next|home|end|undo|redo|zoom|save|help|fold)/.test(id)) { e.preventDefault(); return; } // 描いている間に、クリップを消したり切ったりしないように
  if (!id) return;
  e.preventDefault();
  if (e.repeat && !/^(prev|next|zoom|undo|redo)/.test(id)) return;
  if (typing) e.target.blur(); // 入力中の値を確定してから実行
  act(id);
});

function showMenu(x, y, h) {
  if (app.selKeys.length) return openMenu(x, y, [['copyKeys', 'キーフレームをコピー', 'Ctrl+C'], ...(app.selKeys.length > 1 ? [['turnKeys', '動きを逆にする', '']] : []), ['selectAll', 'このクリップの全部を選ぶ', 'Ctrl+A'], null, ['delKey', 'キーフレームを消す', 'Del']]);
  if (h.zone === 'head') { if (h.layer >= 0 && h.layer < app.project.layers) openMenu(x, y, extras.layer.menu(h.layer)); return; }
  if (h.zone === 'ruler') { const at = (id) => () => { player.pause(); player.seek(Math.max(0, h.frame)); act(id); }; return openMenu(x, y, [...(h.mark ? [[() => extras.editMark(h.mark), '目印を直す・消す...', '']] : [[at('mark'), 'ここに目印を付ける...', 'P']]), null, [at('rangeIn'), 'ここを範囲の始まりに', 'I'], [at('rangeOut'), 'ここを範囲の終わりに', 'O'], ...(app.project.range ? [['rangeOff', '範囲を消す', 'Shift+I']] : []), ['loop', app.loop ? 'くり返し再生をやめる' : 'くり返し再生', 'L']]); }
  if (h.locked) return openMenu(x, y, extras.layer.menu(h.layer));
  if (!h.clip) return openMenu(x, y, [['import', '素材を読み込む...', 'Ctrl+I'], ['addText', 'テキストを追加', 'T'], ['addCamera', 'カメラを追加', 'C'], ['addDeco', '背景・飾りを追加...', ''], ['addFlip', '絵の切り替えを追加...', ''], ['drawCels', 'コマ描きを始める', 'D'], ['beat', '拍（BPM）...', 'B'], null, ...Object.entries(M.SHAPES).map(([k, t]) => [() => addShape(k), `図形: ${t}`, '']), null, ['paste', '貼り付け', 'Ctrl+V']]);
  openMenu(x, y, [['split', '再生位置で分割', 'S'], ['cutL', '左を切る', 'Q'], ['cutR', '右を切る', 'W'], ...(M.kindOf(app.project, h.clip) === 'video' ? [['freeze', 'その場で止める...', 'F']] : []), ...(['video', 'audio'].includes(M.kindOf(app.project, h.clip)) ? [['reverse', h.clip.rev ? '逆再生をやめる' : '逆再生にする', '']] : []), ...(!h.clip.type ? [['replace', '素材を差し替える...', '']] : []), null, ...(handles.usable(h.clip) || !['audio', 'camera', 'adjust', 'missing'].includes(M.kindOf(app.project, h.clip)) ? [['clipDown', h.clip.matte ? 'クリッピングをやめる' : '下のオブジェクトでクリッピング', 'U'], ['track', '動くものを追いかけさせる...', ''], ['rigPick', '親を選んで付ける（親子付け）...', 'J'], ...(h.clip.rig ? [['rigOff', '親から外す', '']] : [])] : []), ['key', 'キーフレームを打つ', 'K'], ['group', 'グループにまとめる', 'Ctrl+G'], ...(h.clip.type === 'group' ? [['ungroup', 'グループを解く', 'Ctrl+Shift+G']] : []), ['cutBeat', '拍で切り分ける...', 'Shift+B'], ...(isText(h.clip) ? [['burst', '文字をばらす...', '']] : []), ...(selected().filter((c) => M.kindOf(app.project, c) === 'image').length > 1 ? [['addFlip', '選んだ絵を順に切り替える', '']] : []), ...(SWAY_KINDS.includes(M.kindOf(app.project, h.clip)) ? [['swayLine', '髪揺れの線を引く', '']] : []), ...(h.clip.type === 'draw' ? [['drawCels', '描く・コマを直す', 'D']] : []), null, ['copy', 'コピー', 'Ctrl+C'], ['paste', '貼り付け', 'Ctrl+V'], ['copyLook', '見た目をコピー', 'Ctrl+Shift+C'], ...(app.look ? [['pasteLook', '見た目を貼り付け', 'Ctrl+Shift+V'], ['pasteMotion', '動きを貼り付け', '']] : []), null, ['del', '削除', 'Del'], ['delR', '削除して詰める', 'Shift+Del'], ...((l) => (l.length ? [null, ...l] : []))(links.menuFor(M.mediaOf(app.project, h.clip)))]);
}
function openMenu(x, y, items) {
  const c = $('ctx');
  c.replaceChildren(...items.map((i) => { if (!i) return el('hr'); const b = el('button', '', i[1]); b.append(el('kbd', '', i[2])); b.onclick = () => { hideMenu(); if (typeof i[0] === 'string') act(i[0]); else i[0](); }; return b; }));
  c.hidden = false;
  c.style.left = `${Math.min(x, innerWidth - c.offsetWidth - 4)}px`; c.style.top = `${Math.max(4, Math.min(y, innerHeight - c.offsetHeight - 4))}px`;
}
function hideMenu() { $('ctx').hidden = true; $('addPop').hidden = true; }
// 「追加」の一覧。ボタンの上か下の、空いているほうに出す
$('addBtn').onclick = () => {
  const p = $('addPop'), r = $('addBtn').getBoundingClientRect(), was = p.hidden; hideMenu(); $('addBtn').blur(); if (!was) return; p.hidden = false;
  p.style.left = `${Math.max(4, Math.min(r.left, innerWidth - p.offsetWidth - 4))}px`; p.style.top = `${r.top - p.offsetHeight - 6 > 4 ? r.top - p.offsetHeight - 6 : Math.min(r.bottom + 6, Math.max(4, innerHeight - p.offsetHeight - 4))}px`;
};
$('cutMore').onclick = () => { $('cutMore').blur(); openMenu(...under('#cutMore'), [['cutLR', '左を切って詰める', 'Shift+Q'], ['cutRR', '右を切って詰める', 'Shift+W'], ['gaps', 'すき間を詰める', 'G'], null, ['silence', '無音を切って詰める...', 'M'], ['cutBeat', '拍で切り分ける...', 'Shift+B'], null, ['freeze', 'その場で止める...', 'F'], ['reverse', '逆再生にする / 戻す', ''], ['replace', '素材を差し替える...', '']]); };
$('snapBtn').classList.toggle('on', app.snap);
$('tlZoom').oninput = (e) => { timeline.level = Number(e.target.value); };
document.addEventListener('pointerdown', (e) => { if (!$('ctx').contains(e.target) && !$('addPop').contains(e.target) && !$('addBtn').contains(e.target)) hideMenu(); });

$('seek').oninput = (e) => { player.seek(Number(e.target.value)); timeline.follow(); };
$('pq').value = String(quality.pick);
$('pq').onchange = (e) => { quality.pick = Number(e.target.value); localStorage.setItem('pq', quality.pick); layout(); e.target.blur(); };
$('vol').oninput = (e) => player.setVolume(e.target.value / 100);

// ---- 機能の検索（Ctrl+K）
const keyText = Object.fromEntries(Object.entries(KEYS).reverse().map(([k, id]) => [id, k.replace('C+', 'Ctrl+').replace('S+', 'Shift+').replace(/(^|\+)([a-z])$/, (_m, a, b) => a + b.toUpperCase()).replace(/^ $/, 'Space').replace('Arrow', '')]));
const FIRST = ['importPlace', 'addText', 'split', 'silence', 'caption', 'export', 'help']; // 何も打っていないときに出すもの
const palette = new Palette(() => {
  const put = (make) => () => { const c = edit(make); app.select([c.id]); }, c = selected()[0];
  const l = COMMANDS.map(([id, name, kind, words]) => ({ id, name, kind, words, key: keyText[id], first: FIRST.includes(id), run: () => act(id) }));
  for (const [k, t] of Object.entries(M.SHAPES)) l.push({ id: `shape:${k}`, name: t, kind: '図形', words: '追加', run: () => addShape(k) });
  for (const [k, v] of Object.entries(DECOS)) l.push({ id: `deco:${k}`, name: v.name, kind: '背景・飾り', words: '追加 もよう', run: put(() => M.addDeco(app.project, k, player.frame, freeTop())) });
  for (const [k, v] of Object.entries(PARTICLES)) l.push({ id: `pt:${k}`, name: v.name, kind: '粒', words: '追加 パーティクル', run: put(() => M.addParticle(app.project, k, player.frame, freeTop())) });
  if (!c) return l;
  for (const [k, [name]] of Object.entries(A.MOTIONS)) if (M.kindOf(app.project, c) !== 'audio' && A.motionFits(k, c)) l.push({ id: `motion:${k}`, name, kind: '動き', words: 'アニメ', run: () => document.querySelector(`[data-motion="${k}"]`).click() });
  if (M.kindOf(app.project, c) !== 'audio' && c.type !== 'camera' && c.type !== 'adjust') for (const [side, i, kind] of [['in', 0, '登場'], ['out', 1, '退場']]) for (const [k, v] of Object.entries(CIN)) l.push({ id: `show:${side}:${k}`, name: v[i], kind, words: 'アニメ 演出', low: true, run: () => { props.tab('motion'); document.querySelector(`#motionSide [data-side=${side}]`).click(); document.querySelector(`[data-show=c${side}] [data-type=${k}]`).click(); } });
  for (const [k, name] of Object.entries(A.TRANS)) l.push({ id: `trans:${k}`, name, kind: '切り替え', words: 'トランジション', run: () => { props.tab('trans'); document.querySelector(`[data-trans="${k}"]`).click(); } });
  for (const [name, sec] of propNames(app.project, c)) l.push({ id: `prop:${sec}/${name}`, name: name === sec ? name : `${name}（${sec}）`, kind: '設定', low: true, run: () => { app.panels.open('r'); props.find(name); } });
  return l;
});

app.saved = content();
window.__cmc = { palette, ids: Object.keys(ACT), cel, app, A, M, player, timeline, handles, props, voice, act, placeFiles, openProject, links }; // 自動テストと不具合調査用
initFonts((own) => { props.setFonts(own); player.stale = true; }, (family) => { // 選んでいる文字にそのまま使う
  if (selected().some(isText)) edit(() => { for (const c of selected()) if (isText(c)) c.font = family; });
}).catch((e) => say(e.message, true));
// ---- お気に入り
let looks = [];
function useLook(look, parts, name) {
  const l = selected();
  if (!l.length) return say('付けるクリップを選んでください');
  const n = edit(() => l.filter((c) => applyLook(app.project, c, look, parts)).length);
  say(n ? `「${name}」を ${n} 個に付けました` : look.kind === 'camera' ? 'カメラのお気に入りは、カメラにだけ付けられます' : 'この種類のクリップには付けられません', !n);
}
function drawLooks() {
  $('lookList').replaceChildren(...looks.map((k) => {
    const d = el('div', 'look'), b = el('button', '', k.name), x = el('button', '', '×');
    b.title = `${k.name}（${k.look.parts.map((q) => PARTS[q][0]).join('・')}）を選んだクリップに付ける`; x.title = `${k.name} を消す`;
    b.onclick = () => { useLook(k.look, undefined, k.name); b.blur(); };
    x.onclick = async () => { x.blur(); if (await cmc.call('confirm', `お気に入り「${k.name}」を消しますか？`, '消す')) setLooks(looks.filter((q) => q !== k)); };
    d.append(b, x); return d;
  }));
  if (!looks.length) $('lookList').append(el('div', 'note', 'クリップを選んで名前を付けると、見た目や動きを何度でも使えます。'));
}
async function setLooks(l) {
  try { await cmc.call('looks:set', l); looks = l; drawLooks(); return true; } catch (e) { say(`お気に入りを保存できません: ${e.message}`, true); return false; }
}
for (const [id, [name]] of Object.entries(PARTS)) { const l = el('label'), i = el('input'); i.type = 'checkbox'; i.value = id; i.checked = id !== 'place'; i.onchange = () => i.blur(); l.append(i, name); $('lookParts').append(l); }
$('lookAdd').onclick = async () => {
  const c = selected()[0], name = $('lookName').value.trim(), parts = [...$('lookParts').querySelectorAll('input:checked')].map((i) => i.value);
  if (!c || !canTake(app.project, c)) return say('登録するクリップを選んでください');
  if (!name) { $('lookName').focus(); return say('名前を付けてください'); }
  if (!parts.length) return say('登録するものを 1 つ以上選んでください');
  const at = looks.findIndex((k) => k.name === name);
  if (at >= 0 && !await cmc.call('confirm', `「${name}」はもうあります。置き換えますか？`, '置き換える')) return;
  const k = { name, look: takeLook(app.project, c, parts, props.time(c)) };
  if (await setLooks(at >= 0 ? looks.with(at, k) : [...looks, k])) { $('lookName').value = ''; say(`「${name}」をお気に入りに入れました`); }
};
cmc.call('looks:get').then((l) => { looks = l; drawLooks(); }, (e) => { $('lookAdd').disabled = true; say(e.message, true); }); // 読めないときは、上書きして消さないように登録を止める

// 前回、保存しないまま終わっていたら、続きから始めるか聞く
async function offerRestore() {
  const { items, seen } = await cmc.call('auto:list');
  if (!items.length || items[0].id === seen) return;
  const id = await restoreDialog(items, true);
  await cmc.call('auto:seen', id ? null : items[0].id); // 「あとで」にしたものは、もう聞かない
  if (id) await restore(id);
}

// 「プログラムから開く」で渡されたファイル。プロジェクトは開き、素材はタイムラインの最後に足す
let openLine = Promise.resolve();
cmc.onFiles((files) => {
  openLine = openLine.then(async () => {
    const own = files.filter((f) => /\.cmcproj$/i.test(f)), rest = files.filter((f) => !own.includes(f));
    player.pause();
    if (own.length) await openProject(own.at(-1));
    if (rest.length) await placeFiles(rest, M.totalFrames(app.project), 0);
  }).catch((e) => say(e.message, true));
});
goDir().then(() => { layout(); refresh(); props.loadFonts(); return offerRestore().catch((e) => say(e.message, true)); }).then(() => cmc.call('files:ready'));
