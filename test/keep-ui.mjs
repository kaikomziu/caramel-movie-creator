// 読み上げ・自動字幕・曲を下げる量の設定が、別のプロジェクトや起動し直したあとでも同じになることを確かめる（Windows の声を使う）
import { lab } from './lab.mjs';
await lab('keep', async (t) => {
  const { w, ev, assert, ok } = t, voices = async () => (await t.project()).clips.filter((c) => c.type === 'voice');
  const fresh = async (set) => { await w.reload(); await w.waitForSelector('#files > *', { state: 'attached' }); await w.waitForFunction(() => window.__cmc && document.querySelector('#who option[value^="windows|"]'), null, { timeout: 20000 }); assert.equal((await t.project()).clips.length, 0); await t.edit((p, A, M, app, a) => { Object.assign(p, a); }, set); };
  const say = async (text) => { await w.click('[data-tab=voice]'); await w.selectOption('#who', await ev(() => document.querySelector('#who option[value^="windows|"]').value)); const n = (await voices()).length; await w.fill('#say', text); await w.press('#say', 'Enter'); await w.waitForFunction((n) => __cmc.app.project.clips.filter((c) => c.type === 'voice').length > n, n, { timeout: 30000 }); return (await voices()).at(-1); };
  await fresh({ width: 1920, height: 1080, fps: 60 });
  const first = await say('ひとつめ'); assert.equal(first.voice.speed, 1); assert.equal(first.size, 72);
  // 画面から声の速さを変え、見た目も変える
  await t.select(first.id); const sp = (await t.group('base', 'セリフ')).locator('[data-opt=v-speed]').first(); await sp.evaluate((i) => { i.value = 1.5; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); });
  await w.waitForFunction(([id, m]) => __cmc.app.project.clips.find((c) => c.id === id).mediaId !== m, [first.id, first.mediaId], { timeout: 30000 });
  await t.edit((p, A, M, app, id) => { Object.assign(p.clips.find((c) => c.id === id), { size: 90, color: '#ffee00', y: 300, volume: 70, ain: { type: 'pop', dur: 30, gap: 6, order: 'fwd', unit: 'char' } }); }, first.id);
  await t.edit((p, A, M) => { const [c] = M.addCaptions(p, [{ start: 5, end: 6, text: '字幕' }], 3); c.color = '#00ffcc'; c.size = 50; const s = M.addShape(p, 'rect', 0, 5); s.duck = 18; });
  // 起動し直した新しいプロジェクト（画面の大きさは半分、30fps）
  await fresh({ width: 960, height: 540, fps: 30 }); const two = await say('ふたつめ');
  assert.equal(two.voice.speed, 1.5); assert.deepEqual([two.size, two.color, two.y, two.volume, two.ain.dur, two.ain.gap], [45, '#ffee00', 150, 70, 15, 3]); ok('声と字幕の見た目');
  const cap = await t.edit((p, A, M) => structuredClone(M.addCaptions(p, [{ start: 5, end: 6, text: '字幕' }], 3)[0])); assert.deepEqual([cap.color, cap.size], ['#00ffcc', 25]);
  await t.select(two.id); await t.act('duck'); assert.equal((await t.clip(two.id)).duck, 18); await t.act('undo'); ok('自動字幕・曲を下げる量');
  // テキストと図形。場所・文字・動きは引き継がず、見た目だけ
  const put = async (id) => { await t.act(id); await ev(() => document.activeElement.blur()); return ev(() => structuredClone(__cmc.app.project.clips.find((c) => __cmc.app.selection.includes(c.id)))); };
  const a = await put('addText'); assert.deepEqual([a.size, a.color], [54, '#ffffff']);
  await t.edit((p, A, M, app, id) => { Object.assign(p.clips.find((c) => c.id === id), { size: 80, color: '#12ab34', strokeW: 10, x: 99, text: 'だいめい', cin: { type: 'pop', dur: 10, amp: 100 } }); const s = M.addShape(p, 'star', 0, 6); s.id = 'star1'; }, a.id);
  await t.edit((p) => { p.clips.find((c) => c.id === 'star1').fill = '#3344ff'; });
  const b = await put('addText'); assert.deepEqual([b.size, b.color, b.strokeW, b.x ?? 0, b.text, b.cin ?? null], [80, '#12ab34', 10, 0, 'テキスト', null]);
  await fresh({ width: 1920, height: 1080, fps: 60 }); const d = await put('addText'); assert.deepEqual([d.size, d.color, d.strokeW], [160, '#12ab34', 20]);
  await w.click('[data-act=undo]').catch(() => t.act('undo')); await w.click('#addBtn'); await w.click('[data-act=addShape]'); await w.click('button:has-text("ハート")'); assert.equal((await t.project()).clips.at(-1).fill, '#3344ff');
  const g = await put('addText'); await w.click('[data-group=all]'); await w.click('[data-run=plainText]'); assert.deepEqual([(await t.clip(g.id)).size, (await t.clip(g.id)).color], [108, '#ffffff']); assert.equal((await put('addText')).color, '#ffffff'); ok('テキストと図形');
  await fresh({ width: 960, height: 540, fps: 30 }); two.id = (await say('ふたつめ')).id;
  // 元に戻すと、覚えた設定も戻る。前のプロジェクトを開いただけでは、いまの設定は変わらない
  const old = await t.project(); await t.edit((p, A, M, app, id) => { p.clips.find((c) => c.id === id).color = '#ff0000'; }, two.id); const color = () => ev((who) => JSON.parse(localStorage.getItem('keep'))[`v:${who}`].style.color, two.who); assert.equal(await color(), '#ff0000');
  await t.act('undo'); assert.equal(await color(), '#ffee00'); await t.act('redo'); assert.equal(await color(), '#ff0000');
  const f = t.path.join(t.lib, 'まえ.cmcproj'); t.fs.writeFileSync(f, JSON.stringify(old)); await fresh({}); await ev(() => { __cmc.app.undo = []; }); await t.e.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); dialog.showMessageBox = async () => ({ response: 1 }); }, f);
  ev(() => { __cmc.act('open'); }); await w.waitForFunction(() => __cmc.app.project.clips.some((c) => c.type === 'voice'), null, { timeout: 8000 }); assert.equal((await voices())[0].color, '#ffee00'); assert.equal(await color(), '#ff0000');
  assert.equal((await say('みっつめ')).color, '#ffee00'); ok('開いたプロジェクトの見た目はそのまま');
});
