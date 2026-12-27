// v0.8.0 の機能を画面から操作し、プレビューと書き出しを比べる。引数: look / trans / draw / curve / sound
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { exportAndCompare, ff } from './compare.mjs';
const require = createRequire(import.meta.url), only = process.argv[2] || 'look', out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, `user-fx-${only}`), lib = path.join(out, `lib-fx-${only}`);
fs.rmSync(user, { recursive: true, force: true }); for (const d of [user, lib]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ lastDir: lib }));
// 素材: A = 絵が動く動画（1 秒ごとに「ピッ」、毎秒 2 回の低い「ドン」）、B = 別の動画
const A1 = path.join(lib, 'a.mp4'), B1 = path.join(lib, 'b.mp4');
ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=8,hue=s=0.4', '-f', 'lavfi', '-i', "aevalsrc='0.8*sin(2*PI*70*t)*exp(-14*mod(t,0.5))+0.35*sin(2*PI*3000*t)*lt(mod(t,1),0.04)':s=48000:d=8", '-c:v', 'libx264', '-g', '15', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', A1);
ff('-f', 'lavfi', '-i', 'mandelbrot=s=640x360:r=30:end_scale=0.05', '-t', '4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', B1);
const exe = process.env.CMC_EXE, errors = [], ok = (m) => console.log('OK', m); let failed = true;
const e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
try {
  const w = await e.firstWindow(); w.on('pageerror', (x) => errors.push(x.message)); w.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await w.waitForSelector('#files > *'); await w.evaluate(() => __cmc.props.pick('all'));
  const ev = (f, a) => w.evaluate(f, a), cur = () => ev(() => structuredClone(__cmc.app.project.clips.find((c) => c.id === __cmc.app.selection[0])));
  const settle = async (f) => { await ev((n) => { __cmc.player.drawnFrame = -1; __cmc.app.seek(n); }, f); await w.waitForFunction((n) => __cmc.player.drawnFrame === n, f, { polling: 10 }); };
  const snap = (n) => w.locator('#screen').screenshot({ path: path.join(out, `fx-${n}.png`) }), shot = (n) => w.screenshot({ path: path.join(out, `fx-${n}.png`) });
  const P = async (x, y) => { const s = await w.locator('#screen').boundingBox(), k = s.width / 1280; return [s.x + (640 + x) * k, s.y + (360 + y) * k]; };
  const drag = async (a, b, key) => { await w.mouse.move(...await P(...a)); if (key) await w.keyboard.down(key); await w.mouse.down(); for (const q of Array.isArray(b[0]) ? b : [b]) await w.mouse.move(...await P(...q), { steps: 5 }); await w.mouse.up(); if (key) await w.keyboard.up(key); };
  const open = (name) => ev((n) => { for (const d of document.querySelectorAll('#propBody details')) if (d.querySelector('summary').textContent === n) { d.open = true; d.scrollIntoView(); } }, name);
  const load = async (files) => { await ev((f) => __cmc.placeFiles(f, 0, 0), files); await w.waitForFunction((n) => __cmc.app.project.clips.length >= n, files.length); };
  const size = () => ev(() => { Object.assign(__cmc.app.project, { width: 1280, height: 720, fps: 30 }); __cmc.app.commit(); __cmc.act('zoomFit'); });
  await size();

  if (only === 'look') {
    await load([A1]); await size(); await ev(() => { const { app } = __cmc; app.edit(() => { app.project.clips[0].dur = 90; }); app.select([app.project.clips[0].id]); });
    await settle(45); await w.selectOption('[data-opt=cin]', 'flipX'); await w.waitForFunction(() => __cmc.player.playing); await w.waitForFunction(() => !__cmc.player.playing && __cmc.player.frame === 45, null, { timeout: 8000 });
    await w.fill('[data-opt=cin-dur]', '1'); await w.press('[data-opt=cin-dur]', 'Enter'); await w.selectOption('[data-opt=cout]', 'fall'); await w.selectOption('[data-opt=cloop]', 'float'); await ev(() => __cmc.player.pause()); let c = await cur();
    assert.deepEqual([c.cin.type, c.cin.dur, c.cout.type, c.cloop.type], ['flipX', 30, 'fall', 'float']); await settle(6); await shot('ui-cin'); ok('動画に、登場・退場・ずっとのアニメ');
    await w.keyboard.press('Escape'); await ev(() => document.activeElement.blur()); await settle(45); await w.keyboard.press('s'); const [l, r] = await ev(() => __cmc.app.project.clips.map((k) => [k.cin, k.cout, k.cloop])); assert.ok(l[0] && !l[1] && l[2] && !r[0] && r[1] && r[2]); await w.keyboard.press('Control+z'); ok('分割すると、登場は前、退場は後ろに残る');
    await ev(() => { const { app } = __cmc, c = app.project.clips[0]; app.edit(() => Object.assign(c, { cin: null, cout: null, cloop: null, scale: 50 })); app.select([c.id]); });
    await open('立体と変形'); await settle(20); await w.fill('input[type=number][data-prop=ry]', '40'); await w.press('input[type=number][data-prop=ry]', 'Enter'); await settle(20); await shot('ui-3d'); await w.fill('input[type=number][data-prop=ry]', '0'); await w.press('input[type=number][data-prop=ry]', 'Enter');
    await drag([320, 180], [400, 260], 'Control'); c = await cur(); assert.ok(Math.abs(c.qx2 - 12.5) < 1 && Math.abs(c.qy2 - 22) < 1.5 && c.scale === 50, JSON.stringify([c.qx2, c.qy2, c.scale])); await settle(20); await shot('ui-quad'); ok('角を Ctrl+ドラッグすると、その角だけ動く');
    await open('動く効果'); await w.selectOption('[data-opt=preset-fx]', 'vhs'); c = await cur(); assert.equal(c.fxVhs, 60); await w.selectOption('[data-opt=preset-fx]', ''); assert.equal((await cur()).fxVhs, undefined); await w.keyboard.press('Control+z'); ok('動く効果のひな形と、元に戻す');
    await ev(() => { const { app, A } = __cmc; app.edit(() => { const c = app.project.clips[0]; A.setKey(c, 'fxGl', 0, 0); A.setKey(c, 'fxGl', 30, 100); }); });
    // 見本: 登場 24 種、ずっと 15 種、効果、変形、複製を並べる
    await ev(async () => {
      const { app, M, A } = __cmc, C = await import('/js/clipanim.js'), { PRESETS, applyPreset } = await import('/js/presets.js'), p = app.project, one = p.clips[0]; window.sheet = [];
      const page = (list) => { const clips = []; list.forEach(([o, fn], i) => { const c = { ...structuredClone(one), id: `k${i}`, layer: i, start: 0, dur: 60, keys: undefined, scale: 15, x: -510 + (i % 6) * 204, y: -290 + Math.floor(i / 6) * 145, cin: null, cout: null, cloop: null }; for (const k of Object.keys(A.PROPS)) if (!['x', 'y', 'scale', 'opacity', 'rotation', 'volume'].includes(k)) delete c[k]; Object.assign(c, o); fn?.(c); clips.push(c); }); window.sheet.push(clips); };
      page(Object.keys(C.CIN).map((type) => [{ cin: { type, dur: 20, amp: 60 }, cout: { type, dur: 20, amp: 60 } }]));
      page([...Object.keys(C.CLOOP).map((type) => [{ cloop: { type, amp: 200, hz: 1 } }]), ...Object.entries(PRESETS.fx.list).map(([k]) => [{}, (c) => applyPreset(p, c, 'fx', k)])]);
      page([...Object.keys(PRESETS.solid.list).map((k) => [{}, (c) => applyPreset(p, c, 'solid', k)]), ...Object.keys(PRESETS.repeat.list).map((k) => [{ scale: 5 }, (c) => { applyPreset(p, c, 'repeat', k); for (const q of ['rpX', 'rpY', 'rpC']) if (c[q]) c[q] *= 0.2; c.cloop = { type: 'sway', amp: 300, hz: 1 }; }]), ...Object.keys(PRESETS.echo.list).map((k) => [{ scale: 6, cloop: { type: 'orbit', amp: 100, hz: 1 } }, (c) => applyPreset(p, c, 'echo', k)]), [{ qx0: 20, qy1: -15, qx2: 15, blur: 4, opacity: 70, shadow: 80, radius: 40 }], [{ ry: 50, glow: 60, mask: 'star', maskW: 90, maskH: 100 }], [{ fxTwist: 60, mblur: true, cloop: { type: 'spin', amp: 100, hz: 0.5 } }]]);
    });
    for (let i = 0; i < 3; i++) { await ev((n) => { const { app } = __cmc; app.project.clips = structuredClone(window.sheet[n]); app.selection = []; app.commit(); __cmc.player.reset(); }, i); for (const f of i ? [4, 25] : [6, 12, 47]) { await settle(f); await snap(`look${i}-${f}`); } await exportAndCompare(e, w, path.join(out, `fx-look${i}.mp4`), 6, 7); }
    ok('全種類が、書き出しと一致');
  }

  if (only === 'trans') {
    await load([A1, B1]); await size(); const types = await ev(() => Object.keys(__cmc.A.TRANS)); assert.ok(types.length >= 30);
    await ev(() => { const { app } = __cmc, p = app.project, [a, b] = p.clips; b.layer = a.layer; a.start = 0; a.dur = 40; b.start = 40; b.dur = 60; a.tout = { type: 'fade', dur: 10 }; app.commit(); app.select([b.id]); }); await w.click('[data-tab=trans]'); await w.selectOption('#tin', 'zoomFly'); assert.equal((await cur()).tin.type, 'zoomFly');
    const rows = []; for (const t of types.slice(types.indexOf('zoomFly'))) { await ev((type) => { const { app } = __cmc; app.project.clips[1].tin = { type, dur: 20 }; app.commit(); }, t); const row = []; for (const f of [43, 47, 49, 51, 55]) { await settle(f); const n = `tr-${t}-${f}`; await w.locator('#screen').screenshot({ path: path.join(out, `${n}.png`) }); row.push(path.join(out, `${n}.png`)); } rows.push(row); }
    const all = rows.flat(), W = 200, H = 112; ff(...all.flatMap((f) => ['-i', f]), '-filter_complex', `${all.map((_f, i) => `[${i}:v]scale=${W}:${H},setsar=1[s${i}]`).join(';')};${all.map((_f, i) => `[s${i}]`).join('')}xstack=inputs=${all.length}:layout=${all.map((_f, i) => { const r = Math.floor(i / 5); return `${((i % 5) + (r % 2) * 5) * W}_${Math.floor(r / 2) * H}`; }).join('|')}:fill=black`, '-frames:v', '1', path.join(out, 'fx-trans.png')); for (const f of all) fs.rmSync(f);
    // 全部を並べて書き出し
    await ev((types) => { const { app } = __cmc, p = app.project, [a, b] = p.clips; p.clips = types.map((type, i) => ({ ...structuredClone(i % 2 ? b : a), id: `t${i}`, start: i * 16, dur: 16, in: 0.5, tout: i === types.length - 1 ? { type: 'cube', dur: 8 } : null, tin: { type, dur: 10 } })); app.selection = []; app.commit(); __cmc.player.reset(); }, types);
    await exportAndCompare(e, w, path.join(out, 'fx-trans.mp4'), 5, 7); ok(`切り替え ${types.length} 種類が、書き出しと一致`);
  }

  if (only === 'draw') {
    const add = async (label) => { await w.click('#addBtn'); await w.click('#addShape'); await w.click(`#ctx button:has-text("${label}")`); };
    await add('線・矢印'); await drag([-400, -200], [-100, -50]); let c = await cur(); assert.ok(Math.abs(c.w - 335) < 4 && Math.abs(c.rotation - 26.6) < 1 && c.headB, JSON.stringify(c)); ok('線・矢印をプレビューに引く');
    await add('手描きの線'); await drag([100, 0], [[200, -120], [300, 0], [400, 120], [500, 0]]); c = await cur(); assert.ok(c.path.length > 8 && Math.abs(c.w - 400) < 6, `${c.path.length} ${c.w}`); await w.click('[data-tab=motion]'); await w.click('[data-motion=draw]'); c = await cur(); assert.equal(c.keys.trimB.length, 2); ok('手描きの線を引いて、描かれるアニメを付ける');
    await add('手描きの線'); await w.keyboard.press('Escape'); assert.equal(await ev(() => __cmc.app.project.clips.length), 2); assert.ok(await ev(() => !__cmc.handles.ink && !__cmc.app.pending)); ok('Esc でやめると、何も残らない');
    await w.click('#addBtn'); await w.click('#addParticle'); await w.click('#ctx button:has-text("紙吹雪")'); assert.equal((await cur()).type, 'particle'); await w.fill('[data-opt=ptN]', '150'); await w.press('[data-opt=ptN]', 'Enter'); assert.equal((await cur()).ptN, 150); await settle(20); await shot('ui-draw'); ok('粒を追加して量を変える');
    const cont = await ev(async () => { const { app, M } = __cmc, { renderFrame } = await import('/js/compositor.js'), get = () => { const g = new OffscreenCanvas(640, 360).getContext('2d'); renderFrame(g, app.project, 60, 0.5, () => null); return g.getImageData(0, 0, 640, 360).data; }; const a = get(); app.edit(() => M.split(app.project, 40, app.project.clips.map((c) => c.id))); const b = get(); let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 2) n++; return n; }); assert.equal(cont, 0); await w.keyboard.press('Control+z'); ok('粒と線は、分割しても続きから動く');
    await ev(async () => { // 図形と粒の見本
      const { app, M, A } = __cmc, p = app.project, { PARTICLES } = await import('/js/particles.js'), pen = p.clips.find((k) => k.shape === 'pen').path; p.clips = []; let l = 0;
      Object.keys(M.SHAPES).forEach((shape, i) => [0, 1].forEach((m) => { const c = M.addShape(p, shape, 0, l++); Object.assign(c, { layer: l, dur: 90, w: 150, h: shape === 'stroke' ? 1 : 110, x: -540 + (i % 9) * 135, y: -270 + m * 150, scale: 80, strokeW: 8, dash: m && i % 2, headA: !!m, ...(shape === 'pen' && { path: pen }), radius: 20 }); A.applyMotion(p, c, m ? 'runner' : 'draw', 0); }));
      Object.keys(PARTICLES).forEach((k, i) => { const c = M.addParticle(p, k, 0, l++); Object.assign(c, { layer: l, dur: 90, w: 300, h: 180, seed: 5, x: -480 + (i % 4) * 320, y: 30 + Math.floor(i / 4) * 130, scale: 100, cropL: 0 }); });
      app.selection = []; app.commit();
    });
    for (const f of [12, 40]) { await settle(f); await snap(`draw-${f}`); }
    await exportAndCompare(e, w, path.join(out, 'fx-draw.mp4'), 6, 6); ok('図形の線と粒が、書き出しと一致');
    await ev(async () => { const { app, M } = __cmc, p = app.project; p.clips = []; for (const [k, s] of [['snow', 0], ['confetti', 40], ['fire', 80], ['sakura', 120], ['rain', 160], ['kira', 200]]) Object.assign(M.addParticle(p, k, s), { dur: 40, seed: 7 }); app.commit(); }); for (const [i, f] of [20, 60, 118, 140, 180, 220].entries()) { await settle(f); await snap(`pt-${i}`); }
    const ms = await ev(async () => { const { renderFrame } = await import('/js/compositor.js'), g = new OffscreenCanvas(1280, 720).getContext('2d'), p = __cmc.app.project, t = performance.now(); for (let i = 0; i < 40; i++) { renderFrame(g, p, 60 + (i % 10), 1, () => null); g.getImageData(0, 0, 1, 1); } return (performance.now() - t) / 40; }); console.log(`   紙吹雪 1 コマ ${ms.toFixed(1)} ms`); assert.ok(ms < 40);
  }

  if (only === 'curve') {
    await load([A1]); await size(); await ev(() => { const { app } = __cmc; app.select([app.project.clips[0].id]); }); await w.selectOption('[data-opt=curve]', 'montage'); let c = await cur(); const mean = await ev((q) => __cmc.A.curveMean(q), c.curve.pts); assert.ok(Math.abs(c.dur - 240 / mean) <= 1, `${c.dur}`);
    await w.waitForFunction(() => __cmc.app.voice.engines.length); await w.waitForTimeout(100); await open('速度カーブ'); await ev(() => document.querySelector('.curve').scrollIntoView({ block: 'center' })); await w.waitForTimeout(400); const b = await w.locator('[data-opt=curve-canvas]').boundingBox(); const at = (x, v) => [b.x + 8 + x * (b.width - 16), b.y + 8 + ((1 - Math.log10(v)) / 2) * (b.height - 16)];
    await w.mouse.move(...at(0, 3)); await w.mouse.down(); await w.mouse.move(...at(0, 1), { steps: 5 }); await w.mouse.up(); c = await cur(); assert.equal(c.curve.pts[0][1], 1); await shot('ui-curve');
    const n = c.curve.pts.length; await w.mouse.click(...at(0.2, 6)); c = await cur(); assert.equal(c.curve.pts.length, n + 1); const q = c.curve.pts.find((k) => Math.abs(k[0] - 0.2) < 0.02); await w.mouse.dblclick(...at(q[0], q[1])); assert.equal((await cur()).curve.pts.length, n); ok('速度カーブの点を動かす・足す・消す');
    await w.selectOption('[data-opt=curve]', ''); c = await cur(); assert.deepEqual([c.dur, c.curve], [240, undefined]); ok('外すと、元の長さに戻る');
    await w.selectOption('[data-opt=curve]', 'montage'); await ev(() => document.activeElement.blur()); const { frames } = await exportAndCompare(e, w, path.join(out, 'fx-curve.mp4'), 1, 5); ok('速度カーブの映像が、書き出しと全部のコマで一致');
    // 音: 1 秒ごとの「ピッ」が、映像と同じ時刻に鳴っているか
    const pcm = ff('-i', path.join(out, 'fx-curve.mp4'), '-af', 'highpass=f=2000', '-ac', '1', '-ar', '48000', '-f', 'f32le', 'pipe:1'), x = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.length & ~3))), want = await ev(() => { const { app, A } = __cmc, c = app.project.clips[0], l = []; for (let s = 1; s < 8; s++) l.push(A.timeAt(app.project, c, s) / 30); return l; });
    const err = want.map((t) => { let i = Math.floor((t - 0.12) * 48000); const z = Math.min(x.length, i + 0.3 * 48000); let top = 0; for (let k = i; k < z; k++) top = Math.max(top, Math.abs(x[k])); while (i < z && Math.abs(x[i]) < top * 0.4) i++; return (i / 48000 - t) * 1000; }); console.log('   音のずれ (ms)', err.map((v) => v.toFixed(1)).join(' ')); assert.ok(err.every((v) => Math.abs(v) < 25)); ok('音も同じ時刻に鳴る');
    // 再生して、映像がカーブどおりに進むか
    await ev(() => __cmc.player.seek(0)); const drift = await ev(async () => { const { player, app, A } = __cmc, c = app.project.clips[0], d = []; player.play(); await new Promise((r) => setTimeout(r, 500)); const t0 = performance.now(); while (performance.now() - t0 < 2600 && player.playing) { await new Promise((r) => requestAnimationFrame(r)); const el = player.el(c, app.project)?.el; if (el && player.frame < c.dur - 5) d.push(Math.abs(el.currentTime - A.srcTime(app.project, c, player.frame)) / A.speedAt(c, player.frame - c.start)); } player.pause(); d.sort((a, b) => a - b); return [d.length, d[Math.floor(d.length / 2)], d[Math.floor(d.length * 0.95)]]; }); console.log('   再生のずれ 中央・95% (秒)', drift); assert.ok(drift[1] < 0.08 && drift[2] < 0.25); ok('再生しても、カーブどおりに進む');
    await settle(Math.floor(frames / 2)); await w.keyboard.press('s'); await exportAndCompare(e, w, path.join(out, 'fx-curve2.mp4'), 3, 5); ok('分割しても一致');
  }

  if (only === 'sound') {
    await load([A1]); await size(); await w.click('#addBtn'); await w.click('[data-act=addWave]'); let c = await cur(); assert.equal(c.type, 'wave'); await w.waitForFunction(async () => (await import('/js/sound.js')).spectra.size === 1); await settle(32); await shot('ui-wave'); ok('波形を置くと、音を調べて動く');
    await ev(() => { const { app, M } = __cmc; app.edit(() => { const c = M.addShape(app.project, 'heart', 0, 3); Object.assign(c, { x: 400, y: -150, dur: 240 }); app.selection = [c.id]; }); }); await open('音に合わせて動かす'); await w.selectOption('[data-opt=preset-sound]', 'beat'); c = await cur(); assert.deepEqual([c.auS, c.auBand], [30, 'low']);
    const s = await ev(async () => { const { nudge } = await import('/js/clipanim.js'), p = __cmc.app.project, c = p.clips.at(-1); return Array.from({ length: 60 }, (_, i) => nudge(p, c, 30 + i).scale); }); const near = [1, 16, 31, 46].map((i) => s[i]), far = [13, 28, 43, 58].map((i) => s[i]); console.log('   ドンの直後', near.map((v) => v.toFixed(2)).join(' '), ' 直前', far.map((v) => v.toFixed(2)).join(' ')); assert.ok(Math.min(...near) > Math.max(...far) + 0.08); ok('低い音に合わせて大きくなる');
    await ev(async () => { const { app, M } = __cmc, p = app.project, { WAVES } = await import('/js/shapes.js'); Object.keys(WAVES).forEach((k, i) => { const c = M.addWave(p, 0, 5 + i); Object.assign(c, { wvKind: k, dur: 60, x: -420 + (i % 3) * 420, y: -230 + Math.floor(i / 3) * 230, w: 360, h: 200, fill2: i % 2 ? '#ff5a7a' : null }); }); p.clips[0].dur = 60; p.clips[0].opacity = 20; for (const c of p.clips) c.dur = 60; app.selection = []; app.commit(); }); await settle(32); await snap('waves');
    await exportAndCompare(e, w, path.join(out, 'fx-sound.mp4'), 2, 6); ok('音に合わせた動きと波形が、書き出しと一致');
  }
  assert.deepEqual(errors, []); failed = false;
} catch (x) { console.error('NG', x.message, errors.slice(0, 5)); const w = e.windows()[0]; await w?.screenshot({ path: path.join(out, `fail-fx-${only}.png`) }).catch(() => {}); process.exitCode = 1; } finally { await e.evaluate(({ app }) => app.exit(0)).catch(() => {}); await e.close().catch(() => {}); }
