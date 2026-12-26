// 時間の移動・2D カメラ・フォント検索。引数: scrub / camera / font / speed（なければ全部）
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { exportAndCompare, ff } from './compare.mjs';
const require = createRequire(import.meta.url), only = process.argv[2], tag = `v4-${only || 'all'}`;
const out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, `user-${tag}`), lib = path.join(out, `lib-${tag}`);
fs.rmSync(user, { recursive: true, force: true }); for (const d of [user, lib]) fs.mkdirSync(d, { recursive: true });
ff('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=4', '-vf', 'scale=out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-crf', '12', '-g', '250', path.join(lib, 'motion.mp4'));
fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ lastDir: lib }));
const exe = process.env.CMC_EXE;
const e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
const errors = []; let failed = true;
const ok = (m) => console.log('OK', m);
try {
  const w = await e.firstWindow();
  w.on('pageerror', (x) => errors.push(x.message)); w.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await w.waitForSelector('.file'); await w.evaluate(() => __cmc.props.pick('all'));
  const ev = (f, a) => w.evaluate(f, a), seek = (f) => ev((n) => __cmc.player.seek(n), f);
  const cur = () => ev(() => structuredClone(__cmc.app.project.clips.find((c) => c.id === __cmc.app.selection[0])));
  const P = async (x, y) => { const s = await w.locator('#screen').boundingBox(); return [s.x + x * s.width / 1280, s.y + y * s.height / 720]; };
  const drag = async (a, b) => { await w.mouse.move(...await P(...a)); await w.mouse.down(); await w.mouse.move(...await P(...b), { steps: 6 }); await w.mouse.up(); };
  const px = (x, y) => ev(([x, y]) => { const s = document.getElementById('screen'), c = new OffscreenCanvas(1, 1).getContext('2d'); c.drawImage(s, x * s.width / 1280, y * s.height / 720, 1, 1, 0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); }, [x, y]);
  const shot = (n) => w.screenshot({ path: path.join(out, `ui4-${n}.png`) });
  const settle = async (f) => { await seek(f); await w.waitForFunction((n) => __cmc.player.drawnFrame === n, f, { polling: 10 }); };
  await w.dblclick('.file:has-text("motion.mp4")'); await w.waitForFunction(() => __cmc.app.project.clips.length === 1);

  if (!only || only === 'scrub') {
    // 動かしている間も絵が変わり、止めたら必ずそのコマになる。軽い動画の前と後、分割した切れ目、別の素材への移動
    const run = () => ev(async () => {
      const { player } = __cmc, cv = document.getElementById('screen'), s = new OffscreenCanvas(64, 36).getContext('2d', { willReadFrequently: true });
      const look = () => { s.drawImage(cv, 0, 0, 64, 36); return s.getImageData(0, 0, 64, 36).data.join(); };
      let n = 0, last = look(), black = 0; for (let f = 5; f < 115; f++) { player.seek(f); await new Promise((r) => requestAnimationFrame(r)); const l = look(); if (l !== last) { n++; last = l; } if (l.split(',').every((v, i) => i % 4 === 3 || +v < 8)) black++; }
      const t = performance.now(); while (player.drawnFrame !== 114 && performance.now() - t < 3000) await new Promise((r) => requestAnimationFrame(r));
      return { n, black, wait: Math.round(performance.now() - t), drawn: player.drawnFrame };
    });
    await w.waitForFunction(() => __cmc.player.lights.size === 1, null, { timeout: 20000 });
    const url = await ev(() => { const v = [...__cmc.player.lights]; __cmc.player.lights.clear(); return v; });
    let r = await run(); assert.ok(r.n >= 8 && !r.black && r.drawn === 114, JSON.stringify(r)); ok(`軽い動画がまだなくても、動かしている間に絵が変わる ${JSON.stringify(r)}`);
    await ev((v) => { for (const [k, u] of v) __cmc.player.lights.set(k, u); }, url);
    r = await run(); r = await run(); assert.ok(r.n >= 40 && !r.black && r.drawn === 114, JSON.stringify(r)); ok(`軽い動画で、なめらかに変わる ${JSON.stringify(r)}`);
    await ev(() => { const { app, M } = __cmc; app.edit(() => { for (const f of [30, 60, 90]) M.split(app.project, f, []); app.project.clips.filter((c) => c.start === 30 || c.start === 90).forEach((c, i) => { c.in = 3 - i; }); }); });
    r = await run(); assert.ok(r.n >= 40 && !r.black && r.drawn === 114, JSON.stringify(r)); ok(`切れ目をまたいで動かす ${JSON.stringify(r)}`);
    await exportAndCompare(e, w, path.join(out, 'v4-scrub.mp4'), 7); ok('止めたコマは、書き出しと一致');
    // 再生してすぐ止める・動かす、を続けても固まらない
    for (let i = 0; i < 6; i++) { await ev(() => { __cmc.player.seek(20); __cmc.player.play(); }); await w.waitForTimeout(120); await ev(() => { __cmc.player.pause(); }); await settle(10 + i * 17); } ok('再生と移動をくり返す');
    // 保存する内容に、軽い動画のことは入らない
    assert.ok(!(await ev(() => JSON.stringify(__cmc.app.project))).includes('/light/')); ok('プロジェクトには残らない');
  }

  if (!only || only === 'camera') {
    await ev(() => { const { app, M } = __cmc; app.edit(() => { const p = app.project, a = M.addShape(p, 'rect', 0, 1), b = M.addShape(p, 'rect', 0, 2); Object.assign(a, { x: 0, w: 100, h: 100, dur: 120, fill: '#ff0000' }); Object.assign(b, { x: 0, y: 250, w: 100, h: 100, dur: 120, fill: '#0000ff', cam: 0 }); p.clips[0].cam = 50; }); app.select([]); });
    await settle(30); await w.click('#addBtn'); await w.click('[data-act=addCamera]'); let c = await cur(); assert.deepEqual([c.type, c.start, c.dur], ['camera', 0, 120]); assert.equal(await ev(() => __cmc.M.totalFrames(__cmc.app.project)), 120);
    await drag([640, 200], [840, 200]); c = await cur(); assert.ok(Math.abs(c.x + 200) < 3 && Math.abs(c.y) < 1, JSON.stringify([c.x, c.y]));
    await w.waitForTimeout(150); assert.deepEqual(await px(840, 360), [255, 0, 0]); assert.deepEqual(await px(640, 610), [0, 0, 255]); ok('ドラッグで景色が動く。効き 0 のものは画面に固定');
    await w.mouse.move(...await P(640, 200)); for (let i = 0; i < 4; i++) await w.mouse.wheel(0, -100); await w.waitForTimeout(450); c = await cur(); assert.ok(Math.abs(c.scale - 146.4) < 1, c.scale); await w.keyboard.press('Control+z'); c = await cur(); assert.equal(c.scale, 100); ok('ホイールでズーム、1 回で元に戻る');
    // 動かさずにクリックすると、そこのクリップが選べる。カメラ越しでも、つかんだ所が付いてくる
    await w.mouse.click(...await P(840, 360)); c = await cur(); assert.equal(c.fill, '#ff0000');
    await ev(() => { const { app } = __cmc; app.edit(() => { Object.assign(app.project.clips.find((k) => k.type === 'camera'), { x: 0, scale: 200, rotation: 30 }); }); }); await w.waitForTimeout(100);
    await drag([640, 360], [740, 360]); c = await cur(); await w.waitForTimeout(150); assert.deepEqual(await px(740, 360), [255, 0, 0]); assert.ok(Math.abs(Math.hypot(c.x, c.y) - 50) < 2, JSON.stringify([c.x, c.y])); ok('寄って傾けたカメラ越しに、クリップを動かす');
    // ひな形はカメラ用だけ出る
    await ev(() => { const { app } = __cmc; app.edit(() => { Object.assign(app.project.clips.find((k) => k.type === 'camera'), { rotation: 0, scale: 100 }); }); app.select([app.project.clips.find((k) => k.type === 'camera').id]); });
    await w.click('[data-tab]:has-text("動き")'); assert.equal(await w.locator('[data-motion=pop]').isVisible(), false); await settle(60);
    for (const m of ['camR', 'punch', 'quake', 'tilt']) await w.click(`[data-motion=${m}]`); c = await cur(); assert.deepEqual(Object.keys(c.keys).sort(), ['rotation', 'scale', 'shake', 'x']); await settle(63); await shot('camera'); ok('カメラの動きのひな形');
    // カメラを切って、なめらかにつなぐ。グループ・ブラー・文字・切り抜きと一緒に、書き出しと比べる
    await ev(() => { const { app, M, A } = __cmc; app.edit(() => {
      const p = app.project, k = p.clips.find((q) => q.type === 'camera'); k.mblur = true; k.mb = 80;
      const [n] = M.split(p, 80, [k.id]); n.keys = {}; Object.assign(n, { x: 150, y: -60, scale: 160, rotation: -8, tin: { type: 'fade', dur: 20 }, shake: 10, shakeHz: 2 });
      const [s, u] = p.clips.filter((q) => q.type === 'shape'); u.mblur = true; A.setKey(u, 'x', 0, -300); A.setKey(u, 'x', 100, 300);
      const g = M.group(p, [s.id], { px: s.x, py: s.y, pw: 100, ph: 100 }); Object.assign(g, { cam: 150, mask: 'ellipse', maskF: 10, shadow: 60, rotation: 20 });
      const t = M.addText(p, 0, 9); Object.assign(t, { dur: 120, text: 'カメラ', size: 160, y: -180, tin: { type: 'wipeR', dur: 25 } });
      const v = M.addClip(p, p.media[0], 0, 10); Object.assign(v, { matte: true, dur: 120, hue: 120, cam: 80 });
    }); });
    await exportAndCompare(e, w, path.join(out, 'v4-camera.mp4')); ok('カメラ・視差・ゆれ・ブラーが、プレビューと書き出しで一致');
    ff('-i', path.join(out, 'v4-camera.mp4'), '-vf', "select='not(mod(n\\,10))',scale=480:-1,tile=4x3", '-frames:v', '1', path.join(out, 'v4-camera.png'));
  }

  if (!only || only === 'speed') {
    ff('-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=60:d=40', '-f', 'lavfi', '-i', 'sine=f=500:r=48000:d=40', '-vf', 'scale=out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-g', '250', path.join(lib, 'long.mp4'));
    await ev(async (f) => { const { app } = __cmc; app.edit(() => { app.project.clips.length = 0; }); await __cmc.placeFiles([f], 0, 0); app.select([app.project.clips[0].id]); }, path.join(lib, 'long.mp4'));
    await w.waitForFunction(() => __cmc.player.lights.size === 2, null, { timeout: 40000 });
    const speed = async (v) => { const i = w.locator('input[data-opt=speed]'); await i.fill(String(v)); await i.press('Enter'); return cur(); };
    const len = (await cur()).dur; let c = await speed(250); assert.deepEqual([c.speed, c.dur], [250, Math.round(len / 250)]);
    c = await speed(0.02); assert.equal(c.dur, len * 50); c = await speed(1); assert.equal(c.dur, len); ok('250 倍も 0.02 倍も入れられて、1 倍に戻すと元の長さ');
    const play = () => ev(async () => { const { app, player } = __cmc; app.edit(() => {}); player.seek(0); await new Promise((r) => setTimeout(r, 400));
      const s = new OffscreenCanvas(64, 36).getContext('2d', { willReadFrequently: true }), cv = document.getElementById('screen'), t0 = performance.now(); let n = 0, last, lv = 0, black = 0; player.play();
      while (player.playing && performance.now() - t0 < 1500) { await new Promise((r) => requestAnimationFrame(r)); s.drawImage(cv, 0, 0, 64, 36); const d = s.getImageData(0, 0, 64, 36).data; if (d.every((v, i) => i % 4 === 3 || v < 8)) black++; const h = d.join(); if (h !== last) { n++; last = h; } if (performance.now() - t0 > 400) lv = Math.max(lv, ...player.levels()); }
      const sec = (performance.now() - t0) / 1000; player.pause(); return { rate: Math.round(n / sec), black, lv: +lv.toFixed(3) }; });
    for (const [v, sound] of [[8, true], [16, true], [25, false]]) { await speed(v); const r = await play(); assert.ok(r.rate >= 15 && !r.black && (sound ? r.lv > 0.03 : r.lv < 0.001), `${v} 倍 ${JSON.stringify(r)}`); ok(`${v} 倍で再生 ${JSON.stringify(r)}`); }
    // 速さの違うものを並べて書き出し、1 コマずつ比べる（速い経路と、効果つきの経路）
    await speed(16); await ev(() => { const { app, M } = __cmc; app.edit(() => { const p = app.project, a = p.clips[0]; a.dur = 30; let at = 30;
      for (const [s, more] of [[60, {}], [200, { hue: 90 }], [3.3, { hue: 40 }], [0.03, {}], [2, {}]]) { const c = M.addClip(p, p.media.find((m) => m.name === 'long.mp4'), at, a.layer); Object.assign(c, { speed: s, in: 2, dur: s === 200 ? 11 : 24, ...more }); at += c.dur; } }); });
    await exportAndCompare(e, w, path.join(out, 'v4-speed.mp4'), 1); ok('速さを変えたコマが、プレビューと書き出しで一致');
    const vol = (a, b) => { const x = new Float32Array(Uint8Array.from(ff('-i', path.join(out, 'v4-speed.mp4'), '-ss', String(a), '-to', String(b), '-ac', '1', '-f', 'f32le', 'pipe:1')).buffer); return Math.max(...x.map(Math.abs)); };
    const fps = await ev(() => __cmc.app.project.fps); assert.ok(vol(5 / fps, 25 / fps) > 0.03); assert.ok(vol(36 / fps, 60 / fps) < 0.01); ok('書き出しの音も、鳴る速さはプレビューと同じ');
  }

  if (!only || only === 'font') {
    await w.click('#addBtn'); await w.click('[data-act=addText]'); await w.waitForTimeout(150); await w.keyboard.press('Control+Enter'); await w.waitForTimeout(300);
    const names = async (q) => { await w.fill('#fontPick input', q); return w.$$eval('.fprow', (l) => l.map((r) => r.dataset.family)); };
    await w.click('.fontbtn'); await w.waitForFunction(() => document.querySelectorAll('.fprow').length > 50, null, { timeout: 15000 }); const all = await names(''); assert.ok(all.length > 50, `${all.length}`);
    for (const q of ['yu gothic', 'ＹＵ　ＧＯＴＨＩＣ', '游ゴシック', 'yugo thic']) { const l = await names(q); assert.ok(l.length && l.length < all.length && l.some((f) => /Yu Gothic|游ゴシック/.test(f)), `${q}: ${l}`); } ok(`PC のフォント ${all.length} 書体から、英語でも日本語でも探せる`);
    await names('明朝'); await w.waitForTimeout(300); await shot('fontpick');
    await names('impact'); await w.keyboard.press('Enter'); assert.equal((await cur()).font, 'Impact'); assert.equal(await w.locator('#fontPick').count(), 0); assert.equal(await w.textContent('.fontbtn'), 'Impact'); ok('Enter で決まる');
    await w.click('.fontbtn'); await names('arial'); await w.click('.fprow[data-family="Arial"] .star'); await w.click('[data-k=star]'); await names(''); assert.deepEqual(await names(''), ['Arial']); await w.click('[data-k=recent]'); assert.deepEqual(await names(''), ['Impact']); ok('お気に入りと最近');
    assert.equal(await ev(() => __cmc.app.project.clips.length), 2); await names('zzzz'); await names('手書き'); await w.click('#fontPick > button');
    await w.waitForSelector('#fl .font', { timeout: 30000 }); assert.equal(await w.inputValue('#fq'), '手書き'); const n = await w.locator('#fl .font').count(); assert.ok(n > 3); ok(`そのまま Google Fonts を探す（手書き ${await w.textContent('#fn')}）`);
    await w.selectOption('#fc', 'Serif'); await w.fill('#fq', '明朝'); assert.ok(await w.locator('#fl .font').count() > 2); await w.waitForTimeout(1500); await shot('fontsearch'); ok('言語と種類を重ねて絞る');
    // BOOTH は、入れた言葉で検索ページが開く（ページを開くだけ）
    const booth = async (word, free) => { await w.fill('#bq', word); await w.setChecked('#bz', free); await w.click('#fb'); };
    const urls = () => e.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((b) => b.webContents.getURL()).filter((u) => u.includes('booth.pm')));
    const until = async (part) => { for (let i = 0; i < 100; i++) { const u = await urls(); if (u.length === 1 && decodeURIComponent(u[0]).includes(part)) return u[0]; await w.waitForTimeout(150); } throw new Error(`BOOTH が開かない: ${await urls()}`); };
    await w.click('text="BOOTH"'); await booth('手書き フォント', true); assert.ok((await until('/search/手書き フォント')).includes('max_price=0'));
    await booth('筆文字', false); assert.ok(!(await until('/search/筆文字')).includes('max_price')); ok('BOOTH を、入れた言葉で探す');
    await e.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('booth.pm')).destroy());
    await w.click('#fx'); await w.click('.fontbtn'); await w.keyboard.press('Escape'); assert.equal(await w.locator('#fontPick').count(), 0); ok('Esc で閉じる');
  }
  assert.deepEqual(errors, []); failed = false;
} catch (x) {
  await (await e.firstWindow()).screenshot({ path: path.join(out, `fail-${tag}.png`) }).catch(() => {});
  console.error('失敗:', x.stack.split('\n').slice(0, 9).join('\n'), errors);
} finally { await e.evaluate(({ app, dialog }) => { dialog.showMessageBoxSync = () => 0; app.quit(); }).catch(() => {}); await e.close().catch(() => {}); }
process.exit(failed ? 1 : 0);
