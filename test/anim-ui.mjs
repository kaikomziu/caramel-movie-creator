// キーフレーム・テキスト・図形・効果・切り替え: 画面操作と、プレビュー / 書き出しの一致を確かめる
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { findTool } = require('../src/media.js');
const out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, 'user2'), lib = path.join(out, 'lib2');
fs.rmSync(user, { recursive: true, force: true }); for (const d of [user, lib]) fs.mkdirSync(d, { recursive: true });
const ff = (...a) => execFileSync(findTool('ffmpeg'), ['-v', 'error', '-y', ...a], { maxBuffer: 1 << 29 });
ff('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=6', '-f', 'lavfi', '-i', 'sine=f=500:r=48000:d=6', '-vf', 'scale=out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-crf', '12', path.join(lib, 'motion.mp4'));
ff('-f', 'lavfi', '-i', 'color=0x00ff00:s=300x300,drawbox=x=100:y=100:w=100:h=100:color=red:t=fill', '-frames:v', '1', path.join(lib, 'green.png'));
fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ lastDir: lib }));
const exe = process.env.CMC_EXE;
const e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
const errors = []; let failed = true;
const ok = (m) => console.log('OK', m);
try {
  const w = await e.firstWindow();
  w.on('pageerror', (x) => errors.push(x.message)); w.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await w.waitForSelector('.file'); await w.evaluate(() => __cmc.props.pick('all'));
  const ev = (f, a) => w.evaluate(f, a);
  const seek = (f) => ev((n) => __cmc.player.seek(n), f);
  const sel = () => ev(() => structuredClone(__cmc.app.project.clips.find((c) => c.id === __cmc.app.selection[0])));
  await w.dblclick('.file:has-text("motion.mp4")'); await w.waitForFunction(() => __cmc.app.project.clips.length === 1);

  // テキストを足して文字を打つ
  await w.click('#addBtn'); await w.click('[data-act=addText]'); await w.waitForSelector('textarea'); await w.waitForTimeout(100);
  await w.keyboard.type('CMC'); await w.keyboard.press('Control+Enter');
  let c = await sel(); assert.deepEqual([c.type, c.text, c.layer], ['text', 'CMC', 1]); ok('T / ボタンでテキストを追加して入力');
  // 入力中に声やフォントの一覧が届いても、欄を作り直さない。出たら新しい一覧になる
  await w.click('textarea[data-opt=text]'); await w.keyboard.press('End');
  await ev(() => { __cmc.app.voicesReady(); __cmc.props.setFonts(['検査用フォント']); }); await w.keyboard.type('!'); assert.equal((await sel()).text, 'CMC!');
  await w.keyboard.press('Backspace'); await w.keyboard.press('Control+Enter'); await w.waitForTimeout(50);
  await w.click('.fontbtn'); assert.equal(await w.locator('.fprow[data-family="検査用フォント"]').count(), 1); await w.keyboard.press('Escape'); assert.equal((await sel()).text, 'CMC'); ok('入力中に一覧が届いても文字が消えない');
  await ev(() => __cmc.props.setFonts([]));
  // ◆ を押して値を変えると、キーフレームになる
  await seek(0); await w.click('[data-key=x]'); await seek(60);
  const x = w.locator('input[type=number][data-prop=x]'); await x.fill('300'); await x.press('Enter');
  c = await sel(); assert.deepEqual(c.keys.x.map((k) => [k.t, k.v]), [[0, 0], [60, 300]]);
  await seek(30); assert.equal(Number(await x.inputValue()), 150); ok('◆ を打って、別の時刻で値を変えると動きになる');
  // プレビューでつかんで動かすと、その時刻のキーになる
  await w.waitForTimeout(300); // 画面の大きさが落ち着いてから測る
  const st = await w.locator('#screen').boundingBox(), k = st.width / 1280, P = (a, b) => [st.x + (640 + a) * k, st.y + (360 + b) * k];
  await w.mouse.move(...P(150, 0)); await w.mouse.down(); await w.mouse.move(...P(150, 120), { steps: 5 }); await w.mouse.up();
  c = await sel(); assert.ok(Math.abs(c.y - 120) < 4, `y=${c.y}`); assert.equal(c.keys.x.length, 3); ok('プレビューでドラッグ');
  const bx = await ev(() => { const { app, player } = __cmc; const c = app.project.clips.find((k) => k.id === app.selection[0]); return import('/js/compositor.js').then((m) => m.boxOf(app.project, c, player.frame - c.start)); });
  const corner = P(bx.x - 640 + bx.w / 2, bx.y - 360 + bx.h / 2);
  await w.mouse.move(...corner); await w.mouse.down(); await w.mouse.move(corner[0] + bx.w * k / 2, corner[1] + bx.h * k / 2, { steps: 5 }); await w.mouse.up();
  c = await sel(); assert.ok(Math.abs(c.scale - 200) < 8, `scale=${c.scale}`); ok('角をつかんで拡大');
  // 緩急
  await w.click('[data-tab=ease]'); await w.click('[data-ease=smooth]');
  c = await sel(); assert.deepEqual(c.keys.x[1].e, [0.65, 0, 0.35, 1]);
  const gb = await w.locator('#graph').boundingBox();
  await w.mouse.move(gb.x + gb.width * (0.08 + 0.84 * 0.65), gb.y + gb.height * 0.75); await w.mouse.down(); await w.mouse.move(gb.x + gb.width * 0.3, gb.y + gb.height * 0.2, { steps: 4 }); await w.mouse.up();
  c = await sel(); assert.ok(c.keys.x[1].e[1] > 0.9, JSON.stringify(c.keys.x[1].e)); ok('緩急のひな形とグラフのドラッグ');
  // タイムラインの ◆ を動かして、消す
  const tl = await w.locator('#tlc').boundingBox();
  const kp = (f) => ev((n) => { const t = __cmc.timeline; return [74 + n * t.ppf - t.box.scrollLeft, 30 + 28 + 21]; }, f).then(([a, b]) => [tl.x + a, tl.y + b]);
  await w.mouse.move(...await kp(60)); await w.mouse.down(); await w.mouse.move(...await kp(80), { steps: 5 }); await w.mouse.up();
  c = await sel(); assert.ok(Math.abs(c.keys.x[2].t - 80) <= 1, JSON.stringify(c.keys.x)); ok('タイムラインの ◆ をドラッグ');
  await w.keyboard.press('Delete'); c = await sel(); assert.equal(c.keys.x.length, 2);
  await w.keyboard.press('Control+z'); c = await sel(); assert.equal(c.keys.x.length, 3); ok('◆ を消す / 元に戻す');
  // 動き・図形・切り替え
  await w.click('[data-tab=motion]'); await w.click('[data-motion=type]'); await w.click('[data-motion=float]');
  c = await sel(); assert.ok(c.keys.reveal && c.keys.y); ok('動きのひな形');
  await w.click('#addBtn'); await w.click('#addShape'); await w.click('#ctx button:has-text("星")');
  c = await sel(); assert.equal(c.shape, 'star'); ok('図形を追加');
  await w.click('[data-tab=trans]'); await w.selectOption('#tin', 'zoom'); c = await sel(); assert.deepEqual(c.tin, { type: 'zoom', dur: 15 }); ok('切り替えを選ぶ');
  await w.click('[data-tab=ease]');
  await ev(() => { __cmc.app.edit(() => { const c = __cmc.app.project.clips.find((k) => k.shape); Object.assign(c, { x: -300, y: -120, radius: 0, glow: 60, start: 10 }); }); });
  await ev(() => { const { app } = __cmc; app.select([app.project.clips.find((c) => c.type === 'text').id]); });
  await seek(50); await w.waitForTimeout(400); await w.screenshot({ path: path.join(out, 'ui2.png') });

  // 全部入り: 切り替え 15 種と、効果・速さ・クロマキーなど
  const frames = await ev(async (files) => {
    const { app, M, A } = __cmc;
    const img = await cmc.call('media:probe', files);
    app.edit(() => {
      const p = app.project; p.media.push(img);
      const v = p.clips.find((c) => c.mediaId), types = Object.keys(A.TRANS);
      types.forEach((t, i) => { M.split(p, (i + 1) * 10, [v.id]); });
      const parts = () => p.clips.filter((c) => c.mediaId === v.mediaId).sort((a, b) => a.start - b.start);
      const last = parts().at(-1);
      // 元の動画の先頭側だけで分けたので、並び順に切り替えを付ける
      parts().forEach((c, i) => { if (i) c.tin = { type: types[i - 1], dur: 6 }; if (i % 2) c.in = 1 + i * 0.1; });
      M.setSpeed(p, last, 2); last.tout = { type: 'fade', dur: 8 }; last.dur = 30;
      const total = M.endOf(last);
      for (const c of p.clips) if (c.type) c.dur = Math.min(c.dur, total - c.start);
      const g = M.addClip(p, img, 20, 5); Object.assign(g, { dur: 60, x: 420, y: 200, scale: 40, chroma: '#00ff00', rotation: 20 });
      const s = M.addShape(p, 'rect', 0, 6); Object.assign(s, { dur: total, x: -420, y: 220, w: 260, h: 160, radius: 40, blend: 'screen', shadow: 80, opacity: 80 });
      A.setKey(s, 'rotation', 0, 0); A.setKey(s, 'rotation', total - 1, 200); A.setKey(s, 'blur', 0, 0); A.setKey(s, 'blur', 90, 20);
      const m = M.addClip(p, p.media[0], 0, 7); Object.assign(m, { dur: 100, x: 460, y: -220, scale: 25, cropL: 10, cropB: 20, radius: 50, sat: 40, hue: 90, mosaic: 12, volume: 0, flipH: true });
      return total;
    });
    return M.totalFrames(app.project);
  }, path.join(lib, 'green.png'));
  const mp4 = path.join(out, 'anim.mp4'); fs.rmSync(mp4, { force: true });
  await e.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); dialog.showMessageBoxSync = () => 0; }, mp4);
  await w.keyboard.press('Control+e'); await w.click('#pick'); await w.selectOption('#q', 'high'); await w.waitForSelector('#go:enabled'); await w.click('#go');
  await w.waitForSelector('#go:has-text("フォルダを開く"), #er:not([hidden])', { timeout: 60000 });
  assert.equal(await w.locator('#er').isVisible(), false, await w.textContent('#er')); console.log('  ', await w.textContent('#ptxt')); await w.click('#no');

  const W = 320, H = 180, raw = ff('-i', mp4, '-vf', `scale=${W}:${H}:flags=area:in_color_matrix=bt709,format=rgba`, '-f', 'rawvideo', 'pipe:1');
  assert.equal(raw.length / (W * H * 4), frames, 'フレーム数'); ok(`書き出し ${frames} フレーム`);
  const diff = (a, n) => { let d = 0; const o = n * W * H * 4; for (let i = 0; i < a.length; i++) if (i % 4 !== 3) d += Math.abs(a[i] - raw[o + i]); return d / (W * H * 3); };
  let worst = [0], late = [];
  for (let f = 0; f < frames; f += 2) {
    await ev((n) => { __cmc.player.drawnFrame = -1; __cmc.player.seek(n); }, f);
    await w.waitForFunction((n) => __cmc.player.drawnFrame === n, f, { polling: 10 });
    const b = Buffer.from(await ev(([W, H]) => { const s = document.getElementById('screen'), c = new OffscreenCanvas(W, H), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data; let t = ''; for (let i = 0; i < d.length; i += 8192) t += String.fromCharCode(...d.subarray(i, i + 8192)); return btoa(t); }, [W, H]), 'base64');
    const d = diff(b, f); if (d > worst[0]) { worst = [d, f]; fs.writeFileSync(path.join(out, 'worst.rgba'), Buffer.concat([b, raw.subarray(f * W * H * 4, (f + 1) * W * H * 4)])); }
    if (d > 6) late.push(`${f}:${d.toFixed(1)}`);
  }
  ff('-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H * 2}`, '-i', path.join(out, 'worst.rgba'), path.join(out, 'worst.png'));
  console.log(`   いちばん違うコマ ${worst[1]}: 平均差 ${worst[0].toFixed(2)} / 255`, late.join(' '));
  assert.ok(worst[0] < 6, 'プレビューと書き出しが違う'); ok('プレビューと書き出しが全部のコマで一致');
  const v = ff('-i', mp4, '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1'), rms = (t) => { let s = 0; for (let i = 0; i < 400; i++) s += v.readInt16LE((Math.round(t * 8000) + i) * 2) ** 2; return Math.sqrt(s / 400); };
  assert.ok(rms(1) > 1000 && rms((frames - 1.8) / 30) < rms(1) * 0.35, `音 ${rms(1)} → ${rms((frames - 1.8) / 30)}`); ok('終わりのフェードで音も小さくなる');
  assert.deepEqual(errors, []); failed = false;
} catch (x) {
  await (await e.firstWindow()).screenshot({ path: path.join(out, 'fail2.png') }).catch(() => {});
  console.error('失敗:', x.message, errors);
} finally { await e.evaluate(({ app }) => app.exit(0)).catch(() => {}); }
process.exit(failed ? 1 : 0);
