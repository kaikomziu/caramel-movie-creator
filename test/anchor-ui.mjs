// アンカーポイントを画面から操作し、絵がずれないこと・軸が動かないこと・書き出しが同じ絵になることを確かめる
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { exportAndCompare } from './compare.mjs';
const require = createRequire(import.meta.url), out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, 'user-anchor'), lib = path.join(out, 'lib-anchor');
fs.rmSync(user, { recursive: true, force: true }); for (const d of [user, lib]) fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ lastDir: lib }));
const exe = process.env.CMC_EXE, errors = [], ok = (m) => console.log('OK', m); let failed = true;
const e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
try {
  const w = await e.firstWindow(); w.on('pageerror', (x) => errors.push(x.stack)); w.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); await w.waitForSelector('#files > *');
  const ev = (f, a) => w.evaluate(f, a), cur = () => ev(() => structuredClone(__cmc.app.project.clips.find((c) => __cmc.app.selection.includes(c.id))));
  const settle = async (f) => { await ev((n) => { __cmc.player.pause(); __cmc.player.drawnFrame = -1; __cmc.app.seek(n); }, f); await w.waitForFunction((n) => __cmc.player.drawnFrame === n, f, { polling: 10 }); };
  const edit = (f) => ev(`__cmc.app.edit(() => { const { A, M, app } = __cmc, p = app.project, c = p.clips.find((k) => app.selection.includes(k.id)); (${f})(c, A, M, p, app); })`);
  // 赤い点と青い点の真ん中（プロジェクトの px）
  const dots = async (f = 5) => { await settle(f); return ev(() => { const s = document.getElementById('screen'), d = s.getContext('2d').getImageData(0, 0, s.width, s.height).data, k = 1280 / s.width, r = [0, 0, 0], b = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { const q = d[i] > 200 && d[i + 1] < 60 && d[i + 2] < 60 ? r : d[i + 2] > 200 && d[i] < 60 && d[i + 1] < 60 ? b : null; if (q) { const n = i / 4; q[0]++; q[1] += (n % s.width) + 0.5; q[2] += Math.floor(n / s.width) + 0.5; } } return { red: [r[1] / r[0] * k, r[2] / r[0] * k], blue: [b[1] / b[0] * k, b[2] / b[0] * k] }; }); };
  const near = (a, b, n = 1, m = '') => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < n, `${m} ${a} ≠ ${b}`), same = (a, b, n, m) => { near(a.red, b.red, n, m); near(a.blue, b.blue, n, m); };
  const to = (q) => ev(([x, y]) => { const r = document.getElementById('screen').getBoundingClientRect(), k = r.width / 1280; return [r.left + x * k, r.top + y * k]; }, q), drag = async (a, b, alt) => { a = await to(a); b = await to(b); if (alt) await w.keyboard.down('Alt'); await w.mouse.move(...a); await w.mouse.down(); await w.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await w.mouse.move(...b, { steps: 4 }); await w.mouse.up(); if (alt) await w.keyboard.up('Alt'); };
  // 800x600 の絵。赤い点は左上から (200, 150)、青い点は (650, 450)
  const png = await ev(async () => { const c = new OffscreenCanvas(800, 600), g = c.getContext('2d'); g.fillStyle = '#e8dcc0'; g.fillRect(0, 0, 800, 600); g.strokeStyle = '#444'; g.lineWidth = 8; g.strokeRect(4, 4, 792, 592); for (const [x, y, q] of [[200, 150, '#ff0000'], [650, 450, '#0000ff']]) { g.fillStyle = q; g.beginPath(); g.arc(x, y, 30, 0, 7); g.fill(); } const a = new Uint8Array(await (await c.convertToBlob()).arrayBuffer()); let t = ''; for (const x of a) t += String.fromCharCode(x); return btoa(t); }), pic = path.join(lib, '点.png'); fs.writeFileSync(pic, Buffer.from(png, 'base64'));
  await ev((f) => __cmc.placeFiles([f], 0, 0), pic); await ev(() => { Object.assign(__cmc.app.project, { width: 1280, height: 720, fps: 30 }); Object.assign(__cmc.app.project.clips[0], { dur: 30, scale: 50, rotation: 20, x: 60, y: 10 }); __cmc.app.commit(); __cmc.app.select([__cmc.app.project.clips[0].id]); });
  const was = await dots();

  // 設定欄
  await w.click('[data-group=base]'); const box = w.locator('details[data-name="位置と大きさ"]'); if (!await box.evaluate((d) => d.open)) await box.locator('summary').click();
  assert.equal(await box.locator('.spots .on').getAttribute('data-spot'), '0,0'); await box.locator('[data-spot="-50,50"]').click(); let c = await cur(); assert.deepEqual([c.anX, c.anY], [-50, 50]); same(await dots(), was, 0.6, '9 か所'); assert.equal(await box.locator('.spots .on').getAttribute('data-spot'), '-50,50');
  const nx = box.locator('input[type=number][data-prop=anX]'); await nx.fill('-25'); await nx.press('Enter'); const ny = box.locator('input[type=number][data-prop=anY]'); await ny.fill('-25'); await ny.press('Enter'); c = await cur(); assert.deepEqual([c.anX, c.anY], [-25, -25]); same(await dots(), was, 0.6, '数値'); ok('9 か所のボタンでも数値でも、絵はずれない');
  await box.locator('[data-opt=flipH]').click(); await edit((c) => { c.flipH = false; }); await ev(() => { __cmc.act('undo'); __cmc.act('undo'); }); same(await dots(), was, 0.6, '戻す');
  // 赤い点（-25, -25）を軸に回して縮めても、赤い点は動かない
  for (const [r, s] of [[20, 50], [110, 50], [250, 80], [20, 30]]) { await edit(`(c) => { c.rotation = ${r}; c.scale = ${s}; }`); near((await dots()).red, was.red, 0.8, `${r} 度`); } await edit((c) => { c.rotation = 20; c.scale = 50; }); same(await dots(), was, 0.6); ok('回転と拡大の間、アンカーに置いた点は動かない');

  // プレビューで動かす
  await box.locator('[data-run=anchor]').click(); assert.ok(await box.locator('[data-run=anchor]').evaluate((b) => b.classList.contains('on'))); await drag(was.red, was.blue, true); c = await cur(); near([c.anX, c.anY], [31.25, 25], 0.6, 'ドラッグ先'); same(await dots(), was, 0.6, 'ドラッグ'); await w.screenshot({ path: path.join(out, 'anchor-ui.png') }); ok('プレビューのドラッグで動かせて、絵はずれない');
  const corner = await ev(async () => { const { cornersOf } = await import('/js/compositor.js'), p = __cmc.app.project; return cornersOf(p, p.clips[0], 5)[1]; }); await drag(was.blue, [corner[0] + 3, corner[1] + 2]); c = await cur(); assert.deepEqual([c.anX, c.anY], [50, -50]); ok('端と真ん中に吸い付く');
  const before = await cur(); await ev(() => __cmc.act('undo')); c = await cur(); near([c.anX, c.anY], [31.25, 25], 0.6); await ev(() => __cmc.act('redo')); assert.deepEqual(await cur(), before); await w.keyboard.press('Escape'); assert.equal(await ev(() => __cmc.app.handles.spot), false); await ev(() => document.activeElement?.blur()); await w.keyboard.press('y'); assert.equal(await ev(() => __cmc.app.handles.spot), true); await w.keyboard.press('y'); assert.equal(await ev(() => __cmc.app.handles.spot), false); ok('1 回のドラッグが元に戻す 1 回分。Esc と Y で切り替わる');
  // 回す・大きさを変える取っ手も、アンカーが軸
  await box.locator('[data-spot="-50,-50"]').click(); const mark = await ev(async () => { const { pivotOf } = await import('/js/compositor.js'), p = __cmc.app.project; return pivotOf(p, p.clips[0], 5); }), at = (i) => ev(async (i) => { const { cornersOf } = await import('/js/compositor.js'), p = __cmc.app.project; return cornersOf(p, p.clips[0], 5)[i]; }, i); near(await at(0), mark, 0.1);
  const far = await at(2); await drag(far, [mark[0] + (far[0] - mark[0]) * 1.4, mark[1] + (far[1] - mark[1]) * 1.4]); c = await cur(); assert.ok(Math.abs(c.scale - 70) < 1.5, `${c.scale}`); near(await at(0), mark, 0.1); near(await at(2), [mark[0] + (far[0] - mark[0]) * 1.4, mark[1] + (far[1] - mark[1]) * 1.4], 4); ok('角を引くと、アンカーの角を留めたまま大きさが変わる');
  await w.screenshot({ path: path.join(out, 'anchor-corner.png') });

  // キーフレーム・立体・反転・グループ・文字・ブラーを重ねて、書き出しと比べる
  await edit((c, A) => { Object.assign(c, { anX: -50, anY: 0, x: -200, y: 0, scale: 40, rotation: 0, mblur: true }); A.setKey(c, 'rotation', 0, -40); A.setKey(c, 'rotation', 29, 60); });
  await edit((c, A, M, p) => {
    const put = (k, o) => Object.assign(k, { dur: 30, ...o }), d = structuredClone(c); p.clips.push(Object.assign(d, { id: 'door', layer: 1, mblur: false, keys: {}, anX: -50, anY: 0, x: 250, y: -150, scale: 35, flipH: true, cin: { type: 'pop', dur: 10, amp: 100 } })); A.setKey(d, 'ry', 0, 80); A.setKey(d, 'ry', 29, 10);
    const t = put(M.addText(p, 0, 2), { text: 'のびる', size: 90, y: 260, anX: -50 }); A.setKey(t, 'scale', 0, 20); A.setKey(t, 'scale', 29, 100);
    const s = put(M.addShape(p, 'star', 0, 3), { w: 160, h: 160, x: 400, y: 180, anY: 50, rpN: 4, rpR: 25 }), g = M.group(p, [s.id], { px: 400, py: 180, pw: 160, ph: 160 }); Object.assign(g, { anX: 50, anY: 50, shadow: 60 }); A.setKey(g, 'rotation', 0, 0); A.setKey(g, 'rotation', 29, 90);
  });
  // 掛け方の違う道（直接・効果あり）でも、同じ場所に出る
  await ev(() => __cmc.app.select(['door'])); for (const f of [12, 22]) { await settle(f); const q = await ev(async (f) => { const { cornersOf, pivotOf } = await import('/js/compositor.js'), p = __cmc.app.project, c = p.clips.find((k) => k.id === 'door'), a = cornersOf(p, c, f), m = pivotOf(p, c, f); return [[(a[0][0] + a[3][0]) / 2, (a[0][1] + a[3][1]) / 2], m]; }, f); near(...q, 1, '扉の軸'); }
  await w.screenshot({ path: path.join(out, 'anchor-mix.png') }); await exportAndCompare(e, w, path.join(out, 'anchor.mp4'), 4, 6); ok('回転・立体・反転・登場・複製・グループ・文字・ブラーと重ねても、書き出しと同じ絵');
  // グループの中のものも、画面のとおりにつかめる
  const star = await ev(() => { const { app } = __cmc, g = app.project.clips.find((c) => c.type === 'group'), s = app.project.clips.find((c) => c.parent === g.gid); app.select([s.id]); app.seek(20); return s.id; }); await settle(20); await w.keyboard.press('y'); const g0 = await ev((id) => { const { app } = __cmc, c = app.project.clips.find((k) => k.id === id), h = app.handles, q = h.sheet(c).to([0.5, 0.5]); return q; }, star); await drag([g0[0] + 60, g0[1] + 60], g0); c = await cur(); assert.deepEqual([c.anX, c.anY], [0, 0]); await w.keyboard.press('y'); ok('回っているグループの中身でも、押した場所に置ける');
  // 小さい窓で、指で動かす
  await ev(() => __cmc.app.select(['door'])); await edit((c) => { Object.assign(c, { keys: {}, cin: null, ry: 0, flipH: false, anX: 0, anY: 0, x: 0, y: 0, scale: 60 }); }); await e.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1000, 620)); await w.waitForFunction(() => innerWidth <= 1000); await settle(5); const cdp = await w.context().newCDPSession(w); await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true }); const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const btn = box.locator('[data-run=anchor]'); await btn.scrollIntoViewIfNeeded(); const r = await btn.boundingBox(); await touch('touchStart', r.x + r.width / 2, r.y + r.height / 2); await touch('touchEnd'); await w.waitForFunction(() => __cmc.app.handles.spot === true); const p0 = await to([640, 360]), p1 = await to([540, 300]); await touch('touchStart', ...p0); for (const k of [0.3, 0.6, 1]) await touch('touchMove', p0[0] + (p1[0] - p0[0]) * k, p0[1] + (p1[1] - p0[1]) * k); await touch('touchEnd'); await w.waitForFunction(() => __cmc.app.project.clips.find((c) => c.id === 'door').anX < -5); await w.screenshot({ path: path.join(out, 'anchor-small.png') }); ok('小さい窓で、指でも動かせる');
  assert.deepEqual(errors, []); failed = false; console.log('全部通りました');
} catch (x) { console.error('NG', x.stack.slice(0, 900), errors.slice(0, 4)); try { await (await e.firstWindow()).screenshot({ path: path.join(out, 'anchor-ng.png') }); } catch { /* 閉じている */ } } finally { await e.evaluate(({ app }) => app.exit(0)).catch(() => {}); await e.close().catch(() => {}); process.exitCode = failed ? 1 : 0; }
