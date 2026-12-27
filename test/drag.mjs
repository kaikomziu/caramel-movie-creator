// オブジェクトをドラッグしているときの重さ: プレビューの上と、タイムラインの上。画面が何回変わるかと、どの処理が重いかを出す
import { _electron } from 'playwright-core'; import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import path from 'node:path'; import fs from 'node:fs';
const require = createRequire(import.meta.url), out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, 'user-drag'); fs.rmSync(user, { recursive: true, force: true }); fs.mkdirSync(user, { recursive: true });
const exe = process.env.CMC_EXE, top = process.argv.includes('top');
const e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
const w = await e.firstWindow(); await w.waitForFunction(() => window.__cmc && document.querySelector('.file, #files .empty'));
if (process.argv.includes('big')) { await e.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].maximize()); await w.waitForTimeout(800); }
console.log('窓', await w.evaluate(() => `${innerWidth}×${innerHeight} ×${devicePixelRatio} プレビュー ${document.getElementById('screen').width} 重ね ${document.getElementById('over').width}×${document.getElementById('over').height} タイムライン ${document.getElementById('tlc').width}×${document.getElementById('tlc').height}`));
console.log('GPU', await e.evaluate(async ({ app }) => { const g = await app.getGPUInfo('complete'); return JSON.stringify([g.gpuDevice.filter((d) => d.active), g.auxAttributes?.glRenderer, app.getGPUFeatureStatus()]); }));
const film = [path.join(out, 'scrub.mp4'), path.join(out, 'bench.mp4')].find((f) => fs.existsSync(f));
const song = path.join(out, 'drag.m4a'); if (!fs.existsSync(song)) execFileSync(require('../src/media.js').findTool('ffmpeg'), ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'anoisesrc=d=226:a=0.5:r=48000', '-af', 'tremolo=f=2:d=0.9', '-c:a', 'aac', song]);
const pic = path.join(out, 'drag.png'); fs.writeFileSync(pic, Buffer.from(await w.evaluate(async () => { const c = new OffscreenCanvas(1024, 768), g = c.getContext('2d'); for (let i = 0; i < 400; i++) { g.fillStyle = `hsl(${i * 37} 70% 50%)`; g.fillRect((i * 97) % 1024, (i * 53) % 768, 90, 60); } return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())]; })));
await w.evaluate((f) => __cmc.placeFiles([f], 0, 0), film); await w.waitForFunction(() => __cmc.app.project.clips.length === 1);
await w.evaluate((f) => cmc.call('media:probe', f).then((m) => { __cmc.app.project.media.push(m); }), pic);
await w.evaluate((f) => cmc.call('media:probe', f).then((m) => { __cmc.app.project.media.push(m); }), song);
const large = path.join(out, 'drag-big.png'); if (!fs.existsSync(large)) execFileSync(require('../src/media.js').findTool('ffmpeg'), ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=6000x4000', '-frames:v', '1', large]);
await w.evaluate((f) => cmc.call('media:probe', f).then((m) => { __cmc.app.project.media.push(m); }), large);
const cdp = await w.context().newCDPSession(w); await cdp.send('Profiler.enable');
const scenes = {
  文字だけ: () => { const { app, M } = __cmc; app.edit(() => { const c = M.addText(app.project, 0, 1); Object.assign(c, { dur: 600, text: 'ドラッグ', size: 160 }); app.T = c.id; }); },
  効果つきの文字: () => { const { app } = __cmc; app.edit(() => { const c = app.project.clips.find((k) => k.id === app.T); Object.assign(c, { glow: 30, shadow: 20, blur: 4, strokeW: 8 }); }); },
  画像: () => { const { app, M } = __cmc; app.edit(() => { const p = app.project, m = p.media.find((k) => k.kind === 'image'); p.clips = []; const c = M.addClip(p, m, 0, 0); c.dur = 600; app.T = c.id; }); },
  文字と長い音: async () => { const { app, M } = __cmc, p = app.project; const m = p.media.find((k) => k.path.endsWith('drag.m4a')); app.loadPeaks(m); app.edit(() => { p.clips = []; M.addClip(p, m, 0, 1); const c = M.addText(p, 216, 0); c.dur = 180; app.T = c.id; }); while (!app.peaks.get(m.id)?.length) await new Promise((r) => setTimeout(r, 100)); },
  大きな画像: () => { const { app, M } = __cmc, p = app.project; app.edit(() => { p.clips = []; const c = M.addClip(p, p.media.find((k) => k.path.endsWith('drag-big.png')), 0, 0); c.dur = 600; app.T = c.id; }); },
  大きな画像に効果: () => { const { app } = __cmc; app.edit(() => { Object.assign(app.project.clips[0], { blur: 8, shadow: 30, glow: 20 }); }); },
  線のぷるぷる: () => { const { app } = __cmc; app.edit(() => { Object.assign(app.project.clips[0], { blur: 0, shadow: 0, glow: 0, boil: true }); }); },
  髪揺れ: () => { const { app } = __cmc; app.edit(() => { Object.assign(app.project.clips[0], { boil: false, sway: [{ pts: [[0.5, 0.2], [0.5, 0.5], [0.5, 0.8]], w: 20, on: '' }] }); }); },
  モーションブラー: () => { const { app, A } = __cmc; app.edit(() => { const c = app.project.clips[0]; delete c.sway; c.mb = 100; A.applyMotion(app.project, c, 'float', 0); }); },
  動画の上の文字と調整: () => { const { app, M } = __cmc, p = app.project; app.edit(() => { p.clips = []; M.addClip(p, p.media.find((k) => k.kind === 'video'), 0, 0); const c = M.addText(p, 0, 1); c.dur = 600; app.T = c.id; const a = M.addAdjust(p, 0, 2); a.dur = 600; a.blur = 5; a.saturate = 150; }); },
  クリップ300個: () => { const { app, M } = __cmc; app.edit(() => { const p = app.project; const m = p.media.find((k) => k.kind === 'video'); p.clips = []; M.addClip(p, m, 0, 0); for (let i = 1; i < 300; i++) M.split(p, i * 11, [p.clips.filter((c) => !c.type).at(-1).id]); { const c = M.addText(p, 0, 1); c.dur = 600; app.T = c.id; } for (let l = 2; l < 6; l++) { const c = M.addShape(p, 'star', 0, l); c.dur = 600; c.x = l * 90 - 300; c.blur = 6; } }); },
};
const only = process.argv.find((a) => a.startsWith('only='))?.slice(5).split(',');
for (const [name, make] of Object.entries(scenes)) {
  if (only && !only.includes(name)) continue;
  await w.evaluate(make); await w.evaluate(() => { __cmc.app.select([__cmc.app.T]); __cmc.player.seek(__cmc.app.project.clips.find((c) => c.id === __cmc.app.T).start + 60); __cmc.timeline.fit(); }); await w.waitForTimeout(900);
  for (const where of ['プレビュー', 'タイムライン']) {
    const at = await w.evaluate((n) => {
      const { app, handles, timeline } = __cmc, c = app.project.clips.find((k) => k.id === app.T);
      if (n) { const r = document.getElementById('tlc').getBoundingClientRect(); return [r.left + 74 + (c.start + c.dur / 2) * timeline.ppf - timeline.box.scrollLeft, r.top + 30 + c.layer * 28 + 8]; }
      const r = document.getElementById('screen').getBoundingClientRect(), b = handles.box(c), k = handles.scale(); return [r.left + b.x * k, r.top + b.y * k];
    }, where !== 'プレビュー');
    await w.evaluate(() => { window.__s = []; window.__on = true; const { player } = __cmc, tick = player.constructor.prototype.tick; let last = performance.now(); player.tick = function () { __s.n = (__s.n || 0) + 1; return tick.call(this); }; const f = () => { const n = performance.now(); __s.push(n - last); last = n; if (__on) requestAnimationFrame(f); }; requestAnimationFrame(f); });
    await w.mouse.move(...at); await w.mouse.down(); await cdp.send('Profiler.start'); const t0 = Date.now(); let i = 0;
    while (Date.now() - t0 < 2500) { i++; await w.mouse.move(at[0] + Math.sin(i / 9) * 60, at[1] + (where === 'プレビュー' ? Math.cos(i / 7) * 40 : 0)); }
    const { profile } = await cdp.send('Profiler.stop'); await w.mouse.up();
    const r = await w.evaluate(() => { __on = false; delete __cmc.player.tick; const s = [...__s].sort((a, b) => a - b); return { mid: s[s.length >> 1], bad: s[Math.floor(s.length * 0.95)], max: s.at(-1), n: __s.n }; });
    console.log(`${name}・${where}: 1 コマ 中央 ${r.mid.toFixed(1)} / 遅いほう ${r.bad.toFixed(1)} / 最長 ${r.max.toFixed(0)} ms、描いた回数 ${r.n}、動かした回数 ${i}`);
    if (top) { // 自分と、呼んだ先の合計
      const by = new Map(profile.nodes.map((n) => [n.id, n])), self = new Map(), all = new Map(), up = new Map(); for (const n of profile.nodes) for (const k of n.children || []) up.set(k, n.id);
      profile.samples.forEach((id, j) => { const d = profile.timeDeltas[j] / 1000, nm = (n) => `${n.callFrame.functionName || '(無名)'}@${n.callFrame.url.split('/').pop()}:${n.callFrame.lineNumber + 1}`; self.set(nm(by.get(id)), (self.get(nm(by.get(id))) || 0) + d); const seen = new Set(); for (let q = id; q; q = up.get(q)) { const s = nm(by.get(q)); if (!seen.has(s)) { seen.add(s); all.set(s, (all.get(s) || 0) + d); } } });
      for (const [t, m] of [['自分', self], ['合計', all]]) console.log(`  ${t}:`, [...m].filter(([k]) => !/^\(root|^\(idle/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(' | '));
    }
  }
}
await e.evaluate(({ app }) => app.exit(0)).catch(() => {}); process.exit(0);
