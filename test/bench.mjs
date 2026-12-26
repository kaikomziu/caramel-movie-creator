// 1080p60・30 秒の書き出し速度
import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import * as M from '../renderer/js/model.js';
const r = createRequire(import.meta.url), media = r('../src/media.js'), { startExport } = r('../src/exporter.js');
const f = 'test/out/bench.mp4';
execFileSync(media.findTool('ffmpeg'), ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1920x1080:r=60:d=30', '-f', 'lavfi', '-i', 'sine=d=30', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', f]);
const m = await media.probe(f), p = M.newProject(); p.media.push(m); M.addClip(p, m, 0); for (let i = 1; i < 10; i++) M.split(p, i * 180, []);
for (const encoder of ['auto', 'cpu']) { const t = Date.now(); const x = await startExport(p, 'test/out/bench-out.mp4', { encoder }).promise; console.log(x.encoder, ((Date.now() - t) / 1000).toFixed(1), '秒 / 素材 30 秒'); }
