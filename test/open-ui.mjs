// 「プログラムから開く」: 起動時に渡す・起動中に渡す・複数・プロジェクト・開けないファイル
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ff } from './compare.mjs';
const require = createRequire(import.meta.url), out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, 'user-open'), lib = path.join(out, 'lib-open');
fs.rmSync(user, { recursive: true, force: true }); for (const d of [user, lib]) fs.mkdirSync(d, { recursive: true });
const F = (n) => path.join(lib, n), one = F('動画 その1 & (空白).mp4'), two = F('two.mp4'), pic = F('絵.png'), snd = F('音.wav'), bad = F('メモ.txt'), proj = F('作品 1.cmcproj');
for (const f of [one, two]) ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=2', '-pix_fmt', 'yuv420p', f);
ff('-f', 'lavfi', '-i', 'color=red:s=100x100', '-frames:v', '1', pic); ff('-f', 'lavfi', '-i', 'sine=d=1', snd); fs.writeFileSync(bad, 'x');
const exe = process.env.CMC_EXE, bin = exe || require('electron'), pre = exe ? [] : [path.resolve(import.meta.dirname, '..')], env = { ...process.env, CMC_USER_DATA: user, CMC_LOCK: '1' };
const e = await _electron.launch({ executablePath: bin, args: [...pre, '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', one], env });
const errors = []; let failed = true; const ok = (m) => console.log('OK', m);
// Windows と同じように、ファイルごとに exe を起動する。2 つ目以降はすぐ終わるはず
const open = (...files) => Promise.all(files.map((f) => new Promise((res, rej) => { const p = spawn(bin, [...pre, f], { env, stdio: 'ignore' }), t = setTimeout(() => { p.kill(); rej(new Error('2 つ目の CMC が終わらない')); }, 15000); p.on('exit', () => { clearTimeout(t); res(); }); })));
try {
  const w = await e.firstWindow(); w.on('pageerror', (x) => errors.push(x.message));
  const st = () => w.evaluate(() => { const { app, M } = __cmc, p = app.project; return { file: app.file, clips: p.clips.map((c) => [M.nameOf(p, c), c.start, c.layer]), total: M.totalFrames(p), msg: document.getElementById('stMsg').textContent }; });
  const count = (n) => w.waitForFunction((n) => window.__cmc?.app.project.clips.length === n, n, { timeout: 15000 });
  await count(1); let s = await st(); assert.deepEqual(s.clips, [[path.basename(one), 0, 0]]); assert.equal(s.total, 60); ok('ファイルを渡して起動すると、タイムラインに入っている');
  await open(two); await count(2); s = await st(); assert.deepEqual(s.clips[1], ['two.mp4', 60, 0]); assert.equal((await e.windows()).length, 1); ok('起動中に開くと、同じ窓の最後に足される');
  await open(pic, snd); await count(4); s = await st(); assert.deepEqual(s.clips.slice(2).map((c) => c[0]).sort(), ['絵.png', '音.wav'].sort()); ok('複数選んで開く');
  await w.keyboard.press('Control+z'); await w.keyboard.press('Control+z'); ok('元に戻せる');
  await open(bad); await w.waitForFunction(() => /メモ\.txt/.test(document.getElementById('stMsg').textContent) && document.getElementById('stMsg').className === 'err', null, { timeout: 10000 }); ok(`開けないファイル: ${(await st()).msg}`);
  // プロジェクト。保存していない変更があるときは、先に確認が出る
  const text = await w.evaluate((n) => { const p = structuredClone(__cmc.app.project); p.clips.length = 1; return JSON.stringify(p); }); fs.writeFileSync(proj, text);
  const answer = (n) => e.evaluate(({ dialog }, n) => { global.seen = 0; dialog.showMessageBoxSync = () => { global.seen++; return n; }; }, n), before = JSON.stringify((await st()).clips);
  await answer(1); await open(proj); await w.waitForTimeout(1200); assert.equal(await e.evaluate(() => seen), 1); s = await st(); assert.equal(s.file, null); assert.equal(JSON.stringify(s.clips), before); ok('破棄の確認でキャンセルすると、編集中のまま');
  await answer(0); await open(proj); await w.waitForFunction(() => __cmc.app.file, null, { timeout: 10000 }); s = await st(); assert.equal(s.file, proj); assert.equal(s.clips.length, 1); ok('プロジェクトを開く');
  assert.deepEqual(errors, []); failed = false;
} catch (x) { console.error('失敗:', x.stack.split('\n').slice(0, 8).join('\n'), errors); } finally { await e.evaluate(({ app, dialog }) => { dialog.showMessageBoxSync = () => 0; app.exit(0); }).catch(() => {}); await e.close().catch(() => {}); }
process.exit(failed ? 1 : 0);
