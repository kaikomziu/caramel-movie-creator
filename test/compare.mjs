// 画面から書き出して、プレビューと 1 コマずつ比べる
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const { findTool } = createRequire(import.meta.url)('../src/media.js');
export const ff = (...a) => execFileSync(findTool('ffmpeg'), ['-v', 'error', '-y', ...a], { maxBuffer: 1 << 29 });
export async function exportAndCompare(e, w, mp4, step = 2, limit = 6) {
  const W = 320, H = 180, ev = (f, a) => w.evaluate(f, a);
  fs.rmSync(mp4, { force: true });
  await e.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); dialog.showMessageBoxSync = () => 0; }, mp4);
  await w.keyboard.press('Control+e'); await w.click('#pick'); await w.selectOption('#q', 'high'); await w.waitForSelector('#go:enabled');
  const credit = await w.locator('#cr').count() ? await w.inputValue('#cr') : '';
  await w.click('#go');
  await w.waitForSelector('#go:has-text("フォルダを開く"), #er:not([hidden])', { timeout: 60000 });
  assert.equal(await w.locator('#er').isVisible(), false, await w.textContent('#er')); console.log('  ', await w.textContent('#ptxt')); await w.click('#no');
  const frames = await ev(() => __cmc.M.totalFrames(__cmc.app.project));
  const raw = ff('-i', mp4, '-vf', `scale=${W}:${H}:flags=area:in_color_matrix=bt709,format=rgba`, '-f', 'rawvideo', 'pipe:1');
  assert.equal(raw.length / (W * H * 4), frames, 'フレーム数');
  let worst = [0, 0]; const bad = [], seen = [];
  for (let f = 0; f < frames; f += step) {
    await ev((n) => { __cmc.player.drawnFrame = -1; __cmc.player.seek(n); }, f);
    await w.waitForFunction((n) => __cmc.player.drawnFrame === n, f, { polling: 10 });
    const look = async () => Buffer.from(await ev(([W, H]) => { const c = new OffscreenCanvas(W, H), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(document.getElementById('screen'), 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data; let t = ''; for (let i = 0; i < d.length; i += 8192) t += String.fromCharCode(...d.subarray(i, i + 8192)); return btoa(t); }, [W, H]), 'base64');
    const b = await look();
    if (step === 1) seen.push(b);
    let d = 0; const o = f * W * H * 4; for (let i = 0; i < b.length; i++) if (i % 4 !== 3) d += Math.abs(b[i] - raw[o + i]); d /= W * H * 3;
    if (d > worst[0]) { worst = [d, f]; fs.writeFileSync(`${mp4}.rgba`, Buffer.concat([b, raw.subarray(o, o + W * H * 4)])); }
    if (d > limit) { // 待てば合うのか（読むのが早すぎただけか）も書いておく
      await w.waitForTimeout(500); const c = await look(); let e = 0; for (let i = 0; i < c.length; i++) if (i % 4 !== 3) e += Math.abs(c[i] - raw[o + i]);
      bad.push(`${f}:${d.toFixed(1)}（0.5 秒後 ${(e / (W * H * 3)).toFixed(1)}）`);
    }
  }
  if (worst[0]) ff('-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H * 2}`, '-i', `${mp4}.rgba`, `${mp4}.worst.png`);
  console.log(`   いちばん違うコマ ${worst[1]}: 平均差 ${worst[0].toFixed(2)} / 255`, bad.join(' '));
  assert.ok(!bad.length, 'プレビューと書き出しが違う');
  // 1 コマずれていないか。前後のコマの絵のほうが近ければ、選ぶコマがずれている
  const gap = (b, f) => { let d = 0; const o = f * W * H * 4; for (let i = 0; i < b.length; i += 4) d += Math.abs(b[i] - raw[o + i]) + Math.abs(b[i + 1] - raw[o + i + 1]) + Math.abs(b[i + 2] - raw[o + i + 2]); return d / (W * H * 3); };
  const off = seen.flatMap((b, f) => { const own = gap(b, f); return [f - 1, f + 1].filter((n) => seen[n] && gap(seen[n], f) < own - 0.02).map((n) => `${f}→${n}`); });
  if (seen.length) { console.log(`   ずれているコマ ${off.length} / ${frames}`, off.slice(0, 20).join(' ')); assert.ok(!off.length, '書き出しのコマがずれている'); }
  return { frames, credit };
}
