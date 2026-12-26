// 連携を画面から操作する。引数: files（受け渡し・外部編集・見張り）/ face（PSD 立ち絵）/ ai（MCP・読み上げソフト）
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { ff } from './compare.mjs';
import { face, makePsd } from './psd-make.mjs';
const require = createRequire(import.meta.url), only = process.argv[2] || 'files', out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, `user-link-${only}`), lib = path.join(out, `lib-link-${only}`), seen = path.join(lib, '見張り');
fs.rmSync(user, { recursive: true, force: true }); fs.rmSync(lib, { recursive: true, force: true }); for (const d of [user, lib, seen]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ lastDir: lib, ...(only === 'files' && { apps: [{ name: '検査用', exe: process.execPath }] }) }));
const exe = process.env.CMC_EXE, errors = []; let failed = true, e, w; const ok = (m) => console.log('OK', m), f = (n) => path.join(lib, n);
async function launch() {
  e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
  w = await e.firstWindow(); w.on('pageerror', (x) => errors.push(x.message)); w.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); await w.waitForSelector('.file, #files .empty'); await w.evaluate(() => __cmc.props.pick('all'));
}
const clips = () => w.evaluate(() => structuredClone(__cmc.app.project.clips)), msg = () => w.textContent('#stMsg'), says = (t) => w.waitForFunction((t) => document.getElementById('stMsg').textContent.includes(t), t, { timeout: 15000 }), shot = (n) => w.screenshot({ path: path.join(out, `link-${n}.png`) });
const act = (id) => w.evaluate((id) => __cmc.act(id), id), pick = (open, save) => e.evaluate(({ dialog }, [o, s]) => { dialog.showOpenDialog = async () => ({ canceled: !o, filePaths: [o] }); dialog.showSaveDialog = async () => ({ canceled: !s, filePath: s }); dialog.showMessageBoxSync = () => 0; }, [open, save]);
const settle = async (n) => { await w.evaluate((n) => { __cmc.player.drawnFrame = -1; __cmc.app.seek(n); }, n); await w.waitForFunction((n) => __cmc.player.drawnFrame === n, n, { polling: 10 }); };
const at = (x, y) => w.evaluate(([x, y]) => { const c = document.getElementById('screen'), k = c.width / __cmc.app.project.width; return [...c.getContext('2d').getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3); }, [x, y]);
const close = (a, b, d = 24) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= d), `${a} と ${b}`), noDialog = () => w.waitForFunction(() => !document.getElementById('dlg').open);

async function files() {
  ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=6', '-f', 'lavfi', '-i', 'sine=440:d=6', '-pix_fmt', 'yuv420p', '-shortest', f('動画.mp4')); ff('-f', 'lavfi', '-i', 'color=red:s=320x180', '-frames:v', '1', f('絵.png'));
  await launch(); await pick(); await w.evaluate(([a, b]) => __cmc.placeFiles([a], 0, 0).then(() => __cmc.placeFiles([b], 30, 1)), [f('動画.mp4'), f('絵.png')]);
  await w.evaluate(() => { const { app, M } = __cmc; app.edit(() => { const t = M.addText(app.project, 10, 2); t.text = '題名'; t.glow = 50; M.addCaptions(app.project, [{ start: 1, end: 2, text: '字幕です' }], 3); }); }); const before = await clips(); assert.equal(before.length, 4);
  for (const [out, into, name] of [['toAviutl', 'fromAviutl', '作品.aup2'], ['toFcpxml', 'fromFcpxml', '作品.fcpxml']]) {
    await pick(null, f(name)); await act(out); await w.waitForSelector('#ls .lost'); assert.match(await w.textContent('#ls'), name.endsWith('2') ? /光る/ : /文字の縁/); if (name.endsWith('2')) await shot('lost'); await w.click('[data-close]');
    await pick(f(name)); await act(into); await w.waitForSelector('[value=new]'); await shot(into); await w.click('[value=new]'); await w.click('#ok'); await noDialog(); await says('読み込みました'); const c = await clips();
    assert.deepEqual(c.filter((k) => k.type !== undefined || k.mediaId).map((k) => [k.start, k.dur]).sort().join('|'), before.map((k) => [k.start, k.dur]).sort().join('|')); const p = await w.evaluate(() => { const { width, height, fps, media } = __cmc.app.project; return { width, height, fps, miss: media.filter((m) => m.missing).length }; }); assert.deepEqual(p, { width: 640, height: 360, fps: 30, miss: 0 }); await settle(40); close(await at(320, 100), [255, 0, 0], 60); ok(`${name} に書いて、開き直すと同じ並び`);
  }
  await pick(null, f('作品.object')); await act('toAviutl'); await w.waitForSelector('#rv'); await w.click('[data-close]'); fs.renameSync(f('絵.png'), f('別名.png')); await pick(f('作品.object')); await settle(0); await act('fromAviutl'); await w.waitForSelector('#ok'); assert.match(await w.textContent('#ls'), /見つからない素材.*絵\.png/s); await w.click('#ok'); await says('見つかりません'); assert.equal((await clips()).length, 8); await w.evaluate(() => __cmc.act('undo')); assert.equal((await clips()).length, 4); ok('いまのタイムラインに足す・見つからない素材・元に戻す'); fs.renameSync(f('別名.png'), f('絵.png'));
  await pick(null, f('字幕.srt')); await act('toSrt'); await says('字幕.srt'); assert.match(fs.readFileSync(f('字幕.srt'), 'utf8'), /題名|字幕です/); const n = (await clips()).length; await w.evaluate((p) => __cmc.placeFiles([p], 0, 0), f('字幕.srt')); await says('個入れました'); assert.ok((await clips()).length > n); ok('字幕ファイルの書き出しと読み込み');
  // 外部ソフト: 書き換わったら絵が変わる
  await w.evaluate(() => { const p = __cmc.app.project, id = p.media.find((m) => m.name === '絵.png').id; __cmc.app.edit(() => { p.clips = p.clips.filter((c) => c.mediaId === id); }); }); await settle(40); close(await at(320, 180), [255, 0, 0], 12);
  await w.click('#mediaList .row:has-text("絵.png")', { button: 'right' }); await shot('menu'); assert.match(await w.textContent('#ctx'), /検査用 で編集/); await w.click('#ctx button:has-text("検査用")'); await says('検査用 で開きました'); ff('-f', 'lavfi', '-i', 'color=blue:s=320x180', '-frames:v', '1', f('絵.png')); await says('変更を反映'); await settle(40); close(await at(320, 180), [0, 0, 255], 12); ok('外部ソフトで上書きすると、絵が変わる');
  // 見張り
  await pick(seen); await act('watch'); await w.click('#pk'); await w.waitForFunction(() => document.getElementById('dr').textContent.includes('見張り')); await shot('watch'); await w.click('dialog .primary'); fs.copyFileSync(f('動画.mp4'), path.join(seen, '新しい.mp4')); await w.waitForSelector('#mediaList .row:has-text("新しい.mp4")', { timeout: 15000 }); ok('見張っているフォルダーに増えたものが素材に入る');
  await act('obs'); await w.waitForSelector('#cn'); await w.fill('#pt', '9'); await w.click('#cn'); await w.waitForFunction(() => document.getElementById('er').textContent.includes('つながりません')); await shot('obs'); await w.click('dialog .primary'); ok('OBS が動いていないときの案内');
  await act('apps'); await w.waitForSelector('#add'); await shot('apps'); await w.click('dialog .primary');
}
async function faces() {
  fs.writeFileSync(f('顔.psd'), face(1)); const talk = f('声.wav'); ff('-f', 'lavfi', '-i', "aevalsrc='0.6*sin(1500*t)*gt(t,1)*lt(t,2)':d=3:s=48000", talk);
  await launch(); await pick(); await w.evaluate(async ([a, b]) => { const { app } = __cmc; app.project.width = app.project.height = 200; app.project.fps = 30; await __cmc.placeFiles([a], 0, 0); await __cmc.placeFiles([b], 0, 1); app.edit(() => { const c = app.project.clips[0]; c.dur = 90; c.blink = 0; c.talk = 'layer:1'; }); }, [f('顔.psd'), talk]);
  await w.waitForFunction(() => document.getElementById('stMsg').textContent.includes('調べ終わりました')); const c = (await clips())[0]; assert.equal(c.mouth[2], '!口/*あ'); assert.equal(c.eyes[1], '!目/*閉じ'); ok('口と目を名前から当てる');
  await settle(15); close(await at(100, 150), [0, 0, 255]); close(await at(100, 65), [255, 255, 255]); close(await at(20, 20), [250, 210, 170]); close(await at(20, 185), [125, 105, 85]); await settle(45); close(await at(100, 150), [255, 0, 0]); await settle(80); close(await at(100, 150), [0, 0, 255]); ok('声が鳴っている間だけ口が開く');
  await w.evaluate((id) => __cmc.app.select([id]), c.id); await w.waitForSelector('.face .layers input'); await w.click('.face input[data-layer="帽子"]'); await settle(15); close(await at(100, 5), [255, 0, 255]); await w.click('.face .lay:has-text("目") .fold'); await w.click('.face input[data-layer="!目/*閉じ"]'); await settle(15); close(await at(100, 65), [0, 0, 0]); await shot('face'); ok('レイヤーを切り替えて表情を変える');
  await w.evaluate(() => { __cmc.act('undo'); }); await settle(15); close(await at(100, 65), [255, 255, 255]);
  await w.evaluate(() => __cmc.app.edit(() => { __cmc.app.project.clips[0].blink = 1; })); let shut = 0; for (let i = 0; i < 90; i += 2) { await settle(i); if ((await at(100, 65))[0] < 60) shut++; } assert.ok(shut >= 3 && shut <= 10, `閉じたコマ ${shut}`); ok(`まばたき（45 コマのうち ${shut} コマ）`);
  // 書き出しも同じ絵になるか
  await w.evaluate(() => __cmc.app.edit(() => { __cmc.app.project.clips[0].blink = 0; })); const mp4 = f('出力.mp4'); await w.evaluate((o) => cmc.call('export:start', JSON.parse(JSON.stringify(__cmc.app.project)), o, { quality: 'high', encoder: 'cpu' }), mp4);
  const px = (n) => { const raw = f(`${n}.rgb`); ff('-i', mp4, '-vf', `select=eq(n\\,${n}),crop=2:2:100:150`, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', raw); return [...fs.readFileSync(raw).subarray(0, 3)]; }; close(px(15), [0, 0, 255], 40); close(px(45), [255, 0, 0], 40); ok('書き出しでも口が動く');
  // 書き換わったとき
  fs.writeFileSync(f('顔.psd'), makePsd(200, 200, [{ name: '体', x: 0, y: 0, w: 200, h: 200, color: [10, 200, 10] }])); await e.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].emit('focus')); await says('変更を反映'); await settle(45); close(await at(100, 100), [10, 200, 10]); ok('PSD が書き換わると、絵も変わる');
}
async function ai() {
  ff('-f', 'lavfi', '-i', 'color=red:s=640x360:r=30:d=6', '-f', 'lavfi', '-i', 'sine=440:d=6', '-pix_fmt', 'yuv420p', '-shortest', f('赤.mp4'));
  const wav = f('v.wav'); ff('-f', 'lavfi', '-i', 'sine=300:d=1', wav); // 偽の読み上げソフト
  const eng = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); q.resume(); if (u.pathname === '/speakers') r.end(JSON.stringify([{ name: 'テスト話者', styles: [{ id: 7, name: 'ふつう', type: 'talk' }] }])); else if (u.pathname === '/audio_query') r.end('{}'); else if (u.pathname === '/synthesis') r.end(fs.readFileSync(wav)); else r.end('"1"'); }); await new Promise((r) => eng.listen(0, '127.0.0.1', r));
  await launch(); await pick();
  try {
    await act('engines'); await w.waitForSelector('#ur'); await w.fill('#nm', '自作エンジン'); await w.fill('#ur', '127.0.0.1:9'); await w.click('#ok'); await w.waitForFunction(() => document.getElementById('er').textContent.includes('つながりません')); await w.fill('#ur', `127.0.0.1:${eng.address().port}`); await w.click('#ok'); await w.waitForSelector('#ls:has-text("自作エンジン")'); await shot('engines'); await w.click('[data-close]'); assert.match(await w.textContent('#who'), /テスト話者/); ok('読み上げソフトを足す');
    await act('ai'); await w.waitForSelector('#on'); assert.equal(await w.isChecked('#on'), false); const port = 20000 + Math.floor(Math.random() * 20000); await w.fill('#pt', String(port)); await w.locator('#pt').blur(); await w.click('#on'); await w.waitForSelector('#how:not([hidden])'); const cmd = await w.inputValue('#cm'), token = /Bearer ([\w-]+)/.exec(cmd)[1]; assert.match(cmd, new RegExp(`127.0.0.1:${port}/mcp`));
    await w.evaluate(() => { document.getElementById('cm').value = 'claude mcp add ...'; }); await shot('ai'); assert.ok(!fs.readFileSync(path.join(user, 'settings.json'), 'utf8').includes(token), '合言葉がそのまま保存されている');
    const rpc = async (method, params, t = token) => { const r = await fetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${t}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); return r.ok ? (await r.json()).result : r.status; }, raw = (name, a = {}) => rpc('tools/call', { name, arguments: a }), call = async (n, a) => { const r = await raw(n, a); assert.ok(!r.isError, r.content[0].text); return r.content[0].type === 'image' ? r.content[0].data : JSON.parse(r.content[0].text); }, bad = async (n, a, re) => { const r = await raw(n, a); assert.ok(r.isError); assert.match(r.content[0].text, re); };
    await bad('add_text', { text: 'x', start: 0, duration: 1 }, /操作中/); await w.click('dialog .primary'); assert.ok((await rpc('tools/list')).tools.length > 12);
    const m = (await call('import_media', { paths: [f('赤.mp4')] })).media[0], c = (await call('add_media_clip', { media: m.id, start: 1, in: 1, duration: 3 })).clips[0]; assert.deepEqual([c.start, c.end, c.layer], [1, 4, 0]);
    const t = (await call('add_text', { text: '題名', start: 1, duration: 2, set: { size: 150, color: '#00ff00' } })).clips[0]; assert.equal(t.layer, 1); await call('set_keyframes', { id: t.id, prop: 'x', keys: [{ t: 0, v: -200 }, { t: 1, v: 0, ease: 'linear' }] }); await call('update_clips', { clips: [{ id: c.id, set: { volume: 40, scale: 50 } }, { id: t.id, start: 1.5 }] }); const g = await call('get_clip', { id: t.id }); assert.deepEqual([g.start, g.keys.x.length], [1.5, 2]);
    const png = Buffer.from(await call('see_frame', { time: 2 }), 'base64'); assert.equal(png.subarray(1, 4).toString(), 'PNG'); fs.writeFileSync(path.join(out, 'link-ai-frame.png'), png); ok('AI から素材・文字・動き・画面の確認');
    const s0 = JSON.stringify(await clips()); await bad('update_clips', { clips: [{ id: c.id, set: { scale: 80 } }, { id: 'ない', start: 1 }] }, /ありません/); await bad('update_clips', { clips: [{ id: c.id, set: { nope: 1 } }] }, /という項目/); await bad('update_clips', { clips: [{ id: c.id, layer: 1 }] }, /別のクリップ/); await bad('add_text', { text: 1, start: 0, duration: 1 }, /形が/); assert.equal(JSON.stringify(await clips()), s0); ok('失敗したら何も変わらない');
    assert.equal((await call('split', { time: 2.5, ids: [c.id] })).clips.length, 1); await call('undo'); assert.equal(JSON.stringify(await clips()), s0); await call('add_subtitles', { lines: [{ start: 0, end: 1, text: 'あ' }, { start: 1, end: 2, text: 'い' }] }); const v = (await call('list_voices')).voices.find((k) => k.name === 'テスト話者'); const l = await call('add_voice', { voice: v.id, lines: ['こんにちは', 'またね'], start: 0 }); assert.equal(l.clips.length, 2); await call('delete_clips', { ids: [l.clips[1].id] }); assert.equal((await call('get_project')).clips.length, 5); ok('AI から分割・元に戻す・字幕・足したソフトの声');
    await act('ai'); await w.waitForSelector('#nw'); await w.click('#nw'); await w.waitForFunction((t) => !document.getElementById('cm').value.includes(t) && document.getElementById('cm').value.includes('Bearer'), token); assert.equal(await rpc('ping'), 401); await w.click('#on'); await w.waitForSelector('#how', { state: 'hidden' }); await assert.rejects(rpc('ping')); ok('合言葉を変える・やめる');
  } finally { eng.closeAllConnections(); eng.close(); }
}
try { await { files, face: faces, ai }[only](); assert.deepEqual(errors, []); failed = false; } catch (x) { console.error('失敗:', x.stack.split('\n').slice(0, 9).join('\n'), errors, await msg().catch(() => '')); await shot(`fail-${only}`).catch(() => {}); } finally { await e?.evaluate(({ app }) => app.exit(0)).catch(() => {}); await e?.close().catch(() => {}); }
process.exit(failed ? 1 : 0);
