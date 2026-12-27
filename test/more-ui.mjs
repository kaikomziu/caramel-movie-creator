// グループ・マスク・モーションブラー・セリフ・フォントを画面から操作する
// 引数: look（見た目）/ voice（セリフ）/ font（フォント。Google Fonts につながる）。なければ全部
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { exportAndCompare, ff } from './compare.mjs';
const require = createRequire(import.meta.url), only = process.argv[2], tag = only || 'all';
const out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, `user-${tag}`), lib = path.join(out, `lib-${tag}`);
fs.rmSync(user, { recursive: true, force: true }); for (const d of [user, lib]) fs.mkdirSync(d, { recursive: true });
ff('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=4', '-vf', 'scale=out_color_matrix=bt709,format=yuv420p', '-colorspace', 'bt709', '-crf', '12', path.join(lib, 'motion.mp4'));
fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ lastDir: lib }));
const exe = process.env.CMC_EXE;
const e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
const errors = []; let failed = true, server;
const ok = (m) => console.log('OK', m);
try {
  const w = await e.firstWindow();
  w.on('pageerror', (x) => errors.push(x.message)); w.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await w.waitForSelector('.file'); await w.evaluate(() => __cmc.props.pick('all'));
  const ev = (f, a) => w.evaluate(f, a), seek = (f) => ev((n) => __cmc.player.seek(n), f);
  const clips = () => ev(() => structuredClone(__cmc.app.project.clips)), sel = async () => (await clips()).find((c) => c.id === sid.id), sid = {};
  const cur = async () => { sid.id = await ev(() => __cmc.app.selection[0]); return sel(); };
  const P = async (x, y) => { const s = await w.locator('#screen').boundingBox(); return [s.x + x * s.width / 1280, s.y + y * s.height / 720]; };
  const drag = async (a, b) => { await w.mouse.move(...await P(...a)); await w.mouse.down(); await w.mouse.move(...await P(...b), { steps: 6 }); await w.mouse.up(); };
  const shot = (n) => w.screenshot({ path: path.join(out, `ui3-${n}.png`) });
  await w.dblclick('.file:has-text("motion.mp4")'); await w.waitForFunction(() => __cmc.app.project.clips.length === 1); await w.waitForTimeout(300);

  if (!only || only === 'look') {
    const ids = await ev(() => { const { app, M } = __cmc; return app.edit(() => { const p = app.project, a = M.addShape(p, 'rect', 0, 1), b = M.addShape(p, 'ellipse', 0, 2); Object.assign(a, { x: -300, w: 200, h: 200, dur: 120 }); Object.assign(b, { x: -50, w: 160, h: 160, dur: 120, fill: '#3399ff' }); app.selection = [a.id, b.id]; return app.selection; }); });
    await seek(0); await w.keyboard.press('Control+g');
    let g = await cur(); assert.equal(g.type, 'group'); assert.deepEqual([g.px, g.py, g.pw, g.ph], [-185, 0, 430, 200]); ok('グループ化。枠が中身ぴったり');
    await w.click('[data-key=x]'); await seek(60); await drag([340, 360], [640, 460]);
    g = await cur(); assert.equal(g.type, 'group'); assert.ok(Math.abs(g.keys.x[1].v - 300) < 4 && Math.abs(g.y - 100) < 4, JSON.stringify([g.keys, g.y])); ok('グループごとドラッグしてキーフレーム');
    await ev(() => { const { app } = __cmc; app.edit(() => { Object.assign(app.project.clips.find((c) => c.type === 'group'), { rotation: 30, scale: 80 }); }); });
    // ダブルクリックで中身を選び、回転したグループの中でまっすぐ動かせる
    const at = await ev((id) => { const { app, handles } = __cmc, c = app.project.clips.find((k) => k.id === id), b = handles.box(c), q = handles.outer(c).transformPoint({ x: b.x, y: b.y }); return [q.x, q.y]; }, ids[1]);
    await w.mouse.dblclick(...await P(...at)); assert.equal((await cur()).id, ids[1]);
    await drag(at, [at[0] + 80, at[1]]);
    const m = await cur(); assert.ok(Math.abs(m.x + 50 - 80 / 0.8 * Math.cos(Math.PI / 6)) < 4 && Math.abs(m.y + 80 / 0.8 * 0.5) < 4, JSON.stringify([m.x, m.y])); ok('グループの中身だけを動かす');
    await w.keyboard.press('Control+z');
    await ev(() => { const { app } = __cmc; app.select([app.project.clips.find((c) => c.type === 'group').id]); }); await seek(80); await w.keyboard.press('s');
    let l = await clips(), gs = l.filter((c) => c.type === 'group'); assert.equal(gs.length, 2);
    for (const k of gs) assert.equal(l.filter((c) => c.parent === k.gid && c.start === k.start && c.dur === k.dur).length, 2); ok('グループを分割すると中身も分かれる');
    await w.keyboard.press('Control+c'); await seek(120); await w.keyboard.press('Control+v');
    l = await clips(); assert.equal(new Set(l.filter((c) => c.type === 'group').map((c) => c.gid)).size, l.filter((c) => c.type === 'group').length); ok('グループのコピー');
    await w.keyboard.press('Delete'); assert.equal((await clips()).length, 7); await w.keyboard.press('Control+z'); await w.keyboard.press('Control+z'); ok('グループの削除で中身も消える');
    // マスク
    await ev(() => { const { app } = __cmc; app.select([app.project.clips[0].id]); }); await seek(30);
    await w.click('summary:has-text("マスク")'); await w.selectOption('select[data-opt=mask]', 'path');
    for (const p of [[200, 60], [1100, 100], [1150, 650], [300, 600]]) await w.mouse.click(...await P(...p));
    await w.keyboard.press('Enter');
    let v = await cur(); assert.equal(v.maskPath.length, 4); assert.ok(Math.abs(v.maskPath[0][0] - 200 / 1280) < 0.01);
    await drag([1100, 100], [1200, 40]); v = await cur(); assert.ok(Math.abs(v.maskPath[1][0] - 1200 / 1280) < 0.01 && v.x === 0); ok('自由な形のマスクを描いて直す');
    const px = (x, y) => ev(([x, y]) => { const s = document.getElementById('screen'), c = new OffscreenCanvas(1, 1).getContext('2d'); c.drawImage(s, x * s.width / 1280, y * s.height / 720, 1, 1, 0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; }, [x, y]);
    await w.waitForTimeout(200); assert.deepEqual((await px(100, 40)).slice(0, 3), [0, 0, 0]); assert.ok((await px(1000, 560)).some((n, i) => i < 3 && n > 60)); ok('マスクの外は見えない');
    await shot('look');
    // ブラー・下の形で切り抜き・ぼかしたマスク・回転したグループの効果
    await ev(() => { const { app, M, A } = __cmc; app.edit(() => {
      const p = app.project, gs = p.clips.filter((c) => c.type === 'group'); Object.assign(gs[0], { mblur: true, mb: 80, glow: 40 }); Object.assign(gs[1], { mask: 'ellipse', maskF: 20, opacity: 70 });
      const s = M.addShape(p, 'star', 0, 8); Object.assign(s, { dur: 120, y: -150, x: -400, h: 300, w: 300, mblur: true, mb: 100 }); A.setKey(s, 'x', 0, -400); A.setKey(s, 'x', 50, 400); A.setKey(s, 'rotation', 0, 0); A.setKey(s, 'rotation', 50, 200);
      const t = M.addText(p, 0, 9); Object.assign(t, { dur: 120, text: 'くりぬき', size: 200, y: 200 });
      const v = M.addClip(p, p.media[0], 0, 10); Object.assign(v, { matte: true, dur: 120, hue: 120 });
      const z = M.addShape(p, 'hexagon', 60, 12); Object.assign(z, { dur: 60, x: 480, y: -200, w: 180, h: 180, mblur: true, tin: { type: 'spin', dur: 20 } });
    }); });
    await exportAndCompare(e, w, path.join(out, 'look.mp4')); ok('グループ・マスク・ブラーが、プレビューと書き出しで一致');
    ff('-i', path.join(out, 'look.mp4'), '-vf', "select='not(mod(n\\,10))',scale=480:-1,tile=4x3", '-frames:v', '1', path.join(out, 'look.png'));
  }

  if (!only || only === 'voice') {
    await w.waitForFunction(() => document.getElementById('who').options.length > 0, null, { timeout: 15000 });
    await w.click('[data-tab=voice]'); await w.selectOption('#who', { index: await ev(() => [...document.getElementById('who').options].findIndex((o) => o.value.startsWith('windows|'))) });
    await seek(0); await w.fill('#say', 'こんにちは'); await w.press('#say', 'Enter'); await w.fill('#say', '二つめのセリフです'); await w.press('#say', 'Enter');
    await w.waitForFunction(() => __cmc.app.project.clips.filter((c) => c.type === 'voice').length === 2, null, { timeout: 30000 });
    let l = (await clips()).filter((c) => c.type === 'voice'); assert.equal(l[1].start, l[0].start + l[0].dur); assert.equal(await ev(() => __cmc.player.frame), l[1].start + l[1].dur); ok('セリフを続けて入れる（Windows の声）');
    // 文字を変えると声も作り直し、後ろのセリフがずれる
    await ev((id) => __cmc.app.select([id]), l[0].id);
    await w.fill('textarea[data-opt=text]', 'こんにちは、今日はとてもいい天気ですね'); await w.press('textarea[data-opt=text]', 'Control+Enter');
    await w.waitForFunction(([id, m]) => __cmc.app.project.clips.find((c) => c.id === id).mediaId !== m, [l[0].id, l[0].mediaId], { timeout: 30000 });
    const n = (await clips()).filter((c) => c.type === 'voice'); assert.ok(n[0].dur > l[0].dur && n[1].start === n[0].start + n[0].dur, JSON.stringify(n.map((c) => [c.start, c.dur]))); ok('文字を変えると声と長さが変わる');
    if (await ev(() => [...document.getElementById('who').options].some((o) => /^start\|voicevox|^voicevox/.test(o.value)))) {
      if (await ev(() => [...document.getElementById('who').options].some((o) => o.value === 'start|voicevox'))) await w.selectOption('#who', 'start|voicevox');
      else await w.selectOption('#who', await ev(() => [...document.getElementById('who').options].find((o) => o.value.startsWith('voicevox|')).value)); // すでに起動しているとき
      await w.waitForFunction(() => document.getElementById('who').value.startsWith('voicevox|') && !document.getElementById('who').disabled, null, { timeout: 60000 });
      await w.focus('body'); await w.click('[data-tab=voice]'); await w.click('[data-act=script]'); await w.fill('#tx', 'ずんだもん：台本から入れたのだ。\n四国めたん「長い字幕は、画面の幅に合わせて自動で折り返します。改行を入れなくても読みやすくなりますよ。」\n名前がなければ前の人です。'); await w.click('#ok');
      await w.waitForFunction(() => !document.getElementById('dlg').open, null, { timeout: 60000 });
      l = (await clips()).filter((c) => c.voice?.engine === 'voicevox'); assert.deepEqual(l.map((c) => c.who), ['ずんだもん', '四国めたん', '四国めたん']); assert.notEqual(l[0].stroke, l[1].stroke); ok('台本から VOICEVOX のセリフを入れる');
      await ev((id) => __cmc.app.select([id]), l[0].id); await w.locator('input[data-opt=v-speed]').fill('1.5');
      await w.waitForFunction(([id, m]) => __cmc.app.project.clips.find((c) => c.id === id).mediaId !== m, [l[0].id, l[0].mediaId], { timeout: 30000 }); ok('話す速さを変える');
      await seek(l[1].start + 10); await ev((id) => __cmc.app.select([id]), l[1].id); await w.waitForTimeout(300); await shot('voice');
    } else console.log('   VOICEVOX がないので飛ばしました');
    const { credit } = await exportAndCompare(e, w, path.join(out, 'voice.mp4'), 10); console.log('   クレジット', credit);
    const a = ff('-i', path.join(out, 'voice.mp4'), '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1'); let loud = 0; for (let i = 0; i < 8000; i++) loud = Math.max(loud, Math.abs(a.readInt16LE(i * 2))); assert.ok(loud > 2000, `音 ${loud}`); ok('声と字幕が書き出しに入る');
    // 声のファイルがなくなっても、開き直すと文字から作り直す
    const proj = path.join(out, 'voice.cmcproj'); fs.writeFileSync(proj, JSON.stringify(await ev(() => __cmc.app.project))); fs.rmSync(path.join(user, 'voice'), { recursive: true });
    await ev((f) => __cmc.openProject(f), proj); assert.equal(await ev(() => __cmc.app.project.media.filter((m) => m.missing).length), 0); ok('なくなった声を作り直して開く');
  }

  if (!only || only === 'font') {
    await w.click('#addBtn'); await w.click('[data-act=addText]'); await w.waitForTimeout(100); await w.keyboard.type('フォント'); await w.keyboard.press('Control+Enter');
    await ev(() => __cmc.act('fonts')); await w.waitForSelector('.font', { timeout: 30000 }); await w.waitForSelector('.fsample.ready', { timeout: 30000 }); await w.waitForTimeout(1500); await shot('font');
    await w.fill('#fq', 'dela gothic'); await w.click('#fl .font button'); await w.waitForFunction(() => __cmc.app.project.clips.at(-1).font === 'Dela Gothic One', null, { timeout: 60000 }); ok('Google Fonts からダウンロードして、そのまま使う');
    // BOOTH の画面を開き、そこで落とした zip が入ることを、手元のサーバーのファイルで確かめる
    const file = path.join(user, 'fonts', JSON.parse(fs.readFileSync(path.join(user, 'fonts', 'index.json')))[0].file);
    const zip = zipOf('配布/font.ttf', fs.readFileSync(file)); server = http.createServer((_q, r) => { r.setHeader('Content-Disposition', 'attachment; filename="free-font.zip"'); r.end(zip); }).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r));
    await w.click('[data-f=booth]'); const pop = e.waitForEvent('window'); await w.click('#fb'); const b = await pop; await b.waitForLoadState('domcontentloaded', { timeout: 30000 }); await b.waitForTimeout(2000); console.log('   開いた画面', new URL(b.url()).host); await b.screenshot({ path: path.join(out, 'ui3-booth.png') });
    await ev(() => { document.getElementById('fs').textContent = ''; });
    await e.evaluate(({ session }, u) => session.fromPartition('persist:booth').downloadURL(u), `http://127.0.0.1:${server.address().port}/`);
    await w.waitForFunction(() => /を追加しました/.test(document.getElementById('fs')?.textContent), null, { timeout: 20000 });
    const idx = JSON.parse(fs.readFileSync(path.join(user, 'fonts', 'index.json'))); assert.ok(idx.some((k) => k.source === 'BOOTH')); ok(`BOOTH の画面で落とした zip からフォントを入れる（${idx.map((k) => k.family)}）`);
    await b.close(); await w.click('#fx'); await exportAndCompare(e, w, path.join(out, 'font.mp4'), 15); ok('入れたフォントで書き出す');
    await ev(() => __cmc.act('fonts')); await w.click('[data-f=mine]'); const had = await w.locator('#fm .font').count(); await w.click('#fm .font button:has-text("消す")'); await w.waitForFunction((n) => document.querySelectorAll('#fm .font').length === n - 1, had); await w.click('#fx'); ok('フォントを消す');
  }
  assert.deepEqual(errors, []); failed = false;
} catch (x) {
  await (await e.firstWindow()).screenshot({ path: path.join(out, `fail-${tag}.png`) }).catch(() => {});
  console.error('失敗:', x.stack.split('\n').slice(0, 9).join('\n'), errors);
} finally { server?.close(); await e.evaluate(({ app, dialog }) => { dialog.showMessageBoxSync = () => 0; app.quit(); }).catch(() => {}); await e.close().catch(() => {}); }
process.exit(failed ? 1 : 0);

function zipOf(name, data) {
  const n = Buffer.from(name), z = zlib.deflateRawSync(data), l = Buffer.alloc(30), c = Buffer.alloc(46), x = Buffer.alloc(22);
  l.writeUInt32LE(0x04034b50); l.writeUInt16LE(8, 8); l.writeUInt32LE(z.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(n.length, 26);
  c.writeUInt32LE(0x02014b50); c.writeUInt16LE(8, 10); c.writeUInt32LE(z.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28);
  x.writeUInt32LE(0x06054b50); x.writeUInt16LE(1, 8); x.writeUInt16LE(1, 10); x.writeUInt32LE(46 + n.length, 12); x.writeUInt32LE(30 + n.length + z.length, 16);
  return Buffer.concat([l, n, z, c, n, x]);
}
