const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const media = require('./src/media');
const { spectrum } = require('./src/spectrum');
const made = require('./src/made');
const { startExport, needsCompositor, FORMATS } = require('./src/exporter');
const voice = require('./src/voice');
const fonts = require('./src/fonts');
const openwith = require('./src/openwith');
const autosave = require('./src/autosave');
const caption = require('./src/caption');
const translate = require('./src/translate');
const links = require('./src/links');
const linkhub = require('./src/linkhub');

// 画面と素材を同じ cmc://app から配る（音量調整と音量メーターには同一オリジンが必要）
protocol.registerSchemesAsPrivileged([{ scheme: 'cmc', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
if (process.env.CMC_USER_DATA) app.setPath('userData', process.env.CMC_USER_DATA); // 自動テスト用

const RENDERER = path.join(__dirname, 'renderer');
const TYPES = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska',
  ttf: 'font/ttf', otf: 'font/otf',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac',
};
const typeOf = (f) => TYPES[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream';
const playable = new Map(); // 素材 id → { orig, file }。file が画面に配るファイル（変換したらそちら）。読み込んだものだけ配る
let win, dirty = false, job = null, hub = null;

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = {};
function saveSettings(patch) {
  Object.assign(settings, patch);
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch (e) { console.error('設定を保存できません', e); }
}

function serveFile(file, req) {
  let size;
  try { size = fs.statSync(file).size; } catch { return new Response('', { status: 404 }); }
  const headers = { 'Content-Type': typeOf(file), 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' };
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  let s = 0, e = size - 1, status = 200;
  if (r && (r[1] || r[2])) {
    if (r[1]) { s = Number(r[1]); if (r[2]) e = Math.min(e, Number(r[2])); } else s = Math.max(0, size - Number(r[2]));
    if (s > e) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    status = 206;
    headers['Content-Range'] = `bytes ${s}-${e}/${size}`;
  }
  headers['Content-Length'] = String(e - s + 1);
  if (!size) return new Response('', { status, headers });
  const stream = fs.createReadStream(file, { start: s, end: e, highWaterMark: 1 << 18 });
  stream.on('error', () => {}); // シークで読み込みが打ち切られるのは正常
  return new Response(Readable.toWeb(stream), { status, headers });
}

function setupProtocol() {
  protocol.handle('cmc', (req) => {
    const p = decodeURIComponent(new URL(req.url).pathname);
    const m = /^\/media\/([0-9a-f]+)$/.exec(p);
    if (m) return playable.has(m[1]) ? serveFile(playable.get(m[1]).file, req) : new Response('', { status: 404 });
    const lt = /^\/light\/([0-9a-f]+)$/.exec(p);
    if (lt && /[?&]rough/.test(req.url)) return playable.get(lt[1])?.rough ? serveFile(playable.get(lt[1]).rough, req) : new Response('', { status: 404 });
    if (lt) return playable.get(lt[1])?.light ? serveFile(playable.get(lt[1]).light, req) : new Response('', { status: 404 });
    if (p === '/fonts/list') return Response.json(fonts.list());
    const ft = /^\/fonts\/([0-9a-f]+\.(?:ttf|otf))$/.exec(p);
    if (ft) return serveFile(fonts.file(ft[1]), req);
    const file = path.join(RENDERER, p === '/' ? 'index.html' : p);
    if (!file.startsWith(RENDERER + path.sep)) return new Response('', { status: 403 });
    return serveFile(file, req);
  });
}

const send = (ch, v) => { if (win && !win.isDestroyed()) win.webContents.send(ch, v); };

function buildMenu() {
  // キーは画面側で処理する（文字の入力中に暴発しないように）。ここの表示は案内
  const it = (label, id, accelerator) => ({ label, accelerator, registerAccelerator: false, click: () => send('menu', id) });
  const sep = { type: 'separator' };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'ファイル', submenu: [it('新規プロジェクト', 'new', 'Ctrl+N'), it('プロジェクトを開く...', 'open', 'Ctrl+O'), { label: '最近使ったプロジェクト', enabled: !!settings.recent?.length, submenu: (settings.recent || []).map((f) => ({ label: f.replace(/&/g, '&&'), click: () => send('files', [f]) })) }, it('上書き保存', 'save', 'Ctrl+S'), it('名前を付けて保存...', 'saveAs', 'Ctrl+Shift+S'), it('自動保存から戻す...', 'restore'), sep,
      it('素材を読み込む...', 'import', 'Ctrl+I'), it('動画を書き出す...', 'export', 'Ctrl+E'), it('今のコマを画像に保存...', 'shot', 'Ctrl+Shift+E'), it('今のコマを画像に保存（背景は透明）...', 'shotClear'), sep, { label: '終了', click: () => win.close() }] },
    { label: '編集', submenu: [it('元に戻す', 'undo', 'Ctrl+Z'), it('やり直す', 'redo', 'Ctrl+Y'), sep, it('コピー', 'copy', 'Ctrl+C'), it('貼り付け', 'paste', 'Ctrl+V'), it('すべて選択', 'selectAll', 'Ctrl+A'), it('機能を検索...', 'palette', 'Ctrl+K'), sep,
      it('再生位置で分割', 'split', 'S'), it('左を切る', 'cutL', 'Q'), it('右を切る', 'cutR', 'W'), it('左を切って詰める', 'cutLR', 'Shift+Q'), it('右を切って詰める', 'cutRR', 'Shift+W'), sep,
      it('その場で止める（一時停止）...', 'freeze', 'F'), it('逆再生にする / 戻す', 'reverse'), it('素材を差し替える...', 'replace'), it('下のオブジェクトでクリッピング', 'clipDown', 'U'), it('動くものを追いかけさせる...', 'track'), it('親を選んで付ける（親子付け）...', 'rigPick', 'J'), sep,
      it('削除', 'del', 'Delete'), it('削除して詰める', 'delR', 'Shift+Delete'), it('すき間を詰める', 'gaps', 'G'), it('無音を切って詰める...', 'silence', 'M'), it('拍で切り分ける...', 'cutBeat', 'Shift+B'), it('文字をばらす...', 'burst'), it('髪揺れの線を引く', 'swayLine'), sep, it('見た目をコピー', 'copyLook', 'Ctrl+Shift+C'), it('見た目を貼り付け', 'pasteLook', 'Ctrl+Shift+V'), it('動きを貼り付け', 'pasteMotion'), sep, it('グループにまとめる', 'group', 'Ctrl+G'), it('グループを解く', 'ungroup', 'Ctrl+Shift+G')] },
    { label: '追加', submenu: [it('テキスト', 'addText', 'T'), it('カメラ', 'addCamera', 'C'), it('調整レイヤー', 'addAdjust', 'A'), it('粒（紙吹雪・雪など）...', 'addParticle'), it('音の波形', 'addWave'), it('背景・飾り...', 'addDeco'), it('絵の切り替え...', 'addFlip'), it('コマ描き', 'drawCels', 'D'), it('セリフ', 'voice', 'V'), it('台本からセリフ...', 'script'), it('マイクで録音...', 'mic', 'R'), it('自動字幕...', 'caption'), it('字幕を翻訳...', 'trans'), it('字幕の表', 'subs', 'Ctrl+B'), sep, it('フォント...', 'fonts'), sep, it('キーフレーム', 'key', 'K')] },
    { label: '表示', submenu: [it('タイムラインを拡大', 'zoomIn', 'Ctrl+Plus'), it('タイムラインを縮小', 'zoomOut', 'Ctrl+-'), it('全体を表示', 'zoomFit', 'Ctrl+0'), it('吸い付き', 'snap', 'N'), it('ガイド線・方眼', 'guides', 'H'), it('ガイドの種類...', 'guideMenu'), sep, it('範囲の始まりをここに', 'rangeIn', 'I'), it('範囲の終わりをここに', 'rangeOut', 'O'), it('範囲を消す', 'rangeOff', 'Shift+I'), it('くり返し再生', 'loop', 'L'), sep, it('目印を付ける / 直す...', 'mark', 'P'), it('前の目印へ', 'prevMark', 'Shift+↑'), it('次の目印へ', 'nextMark', 'Shift+↓'), sep, it('左のパネル', 'foldL'), it('設定のパネル', 'foldR'), it('パネルの広さを元に戻す', 'resetPanels'), sep, { label: '全画面', role: 'togglefullscreen' }] },
    { label: '連携', submenu: [it('AviUtl2 へ書き出す...', 'toAviutl'), it('AviUtl2 から読み込む...', 'fromAviutl'), sep, it('DaVinci Resolve などへ書き出す（FCPXML）...', 'toFcpxml'), it('DaVinci Resolve などから読み込む（FCPXML）...', 'fromFcpxml'), sep, it('字幕を書き出す（SRT）...', 'toSrt'), it('字幕を読み込む（SRT）...', 'fromSrt'), sep,
      it('外部ソフトで編集...', 'apps'), it('フォルダーの見張り...', 'watch'), it('OBS と連携...', 'obs'), it('ゆっくりの声を使う...', 'yukkuri'), it('読み上げソフトを足す...', 'engines'), sep, it('AI から操作（MCP）...', 'ai')] },
    { label: '音', submenu: [it('音量をそろえる', 'loud'), it('声のときに曲を下げる', 'duck'), it('ノイズを減らす...', 'noise')] },
    { label: '設定', submenu: [it('プロジェクトの設定...', 'settings'), it('拍（BPM）...', 'beat', 'B')] },
    { label: 'その他', submenu: [it('操作方法', 'help', 'F1'), { label: '「プログラムから開く」に出す', type: 'checkbox', enabled: canRegister, checked: canRegister && settings.openWith !== 'off',
      click: (i) => openWith(i.checked).catch((e) => { i.checked = !i.checked; dialog.showErrorBox('登録を変えられません', e.message); }) }, it('CaramelMovieCreator について', 'about'), { label: '開発者ツール', role: 'toggleDevTools' }] },
  ]));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1500, height: 900, minWidth: 1000, minHeight: 620, backgroundColor: '#1b1917', show: false,
    title: 'CaramelMovieCreator', icon: path.join(RENDERER, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false },
  });
  win.once('ready-to-show', () => { if (!process.env.CMC_USER_DATA) win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('focus', () => hub?.focus()); // ほかのソフトから戻ってきたら、素材が書き換わっていないか見る
  win.on('closed', () => { if (booth && !booth.isDestroyed()) booth.destroy(); if (job) { job.cancel(); job.promise.catch(() => {}).finally(() => app.quit()); } });
  win.on('close', (e) => {
    if (!dirty && !job) return;
    const r = dialog.showMessageBoxSync(win, {
      type: 'question', buttons: ['終了する', 'キャンセル'], defaultId: 1, cancelId: 1, noLink: true,
      message: job ? '書き出し中です。中止して終了しますか？' : '保存していない変更があります。保存せずに終了しますか？（終了しても、自動保存から戻せます）',
    });
    if (r) e.preventDefault(); else job?.cancel();
  });
  win.loadURL('cmc://app/');
}

// 画面からの呼び出し。エラーは日本語の文のまま返す
const handle = (ch, fn) => ipcMain.handle(ch, async (_e, ...a) => {
  try { return { ok: true, value: await fn(...a) }; } catch (e) { return { ok: false, error: e.message }; }
});

// 「プログラムから開く」で渡されたファイル。複数選ぶと Windows は 1 つずつ別々に起動するので、少し待ってまとめて渡す
const given = [];
let asked = false, giveTimer;
function give(files) {
  given.push(...files);
  clearTimeout(giveTimer);
  if (given.length) giveTimer = setTimeout(() => { if (asked) send('files', given.splice(0)); }, 400);
}
handle('files:ready', () => { asked = true; give([]); });
// 一覧への登録。exe の場所か版が変わったときだけ書き直す
const canRegister = process.platform === 'win32' && app.isPackaged && !process.env.CMC_USER_DATA;
async function openWith(on) {
  const mark = on ? `${app.getVersion()} ${process.execPath}` : 'off';
  if (!canRegister || settings.openWith === mark) return;
  await openwith.register(on ? process.execPath : null);
  saveSettings({ openWith: mark });
}

handle('version', () => app.getVersion());
handle('updated', () => require('./package.json').updated);
handle('dirty', (v) => { dirty = !!v; });
handle('title', (t) => win.setTitle(String(t)));
handle('dir:list', async (dir) => {
  dir = path.resolve(dir || settings.lastDir || app.getPath('desktop'));
  if (!fs.existsSync(dir)) dir = app.getPath('desktop');
  const items = [];
  for (const d of await fs.promises.readdir(dir, { withFileTypes: true })) {
    if (d.name.startsWith('.') || d.name.startsWith('$')) continue;
    const file = path.join(dir, d.name);
    const kind = d.isDirectory() ? 'dir' : d.name.toLowerCase().endsWith('.cmcproj') ? 'project' : links.isLink(d.name) ? 'link' : media.kindOf(d.name);
    if (!kind) continue;
    try {
      const st = await fs.promises.stat(file);
      items.push({ name: d.name, path: file, kind, size: st.size, mtime: st.mtimeMs });
    } catch { /* 開けない項目は出さない */ }
  }
  const col = new Intl.Collator('ja', { numeric: true });
  items.sort((a, b) => (b.kind === 'dir') - (a.kind === 'dir') || col.compare(a.name, b.name));
  saveSettings({ lastDir: dir });
  return { dir, parent: path.dirname(dir), items };
});
handle('dir:pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], defaultPath: settings.lastDir });
  return r.canceled ? null : r.filePaths[0];
});
handle('media:pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], defaultPath: settings.lastDir, title: '素材を読み込む',
    filters: [{ name: '動画・音声・画像', extensions: ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', 'wmv', 'flv', 'ts', 'mts', 'm2ts', 'mpg', 'mpeg', 'mp3', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'flac', 'wma', 'png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'psd'] }] });
  return r.canceled ? [] : r.filePaths;
});
handle('lut:pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], defaultPath: settings.lastDir, title: 'LUT を読み込む', filters: [{ name: 'LUT（.cube）', extensions: ['cube'] }] }); if (r.canceled) return null;
  const f = r.filePaths[0]; if (fs.statSync(f).size > 60e6) throw new Error('この LUT は大きすぎます'); return { name: path.basename(f).replace(/\.cube$/i, ''), text: fs.readFileSync(f, 'utf8') };
});
handle('media:probe', async (file) => {
  const m = await media.probe(file);
  const cur = playable.get(m.id) || { orig: m.path, file: m.path };
  playable.set(m.id, cur);
  // 変換の前後で URL を変える（同じだと Chromium が変換前のデータを使い回して再生に失敗する）
  const mark = [cur.file !== cur.orig && 'proxy', cur.ver && `v=${cur.ver}`].filter(Boolean).join('&');
  m.src = `/media/${m.id}${mark && `?${mark}`}`;
  hub?.note(m.id, m.path);
  return m;
});
handle('media:proxy', async (id) => {
  const cur = playable.get(id);
  if (!cur) throw new Error('素材が見つかりません');
  cur.file = await media.makeProxy(cur.orig, path.join(app.getPath('userData'), 'proxy'));
  return `/media/${id}?proxy${cur.ver ? `&v=${cur.ver}` : ''}`;
});
// 軽い動画は 1 本ずつ、書き出しの邪魔をしないように作る
const lightDir = () => path.join(app.getPath('userData'), 'light');
let lightLine = Promise.resolve(), lightTurn = 0;
handle('media:light', (id, turn) => {
  lightTurn = Math.max(lightTurn, turn);
  const r = lightLine.then(async () => {
    while (job) await new Promise((k) => setTimeout(k, 1000));
    const cur = playable.get(id);
    if (!cur || turn < lightTurn) return null; // 別のプロジェクトに移った
    cur.light = await media.makeLight(cur.orig, lightDir());
    return `/light/${id}${cur.ver ? `?v=${cur.ver}` : ''}`;
  });
  lightLine = r.catch(() => {});
  return r;
});
let roughLine = Promise.resolve();
handle('media:rough', (id, turn) => {
  const r = roughLine.then(async () => {
    const cur = playable.get(id); if (!cur || job || turn < lightTurn) return null;
    cur.rough = await media.makeRough(cur.orig, lightDir());
    return cur.rough && `/light/${id}?rough${cur.ver ? `&v=${cur.ver}` : ''}`;
  });
  roughLine = r.catch(() => {});
  return r;
});
handle('media:peaks', (file) => media.peaks(file));
handle('media:spectrum', (file) => spectrum(file));

// 最近使ったプロジェクト。新しい順に 10 個
function remember(file) {
  const l = [file, ...(settings.recent || []).filter((f) => f.toLowerCase() !== file.toLowerCase())].slice(0, 10);
  if (JSON.stringify(l) === JSON.stringify(settings.recent)) return;
  saveSettings({ recent: l });
  buildMenu();
}
handle('auto:save', (id, file, project) => autosave.save(id, file, project));
handle('auto:drop', (id) => autosave.drop(id));
handle('auto:list', () => ({ items: autosave.list(), seen: settings.autoSeen }));
handle('auto:load', (id) => autosave.load(id));
handle('auto:seen', (id) => saveSettings({ autoSeen: id }));
const looksFile = () => path.join(app.getPath('userData'), 'looks.json');
handle('looks:get', () => { try { return JSON.parse(fs.readFileSync(looksFile(), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return []; throw new Error('お気に入りを読み込めません'); } });
handle('looks:set', (l) => autosave.writeSafe(looksFile(), JSON.stringify(l)));

handle('caption:models', () => caption.models());
handle('caption:download', (id) => caption.download(id, (p) => tell(p)));
handle('caption:run', (project, ids, opt) => { if (job) throw new Error('書き出しが終わってから試してください'); return caption.transcribe(project, ids, opt, (p) => tell(p)); });
handle('caption:cancel', () => caption.cancel());
handle('trans:state', () => translate.state());
handle('trans:download', () => translate.download((p) => tell(p)));
handle('trans:run', (texts, to) => { if (job) throw new Error('書き出しが終わってから試してください'); return translate.translate(texts, to, (p) => tell(p)); });
handle('trans:cancel', () => translate.cancel());
let told = 0;
function tell(p) { const now = Date.now(); if (now - told > 100) { told = now; send('caption:progress', p); } }

handle('project:open', async (file) => {
  if (!file) {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'CMC プロジェクト', extensions: ['cmcproj'] }] });
    if (r.canceled) return null;
    file = r.filePaths[0];
  }
  let data;
  try { data = JSON.parse(await fs.promises.readFile(file, 'utf8')); } catch { throw new Error('プロジェクトファイルを読み込めません'); }
  remember(file);
  return { path: file, data };
});
handle('project:save', async (file, data) => {
  if (!file) {
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), '無題.cmcproj'), filters: [{ name: 'CMC プロジェクト', extensions: ['cmcproj'] }] });
    if (r.canceled) return null;
    file = r.filePath;
  }
  // 書いている途中で落ちても元のファイルが壊れないようにする
  await autosave.writeSafe(file, JSON.stringify(data, null, 1));
  remember(file);
  return file;
});
handle('voice:list', () => voice.list());
handle('voice:start', (id) => voice.start(id));
handle('voice:synth', (o) => voice.synth(o, path.join(app.getPath('userData'), 'voice')));

handle('fonts:google', () => fonts.googleList());
handle('fonts:preview', (family) => fonts.preview(family));
handle('fonts:download', (family) => fonts.download(family));
handle('fonts:remove', (family) => fonts.remove(family));
handle('fonts:install', (file) => fonts.install(file));
handle('fonts:pick', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], defaultPath: app.getPath('downloads'), title: 'フォントを追加', filters: [{ name: 'フォント・zip', extensions: ['ttf', 'otf', 'ttc', 'zip'] }] });
  return r.canceled ? [] : r.filePaths;
});
// BOOTH は別ウィンドウで開く。ログインや購入は本人が画面で行い、落としたフォントだけを受け取って CMC に入れる
let booth;
handle('fonts:booth', (word, free) => {
  const url = `https://booth.pm/ja/search/${encodeURIComponent(String(word || '').trim() || 'フォント')}${free ? '?max_price=0' : ''}`;
  const open = () => booth.loadURL(url).catch((e) => { if (e.code !== 'ERR_ABORTED') send('fonts:event', { error: 'BOOTH を開けません。ネットの接続を確かめてください' }); });
  if (booth && !booth.isDestroyed()) { booth.show(); booth.focus(); open(); return; }
  booth = new BrowserWindow({ width: 1150, height: 850, title: 'BOOTH', autoHideMenuBar: true, icon: path.join(RENDERER, 'icon.png'), webPreferences: { partition: 'persist:booth', contextIsolation: true, sandbox: true } });
  const wc = booth.webContents, https = (u) => { try { return new URL(u).protocol === 'https:'; } catch { return false; } };
  booth.removeMenu();
  wc.setWindowOpenHandler(({ url }) => { if (https(url)) wc.loadURL(url).catch(() => {}); return { action: 'deny' }; });
  wc.on('will-navigate', (e) => { if (!https(e.url)) e.preventDefault(); });
  // いま開いているサイトがわかるように、題名にホスト名を出す
  booth.on('page-title-updated', (e, t) => { e.preventDefault(); try { booth.setTitle(`${new URL(wc.getURL()).host} - ${t}`); } catch { booth.setTitle(t); } });
  wc.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.alt && (i.key === 'ArrowLeft' || i.key === 'ArrowRight')) { e.preventDefault(); if (i.key === 'ArrowLeft') wc.navigationHistory.goBack(); else wc.navigationHistory.goForward(); } });
  wc.session.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  if (!wc.session.listenerCount('will-download')) wc.session.on('will-download', takeFont);
  booth.on('closed', () => { booth = null; });
  open();
});
function takeFont(e, item) {
  const name = item.getFilename(), ext = path.extname(name).toLowerCase();
  if (!['.zip', '.ttf', '.otf', '.ttc'].includes(ext)) { e.preventDefault(); send('fonts:event', { error: `${name} は zip / ttf / otf ではないので入れられません` }); return; }
  const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'cmc-font-')), file = path.join(dir, `font${ext}`);
  item.setSavePath(file);
  send('fonts:event', { busy: `${name} をダウンロードしています` });
  item.once('done', (_e, state) => {
    try {
      if (state !== 'completed') throw new Error(`${name} をダウンロードできませんでした`);
      send('fonts:event', { added: fonts.install(file, 'BOOTH') });
    } catch (x) { send('fonts:event', { error: x.message }); }
    fs.rmSync(dir, { recursive: true, force: true });
  });
}
handle('confirm', (message, ok) => dialog.showMessageBoxSync(win, { type: 'question', message, buttons: [ok, 'キャンセル'], defaultId: 1, cancelId: 1, noLink: true }) === 0);

// 動きや効果のある動画は、プレビューと同じ合成処理を隠れた画面で動かして書き出す
function startInWindow(project, out, opt, onProgress) {
  const w = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false, backgroundThrottling: false } });
  const from = (e) => e.sender === w.webContents;
  const promise = new Promise((resolve, reject) => {
    w.webContents.ipc.on('job:ready', (e) => { if (from(e)) w.webContents.send('job:start', { project, out, opt, app: __dirname }); });
    w.webContents.ipc.on('job:progress', (_e, p) => onProgress(p));
    w.webContents.ipc.on('job:done', (_e, r) => (r.error ? reject(new Error(r.error)) : resolve(r.value)));
    w.webContents.on('render-process-gone', (_e, d) => reject(new Error(`書き出しの処理が落ちました (${d.reason})`)));
    w.webContents.on('did-fail-load', (_e, _c, d) => reject(new Error(`書き出しの画面を開けません (${d})`)));
    w.loadURL('cmc://app/export.html').catch(reject);
  }).finally(() => { if (!w.isDestroyed()) w.destroy(); });
  return { promise, cancel: () => { if (!w.isDestroyed()) w.webContents.send('job:cancel'); } };
}

// 逆再生・ノイズ除去した素材を作る。steps を順に掛けて、できたファイルの場所を返す
const madeDir = () => path.join(app.getPath('userData'), 'made');
handle('media:made', async (file, steps) => { for (const how of steps) file = await made.make(file, how, madeDir(), (r) => send('made:progress', r)); return file; });
handle('media:loud', (file, a, b) => made.loudness(file, a, b));
handle('mic:save', (bytes) => made.saveMic(bytes, process.env.CMC_USER_DATA ? path.join(app.getPath('userData'), 'mic') : path.join(app.getPath('music'), 'CaramelMovieCreator')));
handle('image:save', async (name, bytes) => {
  const r = await dialog.showSaveDialog(win, { title: '画像の保存先', defaultPath: path.join(settings.exportDir || app.getPath('pictures'), `${name}.png`), filters: [{ name: 'PNG 画像', extensions: ['png'] }] });
  if (r.canceled) return null;
  await fs.promises.writeFile(r.filePath, Buffer.from(bytes)); return r.filePath;
});
handle('export:pick', async (name, format) => {
  const k = FORMATS[format] || FORMATS.mp4;
  const r = await dialog.showSaveDialog(win, { title: '書き出し先', defaultPath: path.join(settings.exportDir || app.getPath('videos'), `${name}.${k.ext}`), filters: [{ name: k.name, extensions: [k.ext] }] });
  if (r.canceled) return null;
  saveSettings({ exportDir: path.dirname(r.filePath) });
  return r.filePath;
});
handle('export:start', async (project, out, opt) => {
  if (job) throw new Error('すでに書き出し中です');
  let last = 0;
  job = (needsCompositor(project, opt) ? startInWindow : startExport)(project, out, opt, (p) => {
    const now = Date.now();
    if (now - last < 100 && p.phase !== 'done') return;
    last = now;
    send('export:progress', p);
    if (win && !win.isDestroyed()) win.setProgressBar(p.ratio);
  });
  try { return await job.promise; } finally { job = null; if (win && !win.isDestroyed()) win.setProgressBar(-1); }
});
handle('export:cancel', () => job?.cancel());
handle('reveal', (file) => shell.showItemInFolder(file));

const mine = openwith.filesIn(process.argv.slice(1), process.cwd());
// 自動テストでは同時に何本も動かすので、CMC_LOCK があるときだけ 1 つに絞る
if ((!process.env.CMC_USER_DATA || process.env.CMC_LOCK) && !app.requestSingleInstanceLock({ files: mine })) app.quit();
else {
  give(mine);
  app.on('second-instance', (_e, _argv, _cwd, more) => { give(more?.files || []); if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    try { settings = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { settings = {}; }
    fonts.init(path.join(app.getPath('userData'), 'fonts'));
    made.prune(madeDir());
    autosave.init(path.join(app.getPath('userData'), 'autosave'));
    caption.init(path.join(app.getPath('userData'), 'whisper'));
    translate.init(path.join(app.getPath('userData'), 'translate'));
    media.pruneLight(lightDir(), 8 * 2 ** 30);
    // 素材が書き換わったら、変換したものを捨てて URL も変える
    const renew = (id) => { const k = playable.get(id); if (k) playable.set(id, { orig: k.orig, file: k.orig, ver: (k.ver || 0) + 1 }); };
    hub = linkhub.init({ handle, send, win: () => win, settings: () => settings, save: saveSettings, playable, renew, version: app.getVersion() });
    setupProtocol();
    buildMenu();
    createWindow();
    if (settings.openWith !== 'off') openWith(true).catch((e) => console.error('「プログラムから開く」に登録できません', e));
  });
  app.on('will-quit', () => { hub?.stop(); voice.stop(); media.stopLight(); caption.cancel(); translate.cancel(); });
  app.on('window-all-closed', () => { job?.cancel(); app.quit(); });
}
