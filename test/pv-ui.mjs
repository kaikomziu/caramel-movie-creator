// v0.10.0 の機能を画面から操作し、プレビューと書き出しを比べる。引数: beat / deco / flip / draw / burst
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { exportAndCompare, ff } from './compare.mjs';
const require = createRequire(import.meta.url), only = process.argv[2] || 'beat', out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, `user-pv-${only}`), lib = path.join(out, `lib-pv-${only}`);
fs.rmSync(user, { recursive: true, force: true }); for (const d of [user, lib]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ lastDir: lib }));
const exe = process.env.CMC_EXE, errors = [], ok = (m) => console.log('OK', m); let failed = true;
const e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
try {
  const w = await e.firstWindow(); w.on('pageerror', (x) => errors.push(x.message)); w.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await w.waitForSelector('#files > *'); await w.evaluate(() => __cmc.props.pick('all'));
  const ev = (f, a) => w.evaluate(f, a), cur = () => ev(() => structuredClone(__cmc.app.project.clips.find((c) => c.id === __cmc.app.selection[0]))), clips = () => ev(() => structuredClone(__cmc.app.project.clips));
  const settle = async (f) => { await ev((n) => { __cmc.player.drawnFrame = -1; __cmc.app.seek(n); }, f); await w.waitForFunction((n) => __cmc.player.drawnFrame === n, f, { polling: 10 }); };
  const shot = (n) => w.screenshot({ path: path.join(out, `pv-${n}.png`) }), snap = (n) => w.locator('#screen').screenshot({ path: path.join(out, `pv-${n}.png`) });
  const size = () => ev(() => { Object.assign(__cmc.app.project, { width: 1280, height: 720, fps: 30 }); __cmc.app.commit(); dispatchEvent(new Event('resize')); __cmc.act('zoomFit'); });
  const pixels = () => ev(() => { const c = new OffscreenCanvas(320, 180), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(document.getElementById('screen'), 0, 0, 320, 180); return [...g.getImageData(0, 0, 320, 180).data]; });
  const diff = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / (a.length * 0.75);
  const menu = (t) => w.click(`#ctx button:has-text("${t}")`);
  await size();

  if (only === 'beat') {
    const song = path.join(lib, 'song.wav'), b = 60 / 140, at = 0.6, k = (o, st) => `mod(t-${at + o * b},${st * b})`;
    ff('-f', 'lavfi', '-i', `aevalsrc='gte(t,${at})*(0.7*sin(2*PI*60*${k(0, 1)})*exp(-18*${k(0, 1)})+0.3*(random(0)*2-1)*exp(-22*${k(1, 2)})+0.1*(random(1)*2-1)*exp(-60*${k(0, 0.5)}))':s=44100:d=16`, song);
    await ev((f) => __cmc.placeFiles([f], 0, 0), song); await w.waitForFunction(() => __cmc.app.project.clips.length === 1); await size();
    await ev(() => { const { app } = __cmc; app.edit(() => { const c = app.project.clips[0]; c.start = 45; c.in = 1; c.dur = 420; }); app.select([]); });
    await w.keyboard.press('b'); await w.waitForSelector('#dlg #bpm'); await w.waitForFunction(() => document.querySelector('#msg').textContent.includes('BPM'), null, { timeout: 20000 });
    const got = await ev(() => ({ ...__cmc.app.project.beat })), one = 60 / 140, e0 = (((got.at - (45 / 30 - 1 + at)) % one) + one * 1.5) % one - one / 2; assert.equal(got.bpm, 140); assert.ok(Math.abs(e0) < 0.02, `拍のずれ ${e0}`); await shot('beat-dialog'); ok(`曲から ${got.bpm} BPM。途中から使っていても、拍の場所が合う（ずれ ${(e0 * 1000).toFixed(0)}ms）`);
    await w.click('#shift'); assert.ok(Math.abs((await ev(() => __cmc.app.project.beat.at)) - (got.at + one) % (one * 4)) < 0.003); await w.click('#half'); assert.equal(await w.inputValue('#bpm'), '70'); await w.click('#twice');
    await w.click('#hear'); await w.waitForFunction(() => __cmc.player.frame > 20); await w.waitForSelector('#light.on'); await w.click('#hear'); assert.equal(await ev(() => __cmc.player.playing), false); ok('拍の音を重ねて聞ける');
    await w.fill('#at', String(got.at)); await w.click('#ok'); await w.waitForFunction(() => !document.querySelector('#dlg').open && __cmc.app.undo.length > 0 && __cmc.app.pending === null);
    await w.keyboard.press('b'); await w.fill('#bpm', '99'); await w.click('#dlg [data-close]'); await w.waitForFunction(() => !document.querySelector('#dlg').open && __cmc.app.pending === null); assert.equal(await ev(() => __cmc.app.project.beat.bpm), 140); ok('キャンセルで元のまま');
    // 吸い付き: 拍の 3px 横まで引っぱると、拍にぴったり付く
    await w.keyboard.press('t'); await w.keyboard.press('Escape'); await ev(() => { document.activeElement.blur(); const { app, timeline } = __cmc, c = app.project.clips.at(-1); app.edit(() => { c.start = 200; c.dur = 33; c.layer = 2; }); app.select([c.id]); timeline.ppf = 4; timeline.box.scrollLeft = 500; timeline.draw(); app.seek(0); });
    const beat = await ev(async () => { const m = await import('/js/beat.js'), p = __cmc.app.project; return m.nearBeat(p, 230, __cmc.timeline.beatStep()); });
    const X = (f) => ev((n) => { const t = __cmc.timeline, r = t.cv.getBoundingClientRect(); return r.left + 74 + n * t.ppf - t.box.scrollLeft; }, f), y = await ev(() => { const r = __cmc.timeline.cv.getBoundingClientRect(); return r.top + 30 + 28 * 2 + 12 - __cmc.timeline.box.scrollTop; });
    const pull = async (from, to, key) => { await w.mouse.move(from, y); if (key) await w.keyboard.down(key); await w.mouse.down(); await w.mouse.move((from + to) / 2, y, { steps: 4 }); await w.mouse.move(to, y, { steps: 4 }); await w.mouse.up(); if (key) await w.keyboard.up(key); };
    const x0 = await X(210); await pull(x0, x0 + (beat - 200) * 4 + 4); assert.equal((await cur()).start, beat); await shot('beat-line');
    const x1 = await X(beat + 10); await pull(x1, x1 + 8, 'Alt'); assert.equal((await cur()).start, beat + 2); ok('クリップが拍に吸い付く。Alt で切れる');
    await ev(() => { const { app, A } = __cmc, c = app.project.clips.at(-1); app.edit(() => { c.start = 200; c.dur = 80; A.setKey(c, 'x', 5, 0); }); app.select([c.id]); }); const ky = y + 9, ks = await X(205);
    await w.mouse.move(ks, ky); await w.mouse.down(); await w.mouse.move(ks + 20, ky, { steps: 3 }); await w.mouse.move(ks + (beat - 205) * 4 + 4, ky, { steps: 3 }); await w.mouse.up(); let c = await cur(); assert.equal(c.start + c.keys.x[0].t, beat); ok('キーフレームも拍に吸い付く');
    await ev(() => { const { app } = __cmc; app.select([app.project.clips[0].id]); document.activeElement.blur(); }); const n0 = (await clips()).length; await w.keyboard.press('Shift+B'); await menu('1 小節ごとに切る'); const cs = (await clips()).filter((k) => !k.type).sort((p, q) => p.start - q.start); assert.ok(cs.length >= 8 && cs.length <= 9, `${cs.length}`);
    for (let i = 1; i < cs.length; i++) assert.equal(cs[i].start, cs[i - 1].start + cs[i - 1].dur); await shot('beat-cut'); await w.keyboard.press('Control+z'); assert.equal((await clips()).length, n0); ok(`1 小節ごとに ${cs.length} 個に切れる。1 回で戻せる`);
  }

  if (only === 'deco') {
    await ev(() => { __cmc.app.project.beat = { bpm: 150, at: 0, per: 4, show: true, snap: true }; __cmc.app.commit(); }); await w.keyboard.press('t'); await w.keyboard.press('Escape'); await ev(() => document.activeElement.blur());
    await w.click('#addBtn'); await w.click('#addDeco'); await shot('deco-menu'); await menu('ななめのしま'); let c = await cur(); assert.deepEqual([c.type, c.dcKind, c.layer], ['deco', 'stripe', 0]); await w.click('#addBtn'); await w.click('#addDeco'); await menu('流れる文字の帯'); assert.equal(await w.locator('[data-opt=dcText]').isVisible(), true); assert.equal(await w.locator('[data-opt=dcShape]').isVisible(), false); await w.fill('[data-opt=dcText]', '文字PV'); await w.press('[data-opt=dcText]', 'Enter'); assert.equal((await cur()).dcText, '文字PV'); await settle(20); await shot('deco-ui'); ok('種類に合った欄だけが出る。背景はいちばん奥に入る');
    // 全部の種類を順に出し、動いているか・描けているかを見る
    const kinds = await ev(async () => Object.keys((await import('/js/deco.js')).DECOS)); await ev((l) => { const { app, M } = __cmc; app.edit(() => { app.project.clips = []; l.forEach((k, i) => { const d = M.addDeco(app.project, k, i * 24, 0); Object.assign(d, { start: i * 24, dur: 24, layer: 0 }); if (d.fill === '#000000') d.fill = '#ffffff'; }); app.project.layers = 20; }); }, kinds);
    const still = []; const cells = []; for (let i = 0; i < kinds.length; i++) { await settle(i * 24 + 6); const a = await pixels(); cells.push(a); await settle(i * 24 + 13); const b = await pixels(); assert.ok(a.some((v, j) => j % 4 !== 3 && v > 40), `${kinds[i]} が描けていない`); if (diff(a, b) < 0.05) still.push(kinds[i]); }
    const cols = 5, sheet = Buffer.alloc(320 * cols * 180 * 4 * Math.ceil(cells.length / cols)); cells.forEach((p, i) => { for (let y = 0; y < 180; y++) Buffer.from(p.slice(y * 1280, (y + 1) * 1280)).copy(sheet, ((Math.floor(i / cols) * 180 + y) * cols + (i % cols)) * 1280); }); fs.writeFileSync(path.join(out, 'pv-deco.rgba'), sheet); ff('-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${320 * cols}x${180 * Math.ceil(cells.length / cols)}`, '-i', path.join(out, 'pv-deco.rgba'), path.join(out, 'pv-deco.png'));
    console.log('   動かない種類', still.join(' ')); assert.ok(still.every((k) => ['plain', 'frame', 'bars'].includes(k)), still.join()); ok(`${kinds.length} 種類の飾りが描ける`);
    await exportAndCompare(e, w, path.join(out, 'pv-deco.mp4'), 5, 8); ok('書き出しと同じ絵');
  }

  if (only === 'flip') {
    const files = ['red', 'lime', 'blue'].map((c, i) => { const f = path.join(lib, `${i + 1}.png`); ff('-f', 'lavfi', '-i', `color=${c}:s=400x300`, '-frames:v', '1', f); return f; });
    await e.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: f }); }, files); await w.click('#addBtn'); await w.click('[data-act=addFlip]'); await w.waitForFunction(() => __cmc.app.project.clips.length === 1); await size(); let c = await cur(); assert.equal(c.type, 'flip'); assert.equal(c.pics.length, 3);
    await ev(() => { const { app } = __cmc; app.edit(() => { Object.assign(app.project.clips[0], { dur: 90, flBy: 'frames', flN: 5 }); }); app.select([app.project.clips[0].id]); }); const mid = async (f) => { await settle(f); const p = await pixels(), i = (90 * 320 + 160) * 4; return ['赤', '緑', '青'][[0, 1, 2].sort((a, b) => p[i + b] - p[i + a])[0]]; };
    assert.equal([await mid(0), await mid(4), await mid(5), await mid(10), await mid(15)].join(''), '赤赤緑青赤'); ok('決めたコマ数で切り替わる');
    assert.equal(await w.locator('[data-opt=flN]').isVisible(), true); assert.equal(await w.locator('[data-opt=flBeat]').isVisible(), false); await w.selectOption('[data-opt=flBy]', 'beat'); await w.selectOption('[data-opt=flBeat]', '0.5'); assert.equal(await w.locator('[data-opt=flN]').isVisible(), false); await ev(() => { __cmc.app.edit(() => { __cmc.app.project.beat = { bpm: 150, at: 0, per: 4, show: true, snap: true }; }); }); assert.equal([await mid(0), await mid(5), await mid(6), await mid(12)].join(''), '赤赤緑青'); await shot('flip-ui'); ok('拍で切り替わる');
    await w.click('.pic >> nth=0 >> button[title="後ろへ"]'); assert.equal(await mid(0), '緑'); await w.click('.pic >> nth=2 >> button[title^="同じ絵"]'); assert.equal((await cur()).pics.length, 4); await w.click('.pic >> nth=3 >> button[title="外す"]'); ok('並べ替え・同じ絵をもう一度・外す');
    await exportAndCompare(e, w, path.join(out, 'pv-flip.mp4'), 1, 4); ok('書き出しと 1 コマもずれない');
    await ev((f) => { const { app } = __cmc; app.edit(() => { app.project.clips = []; }); return __cmc.placeFiles(f, 0, 0); }, files); await ev(() => __cmc.app.select(__cmc.app.project.clips.map((k) => k.id))); await w.click('#addBtn'); await w.click('[data-act=addFlip]'); await w.waitForFunction(() => __cmc.app.project.clips.length === 1); assert.equal((await cur()).pics.length, 3); ok('並んだ画像を選んで、1 つにまとめられる');
    // 声に合わせる: 音の鳴っているあいだだけ、1 枚目以外になる
    const voice = path.join(lib, 'v.wav'); ff('-f', 'lavfi', '-i', "aevalsrc='0.7*sin(2*PI*440*t)*lt(mod(t,1),0.5)':s=48000:d=3", voice); await ev((f) => __cmc.placeFiles([f], 0, 3), voice); await w.waitForFunction(() => __cmc.app.project.clips.length === 2); await ev(() => { const { app } = __cmc; app.edit(() => { Object.assign(app.project.clips.find((c) => c.type === 'flip'), { flBy: 'talk', dur: 90 }); }); }); await w.waitForTimeout(1500);
    const quiet = await mid(25), loudOne = await mid(8); assert.equal(quiet, '赤'); assert.notEqual(loudOne, '赤'); await exportAndCompare(e, w, path.join(out, 'pv-talk.mp4'), 1, 4); await ev(() => { const { app } = __cmc; app.edit(() => { app.project.clips = app.project.clips.filter((c) => c.type === 'flip'); app.project.clips[0].flBy = 'frames'; }); app.select([]); }); ok('声に合わせて切り替わり、書き出しとも合う');
    const pj = path.join(lib, 'f.cmcproj'); await e.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, pj); await ev(() => document.activeElement.blur()); await w.keyboard.press('Control+s'); await w.waitForFunction(() => __cmc.app.file); await ev((f) => __cmc.openProject(f), pj); await w.waitForFunction(() => __cmc.app.undo.length === 0 && __cmc.app.project.clips.length === 1); assert.notEqual(await mid(2), undefined); const px = await pixels(); assert.ok(px[(90 * 320 + 160) * 4] + px[(90 * 320 + 160) * 4 + 1] + px[(90 * 320 + 160) * 4 + 2] > 100); ok('保存して開き直しても出る');
  }

  if (only === 'draw') {
    await ev(() => document.activeElement.blur()); await w.keyboard.press('d'); await w.waitForSelector('#celBar:not([hidden])'); await w.waitForTimeout(200);
    const P = async (x, y) => { const s = await w.locator('#screen').boundingBox(), k = s.width / 1280; return [s.x + x * k, s.y + y * k]; }, line = async (...pts) => { await w.mouse.move(...await P(...pts[0])); await w.mouse.down(); for (const q of pts.slice(1)) await w.mouse.move(...await P(...q), { steps: 6 }); await w.mouse.up(); };
    const at = async (x, y) => { await ev(() => { __cmc.player.drawnFrame = -1; __cmc.app.seek(__cmc.app.frame); }); await w.waitForFunction(() => __cmc.player.drawnFrame === __cmc.app.frame); const p = await pixels(), i = (Math.round(y / 4) * 320 + Math.round(x / 4)) * 4; return p.slice(i, i + 3); };
    await ev(() => { __cmc.cel.color = '#ffffff'; __cmc.cel.size.p = 16; }); const circle = (cx, cy, r) => Array.from({ length: 25 }, (_, i) => [cx + r * Math.cos((i / 24) * Math.PI * 2), cy + r * Math.sin((i / 24) * Math.PI * 2)]);
    await line(...circle(400, 360, 150)); let c = await cur(); assert.equal(c.cels[0].s.length, 1); assert.ok((await at(550, 360))[0] > 150); assert.ok((await at(400, 360))[0] < 30); ok('ペンで描ける');
    await ev(() => { __cmc.cel.color = '#d68534'; }); await w.keyboard.press('f'); await w.mouse.click(...await P(400, 360)); let q = await at(400, 360); assert.ok(q[0] > 190 && q[2] < 90, `${q}`); assert.ok((await at(700, 360))[0] < 30, '線の外まで塗った'); ok('線の中だけ塗れる');
    await w.keyboard.press('e'); await line([300, 360], [500, 360]); assert.ok((await at(400, 360))[0] < 30); await w.keyboard.press('Control+z'); assert.ok((await at(400, 360))[0] > 190); ok('消しゴムと、元に戻す');
    await w.keyboard.press('n'); c = await cur(); assert.equal(c.cels.length, 2); assert.equal(await ev(() => __cmc.cel.index()), 1); await w.keyboard.press('b'); await ev(() => { __cmc.cel.color = '#ffffff'; }); await line(...circle(560, 360, 150)); await w.waitForTimeout(150); await shot('draw-ui'); await w.keyboard.press('d'); await line([800, 200], [900, 500]); await w.keyboard.press('Delete'); c = await cur(); assert.deepEqual(c.cels.map((k) => k.s.length), [2, 1, 2]); ok('次のコマ・写して足す。前のコマが透ける。Del でクリップが消えない');
    await w.fill('[data-cel=hold]', '3'); await w.press('[data-cel=hold]', 'Enter'); assert.equal((await cur()).cels[2].n, 3); await w.click('[data-cel=left]'); assert.deepEqual((await cur()).cels.map((k) => k.n || 1), [1, 3, 1]); assert.equal(await ev(() => __cmc.cel.index()), 1); await w.click('.celthumb >> nth=0'); assert.equal(await ev(() => __cmc.cel.index()), 0); await w.keyboard.press('.'); assert.equal(await ev(() => __cmc.cel.index()), 1); ok('コマの長さ・並べ替え・行き来');
    // 20 コマ足しても全部入るように、クリップが延びる
    for (let i = 0; i < 36; i++) await ev(() => __cmc.cel.add()); assert.equal(await ev(() => __cmc.cel.index()), 37); assert.equal((await cur()).cels.length, 39); await ev(() => { const { app } = __cmc; app.edit(() => { const k = app.project.clips[0]; k.cels = k.cels.filter((x) => x.s.length); k.dur = 60; }); }); ok('コマを増やすとクリップが延びる');
    // 大きさと回転を変えたクリップにも、ペン先のところに描ける
    await ev(() => { const { app } = __cmc; app.edit(() => Object.assign(app.project.clips[0], { scale: 60, rotation: 20, x: 80, flipH: true })); app.seek(0); }); await w.waitForTimeout(100); await line([700, 300], [760, 340]); q = await at(730, 320); assert.ok(q[0] > 180, `${q}`); ok('縮めて回して裏返したクリップでも、ペン先に線が出る');
    const t = await ev(async () => { const cv = document.getElementById('over'), s = document.getElementById('screen').getBoundingClientRect(), go = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { clientX: s.left + x, clientY: s.top + y, pointerId: 1, button: 0, bubbles: true })); cv.setPointerCapture = () => {}; go('pointerdown', 50, 50); const gaps = []; let last = performance.now(); for (let i = 0; i < 40; i++) { go('pointermove', 50 + i * 4, 50 + (i % 9) * 6); await new Promise(requestAnimationFrame); const n = performance.now(); gaps.push(n - last); last = n; } const a = performance.now(); go('pointerup', 210, 60); return { mid: gaps.sort((x, y) => x - y)[20], end: performance.now() - a }; }); console.log(`   引いている間 ${t.mid.toFixed(1)}ms/コマ、離したとき ${t.end.toFixed(0)}ms`); assert.ok(t.mid < 40); await w.keyboard.press('Control+z');
    await w.keyboard.press('Escape'); assert.equal(await w.locator('#celBar').isVisible(), false); assert.equal((await clips()).length, 1); await exportAndCompare(e, w, path.join(out, 'pv-draw.mp4'), 1, 4); ok('書き出しと 1 コマもずれない');
  }

  if (only === 'burst') {
    const make = (o) => ev((o) => { const { app, M } = __cmc; app.edit(() => { app.project.clips = []; const c = M.addText(app.project, 0, 0); Object.assign(c, { text: '文字PVを\nつくる Now', size: 90, dur: 60, strokeW: 6, stroke: '#aa3322', spacing: 8 }, o); }); app.select([app.project.clips[0].id]); }, o);
    const same = async (name, o, unit, frames = [5, 14, 30, 50], limit = 0.6) => {
      await make(o); const a = []; for (const f of frames) { await settle(f); a.push(await pixels()); } await settle(30); await w.click('[data-run=burst]'); await menu(unit); const l = await clips(); assert.ok(l.length > 2, name); let worst = 0; for (const [i, f] of frames.entries()) { await settle(f); const d = diff(a[i], await pixels()); if (d > worst) worst = d; if (d > limit) await snap(`burst-ng-${f}`); } console.log(`   ${name}: ${l.length - 1} 個、いちばん違うところ ${worst.toFixed(2)}`); assert.ok(worst < limit, name); return l;
    };
    const l = await same('ふつうの文字', { x: 60, y: -40, rotation: 12, scale: 80 }, '1 文字ずつばらす'); assert.equal(l.filter((c) => c.type === 'text').length, 11); await shot('burst-ui');
    await same('背景つき・左ぞろえ・影', { bg: '#224466', align: 'left', opacity: 80 }, '1 文字ずつばらす'); await same('ことばごと', {}, 'ことばごとにばらす'); const rows = await same('1 行ずつ', { align: 'right' }, '1 行ずつばらす'); assert.equal(rows.filter((c) => c.type === 'text').length, 2);
    await same('キーフレームと切り替え', { keys: { x: [{ t: 0, v: -200, e: [0, 0, 1, 1] }, { t: 40, v: 200, e: [0, 0, 1, 1] }] }, tin: { type: 'fade', dur: 10 }, blur: 3 }, '1 文字ずつばらす');
    await same('1 文字ずつ出る・消える', { ain: { type: 'rise', dur: 10, gap: 2, order: 'fwd', unit: 'char' }, aout: { type: 'fade', dur: 8, gap: 1, order: 'back', unit: 'char' } }, '1 文字ずつばらす', [3, 9, 15, 30, 46, 54], 1.5); await same('波打つ', { aloop: { type: 'wave', amp: 100, hz: 1, unit: 'char' } }, '1 文字ずつばらす'); ok('ばらしても、見た目と動きが変わらない');
    await ev(() => { __cmc.app.edit(() => { __cmc.app.project.beat = { bpm: 180, at: 0, per: 4, show: true, snap: true }; }); }); await make({}); await w.click('[data-run=burst]'); await menu('1 文字ずつ、拍に合わせて出す'); const ts = (await clips()).filter((c) => c.type === 'text').sort((a, b) => a.start - b.start); assert.deepEqual(ts.slice(0, 5).map((c) => c.start), [0, 10, 20, 30, 40]); assert.ok(ts.every((c) => c.start + c.dur <= 60)); ok('拍に合わせて出る');
    await exportAndCompare(e, w, path.join(out, 'pv-burst.mp4'), 2, 5); await ev(() => document.activeElement.blur()); await w.keyboard.press('Control+z'); assert.equal((await clips()).length, 1); ok('書き出しと同じ絵・1 回で戻せる');
  }
  assert.deepEqual(errors, []); failed = false; console.log('全部通りました', only);
} catch (x) { console.error('NG', x.message, errors.slice(0, 5)); try { await (await e.firstWindow()).screenshot({ path: path.join(out, `pv-ng-${only}.png`) }); } catch { /* 閉じている */ } } finally { await e.evaluate(({ app }) => app.exit(0)).catch(() => {}); await e.close().catch(() => {}); process.exitCode = failed ? 1 : 0; }
