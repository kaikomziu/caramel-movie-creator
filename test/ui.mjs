// 本物のアプリを起動し、マウスとキーボードで一通り操作する（先に npm test で素材を作っておく）
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { findTool } = require('../src/media.js');
const out = path.resolve(import.meta.dirname, 'out');
const user = path.join(out, 'user'); fs.rmSync(user, { recursive: true, force: true }); fs.mkdirSync(user, { recursive: true });
const lib = path.join(out, 'lib'); fs.mkdirSync(lib, { recursive: true });
fs.copyFileSync(path.join(out, '素材 テスト.mp4'), path.join(lib, '素材 テスト.mp4'));
fs.copyFileSync(path.join(out, 'half.png'), path.join(lib, '画像.png'));
execFileSync(findTool('ffmpeg'), ['-v', 'error', '-y', '-i', path.join(lib, '素材 テスト.mp4'), '-c:v', 'mpeg4', '-q:v', '3', '-c:a', 'libmp3lame', path.join(lib, '古い形式.avi')]);
fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ lastDir: lib }));

const exe = process.env.CMC_EXE;
const e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
const errors = [];
let failed = true;
try {
  const w = await e.firstWindow();
  w.on('pageerror', (x) => errors.push(x.message));
  w.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await w.waitForSelector('.file'); await w.evaluate(() => __cmc.props.pick('all'));
  const st = () => w.evaluate(() => { const { app, player } = __cmc; return { frame: player.frame, playing: player.playing, clips: app.project.clips.map((c) => ({ ...c })).sort((a, b) => a.layer - b.layer || a.start - b.start), fps: app.project.fps, w: app.project.width }; });
  const color = (x = 0.9) => w.evaluate((k) => { const c = document.getElementById('screen'); return [...c.getContext('2d').getImageData(c.width * k, c.height * 0.1, 1, 1).data].slice(0, 3); }, x);
  const waitColor = async (want, name, x) => { let c; for (let i = 0; i < 40; i++) { c = await color(x); if (c.every((v, j) => Math.abs(v - want[j]) < 25)) return; await w.waitForTimeout(50); } assert.fail(`${name}: ${c} / 期待 ${want}`); };
  const seek = (f) => w.evaluate((n) => __cmc.player.seek(n), f);
  const ok = (m) => console.log('OK', m);

  await w.dblclick('.file:has-text("素材 テスト.mp4")');
  await w.waitForFunction(() => __cmc.app.project.clips.length === 1);
  let s = await st();
  assert.deepEqual([s.fps, s.w, s.clips[0].dur], [30, 1280, 120]); ok('ダブルクリックで追加し、サイズと fps が動画に合う');
  await waitColor([255, 0, 0], '先頭は赤');
  await seek(45); await waitColor([0, 255, 0], '1.5 秒は緑'); ok('シーク');
  await seek(30); await w.keyboard.press('s'); await seek(60); await w.keyboard.press('s');
  assert.equal((await st()).clips.length, 3); ok('S で分割');

  // 真ん中のクリップを本物のマウスで選んで、詰めて削除
  const box = await w.locator('#tlc').boundingBox();
  const at = (f, l) => w.evaluate(([f, l]) => { const t = __cmc.timeline; return [74 + f * t.ppf - t.box.scrollLeft, 30 + l * 28 + 14 - t.box.scrollTop]; }, [f, l]).then(([x, y]) => [box.x + x, box.y + y]);
  await w.waitForTimeout(100);
  await w.mouse.click(...await at(45, 0));
  await w.keyboard.press('Shift+Delete');
  s = await st(); assert.deepEqual(s.clips.map((c) => [c.start, c.dur]), [[0, 30], [30, 60]]); ok('クリックで選んで、詰めて削除');
  await w.keyboard.press('Control+z'); assert.equal((await st()).clips.length, 3);
  await w.keyboard.press('Control+y'); assert.equal((await st()).clips.length, 2); ok('元に戻す / やり直す');

  // 再生: 切れ目をまたいで青→白に変わり、音が出ていて、時間どおりに終わる
  const wrong = [], total = { n: 0 };
  for (let round = 0; round < 4; round++) {
  await seek(15); await w.waitForTimeout(200);
  const t0 = Date.now(); await w.keyboard.press('Space');
  const seen = [];
  let peak = 0;
  while ((await st()).playing && Date.now() - t0 < 8000) {
    const r = await w.evaluate(() => { const c = document.getElementById('screen'); return { f: __cmc.player.frame, lv: __cmc.player.levels()[0], c: [...c.getContext('2d').getImageData(c.width * 0.9, 20, 1, 1).data].slice(0, 3).map((v) => (v > 128 ? 1 : 0)).join('') }; });
    seen.push(r); peak = Math.max(peak, r.lv); await w.waitForTimeout(4);
  }
  const sec = (Date.now() - t0) / 1000;
  assert.ok(Math.abs(sec - 2.5) < 0.5, `再生時間 ${sec}`); assert.ok(peak > 0.02, `音量 ${peak}`);
  wrong.push(...seen); total.n += seen.length;
  }
  const seen = wrong;
  const want = (f) => (f < 30 ? '100' : f < 60 ? '001' : '111');
  const bad = seen.filter((r) => r.c !== want(r.f));
  console.log(`   ${seen.length} 回見て、期待と違う色 ${bad.length} 回`, bad.slice(0, 6).map((b) => `${b.f}:${b.c}`).join(' '));
  assert.ok(!seen.some((r) => r.c === '010'), '消した緑が映った'); assert.ok(!seen.some((r) => r.c === '000'), '黒が混ざった');
  assert.ok(bad.length < seen.length * 0.12); ok('切れ目をまたいで再生');

  // 端のドラッグ、クリップの移動
  await w.evaluate(() => __cmc.player.seek(0));
  let a = await at(90, 0), b = await at(75, 0);
  await w.mouse.move(a[0] - 3, a[1]); await w.mouse.down(); await w.mouse.move(b[0] - 3, b[1], { steps: 6 }); await w.mouse.up();
  s = await st(); assert.ok(Math.abs(s.clips[1].dur - 45) <= 2, `長さ ${s.clips[1].dur}`); ok('端をドラッグして短くする');
  a = await at(50, 0); b = await at(70, 2);
  await w.mouse.move(...a); await w.mouse.down(); await w.mouse.move(...b, { steps: 8 }); await w.mouse.up();
  s = await st(); assert.equal(s.clips[1].layer, 2); assert.ok(Math.abs(s.clips[1].start - 50) <= 2); ok('別のレイヤーへ移動');
  await w.keyboard.press('Control+z'); await w.keyboard.press('Control+z');

  // 画像を一覧からタイムラインへドラッグ
  await w.mouse.click(...await at(110, 5)); await seek(0);
  await w.dragAndDrop('.file:has-text("画像.png")', '#tlc', { targetPosition: { x: (await at(0, 1))[0] - box.x + 1, y: (await at(0, 1))[1] - box.y } });
  await w.waitForFunction(() => __cmc.app.project.clips.length === 3);
  s = await st(); assert.deepEqual([s.clips[2].layer, s.clips[2].start], [1, 0]); await waitColor([255, 255, 0], '画像が重なる', 0.5); ok('一覧からドラッグして画像を重ねる');
  const sc = w.locator('input[type=number][data-prop=scale]'); await sc.fill('50'); await sc.press('Enter');
  s = await st(); assert.equal(s.clips[2].scale, 50); await waitColor([255, 0, 0], '縮小すると下が見える', 0.5); ok('拡大率を変える');
  await w.waitForTimeout(400);
  await w.screenshot({ path: path.join(out, 'ui.png') });

  // 保存して開き直す
  const proj = path.join(out, 'テスト.cmcproj'), mp4 = path.join(out, 'ui 書き出し.mp4'); fs.rmSync(mp4, { force: true });
  await e.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async (_w, o) => ({ canceled: false, filePath: o.filters[0].extensions[0] === 'mp4' ? f[1] : f[0] }); }, [proj, mp4]);
  await w.keyboard.press('Control+s'); await w.waitForFunction(() => __cmc.app.file);
  await w.evaluate((f) => __cmc.openProject(f), proj);
  assert.equal((await st()).clips.length, 3); ok('保存して開き直す');

  // 書き出し
  await w.keyboard.press('Control+e'); await w.click('#pick'); await w.waitForSelector('#go:enabled'); await w.click('#go');
  await w.waitForSelector('#go:has-text("フォルダを開く")', { timeout: 60000 });
  console.log('  ', await w.textContent('#ptxt'));
  const pr = JSON.parse(execFileSync(findTool('ffprobe'), ['-v', 'error', '-show_streams', '-of', 'json', mp4]));
  assert.deepEqual(pr.streams.map((k) => k.codec_name), ['h264', 'aac']); assert.equal(Number(pr.streams[0].nb_frames), (await st()).clips.reduce((m, c) => Math.max(m, c.start + c.dur), 0)); ok('画面から書き出し');
  await w.click('#no');

  // そのままでは再生できない AVI は変換してプレビュー
  await w.evaluate(() => __cmc.act('new')); await w.waitForFunction(() => !__cmc.app.project.clips.length);
  errors.length = 0;
  await w.dblclick('.file:has-text("古い形式.avi")'); await w.waitForFunction(() => __cmc.app.project.clips.length === 1);
  await waitColor([255, 0, 0], 'AVI の先頭').catch(async () => { await w.waitForTimeout(3000); await waitColor([255, 0, 0], 'AVI の先頭'); }); ok('AVI を変換してプレビュー');
  await e.evaluate(({ dialog }) => { dialog.showMessageBoxSync = () => 0; });
  await w.evaluate(() => __cmc.act('new')); await w.waitForFunction(() => !__cmc.app.project.clips.length);
  await w.dblclick('.file:has-text("古い形式.avi")'); await w.waitForFunction(() => __cmc.app.project.clips.length === 1);
  await seek(75); await waitColor([0, 0, 255], '2 回目の AVI'); ok('同じ AVI をもう一度読み込む');
  assert.deepEqual(errors.filter((x) => !/media|Failed to load/i.test(x)), []);
  failed = false;
} catch (x) {
  await (await e.firstWindow()).screenshot({ path: path.join(out, 'fail.png') }).catch(() => {});
  console.error('失敗:', x.message, errors);
} finally {
  await e.evaluate(({ app }) => app.exit(0)).catch(() => {});
}
process.exit(failed ? 1 : 0);
