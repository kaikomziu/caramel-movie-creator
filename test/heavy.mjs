// 重い使い方の測定: 機能ごとに、1080p の 1 コマを描くのに何 ms かかるか（GPU が描き終わるまで）と、多いクリップでの操作
import { lab } from './lab.mjs';
await lab('heavy', async (t) => {
  const { w, ev } = t;
  const rows = await ev(async () => {
    const { app, M, A, player } = __cmc, C = await import('./js/compositor.js'), res = [], cv = new OffscreenCanvas(1920, 1080), g = cv.getContext('2d', { alpha: false }), look = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    const base = () => ({ ...M.newProject(), fps: 60 });
    const run = (name, make) => {
      const p = base(); make(p); const q = 1, one = (f) => { C.renderFrame(g, p, f, q, () => null, true); look.drawImage(cv, 0, 0, 1, 1); look.getImageData(0, 0, 1, 1); };
      for (let i = 0; i < 6; i++) one(i); const n = 25, a = performance.now(); for (let i = 0; i < n; i++) one(10 + i); res.push([name, +((performance.now() - a) / n).toFixed(1)]);
    };
    const text = (p, i, o) => Object.assign(M.addText(p, 0, i), { dur: 600, text: 'きみと見た夏の空', size: 110, y: i * 90 - 300, ...o }), shape = (p, i, o) => Object.assign(M.addShape(p, 'star', 0, i), { dur: 600, w: 400, h: 400, x: i * 60 - 300, ...o });
    const N = 8, all = (f) => (p) => { for (let i = 0; i < N; i++) f(p, i); };
    run('空', () => {}); run('文字 8', all((p, i) => text(p, i))); run('文字 8 1文字ずつ', all((p, i) => text(p, i, { ain: { type: 'drop', dur: 30, gap: 3, order: 'fwd', unit: 'char' }, aloop: { type: 'wave', amp: 100, hz: 1, unit: 'char' } })));
    run('図形 8', all((p, i) => shape(p, i))); run('ぼかし 8', all((p, i) => shape(p, i, { blur: 20 }))); run('光 8', all((p, i) => shape(p, i, { glow: 60 }))); run('影 8', all((p, i) => shape(p, i, { shadow: 60 })));
    run('色（輝度など）8', all((p, i) => shape(p, i, { bright: 120, sat: 140 }))); run('色の仕上げ 8', all((p, i) => shape(p, i, { temp: 30, fade: 20 }))); run('グリッチ 8', all((p, i) => shape(p, i, { gl: 60, glitch: 60, rgb: 20 }))); run('立体 8', all((p, i) => shape(p, i, { rx: 30, ry: 40 })));
    run('モーションブラー 8', all((p, i) => { const c = shape(p, i, { mblur: true, mb: 80 }); c.keys = { x: [{ t: 0, v: -500, e: null }, { t: 60, v: 500, e: null }] }; }));
    run('残像 8', all((p, i) => shape(p, i, { trail: 5, trN: 5, rotation: 0, cloop: { type: 'orbit', amp: 500, hz: 1 } }))); run('加算 8', all((p, i) => shape(p, i, { blend: 'lighter' }))); run('クリッピング 8', all((p, i) => shape(p, i, { matte: i % 2 === 1 })));
    run('調整レイヤー（ぼかし）', (p) => { all((q, i) => shape(q, i))(p); const c = M.addAdjust ? M.addAdjust(p, 0, 9) : null; if (c) Object.assign(c, { dur: 600, blur: 10 }); });
    for (const k of Object.keys((await import('./js/deco.js')).DECOS)) run(`背景 ${k}`, (p) => { Object.assign(M.addDeco(p, k, 0, 0), { dur: 600 }); });
    for (const k of Object.keys((await import('./js/particles.js')).PARTICLES)) run(`粒 ${k}`, (p) => { Object.assign(M.addParticle(p, k, 0, 0), { dur: 600 }); });
    // 多いクリップでの操作
    app.edit((p = app.project) => { for (let i = 0; i < 1500; i++) { const c = M.addText(p, i * 30, i % 12); c.dur = 60; c.layer = i % 12; c.start = Math.floor(i / 12) * 60; c.text = `字幕 ${i}`; c.keys = { x: [{ t: 0, v: 0 }, { t: 30, v: 100 }] }; } });
    const T = (name, n, fn) => { fn(0); const a = performance.now(); for (let i = 0; i < n; i++) fn(i); res.push([`1500個 ${name}`, +((performance.now() - a) / n).toFixed(1)]); };
    const ids = app.project.clips.map((c) => c.id);
    T('選ぶ', 15, (i) => app.select([ids[i]])); T('編集', 15, (i) => app.edit(() => { app.project.clips[0].y = i; })); T('元に戻す', 10, () => app.run('undo')); T('タイムライン描画', 15, () => { __cmc.timeline.old = true; __cmc.timeline.draw(); }); T('再生の1コマ', 30, (i) => { player.frame = i * 5; player.stale = true; player.tick(); });
    return res;
  });
  for (const [n, v] of rows) console.log(String(v).padStart(7), 'ms', n); console.log('大きさ', await ev(() => JSON.stringify(__cmc.app.project).length));
});
