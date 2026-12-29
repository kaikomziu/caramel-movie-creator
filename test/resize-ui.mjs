// リサイズ（横と縦を別々に変える）を画面から操作し、絵の大きさ・中心・書き出しを確かめる
import { lab } from './lab.mjs';
await lab('resize', async (t) => {
  const { w, ev, assert, ok, near } = t, R = [220, 40, 40], G = [40, 200, 80];
  const size = async (rgb, f = 5) => { await t.settle(f); return t.find(rgb); }, cur = () => ev(() => structuredClone(__cmc.app.project.clips.find((c) => __cmc.app.selection.includes(c.id))));
  // 800 × 400 の絵（全面が赤）
  const pic = t.path.join(t.lib, '赤.png'), png = await ev(async () => { const c = new OffscreenCanvas(800, 400), g = c.getContext('2d'); g.fillStyle = 'rgb(220,40,40)'; g.fillRect(0, 0, 800, 400); return [...new Uint8Array(await (await c.convertToBlob()).arrayBuffer())]; });
  t.fs.writeFileSync(pic, Buffer.from(png)); await ev((f) => __cmc.placeFiles([f], 0, 0), pic);
  await t.edit((p) => { Object.assign(p, { width: 1280, height: 720, fps: 30 }); Object.assign(p.clips[0], { dur: 30, scale: 50 }); }); const id = (await t.project()).clips[0].id; await t.select(id);
  near((await size(R)).slice(2), [640, 320], 4, 'はじめ');

  // 設定欄: 比率を保つ → 横だけ → ボタン
  const box = await t.group('base', 'リサイズ'), wide = box.locator('[data-opt=rsW]'), keep = box.locator('[data-opt=rsKeep]'), set = async (q, v) => { await q.fill(String(v)); await q.press('Enter'); await q.evaluate((e) => e.blur()); };
  await set(wide, 320); near((await size(R)).slice(2), [320, 160], 4, '比率を保つ'); assert.equal(await box.locator('[data-opt=rsH]').inputValue(), '160');
  await keep.uncheck(); await set(wide, 640); near(await size(R), [640, 360, 640, 160], 4, '横だけ'); assert.equal((await cur()).rsX, 200);
  await t.shot('ui');
  for (const [k, want] of [['whole', [1280, 640]], ['cover', [1280, 720]], ['stretch', [1280, 720]], ['real', [800, 400]]]) { await box.locator(`[data-fit=${k}]`).click(); near((await size(R)).slice(2), want, 4, k); }
  await box.locator('[data-fit=stretch]').click(); let c = await cur(); assert.ok(Math.abs(c.rsX / c.rsY - 800 / 400 / (1280 / 720) * (1280 / 720) ** 2 / 4) < 0.02, `${c.rsX} ${c.rsY}`); await box.locator('[data-fit=even]').click(); c = await cur(); assert.deepEqual([c.rsX, c.rsY], [100, 100]); ok('設定欄');

  // プレビューの辺をつかむ。横だけ変わり、中心は動かない
  await t.edit((p) => { Object.assign(p.clips[0], { scale: 50, x: 0, y: 0 }); }); await t.settle(5); await t.drag([960, 360], [1120, 360]); near(await size(R), [640, 360, 960, 320], 8, '右の辺'); c = await cur(); assert.equal(c.scale, 50); assert.ok(Math.abs(c.rsX - 150) < 1.5 && (c.rsY ?? 100) === 100);
  await t.drag([640, 200], [640, 280]); near(await size(R), [640, 360, 960, 160], 8, '上の辺'); await t.act('undo'); await t.act('undo'); near((await size(R)).slice(2), [640, 320], 4, '元に戻す');
  // 回したもの・アンカーが左端のもの
  await t.edit((p) => { p.clips[0].rotation = 90; }); await t.settle(5); await t.drag([640, 680], [640, 520]); near(await size(R), [640, 360, 320, 320], 8, '90 度回して横を縮める');
  await t.edit((p) => { Object.assign(p.clips[0], { rotation: 0, rsX: 100, anX: -50 }); }); await t.settle(5); await t.drag([640, 360], [320, 360]); near(await size(R), [160, 360, 320, 320], 8, '左端を中心に縮める'); ok('辺をつかむ');

  // 図形は幅を変えるので、縁の太さがそのまま
  await t.edit((p, A, M) => { Object.assign(p.clips[0], { anX: 0, x: -320, y: -160, scale: 30, rsX: 150 }); const s = M.addShape(p, 'rect', 0, 1); Object.assign(s, { dur: 30, w: 200, h: 200, x: 200, y: 160, fill: '#28c850', stroke: null }); });
  const sh = (await t.project()).clips.find((k) => k.type === 'shape').id; await t.select(sh); await t.settle(5); await t.drag([940, 520], [990, 520]); c = await t.clip(sh); assert.ok(Math.abs(c.w - 300) < 6 && c.h === 200 && (c.rsX ?? 100) === 100, `${c.w} ${c.h}`); near((await size(G)).slice(2), [300, 200], 8, '図形'); ok('図形');

  // キーフレーム・グループ・文字・登場のアニメと一緒でも、書き出しが同じ絵になる
  await t.edit((p, A, M) => { const [a] = p.clips; A.setKey(a, 'rsX', 0, 50); A.setKey(a, 'rsX', 29, 200); a.cloop = { type: 'jelly', amp: 100, hz: 1 }; const x = M.addText(p, 0, 3); Object.assign(x, { dur: 30, text: 'のびる', y: 40, size: 80, rsY: 220 }); });
  await t.same('out', 5, 8); ok('書き出し');
});
