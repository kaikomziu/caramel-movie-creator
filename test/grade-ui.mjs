// 色の仕上げ（ひな形・スライダー・トーンカーブ・LUT）
import { lab, out } from './lab.mjs';
await lab('grade', async (t) => {
  const { w, ev, ok, assert, e, fs, path } = t;
  await t.edit((p, A, M) => { Object.assign(p, { width: 1280, height: 720, fps: 30 }); ['#404040', '#808080', '#c0c0c0', '#c04040', '#4060c0', '#40a040', '#e0b090', '#ffffff'].forEach((f, i) => Object.assign(M.addShape(p, 'rect', 0, i), { id: `s${i}`, dur: 30, strokeW: 0, w: 160, h: 720, x: -560 + i * 160, fill: f })); Object.assign(M.addAdjust(p, 0, 9), { id: 'adj', dur: 30 }); });
  const col = async (i) => { await t.settle(5); return t.pixel([80 + i * 160, 360]); }, set = (o, id = 'adj') => t.edit((p, A, M, app, [id, o]) => { Object.assign(p.clips.find((c) => c.id === id), o); }, [id, o]);
  const close = (a, b, n = 3) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= n), `${a} ≠ ${b}`);
  close(await col(1), [128, 128, 128], 1);
  await set({ temp: 60 }); let a = await col(1); assert.ok(a[0] > 140 && a[2] < 112, `${a}`); await set({ temp: 0, tint: -80 }); a = await col(1); assert.ok(a[1] > a[0] + 10, `${a}`); await set({ tint: 0, shLift: 80 }); assert.ok((await col(0))[0] > 90); close(await col(2), [192, 192, 192], 8); await set({ shLift: 0, hiLift: -80 }); assert.ok((await col(2))[0] < 175); close(await col(0), [64, 64, 64], 3); await set({ hiLift: 0, fade: 100 }); assert.ok((await col(7))[0] < 230); await set({ fade: 0, vib: -100 }); a = await col(3); assert.ok(Math.max(...a) - Math.min(...a) < 4, `${a}`); await set({ vib: 0 }); close(await col(3), [192, 64, 64], 1); ok('色温度・色かぶり・暗部・明部・色あせ・鮮やかさ');
  // トーンカーブを画面で動かす
  await t.select('adj'); const box = await t.group('fx', '色'); const cv = box.locator('canvas.tone'); await cv.scrollIntoViewIfNeeded(); const r = await cv.boundingBox(), at = (x, y) => [r.x + 8 + x * (r.width - 16), r.y + 8 + (1 - y) * (r.height - 16)];
  await w.mouse.move(...at(0.5, 0.5)); await w.mouse.down(); await w.mouse.move(...at(0.5, 0.75), { steps: 4 }); await t.up(); let c = await t.clip('adj'); assert.equal(c.tone.m.length, 3); close(await col(1), [191, 191, 191], 5); close(await col(7), [255, 255, 255], 1);
  await box.locator('[data-ch=b]').click(); await w.mouse.move(...at(1, 1)); await w.mouse.down(); await w.mouse.move(...at(1, 0.5), { steps: 4 }); await t.up(); a = await col(7); close(a, [255, 255, 128], 5); await t.shot('tone'); await t.act('undo'); close(await col(7), [255, 255, 255], 1); await box.locator('[data-ch=m]').click(); await cv.dblclick({ position: { x: 8 + 0.5 * (r.width - 16), y: 8 + 0.25 * (r.height - 16) } }); assert.equal((await t.clip('adj')).tone, null); close(await col(1), [128, 128, 128], 1); ok('トーンカーブ');
  // LUT（赤と青を入れ替える）
  const f = path.join(out, 'swap.cube'), l = ['LUT_3D_SIZE 5']; for (let b = 0; b < 5; b++) for (let g = 0; g < 5; g++) for (let q = 0; q < 5; q++) l.push([b / 4, g / 4, q / 4].join(' ')); fs.writeFileSync(f, l.join('\n')); await e.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, f);
  await box.locator('[data-run=lutPick]').click(); await w.waitForFunction(() => __cmc.app.project.luts?.length === 1); close(await col(4), [192, 96, 64], 3); await set({ lutA: 50 }); close(await col(4), [128, 96, 128], 3); await box.locator('[data-run=lutPick]').click(); await w.waitForTimeout(300); assert.equal((await t.project()).luts.length, 1); assert.equal(await box.locator('[data-opt=lut] option:checked').textContent(), 'swap'); ok('LUT の読み込み・強さ・二重に入れない');
  // ひな形
  await box.locator('[data-opt=preset-grade]').selectOption('mono'); await set({ lut: null }); a = await col(3); assert.ok(Math.max(...a) - Math.min(...a) < 4, `${a}`); await box.locator('[data-opt=preset-grade]').selectOption('cinema'); a = await col(0); assert.ok(a[2] > a[0] + 6, `影は青 ${a}`); await t.shot('cinema');
  // クリップごと・透明・ほかの効果と重ねて、書き出しと比べる
  await box.locator('[data-opt=preset-grade]').selectOption(''); assert.equal((await t.clip('adj')).tone, null);
  await t.edit((p, A, M) => { const c = Object.assign(M.addText(p, 0, 10), { dur: 30, text: '色あい', size: 200, color: '#e0a080', temp: -50, tone: { r: [[0, 0.2], [1, 0.8]] }, shadow: 60, rotation: 10, opacity: 80, fxRgb: 20 }); A.setKey(c, 'hiLift', 0, -80); A.setKey(c, 'hiLift', 29, 60); const g = M.group(p, ['s3', 's4'], { px: 0, py: 0, pw: 1280, ph: 720 }); g.lut = p.luts[0].id; g.vib = 40; Object.assign(p.clips.find((c) => c.id === 'adj'), { fade: 30, temp: 20, mask: 'ellipse', maskF: 40 }); });
  await t.settle(12); await t.shot('mix'); await t.same('mix'); ok('クリップ・グループ・調整レイヤーに重ねても、書き出しと同じ絵');
});
