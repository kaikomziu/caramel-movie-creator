// 髪揺れを画面から操作し、プレビューと書き出しを比べる。引数: line（ふつうの絵）/ psd（立ち絵のレイヤーだけ）
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { exportAndCompare, ff } from './compare.mjs';
import { makePsd } from './psd-make.mjs';
const require = createRequire(import.meta.url), only = process.argv[2] || 'line', out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, `user-sway-${only}`), lib = path.join(out, `lib-sway-${only}`);
fs.rmSync(user, { recursive: true, force: true }); for (const d of [user, lib]) fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ lastDir: lib }));
const exe = process.env.CMC_EXE, errors = [], ok = (m) => console.log('OK', m); let failed = true;
const e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
try {
  const w = await e.firstWindow(); w.on('pageerror', (x) => errors.push(x.stack)); w.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); await w.waitForSelector('#files > *'); await w.evaluate(() => __cmc.props.pick('all'));
  const ev = (f, a) => w.evaluate(f, a), cur = () => ev(() => structuredClone(__cmc.app.project.clips[0])), shot = (n) => w.screenshot({ path: path.join(out, `sway-${n}.png`) }), snap = (n) => w.locator('#screen').screenshot({ path: path.join(out, `sway-${n}.png`) });
  const settle = async (f) => { await ev((n) => { __cmc.player.pause(); __cmc.player.drawnFrame = -1; __cmc.app.seek(n); }, f); await w.waitForFunction((n) => __cmc.player.drawnFrame === n, f, { polling: 10 }); };
  const size = (W = 1280, H = 720) => ev(([W, H]) => { Object.assign(__cmc.app.project, { width: W, height: H, fps: 30 }); __cmc.app.commit(); document.getElementById('pq').dispatchEvent(new Event('change')); }, [W, H]);
  const P = async (x, y) => { const s = await w.locator('#screen').boundingBox(), k = s.width / await ev(() => __cmc.app.project.width); return [s.x + x * k, s.y + y * k]; }, line = async (...pts) => { await w.mouse.move(...await P(...pts[0])); await w.mouse.down(); for (const q of pts.slice(1)) await w.mouse.move(...await P(...q), { steps: 6 }); await w.mouse.up(); };
  // y の高さで、色 c の真ん中の x（プロジェクトの px）
  const mid = (y, c) => ev(([y, c]) => { const s = document.getElementById('screen'), k = s.width / __cmc.app.project.width, d = s.getContext('2d').getImageData(0, Math.round(y * k), s.width, 1).data; let n = 0, sum = 0; for (let i = 0; i < s.width; i++) if ([0, 1, 2].every((j) => Math.abs(d[i * 4 + j] - c[j]) < 60)) { n++; sum += i; } return n ? sum / n / k : null; }, [y, c]);
  const edit = (f, a) => ev(`__cmc.app.edit(() => { const c = __cmc.app.project.clips[0], { A, app } = __cmc; (${f})(c, ${JSON.stringify(a ?? null)}, A, app); })`);
  const range = async (y, c, from, to, step = 3) => { const l = []; for (let f = from; f <= to; f += step) { await settle(f); l.push(await mid(y, c)); } return l; }, wide = (l) => Math.max(...l) - Math.min(...l);

  if (only === 'line') {
    // 顔の丸と、下へ伸びる髪が 1 枚になった絵
    const pic = path.join(lib, 'hair.png'); ff('-f', 'lavfi', '-i', 'color=black@0:s=1280x720,format=rgba', '-vf', "geq=r='if(lt(hypot(X-400,Y-200),120),255,if(between(X,740,860)*between(Y,100,600),255,0))':g='if(lt(hypot(X-400,Y-200),120),220,0)':b='if(lt(hypot(X-400,Y-200),120),180,if(between(X,740,860)*between(Y,100,600),200,0))':a='if(lt(hypot(X-400,Y-200),120)+between(X,740,860)*between(Y,100,600),255,0)'", '-frames:v', '1', pic);
    const PINK = [255, 0, 200], SKIN = [255, 220, 180]; await ev((f) => __cmc.placeFiles([f], 0, 0), pic); await size(); await edit((c) => { c.dur = 180; }); await ev(() => __cmc.app.select([__cmc.app.project.clips[0].id])); await settle(10);
    await w.click('[data-run=swayLine]'); await line([800, 110], [800, 350], [800, 590]); let c = await cur(); assert.equal(c.sway.length, 1); assert.ok(Math.abs(c.sway[0].pts[0][1] - 110 / 720) < 0.01 && Math.abs(c.sway[0].pts[4][1] - 590 / 720) < 0.01, JSON.stringify(c.sway[0].pts)); await w.waitForFunction(() => __cmc.player.playing); ok('プレビューに線を引くと、そのまま再生して見せる');
    const root = await range(130, PINK, 0, 80), tip = await range(560, PINK, 0, 80), face = await range(200, SKIN, 0, 80); console.log(`   根元の動き ${wide(root).toFixed(1)}px、毛先 ${wide(tip).toFixed(1)}px、顔 ${wide(face).toFixed(1)}px`); assert.ok(wide(root) < 4 && wide(tip) > 45 && wide(face) < 0.6); await shot('ui'); ok('根元と顔は止まり、毛先だけが揺れる');
    // 点を直す・元に戻す
    await line([800, 590], [840, 560]); c = await cur(); assert.ok(Math.abs(c.sway[0].pts[4][0] - 840 / 1280) < 0.01); assert.equal(c.x || 0, 0); await ev(() => __cmc.act('undo')); ok('点をドラッグして線を直せる');
    // 自分の揺れを 0 にして、動きについてくる分だけを見る
    await edit((c) => { c.sway = c.sway.map((o) => ({ ...o, amp: 0 })); c.dur = 180; }); assert.ok(wide(await range(560, PINK, 0, 60, 6)) < 0.6); await edit((c, _, A) => { A.setKey(c, 'x', 30, 0, [0, 0, 1, 1]); A.setKey(c, 'x', 42, 300, [0, 0, 1, 1]); });
    const gap = async (f) => { await settle(f); return (await mid(560, PINK)) - (await mid(130, PINK)); }; const lag = Math.min(await gap(34), await gap(36), await gap(38)), later = Math.max(await gap(48), await gap(52), await gap(56)), end = await gap(170); console.log(`   動いている間 ${lag.toFixed(0)}px、止まったあと ${later.toFixed(0)}px、おさまって ${end.toFixed(1)}px`); assert.ok(lag < -30 && later > 15 && Math.abs(end) < 3); await settle(40); await snap('follow'); ok('動くと毛先が遅れ、止まると行きすぎて、おさまる');
    // 分割しても続きから
    await settle(50); const whole = await mid(560, PINK); await settle(45); await ev(() => __cmc.act('split')); assert.equal(await ev(() => __cmc.app.project.clips.length), 2); await settle(50); assert.ok(Math.abs(await mid(560, PINK) - whole) < 0.6); await ev(() => __cmc.act('undo')); ok('分割しても、続きから揺れる');
    // 風。左右反転・回転しても、画面の右へなびく
    await edit((c) => { c.keys = {}; c.x = 0; c.swW = 60; }); const g1 = await gap(20); await edit((c) => { c.flipH = true; }); const g2 = await gap(20); console.log(`   風 ${g1.toFixed(0)}px / 反転して ${g2.toFixed(0)}px`); assert.ok(g1 > 60 && g2 > 60); await edit((c) => { c.flipH = false; c.swW = 0; }); ok('風は画面の右へ吹く');
    // 拍に合わせる: 1 拍（12 コマ）でちょうど元に戻る
    await ev(() => { __cmc.app.edit(() => { __cmc.app.project.beat = { bpm: 150, at: 0, per: 4, show: true, snap: true }; }); }); await w.selectOption('[data-opt=swBy]', '1.0'); await w.fill('[data-opt=sw-amp]', '20'); await w.press('[data-opt=sw-amp]', 'Enter'); const b = []; for (const f of [3, 15, 27, 9, 21]) { await settle(f); b.push(await mid(560, PINK)); } assert.ok(Math.abs(b[0] - b[1]) < 0.6 && Math.abs(b[1] - b[2]) < 0.6 && Math.abs(b[3] - b[4]) < 0.6 && Math.abs(b[0] - b[3]) > 25, b.join()); ok('拍に合わせて行って戻る');
    // 全体を揺らす。画面いっぱいの絵でも、はみ出した分が切れない
    await edit((c) => { c.sway = []; c.scale = 60; }); await ev(() => __cmc.act('swayAll')); await edit((c, _, A) => { c.sway = c.sway.map((o) => ({ ...o, by: '', amp: 40 })); A.setKey(c, 'x', 0, -200); A.setKey(c, 'x', 60, 200); A.setKey(c, 'swA', 0, 100); A.setKey(c, 'swA', 100, 0); c.cloop = { type: 'sway', amp: 100, hz: 1 }; }); await settle(30); await snap('all'); await exportAndCompare(e, w, path.join(out, 'sway-line.mp4'), 3, 6); ok('書き出しと同じ絵');
    assert.equal(await ev(async () => (await import('/js/anim.js')).isPlain({ ...__cmc.app.project.clips[0], keys: {}, cloop: null, scale: 100 })), false);
    // 動く動画でも使える・重さ
    const t = await ev(async () => { const { renderFrame } = await import('/js/compositor.js'), p = __cmc.app.project, g = new OffscreenCanvas(1280, 720).getContext('2d'), im = new Image(); im.src = p.media[0].src; await im.decode(); const n = 40, a = performance.now(); for (let i = 0; i < n; i++) { renderFrame(g, p, i, 1, () => im); g.getImageData(0, 0, 1, 1); } return (performance.now() - a) / n; }); console.log(`   1 コマ ${t.toFixed(1)}ms`); assert.ok(t < 25);
  }
  if (only === 'psd') {
    const HAIR = [40, 90, 255], SKIN = [250, 210, 170], pic = path.join(lib, '立ち絵.psd'); // 髪は顔の手前と奥。影は顔でクリッピング
    fs.writeFileSync(pic, makePsd(1600, 1600, [{ name: '前髪', kids: [{ name: '髪の光', x: 1100, y: 300, w: 160, h: 60, color: [255, 255, 255], clip: true }, { name: '右の髪', x: 1100, y: 200, w: 160, h: 1200, color: HAIR }] }, { name: '影', x: 0, y: 900, w: 1600, h: 200, color: [0, 0, 0], clip: true, alpha: 0.5 }, { name: '体', x: 300, y: 150, w: 1000, h: 1300, color: SKIN }, { name: '後ろ', x: 200, y: 100, w: 1200, h: 200, color: [200, 30, 30] }]));
    await ev((f) => __cmc.placeFiles([f], 0, 0), pic); await size(800, 800); await edit((c) => { c.dur = 90; c.blink = 0; }); await ev(() => __cmc.app.select([__cmc.app.project.clips[0].id])); await settle(5); const before = await ev(() => { const s = document.getElementById('screen'); return [...s.getContext('2d').getImageData(0, 0, s.width, s.height).data]; });
    await w.click('[data-run=swayLine]'); await line([590, 110], [590, 400], [590, 690]); let c = await cur(); assert.equal(c.sway[0].on, '前髪/右の髪'); ok('線の下にある髪のレイヤーが、自動で選ばれる');
    const hair = await range(660, HAIR, 0, 72, 6), light = await range(165, [255, 255, 255], 0, 72, 6); console.log(`   毛先 ${wide(hair).toFixed(1)}px、髪の光 ${wide(light).toFixed(1)}px`); assert.ok(!hair.includes(null) && wide(hair) > 40 && light.every((v) => v !== null)); await settle(0); await shot('psd');
    // 顔（髪のレイヤーでないところ）は 1 ドットも動かない
    const body = await ev((b) => { const s = document.getElementById('screen'), d = s.getContext('2d').getImageData(0, 0, s.width, s.height).data; let n = 0; for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width * 0.5; x++) for (let j = 0; j < 3; j++) n = Math.max(n, Math.abs(d[(y * s.width + x) * 4 + j] - b[(y * s.width + x) * 4 + j])); return n; }, before); assert.ok(body <= 1, `${body}`); ok('体は動かず、クリッピングした光は髪と一緒に動く');
    // 強さ 0 なら、揺れのないときとまったく同じ
    await edit((c) => { c.swA = 0; }); await settle(5); const zero = await ev((b) => { const s = document.getElementById('screen'), d = s.getContext('2d').getImageData(0, 0, s.width, s.height).data; let n = 0; for (let i = 0; i < d.length; i++) n = Math.max(n, Math.abs(d[i] - b[i])); return n; }, before); assert.ok(zero <= 1, `${zero}`); await edit((c) => { c.swA = 0.001; }); await settle(5); const near = await ev((b) => { const s = document.getElementById('screen'), d = s.getContext('2d').getImageData(0, 0, s.width, s.height).data; let n = 0; for (let i = 0; i < d.length; i++) n += Math.abs(d[i] - b[i]); return n / d.length; }, before); console.log(`   曲げる道を通したときの差 ${near.toFixed(3)} / 255`); assert.ok(near < 0.6); ok('揺れが 0 なら元の絵のまま');
    await edit((c) => { c.swA = 150; }); await w.selectOption('[data-opt=swOn]', '前髪'); assert.equal((await cur()).sway[0].on, '前髪'); assert.ok(wide(await range(660, HAIR, 0, 60, 10)) > 40); await exportAndCompare(e, w, path.join(out, 'sway-psd.mp4'), 3, 6); ok('グループごと揺らせる。書き出しと同じ絵');
    const t = await ev(async () => { const { renderFrame } = await import('/js/compositor.js'), p = __cmc.app.project, g = new OffscreenCanvas(800, 800).getContext('2d'), n = 40, a = performance.now(); for (let i = 0; i < n; i++) { renderFrame(g, p, i, 1, () => null); g.getImageData(0, 0, 1, 1); } return (performance.now() - a) / n; }); console.log(`   1 コマ ${t.toFixed(1)}ms`); assert.ok(t < 33);
  }
  assert.deepEqual(errors, []); failed = false; console.log('全部通りました', only);
} catch (x) { console.error('NG', x.stack.slice(0, 700), errors.slice(0, 4)); try { await (await e.firstWindow()).screenshot({ path: path.join(out, `sway-ng-${only}.png`) }); } catch { /* 閉じている */ } } finally { await e.evaluate(({ app }) => app.exit(0)).catch(() => {}); await e.close().catch(() => {}); process.exitCode = failed ? 1 : 0; }
