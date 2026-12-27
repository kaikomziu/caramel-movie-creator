// 時間を動かしたときの重さ: 再生位置をドラッグしている間に絵が何回変わるか、1 回の移動で絵が出るまでの時間
// 引数: ready を付けると、軽い動画の準備ができてから測る
import { _electron } from 'playwright-core'; import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import path from 'node:path'; import fs from 'node:fs';
const require = createRequire(import.meta.url), out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, 'user-scrub'), ready = process.argv[2] === 'ready';
const { findTool } = require('../src/media.js'); fs.mkdirSync(user, { recursive: true });
const film = path.join(out, 'scrub.mp4'); // 1080p60・キーフレーム 250 コマおき（録画ソフトに近い）
if (!fs.existsSync(film)) execFileSync(findTool('ffmpeg'), ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=60:d=60', '-f', 'lavfi', '-i', 'sine=r=48000:d=60', '-vf', 'noise=alls=12:allf=t,format=yuv420p', '-c:v', 'libx264', '-preset', 'ultrafast', '-bf', '2', '-g', '250', '-sc_threshold', '0', '-b:v', '20M', '-c:a', 'aac', film]);
const exe = process.env.CMC_EXE;
const e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
const w = await e.firstWindow(); await w.waitForFunction(() => window.__cmc && document.querySelector('.file, #files .empty'));
// rough: 下書きだけがあるとき。引数なし: 何もないとき
const rough = process.argv[2] === 'rough';
if (!ready) await w.evaluate((r) => { __cmc.player.lights.set = () => {}; if (!r) __cmc.player.roughs.set = () => {}; else __cmc.player.roughs.delete = () => false; }, rough);
await w.evaluate((f) => __cmc.placeFiles([f], 0, 0), film); await w.waitForFunction(() => __cmc.app.project.clips.length === 1);
if (ready) { const t = Date.now(); await w.waitForFunction(() => __cmc.player.lights.size, null, { timeout: 60000 }); console.log('軽い動画の準備', ((Date.now() - t) / 1000).toFixed(1), '秒'); }
await w.waitForTimeout(1000);
console.log(await w.evaluate(async () => {
  const { player } = __cmc, cv = document.getElementById('screen'), s = new OffscreenCanvas(64, 36).getContext('2d', { willReadFrequently: true });
  const look = () => { s.drawImage(cv, 0, 0, 64, 36); const d = s.getImageData(0, 0, 64, 36).data; let h = 0; for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] + d[i + 1] * 7) | 0; return h; };
  const raf = () => new Promise((r) => requestAnimationFrame(r)), res = [];
  for (const [name, speed] of [['ゆっくり', 2], ['ふつう', 10], ['速い', 40], ['端から端', 150]]) {
    player.seek(300); await new Promise((r) => setTimeout(r, 700));
    let last = look(), n = 0, gap = 0, t = performance.now(); const t0 = t; let f = 300;
    while (performance.now() - t0 < 2500) { f += speed; if (f > 3300) f = 300; player.seek(f); await raf(); const h = look(), now = performance.now(); if (h !== last) { last = h; n++; gap = Math.max(gap, now - t); t = now; } }
    res.push(`${name}ドラッグ: 1 秒に ${(n / 2.5).toFixed(1)} 回更新・最長の止まり ${Math.max(gap, performance.now() - t).toFixed(0)} ms`);
  }
  const l = [];
  for (let i = 0; i < 25; i++) { const f = (i * 1237 + 211) % 3500, t = performance.now(); player.drawnFrame = -1; player.seek(f); while (player.drawnFrame !== f && performance.now() - t < 3000) await raf(); l.push(performance.now() - t); }
  l.sort((a, b) => a - b); res.push(`離れた所へ移動: 中央 ${l[12].toFixed(0)} ms・遅いほう ${l[23].toFixed(0)} ms`);
  return res.join('\n');
}));
await e.evaluate(({ app }) => app.exit(0)).catch(() => {}); process.exit(0);
