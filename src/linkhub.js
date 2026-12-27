// ほかのソフトとの連携のうち、メイン側の窓口をまとめたもの。中身は links.js・obs.js・mcp.js・voice.js
const { dialog, safeStorage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const links = require('./links');
const { Obs } = require('./obs');
const mcp = require('./mcp');
const voice = require('./voice');
const aques = require('./aques');
const { writeSafe } = require('./autosave');

const FILES = { // 書き出す形式: [題名, 選べる形式]
  aviutl: ['AviUtl2 へ書き出す', [{ name: 'AviUtl2 オブジェクト', extensions: ['object'] }, { name: 'AviUtl2 プロジェクト', extensions: ['aup2'] }]],
  fcpxml: ['DaVinci Resolve などへ書き出す', [{ name: 'FCPXML', extensions: ['fcpxml'] }]],
  srt: ['字幕を書き出す', [{ name: '字幕（SRT）', extensions: ['srt'] }]],
};
const READS = {
  aviutl: ['AviUtl2 から読み込む', [{ name: 'AviUtl2', extensions: ['aup2', 'object'] }]],
  fcpxml: ['DaVinci Resolve などから読み込む', [{ name: 'FCPXML', extensions: ['fcpxml', 'fcpxmld', 'xml'] }]],
  srt: ['字幕を読み込む', [{ name: '字幕', extensions: ['srt', 'vtt'] }]],
};
// パスワードや合言葉は、Windows のこのユーザーでしか読めない形にして保存する
const seal = (s) => { if (!s) return ''; if (!safeStorage.isEncryptionAvailable()) throw new Error('この環境では、パスワードを安全に保存できません'); return safeStorage.encryptString(s).toString('base64'); };
const unseal = (s) => { try { return s ? safeStorage.decryptString(Buffer.from(s, 'base64')) : ''; } catch { return ''; } };

// h: { handle, send, win, settings, save, playable, version }
function init(h) {
  const { handle, send, save } = h, S = () => h.settings();
  // ---- 受け渡しのファイル
  handle('link:pick', async (kind) => { const [title, filters] = READS[kind], r = await dialog.showOpenDialog(h.win(), { title, filters, properties: ['openFile'], defaultPath: S().linkDir }); if (r.canceled) return null; save({ linkDir: path.dirname(r.filePaths[0]) }); return links.readLink(r.filePaths[0]); });
  handle('link:read', (file) => links.readLink(String(file)));
  handle('link:where', async (kind, name) => { const [title, filters] = FILES[kind], r = await dialog.showSaveDialog(h.win(), { title, filters, defaultPath: path.join(S().linkDir || require('electron').app.getPath('documents'), `${name}.${filters[0].extensions[0]}`) }); if (r.canceled) return null; save({ linkDir: path.dirname(r.filePath) }); allowed = r.filePath; return r.filePath; });
  let allowed = null; // 保存の画面で本人が選んだ場所にだけ書く
  handle('link:write', async (file, text) => { if (file !== allowed) throw new Error('保存する場所を選び直してください'); allowed = null; await writeSafe(file, text); });

  // ---- 外部ソフト
  const changes = new links.Changes((id) => { h.renew(id); send('link:changed', id); });
  handle('apps:list', () => links.apps(S().apps || []).map(({ id, name, kinds, own }) => ({ id, name, kinds, own })));
  handle('apps:open', async (app, id) => {
    const a = links.apps(S().apps || []).find((k) => k.id === app), m = h.playable.get(id);
    if (!a || !m) throw new Error('ソフトか素材が見つかりません');
    if (!fs.existsSync(m.orig)) throw new Error('素材のファイルが見つかりません');
    changes.note(id, m.orig); await links.openIn(a, m.orig); changes.opens(id);
  });
  handle('apps:add', async () => {
    const r = await dialog.showOpenDialog(h.win(), { title: '素材を開くソフトを選ぶ', properties: ['openFile'], defaultPath: process.env.ProgramFiles, filters: [{ name: 'ソフト', extensions: ['exe'] }] });
    if (r.canceled) return;
    const exe = r.filePaths[0]; save({ apps: [...(S().apps || []).filter((a) => a.exe !== exe), { name: path.basename(exe, path.extname(exe)), exe }] });
  });
  handle('apps:remove', (id) => save({ apps: (S().apps || []).filter((a) => `own:${a.exe}` !== id) }));

  // ---- フォルダーの見張り
  const folder = new links.Folder((files) => send('link:new', files));
  const watch = () => { try { folder.set(S().watchDir || null); return { dir: folder.dir }; } catch { return { dir: S().watchDir, error: 'フォルダーを開けません' }; } };
  handle('watch:get', () => ({ dir: S().watchDir || null }));
  handle('watch:pick', async () => { const r = await dialog.showOpenDialog(h.win(), { title: '見張るフォルダーを選ぶ', properties: ['openDirectory'], defaultPath: S().watchDir || S().lastDir }); if (r.canceled) return { dir: S().watchDir || null }; save({ watchDir: r.filePaths[0] }); return watch(); });
  handle('watch:off', () => { save({ watchDir: null }); return watch(); });

  // ---- OBS
  const obs = new Obs((s) => send('obs', s));
  handle('obs:get', () => ({ state: obs.state, port: S().obs?.port || 4455, saved: !!S().obs?.password, used: !!S().obs }));
  handle('obs:connect', async (port, password) => { // password が null なら、覚えているものを使う
    port = Number(port) || S().obs?.port || 4455; if (!(port > 0 && port < 65536)) throw new Error('ポートは 1〜65535 です');
    const p = password ?? unseal(S().obs?.password); await obs.connect(port, p); save({ obs: { port, password: seal(p) } }); return obs.state;
  });
  handle('obs:record', (on) => obs.record(!!on));
  handle('obs:close', (forget) => { obs.close(); if (forget) save({ obs: undefined }); });

  // ---- 読み上げソフト
  handle('voice:own', () => S().engines || []);
  handle('voice:aques', () => ({ exe: aques.find(), voices: aques.voices()?.length || 0 }));
  handle('voice:aquesPick', async () => {
    const r = await dialog.showOpenDialog(h.win(), { title: 'AquesTalkPlayer.exe を選ぶ', properties: ['openFile'], filters: [{ name: 'AquesTalkPlayer', extensions: ['exe'] }] }); if (r.canceled) return false;
    if (!/^aquestalkplayer\.exe$/i.test(path.basename(r.filePaths[0]))) throw new Error('AquesTalkPlayer.exe を選んでください');
    save({ aques: r.filePaths[0] }); aques.setExe(r.filePaths[0]); return true;
  });
  handle('voice:exe', async () => { const r = await dialog.showOpenDialog(h.win(), { title: 'エンジンの exe（run.exe など）を選ぶ', properties: ['openFile'], filters: [{ name: 'ソフト', extensions: ['exe'] }] }); return r.canceled ? null : r.filePaths[0]; });
  handle('voice:add', async ({ name, url, exe }) => {
    let u; try { u = new URL(/^https?:/.test(url) ? url : `http://${url}`); } catch { throw new Error('場所の書き方が正しくありません（例: http://127.0.0.1:50021）'); }
    if (!/^https?:$/.test(u.protocol)) throw new Error('場所は http:// で始めてください');
    name = String(name || '').trim().slice(0, 40); if (!name) throw new Error('名前を入れてください');
    const at = u.origin, id = links.engineId(at), n = exe ? 0 : await voice.test(at); // exe があれば、あとから起動できる
    save({ engines: [...(S().engines || []).filter((e) => e.id !== id), { id, name, url: at, ...(exe && { exe }) }] }); voice.setOwn(S().engines); return n;
  });
  handle('voice:remove', (id) => { save({ engines: (S().engines || []).filter((e) => e.id !== id) }); voice.setOwn(S().engines); });

  // ---- AI からの操作
  let server = null, n = 0; const waits = new Map();
  const ask = (name, args) => new Promise((res, rej) => {
    const id = ++n, t = setTimeout(() => { waits.delete(id); rej(new Error('CMC から返事がありません')); }, 120000);
    waits.set(id, (r) => { clearTimeout(t); waits.delete(id); if (r.error) rej(new Error(r.error)); else res(r.value); });
    send('mcp:call', { id, name, args });
  });
  handle('mcp:reply', (id, r) => waits.get(id)?.(r));
  const state = () => ({ on: !!server, port: S().mcp?.port || 4793, token: unseal(S().mcp?.token) });
  async function start() {
    server?.close(); server = null;
    if (!S().mcp?.on) return;
    let token = unseal(S().mcp.token); if (!token) { token = mcp.newToken(); save({ mcp: { ...S().mcp, token: seal(token) } }); }
    server = await mcp.serve({ port: S().mcp.port || 4793, token, version: h.version, ask, guide: '動画編集ソフト CaramelMovieCreator の、いま開いているプロジェクトを見て編集する。まず get_project で全体を見る。時間は秒、位置は画面の中心が 0 の px。編集したら see_frame で見た目を確かめる。1 回の呼び出しが「元に戻す」1 回分になる。' });
  }
  handle('mcp:get', state);
  handle('mcp:set', async ({ on, port, renew }) => {
    port = Number(port) || 4793; if (!(port > 1023 && port < 65536)) throw new Error('ポートは 1024〜65535 です');
    save({ mcp: { ...S().mcp, on: !!on, port, ...(renew && { token: '' }) } });
    try { await start(); } catch (e) { save({ mcp: { ...S().mcp, on: false } }); throw e; }
    return state();
  });

  voice.setOwn(S().engines || []); aques.setExe(S().aques); watch(); start().catch((e) => console.error('AI からの操作を始められません', e.message));
  return { focus: () => changes.check(), note: (id, file) => changes.note(id, file), stop: () => { changes.stop(); folder.set(null); obs.close(); server?.close(); } };
}
module.exports = { init };
