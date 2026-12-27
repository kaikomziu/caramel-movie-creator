// 左の「動き」にある登場・退場・ずっとの一覧と、ゆっくりの声
import { lab } from './lab.mjs';
const voice = process.env.CMC_AQUES;
await lab('show', async (t) => {
  const { w, ev, assert, ok, shot } = t;
  await t.edit((p, A, M) => { const s = M.addShape(p, 'star', 0, 0); s.dur = 90; const x = M.addText(p, 0, 1); x.dur = 90; x.text = 'もじ'; });
  const [star, text] = (await t.project()).clips.map((c) => c.id); await w.click('[data-tab=motion]');
  await t.select(star); await w.click('#motionSide [data-side=in]'); assert.equal(await w.locator('[data-show=ain]').isVisible(), false);
  await w.hover('[data-show=cin] [data-type=slam]'); const pic = () => ev(() => document.getElementById('motionDemo').toDataURL().length); const seen = new Set(); for (let i = 0; i < 12; i++) { seen.add(await pic()); await w.waitForTimeout(90); } assert.ok(seen.size > 3); ok('見本が動く');
  await w.click('[data-show=cin] [data-type=slam]'); assert.equal((await t.clip(star)).cin.type, 'slam'); assert.equal(await w.locator('[data-show=cin] [data-type=slam].on').count(), 1);
  await w.click('#motionSide [data-side=out]'); await w.click('[data-show=cout] [data-type=leaf]'); assert.equal((await t.clip(star)).cout.type, 'leaf'); await w.click('#motionSide [data-side=loop]'); await w.click('[data-show=cloop] [data-type=float]'); assert.equal((await t.clip(star)).cloop.type, 'float'); ok('登場・退場・ずっとを付ける');
  await t.select(text); await w.click('#motionSide [data-side=in]'); await w.click('[data-show=ain] [data-type=drop]'); assert.equal((await t.clip(text)).ain.type, 'drop'); await shot('list'); await w.click('[data-show=ain] [data-type=""]'); assert.equal((await t.clip(text)).ain, null); ok('文字は 1 文字ずつも選べて、なしに戻せる');
  await w.click('#motionSide [data-side=""]'); assert.equal(await w.locator('#motionList').isVisible(), true);
  // つかんでいる間に話し手の一覧が届いても、ドラッグが切れない
  await t.select(star); const box = await t.group('fx', '色'), cv = box.locator('canvas.tone'); await cv.scrollIntoViewIfNeeded(); const r = await cv.boundingBox(), at = (y) => [r.x + r.width / 2, r.y + 8 + (1 - y) * (r.height - 16)];
  await w.mouse.move(...at(0.5)); await w.mouse.down(); await w.mouse.move(...at(0.6)); await ev(() => __cmc.app.voicesReady()); await w.mouse.move(...at(0.75)); await t.up(); assert.ok(Math.abs((await t.clip(star)).tone.m[1][1] - 0.75) < 0.02); await w.waitForTimeout(100); assert.equal(await ev(() => __cmc.app.pending), null); await w.click('[data-group=all]'); await t.select(text); ok('ドラッグ中に一覧が届いても切れない');
  await w.keyboard.press('Escape'); await w.keyboard.press('Control+k'); await w.keyboard.type('ひらひら'); await w.waitForTimeout(150); await w.keyboard.press('Enter'); await w.waitForTimeout(150); assert.equal((await t.clip(text)).cin.type, 'leaf'); ok('機能の検索から付ける');
  await t.edit((p, A, M, app, [C]) => { p.clips = []; let i = 0; for (const type of C) { const s = M.addShape(p, 'star', 0, 0); Object.assign(s, { start: i++ * 24, layer: 0, dur: 24, w: 300, h: 300, cin: { type, dur: 12, amp: 100 }, cout: { type, dur: 12, amp: 100 } }); } }, [['slam', 'peek', 'skid', 'stretch', 'spiral', 'leaf', 'flash', 'door', 'tumble', 'prism']]);
  await t.same('all', 9, 6); ok('増やした演出が、プレビューと書き出しで一致');
  // ゆっくりの声
  await w.click('[data-tab=voice]'); await w.click('[data-act=yukkuri]'); assert.match(await w.textContent('#dlg'), /非営利/);
  if (!voice) { await w.click('#dlg [data-close]'); console.log('   ゆっくりの声は、CMC_AQUES がないので画面だけ'); return; }
  const pick = (f) => t.e.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, f);
  await pick('C:\\Windows\\notepad.exe'); await w.click('#px'); await w.waitForFunction(() => /AquesTalkPlayer.exe を選んで/.test(document.getElementById('er').textContent)); await pick(voice); await w.click('#px'); await w.waitForFunction(() => /種類の声/.test(document.getElementById('ex').textContent)); await shot('dialog'); await w.click('#dlg [data-close]');
  await w.selectOption('#who', 'aquestalk|れいむ'); await w.fill('#say', '{霊夢|れいむ}だよ。ゆっくりしていってね'); await w.press('#say', 'Enter'); await w.waitForFunction(() => __cmc.app.project.clips.some((c) => c.type === 'voice'), null, { timeout: 20000 });
  const v = (await t.project()).clips.find((c) => c.type === 'voice'); assert.equal(v.who, 'れいむ'); assert.ok(v.dur > 30); await t.select(v.id); await w.waitForTimeout(200); assert.equal(await w.locator('[data-opt=v-inton]').isVisible(), false); await shot('voice');
  await w.locator('[data-opt=v-speed]').fill('2'); await w.waitForFunction(([id, m]) => __cmc.app.project.clips.find((c) => c.id === id).mediaId !== m, [v.id, v.mediaId], { timeout: 20000 }); assert.ok((await t.clip(v.id)).dur < v.dur * 0.7); ok('ゆっくりの声で読み上げて、速さを変える');
});
