// 親子付け・そろえる・ガイド線
import { lab } from './lab.mjs';
const part = process.argv[2] || 'rig';
await lab(`rig-${part}`, async (t) => {
  const { w, ev, ok, assert, near } = t;
  const RED = [230, 20, 20], BLUE = [20, 20, 230], GREEN = [20, 200, 20];
  await t.edit((p, A, M) => {
    Object.assign(p, { width: 1280, height: 720, fps: 30 }); const box = (id, l, o) => { const c = M.addShape(p, 'rect', 0, l); Object.assign(c, { id, dur: 40, strokeW: 0, ...o }); };
    box('body', 0, { w: 100, h: 200, x: 0, y: 100, fill: '#e61414' }); box('head', 1, { w: 80, h: 80, x: 0, y: -40, fill: '#1414e6' }); box('hand', 2, { w: 30, h: 30, x: 120, y: 60, fill: '#14c814' });
  });
  await t.settle(5);
  if (part === 'rig') {
    const h0 = await t.find(BLUE), g0 = await t.find(GREEN);
    // J で、プレビューから親を選ぶ
    await t.select('head'); await w.keyboard.press('j'); await t.click([640, 500]); let c = await t.clip('head'), b = await t.clip('body'); assert.equal(c.rig?.to, b.rn); assert.ok(b.rn); await t.settle(5); near(await t.find(BLUE), h0, 0.6, '付けた瞬間'); ok('J とクリックで親に付き、絵は動かない');
    // 欄から孫を付ける
    await t.select('hand'); let box = await t.group('move', '親子付け'); await box.locator('select').selectOption('head'); assert.equal((await t.clip('hand')).rig.to, (await t.clip('head')).rn); await t.settle(5); near(await t.find(GREEN), g0, 0.6);
    // 輪になる相手は一覧に出ない
    await t.select('body'); assert.equal(await box.locator('select option').count(), 1); ok('自分の子は親に選べない');
    // 体を 90 度回して 2 倍にすると、頭も手も体のまわりを回る
    await t.edit((p) => { Object.assign(p.clips.find((c) => c.id === 'body'), { rotation: 90, scale: 200, x: 50, y: 40 }); }); await t.settle(5);
    const turn = ([x, y]) => [690 - (y - 460) * 2, 400 + (x - 640) * 2]; near((await t.find(BLUE)).slice(0, 4), [...turn(h0), 160, 160], 2.5, '頭'); near((await t.find(GREEN)).slice(0, 2), turn(g0), 2, '手'); ok('体の回転と拡大に、頭と手が付いてくる');
    // 見えているところをつかんで動かせる
    const at = await t.find(BLUE); await t.select('head'); await t.drag(at.slice(0, 2), [at[0] + 60, at[1] - 90]); await t.settle(5); near((await t.find(BLUE)).slice(0, 2), [at[0] + 60, at[1] - 90], 2, 'ドラッグ'); await t.act('undo'); await t.settle(5); near(await t.find(BLUE), at, 1); ok('回った親の子も、マウスのとおりに動く');
    // 親を分割しても続きに付いていく。複製は複製どうし
    await t.select('body'); await t.settle(20); await t.act('split'); await t.edit((p) => { const r = p.clips.filter((c) => c.rn && c.type === 'shape' && c.start === 20)[0]; r.x = 150; }); await t.settle(10); const q0 = await t.find(BLUE); await t.settle(25); near((await t.find(BLUE)).slice(0, 2), [q0[0] + 100, q0[1]], 1.5, '分割'); ok('親を分割しても、続きに付いていく');
    await t.act('undo'); await t.act('undo');
    await t.select('body', 'head'); await t.act('copy'); await t.settle(100); await t.act('paste'); const p = await t.project(), two = p.clips.filter((c) => c.start === 100); assert.equal(two.length, 2); const nb = two.find((c) => !c.rig), nh = two.find((c) => c.rig); assert.equal(nh.rig.to, nb.rn); assert.notEqual(nb.rn, (await t.clip('body')).rn); await t.act('undo'); ok('まとめて複製すると、複製の親に付く');
    // 外しても見た目はそのまま
    await t.settle(5); const h1 = await t.find(BLUE), g1 = await t.find(GREEN); await t.select('head'); await t.act('rigOff'); await t.settle(5); near(await t.find(BLUE), h1, 1); near(await t.find(GREEN), g1, 1, '孫'); c = await t.clip('head'); assert.ok(!c.rig); near([c.rotation, c.scale], [90, 200], 0.1); await t.act('undo'); ok('外しても、見えている場所・向き・大きさはそのまま');
    // 動き・アンカー・反転・グループ・ブラー・立体・残像を重ねて書き出す
    await t.edit((p, A, M) => {
      const f = (id) => p.clips.find((c) => c.id === id), b = f('body'); Object.assign(b, { rotation: 0, scale: 100, x: -100, anY: 50, mblur: true }); A.setKey(b, 'rotation', 0, -30); A.setKey(b, 'rotation', 39, 40); A.setKey(b, 'scale', 0, 80); A.setKey(b, 'scale', 39, 130); Object.assign(f('head'), { mblur: true, wr: 10 }); Object.assign(f('hand'), { ecN: 3, ecT: 3, ry: 30, shadow: 60 });
      const g = M.group(p, ['body', 'head', 'hand'], { px: 0, py: 0, pw: 600, ph: 600 }); A.setKey(g, 'x', 0, 0); A.setKey(g, 'x', 39, 200);
      const s = M.addShape(p, 'star', 0, 6); Object.assign(s, { id: 'star', dur: 40, w: 60, h: 60, x: 300, y: -200 });
    });
    await t.select('star'); await t.settle(10); box = await t.group('move', '親子付け'); const gid = (await t.project()).clips.find((c) => c.type === 'group').id; await box.locator('select').selectOption(gid); await t.settle(30); await t.shot('mix'); await t.same('mix'); ok('動き・グループ・ブラー・残像と重ねても、書き出しと同じ絵');
    // Alt なしでも選べる・元に戻す
    await t.act('undo'); assert.ok(!(await t.clip('star')).rig);
  }
  if (part === 'align') {
    let box; await t.edit((p) => { const f = (id) => p.clips.find((c) => c.id === id); Object.assign(f('body'), { x: -200, y: 50, w: 100, h: 100 }); Object.assign(f('head'), { x: 10, y: -60 }); Object.assign(f('hand'), { x: 300, y: 200 }); });
    await t.select('body'); box = await t.group('base', 'そろえる・並べる'); await box.locator('[data-run=alignL]').click(); assert.equal((await t.clip('body')).x, -590); await box.locator('[data-run=alignB]').click(); assert.equal((await t.clip('body')).y, 310); await box.locator('[data-run=alignC]').click(); await box.locator('[data-run=alignM]').click(); let c = await t.clip('body'); assert.deepEqual([c.x, c.y], [0, 0]); ok('画面にそろえる');
    await t.edit((p) => { Object.assign(p.clips.find((c) => c.id === 'body'), { x: -200, y: 50 }); }); await t.select('body', 'head', 'hand'); await box.locator('select').selectOption('each'); await box.locator('[data-run=spreadH]').click(); let l = (await t.project()).clips; assert.deepEqual(l.map((c) => c.x), [-200, 37.5, 300].map((v, i) => (i === 1 ? l[1].x : v))); const e = (c) => [c.x - c.w / 2, c.x + c.w / 2]; assert.ok(Math.abs(e(l[1])[0] - e(l[0])[1] - (e(l[2])[0] - e(l[1])[1])) < 0.03); await box.locator('[data-run=alignT]').click(); l = (await t.project()).clips; assert.deepEqual(l.map((c) => c.y - c.h / 2), [-100, -100, -100]); ok('選んだものどうしで、等間隔とそろえる');
    await t.shot('row');
    // キーフレーム・回転・親子付けがあっても、見える端でそろう
    await t.edit((p, A) => { const f = (id) => p.clips.find((c) => c.id === id); f('body').rotation = 45; A.setKey(f('hand'), 'x', 0, 100); A.setKey(f('hand'), 'x', 30, 200); }); await t.select('hand'); await ev(() => { __cmc.app.alignTo = 'screen'; }); await t.settle(10); await t.act('alignR'); c = await t.clip('hand'); assert.equal(c.keys.x.length, 3); assert.equal(c.keys.x[1].v, 625);
    await t.select('head'); await w.keyboard.press('j'); await t.click([440, 310]); assert.ok((await t.clip('head')).rig); await t.edit((p) => { p.clips.find((c) => c.id === 'head').y = 250; }); await t.select('body', 'head'); await t.act('alignL'); await t.settle(10); const b = await t.find(RED), h = await t.find(BLUE); assert.ok(Math.abs(b[0] - b[2] / 2) < 2, `${b}`); assert.ok(Math.abs(h[0] - h[2] / 2) < 2, `${h}`); ok('回転・動き・親子付けがあっても、見える端でそろう');
  }
  if (part === 'guide') {
    const px = (q) => ev(([x, y]) => { const s = document.getElementById('screen'), o = document.getElementById('over'), k = s.clientWidth / __cmc.app.project.width, r = devicePixelRatio; return [...o.getContext('2d').getImageData(Math.round((s.offsetLeft + x * k) * r), Math.round((s.offsetTop + y * k) * r), 1, 1).data]; }, q);
    await t.select(); await w.keyboard.press('h'); assert.ok(await w.locator('#guideBtn').evaluate((b) => b.classList.contains('on'))); assert.ok((await px([1280 / 3, 100]))[3] > 100); await t.act('guideV'); assert.deepEqual((await t.project()).guides, { x: [640], y: [] }); await t.drag([640, 4], [300, 200]); assert.deepEqual((await t.project()).guides.x.map((v) => Math.abs(v - 300) < 3), [true]); ok('線を足して、三角のドラッグで動かす');
    const line = (await t.project()).guides.x[0];
    // 線に吸い付く: 左端が線の近くに来るまで動かす
    await t.settle(5); await t.drag([640, 460], [line + 50 + 4, 420]); let c = await t.clip('body'); assert.equal(c.x, line + 50 - 640); ok('動かしたものの端が、線に吸い付く');
    // 方眼
    await w.click('#guideMore'); await w.locator('#ctx button', { hasText: '方眼: 大きい' }).click(); await t.shot('grid'); await t.drag([c.x + 640, 420], [c.x + 640 + 208, 420]); c = await t.clip('body'); assert.ok([0, 50, -50].some((h) => Math.abs((c.x + 640 + h) % 80) < 0.1), `${c.x}`); ok('方眼に吸い付く');
    await w.click('#guideMore'); await w.locator('#ctx button', { hasText: '縦動画' }).click(); await t.edit((p) => { p.width = 1080; p.height = 1920; }); await ev(() => { __cmc.app.live(); document.getElementById('pq').dispatchEvent(new Event('change')); }); await w.waitForTimeout(300); await t.shot('tall'); assert.ok((await px([1070, 960]))[3] > 20);
    await t.edit((p) => { p.width = 1280; p.height = 720; }); await ev(() => document.getElementById('pq').dispatchEvent(new Event('change'))); await w.waitForTimeout(300);
    // 画面の外へ出すと消える。書き出しには出ない
    await t.settle(5); await t.drag([line, 4], [-60, 300]); assert.ok(!(await t.project()).guides, JSON.stringify((await t.project()).guides)); await t.act('undo'); assert.equal((await t.project()).guides.x[0], line); await t.same('guide', 10); ok('外へ出すと消える・書き出しには出ない'); await w.keyboard.press('h'); assert.equal((await px([line, 300]))[3], 0);
  }
});
