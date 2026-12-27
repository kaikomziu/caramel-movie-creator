// 線のぷるぷるを画面から操作し、実際の画像でプレビューと書き出しの両方が揺れることを確かめる
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { exportAndCompare, ff } from './compare.mjs';
const require = createRequire(import.meta.url), out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, 'user-boil'), lib = path.join(out, 'lib-boil');
fs.rmSync(user, { recursive: true, force: true }); for (const d of [user, lib]) fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ lastDir: lib }));
const exe = process.env.CMC_EXE, errors = [], ok = (m) => console.log('OK', m); let failed = true;
const e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
try {
  const w = await e.firstWindow(); w.on('pageerror', (x) => errors.push(x.stack)); w.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); await w.waitForSelector('#files > *');
  const ev = (f, a) => w.evaluate(f, a), cur = () => ev(() => structuredClone(__cmc.app.project.clips[0])), hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
  const settle = async (f) => { await ev((n) => { __cmc.player.pause(); __cmc.player.drawnFrame = -1; __cmc.app.seek(n); }, f); await w.waitForFunction((n) => __cmc.player.drawnFrame === n, f, { polling: 10 }); };
  const edit = (f) => ev(`__cmc.app.edit(() => { const c = __cmc.app.project.clips[0], { A, app } = __cmc; (${f})(c, A, app); })`);
  const pixels = async (f) => { await settle(f); return Buffer.from(await ev(() => { const s = document.getElementById('screen'), d = s.getContext('2d').getImageData(0, 0, s.width, s.height).data; let t = ''; for (let i = 0; i < d.length; i += 8192) t += String.fromCharCode(...d.subarray(i, i + 8192)); return btoa(t); }), 'base64'); };
  const diff = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); return d / a.length; };
  // 白い紙に描いた一枚絵（1920x1080）と、背景が透明な絵
  const draw = async (name, paper) => { const b = await ev(async (paper) => {
    const c = new OffscreenCanvas(1920, 1080), g = c.getContext('2d'); if (paper) { g.fillStyle = '#fffaf0'; g.fillRect(0, 0, 1920, 1080); } g.lineWidth = 9; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#3a2418';
    const P = (d, fill) => { const p = new Path2D(d); if (fill) { g.fillStyle = fill; g.fill(p); } g.stroke(p); };
    if (paper) P('M0 880 Q480 800 960 870 T1920 850', ''); P('M700 420 L740 190 L880 320 Q960 295 1040 320 L1180 190 L1220 420 Q1270 700 960 720 Q650 700 700 420 Z', '#ffd9a8'); P('M770 710 Q720 960 960 965 Q1200 960 1150 710', '#ffd9a8'); P('M840 470 Q860 430 880 470 M1040 470 Q1060 430 1080 470 M910 560 Q935 595 960 560 Q985 595 1010 560'); P('M600 520 L770 540 M600 600 L770 590 M1320 520 L1150 540 M1320 600 L1150 590');
    if (paper) { P('M260 300 Q300 200 400 240 Q500 170 560 270 Q640 300 560 360 L270 360 Q190 340 260 300 Z', '#cfe8f5'); P('M1500 880 L1500 620 M1500 700 Q1420 690 1410 610 M1500 740 Q1590 720 1600 640'); }
    const a = new Uint8Array(await (await c.convertToBlob()).arrayBuffer()); let t = ''; for (const x of a) t += String.fromCharCode(x); return btoa(t);
  }, paper); const f = path.join(lib, name); fs.writeFileSync(f, Buffer.from(b, 'base64')); return f; };
  const pic = await draw('ねこ.png', true), clear = await draw('透明.png', false), before = hash(pic);
  await ev((f) => __cmc.placeFiles([f], 0, 0), pic); await ev(() => { Object.assign(__cmc.app.project, { width: 1920, height: 1080, fps: 30 }); __cmc.app.project.clips[0].dur = 30; __cmc.app.commit(); __cmc.app.select([__cmc.app.project.clips[0].id]); });
  // 画面の canvas は、何度か読み取ると Chromium が描き方を切り替えて絵がごくわずかに変わる。完全に同じかを見るときは、描き方を固定した canvas に描く
  const fixed = async () => Buffer.from(await ev(async () => { const { renderFrame } = await import('/js/compositor.js'), p = __cmc.app.project, g = new OffscreenCanvas(960, 540).getContext('2d', { willReadFrequently: true }), im = new Image(); im.src = p.media[0].src; await im.decode(); renderFrame(g, p, 5, 0.5, () => im); const d = g.getImageData(0, 0, 960, 540).data; let t = ''; for (let i = 0; i < d.length; i += 8192) t += String.fromCharCode(...d.subarray(i, i + 8192)); return btoa(t); }), 'base64');
  const plain = await pixels(5), origin = await fixed();

  // 設定欄から。はじめの値のまま入れるだけで揺れる
  await w.click('[data-group=fx]'); const box = w.locator('details[data-name="線のぷるぷる"]'); if (!await box.evaluate((d) => d.open)) await box.locator('summary').click();
  assert.equal(await box.locator('[data-opt=blN]').inputValue(), '4'); await box.locator('[data-opt=boil]').click(); let c = await cur(); assert.equal(c.boil, true); ok('設定欄で入れられる（30fps なら間隔は 4 コマ）');
  const f = []; for (let i = 0; i < 13; i++) f.push(await pixels(i)); const step = f.slice(1).map((b, i) => +diff(f[i], b).toFixed(3)); console.log('   となりのコマとの差', step.join(' '), '/ 元の絵との差', diff(plain, f[0]).toFixed(2));
  step.forEach((d, i) => assert.ok((i + 1) % 4 ? d === 0 : d > 0.3, `${i + 1} コマ目 ${d}`)); assert.equal(diff(f[0], f[12]), 0); ok('4 コマは完全に止まり、次のコマで形が切り替わる。3 つの形をくり返す');
  const S = await ev(() => { const s = document.getElementById('screen'); return [s.width, s.height]; }), dark = (b) => { let n = 0; for (let x = 0; x < S[0]; x++) for (const y of [0, S[1] - 1]) if (b[(y * S[0] + x) * 4] < 200) n++; return n; };
  await edit((c) => { c.blA = 100; }); for (const i of [0, 4, 8]) assert.equal(dark(await pixels(i)), 0); await edit((c) => { c.blA = 20; }); ok('いちばん強くしても、画面の端に黒いすき間が出ない');
  for (const i of [0, 4, 8]) { await settle(i); await w.locator('#screen').screenshot({ path: path.join(out, `boil-pose${i / 4}.png`) }); } await w.screenshot({ path: path.join(out, 'boil-ui.png') });

  // 強さ・細かさ・間隔が効く
  const base = await pixels(0), set = async (id, v) => { const i = box.locator(`input[type=number][${id === 'blN' ? 'data-opt' : 'data-prop'}=${id}]`); await i.fill(String(v)); await i.press('Enter'); };
  await set('blA', 60); const strong = await pixels(0); assert.ok(diff(plain, strong) > diff(plain, base) * 1.6); await set('blA', 20); await set('blF', 90); assert.ok(diff(base, await pixels(0)) > 0.3); await set('blF', 50); await set('blN', 2); assert.equal(diff(await pixels(0), await pixels(1)), 0); assert.ok(diff(await pixels(1), await pixels(2)) > 0.3); c = await cur(); assert.deepEqual([c.blA, c.blF, c.blN], [20, 50, 2]); ok('強さ・細かさ・切り替え間隔を変えられる');
  assert.ok(diff(origin, await fixed()) > 0.3); await box.locator('[data-opt=boil]').click(); assert.equal(diff(origin, await fixed()), 0); assert.ok(diff(plain, await pixels(5)) < 0.15); await ev(() => __cmc.act('undo')); assert.equal((await cur()).boil, true); await box.locator('.back').click(); c = await cur(); assert.deepEqual([!!c.boil, c.blN], [false, undefined]); ok('切ると元の絵と完全に同じ。元に戻すボタンも効く');

  // 指での操作: 小さい窓でも、触って入・切とスライダーを動かせる
  await e.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1000, 620)); await w.waitForFunction(() => innerWidth <= 1000); const cdp = await w.context().newCDPSession(w); await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }), sw = box.locator('[data-opt=boil]'); await sw.scrollIntoViewIfNeeded(); let r = await sw.boundingBox(); await touch('touchStart', r.x + r.width / 2, r.y + r.height / 2); await touch('touchEnd'); await w.waitForFunction(() => __cmc.app.project.clips[0].boil === true);
  const sl = box.locator('input[type=range][data-prop=blA]'); await sl.scrollIntoViewIfNeeded(); r = await sl.boundingBox(); const y = r.y + r.height / 2; await touch('touchStart', r.x + r.width * 0.2, y); for (const k of [0.3, 0.45, 0.6, 0.7]) await touch('touchMove', r.x + r.width * k, y); await touch('touchEnd'); await w.waitForFunction(() => __cmc.app.project.clips[0].blA > 50); await w.screenshot({ path: path.join(out, 'boil-small.png') }); await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await e.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1500, 900)); ok('小さい窓で、指でも入れられて、スライダーも動く');

  // 書き出し。全部のコマをプレビューと比べ、書き出した動画そのものが揺れていることも見る
  await edit((c) => { c.blA = 20; delete c.blN; }); const mp4 = path.join(out, 'boil.mp4'); await exportAndCompare(e, w, mp4, 1, 4); const raw = ff('-i', mp4, '-vf', 'scale=960:540,format=gray', '-f', 'rawvideo', 'pipe:1'), n = 960 * 540, at = (i) => raw.subarray(i * n, (i + 1) * n), gaps = Array.from({ length: 12 }, (_, i) => +diff(at(i), at(i + 1)).toFixed(2)); console.log('   書き出した動画の、となりのコマとの差', gaps.join(' ')); gaps.forEach((d, i) => assert.ok((i + 1) % 4 ? d < 0.25 : d > 0.5, `${i + 1} コマ目 ${d}`)); ff('-i', mp4, '-vf', 'select=eq(n\\,0)+eq(n\\,4)+eq(n\\,8),scale=960:-1,tile=1x3', '-frames:v', '1', path.join(out, 'boil-mp4.png')); ok('書き出した動画も同じコマで揺れ、プレビューと同じ絵');

  // ほかの機能と重ねる: 透明な絵・切り抜き・立体・グロー・動き・文字・図形
  await ev((f) => __cmc.placeFiles([f], 0, 1), clear); await ev(() => { const { app, A, M } = __cmc, p = app.project; app.edit(() => {
    const [, b] = p.clips; Object.assign(b, { boil: true, blA: 40, dur: 30, scale: 60, ry: 25, cropL: 10, glow: 20, mblur: true }); A.setKey(b, 'x', 0, -300); A.setKey(b, 'x', 29, 300);
    const t = M.addText(p, 0, 3); Object.assign(t, { text: 'ぷるぷる', size: 160, y: 380, dur: 30, boil: true, strokeW: 12 }); const s = M.addShape(p, 'rect', 0, 4); Object.assign(s, { w: 300, h: 200, x: 650, y: -350, dur: 30, boil: true, blA: 60 }); }); });
  await settle(9); await w.locator('#screen').screenshot({ path: path.join(out, 'boil-mix.png') }); await exportAndCompare(e, w, path.join(out, 'boil-mix.mp4'), 3, 6); ok('透明な絵・文字・図形・立体・動きと重ねても、書き出しと同じ絵');
  const ms = await ev(async () => { const { renderFrame } = await import('/js/compositor.js'), p = { ...__cmc.app.project, clips: [__cmc.app.project.clips[0]] }, g = new OffscreenCanvas(1920, 1080).getContext('2d'), im = new Image(); im.src = p.media[0].src; await im.decode(); const run = () => { const a = performance.now(); for (let i = 0; i < 40; i++) { renderFrame(g, p, i % 30, 1, () => im); g.getImageData(0, 0, 1, 1); } return (performance.now() - a) / 40; }; run(); return run(); }); console.log(`   1920x1080 で 1 コマ ${ms.toFixed(1)}ms`); assert.ok(ms < 25);
  assert.equal(hash(pic), before); ok('元の画像ファイルは変わらない');
  await ev(() => { __cmc.app.select([__cmc.app.project.clips[0].id]); __cmc.act('boil'); }); assert.equal((await cur()).boil, false); await ev(() => __cmc.act('about')); const about = await w.textContent('dialog[open]'), pk = require('../package.json'); assert.ok(about.includes(pk.version) && about.includes(pk.updated), about); ok(`機能の検索から切り替えられる。版と更新日時は ${pk.version} / ${pk.updated}`);
  assert.deepEqual(errors, []); failed = false; console.log('全部通りました');
} catch (x) { console.error('NG', x.stack.slice(0, 900), errors.slice(0, 4)); try { await (await e.firstWindow()).screenshot({ path: path.join(out, 'boil-ng.png') }); } catch { /* 閉じている */ } } finally { await e.evaluate(({ app }) => app.exit(0)).catch(() => {}); await e.close().catch(() => {}); process.exitCode = failed ? 1 : 0; }
