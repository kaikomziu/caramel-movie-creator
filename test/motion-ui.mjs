// 文字のアニメと、動きを作る道具を画面から操作し、プレビューと書き出しを比べる。引数: text / path
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { exportAndCompare } from './compare.mjs';
const require = createRequire(import.meta.url), only = process.argv[2] || 'text', out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, `user-m-${only}`), lib = path.join(out, `lib-m-${only}`);
fs.rmSync(user, { recursive: true, force: true }); for (const d of [user, lib]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ lastDir: lib }));
const exe = process.env.CMC_EXE, errors = [], ok = (m) => console.log('OK', m); let failed = true;
const e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
try {
  const w = await e.firstWindow(); w.on('pageerror', (x) => errors.push(x.message)); w.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await w.waitForSelector('#files .empty'); await w.evaluate(() => __cmc.props.pick('all'));
  const ev = (f, a) => w.evaluate(f, a), cur = () => ev(() => structuredClone(__cmc.app.project.clips.find((c) => c.id === __cmc.app.selection[0])));
  const settle = async (f) => { await ev((n) => { __cmc.player.drawnFrame = -1; __cmc.app.seek(n); }, f); await w.waitForFunction((n) => __cmc.player.drawnFrame === n, f, { polling: 10 }); };
  const shot = (n) => w.screenshot({ path: path.join(out, `motion-${n}.png`) });
  await ev(() => { const { app } = __cmc; Object.assign(app.project, { width: 1280, height: 720, fps: 30 }); __cmc.act('addText'); }); await w.waitForSelector('textarea[data-opt=text]'); await w.waitForTimeout(150);

  if (only === 'text') {
    await w.keyboard.type('動く文字 Move!'); await w.keyboard.press('Control+Enter');
    await settle(45); await w.selectOption('[data-opt=ain]', 'pop'); await w.waitForFunction(() => __cmc.player.playing); let c = await cur(); assert.deepEqual([c.ain.type, c.ain.dur, c.ain.order], ['pop', 12, 'fwd']);
    await w.waitForFunction(() => !__cmc.player.playing && __cmc.player.frame === 45, null, { timeout: 6000 }); ok('選ぶとその場で再生して見せ、元の位置に戻る');
    await w.fill('[data-opt=ain-dur]', '0.8'); await w.press('[data-opt=ain-dur]', 'Enter'); await w.fill('[data-opt=ain-gap]', '0.1'); await w.press('[data-opt=ain-gap]', 'Enter'); await w.selectOption('[data-opt=ain-order]', 'center'); c = await cur(); assert.deepEqual([c.ain.dur, Math.round(c.ain.gap * 10), c.ain.order], [24, 30, 'center']);
    await w.selectOption('[data-opt=aout]', 'scatter'); await w.selectOption('[data-opt=aloop]', 'wave'); await ev(() => __cmc.player.pause()); await ev(() => document.querySelector('[data-opt=ain]').scrollIntoView({ block: 'center' })); await settle(14); await shot('text');
    await w.keyboard.press('Control+z'); c = await cur(); assert.ok(!c.aloop && c.aout); await w.keyboard.press('Control+y'); assert.ok((await cur()).aloop); ok('出る・消える・ずっと、と細かい設定。元に戻せる');
    // 動いていないときは、アニメなしと全く同じ絵
    const same = await ev(async () => { const { app, A } = __cmc, { renderFrame } = await import('/js/compositor.js'), p = structuredClone(app.project), c = p.clips[0], get = () => { const g = new OffscreenCanvas(1280, 720).getContext('2d'); renderFrame(g, p, 60, 1, () => null); return g.getImageData(0, 0, 1280, 720).data; };
      Object.assign(c, { aloop: null, ain: null, aout: null, dur: 120 }); const a = get(); c.ain = { type: 'pop', dur: 10, gap: 1, order: 'fwd', unit: 'char' }; const b = get();
      c.ain = null; c.aloop = { type: 'wave', amp: 0, hz: 1, unit: 'char' }; const d = get(); let n = 0, far = 0; for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) n++; far += Math.abs(a[i] - d[i]); } return [n, far / a.length]; });
    assert.equal(same[0], 0); assert.ok(same[1] < 0.35, `文字ごとに描いたときのずれ ${same[1]}`); ok(`止まっている文字は、アニメなしと同じ見た目（文字ごとに描いても差は ${same[1].toFixed(3)} / 255）`);
    // 全種類を並べた見本と、書き出しとの一致
    await ev(() => {
      const { app, M } = __cmc, p = app.project, one = p.clips[0]; p.clips = []; p.fps = 30; let l = 0;
      const put = (text, x, y, o) => { const c = M.addText(p, 0, l++); Object.assign(c, { ...one, id: c.id, layer: c.layer, start: 0, dur: 60, text, x, y, size: 40, strokeW: 4, ain: null, aout: null, aloop: null, ...o }); };
      const A = { dur: 10, gap: 1.2, order: 'fwd', unit: 'char' }, ins = ['fade', 'type', 'rise', 'drop', 'pop', 'zoom', 'left', 'right', 'spin', 'flip', 'blur', 'scatter'], loops = ['wave', 'jump', 'swing', 'pulse', 'shake', 'twinkle', 'rainbow'], ord = ['fwd', 'back', 'center', 'edge', 'random'];
      ins.forEach((type, i) => put(`${type}のアニメ`, -430 + (i % 4) * 290, -300 + Math.floor(i / 4) * 90, { ain: { ...A, type, order: ord[i % 5] }, aout: { ...A, type }, ...(i === 3 && { bg: '#a03020' }), ...(i === 5 && { opacity: 60, shadow: 60 }), ...(i === 8 && { mosaic: 3 }) }));
      loops.forEach((type, i) => put(`${type}のくり返し`, -430 + (i % 4) * 290, 0 + Math.floor(i / 4) * 90, { aloop: { type, amp: 100, hz: 1.5, unit: 'char' } }));
      put('ことばごとに 出てくる文章です。\n2 行目は あとから', -300, 250, { ain: { ...A, type: 'rise', unit: 'word', gap: 3 }, align: 'left' }); put('1 行ずつ\n回って出る', 250, 250, { ain: { ...A, type: 'spin', unit: 'line', gap: 8 }, glow: 50, crop: 0, radius: 30, bg: '#205080' });
      app.selection = []; app.commit(); app.refresh();
    });
    for (const f of [6, 12, 40, 54]) { await settle(f); await w.locator('#screen').screenshot({ path: path.join(out, `motion-sheet${f}.png`) }); }
    const ms = await ev(async () => { const { renderFrame } = await import('/js/compositor.js'), g = document.getElementById('screen').getContext('2d'), t = performance.now(); for (let i = 0; i < 30; i++) { renderFrame(g, __cmc.app.project, i, g.canvas.width / 1280, () => null, true); g.getImageData(0, 0, 1, 1); } return (performance.now() - t) / 30; }); console.log(`   21 個のアニメを 1 コマ描く時間 ${ms.toFixed(1)} ms`); assert.ok(ms < 60);
    await exportAndCompare(e, w, path.join(out, 'motion-text.mp4'), 1); ok('全種類が、書き出しと全部のコマで一致');
  }

  if (only === 'path') {
    await w.keyboard.press('Escape'); await ev(() => { document.activeElement.blur(); const { app } = __cmc; app.edit(() => { const c = app.project.clips[0]; c.text = '●'; c.dur = 150; }); __cmc.timeline.fit(); });
    const P = async (x, y) => { const s = await w.locator('#screen').boundingBox(), k = s.width / 1280; return [s.x + (640 + x) * k, s.y + (360 + y) * k]; };
    const drag = async (a, b, key) => { await w.mouse.move(...await P(...a)); if (key) await w.keyboard.down(key); await w.mouse.down(); await w.mouse.move(...await P(...b), { steps: 6 }); await w.mouse.up(); if (key) await w.keyboard.up(key); };
    await settle(0); await ev(() => { const { app, A } = __cmc; app.edit(() => { const c = app.project.clips[0]; for (const [t, x, y] of [[0, -400, 100], [30, 0, -100], [60, 400, 100]]) { A.setKey(c, 'x', t, x); A.setKey(c, 'y', t, y); } }); }); await settle(75);
    await w.click('[data-tab=motion]'); await w.click('[data-path=smooth]'); let c = await cur(); assert.ok(c.keys.x[1].o > 50 && Math.abs(c.keys.y[1].o) < 1); ok('道すじを曲線にする');
    await settle(10); const h = await ev(() => { const c = __cmc.app.project.clips[0]; return __cmc.A.bendOf(c, 30, 'o'); }); await drag([h[0], -100 + h[1]], [150, -200]); c = await cur();
    assert.ok(Math.abs(c.keys.x[1].o - 150) < 5 && Math.abs(c.keys.y[1].o + 100) < 5, JSON.stringify(c.keys)); assert.ok(c.keys.y[1].i > 30 && c.keys.x[1].i < 0); ok('青い点をドラッグすると曲がり、反対側もそろう');
    await drag([0, -100], [40, -150]); c = await cur(); assert.ok(Math.abs(c.keys.x[1].v - 40) < 5 && Math.abs(c.keys.y[1].v + 150) < 5 && c.keys.x.length === 3 && c.keys.x[1].o); ok('道すじの点をドラッグ'); await shot('path');
    await w.keyboard.press('Control+z'); assert.equal((await cur()).keys.x[1].v, 0);
    // くり返し
    await w.click('[data-tab=ease]'); await w.selectOption('#graphProp', 'x'); await w.selectOption('#repSel', 'turn'); c = await cur(); assert.deepEqual(c.rep, { x: 'turn', y: 'turn' });
    const [a, b] = await ev(() => { const c = __cmc.app.project.clips[0], A = __cmc.A; return [A.valueAt(c, 'x', 70), A.valueAt(c, 'x', 50)]; }); assert.ok(Math.abs(a - b) < 1e-6); ok('くり返しを選ぶと、最後のキーのあとも続く');
    // タイムラインで囲んで選ぶ
    const K = async (f, l, dy = 21) => { const t = await w.locator('#tlc').boundingBox(), x = await ev((n) => 74 + n * __cmc.timeline.ppf - __cmc.timeline.box.scrollLeft, f); return [t.x + x, t.y + 30 + l * 28 + dy]; };
    const pull = async (p, q, ...keys) => { await w.mouse.move(...p); for (const k of keys) await w.keyboard.down(k); await w.mouse.down(); await w.mouse.move(...q, { steps: 6 }); await w.mouse.up(); for (const k of keys) await w.keyboard.up(k); };
    const ts = async () => (await cur()).keys.x.map((k) => k.t), sel = () => ev(() => __cmc.app.selKeys.map((k) => k.t).sort((x, y) => x - y)), L = (await cur()).layer;
    await w.mouse.move(...await K(20, L, 45)); await w.keyboard.down('Shift'); await w.mouse.down(); await w.mouse.move(...await K(70, L, 4), { steps: 6 }); await shot('box'); await w.mouse.up(); await w.keyboard.up('Shift'); assert.deepEqual(await sel(), [30, 60]); ok('Shift+ドラッグで囲んで選ぶ');
    await pull(await K(30, L), await K(50, L)); let t = await ts(); assert.ok(Math.abs(t[1] - 50) <= 1 && t[2] - t[1] === 30 && t[0] === 0, t.join()); ok(`まとめて動かす ${t}`);
    await pull(await K(t[2], L), await K(t[2] + 30, L), 'Alt'); const t2 = await ts(); assert.ok(t2[1] === t[1] && Math.abs(t2[2] - t[2] - 30) <= 1, t2.join()); ok(`Alt で伸び縮み ${t2}`);
    await w.keyboard.press('Control+z'); await w.keyboard.press('Control+z'); assert.deepEqual(await ts(), [0, 30, 60]);
    await w.mouse.click(...await K(30, L)); assert.deepEqual(await sel(), [30]); await w.keyboard.press('Control+a'); assert.deepEqual(await sel(), [0, 30, 60]); await w.click('[data-ease=bounce]'); assert.ok((await cur()).keys.y.every((k) => k.e === 'bounce')); ok('緩急もまとめて付く'); await w.keyboard.press('Control+z');
    // コピーして別のクリップへ
    await w.mouse.click(...await K(30, L)); await w.keyboard.press('Control+a'); await w.keyboard.press('Control+c'); await settle(20); await ev(() => __cmc.act('addText')); await w.waitForTimeout(150); await w.keyboard.press('Control+Enter'); await ev(() => { __cmc.app.edit(() => { __cmc.app.project.clips[1].dur = 130; }); }); await settle(30); await w.keyboard.press('Control+v');
    let n = await cur(); assert.deepEqual(n.keys.x.map((k) => [k.t, k.v]), [[10, -400], [40, 0], [70, 400]]); assert.ok(n.keys.x[1].o); assert.equal((await ev(() => __cmc.app.project.clips.length)), 2); ok('キーフレームを別のクリップへ貼り付け');
    await ev(() => __cmc.act('turnKeys')); n = await cur(); assert.deepEqual(n.keys.x.map((k) => [k.t, k.v]), [[10, 400], [40, 0], [70, -400]]); ok('動きを逆にする');
    await w.keyboard.press('Delete'); n = await cur(); assert.ok(!Object.keys(n.keys).length); await w.keyboard.press('Control+z'); assert.equal((await cur()).keys.x.length, 3); ok('まとめて消す / 元に戻す');
    // 自動のゆれ
    await ev(() => { [...document.querySelectorAll('summary')].find((s) => s.textContent === '自動のゆれ').click(); }); await w.fill('input[type=number][data-prop=wx]', '60'); await w.press('input[type=number][data-prop=wx]', 'Enter'); await w.fill('input[type=number][data-prop=wr]', '25'); await w.press('input[type=number][data-prop=wr]', 'Enter'); assert.equal((await cur()).wx, 60);
    await ev(async () => { const { app, M, A } = __cmc, p = app.project; app.edit(() => { const s = M.addShape(p, 'star', 0, 5); Object.assign(s, { dur: 150, y: 200, w: 160, h: 160, ws: 40, wo: 70, whz: 2, mblur: true }); A.setKey(s, 'rotation', 0, 0); A.setKey(s, 'rotation', 20, 72); A.setRepeat(s, 'rotation', 'add'); }); });
    await settle(100); await shot('all'); await exportAndCompare(e, w, path.join(out, 'motion-path.mp4'), 3); ok('曲線・くり返し・ゆれが、書き出しと一致');
    // 保存する形でも残る
    assert.ok(await ev(() => { const p = JSON.parse(JSON.stringify(__cmc.app.project)); return __cmc.M.normalize(p).clips.some((c) => c.rep && c.keys.x?.[1].o); }));
  }
  assert.deepEqual(errors, []); failed = false;
} catch (x) { await (await e.firstWindow()).screenshot({ path: path.join(out, 'fail-motion.png') }).catch(() => {}); console.error('失敗:', x.message, x.stack?.split('\n').find((l) => l.includes('motion-ui')), errors); } finally { await e.evaluate(({ app }) => app.exit(0)).catch(() => {}); }
process.exit(failed ? 1 : 0);
