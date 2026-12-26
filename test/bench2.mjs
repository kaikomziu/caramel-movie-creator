// 合成ありの書き出し速度（1080p60・10 秒、動画 + 文字）
import { _electron } from 'playwright-core'; import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const require = createRequire(import.meta.url), out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, 'user3'); fs.mkdirSync(user, { recursive: true });
const e = await _electron.launch({ executablePath: require('electron'), args: [path.resolve(import.meta.dirname, '..')], env: { ...process.env, CMC_USER_DATA: user } });
const w = await e.firstWindow(); await w.waitForFunction(() => window.__cmc);
console.log(await w.evaluate(async ([src, dst]) => {
  await __cmc.placeFiles([src], 0, 0); const { app, M, A } = __cmc;
  app.edit(() => { app.project.clips[0].dur = 600; const c = M.addText(app.project, 0, 1); c.dur = 600; A.applyMotion(app.project, c, 'float', 0); });
  const t = Date.now(), r = await cmc.call('export:start', JSON.parse(JSON.stringify(app.project)), dst, {}); return `${r.encoder} ${((Date.now() - t) / 1000).toFixed(1)} 秒 / 素材 10 秒`;
}, [path.join(out, 'bench.mp4'), path.join(out, 'bench-out2.mp4')]));
await e.evaluate(({ app }) => app.exit(0)).catch(() => {}); process.exit(0);
