// 端から広がる登場・退場の画面検査
import { lab } from './lab.mjs';
await lab('side', async (t) => {
  const { ev, ok, assert } = t, R = [255, 0, 0], D = 60;
  // 赤い四角 800 × 300。k は、途中で見えている割合
  const reset = (set, kids) => t.edit((p, A, M, app, [set]) => { p.fps = 30; p.width = 1920; p.height = 1080; p.clips = []; const c = M.addShape(p, 'rect', 0, 0); Object.assign(c, { w: 800, h: 300, fill: '#ff0000', strokeW: 0, dur: 300, x: 0, y: 0 }, set); }, [set]);
  const cin = (type) => ({ cin: { type, dur: D, amp: 100 } }), at = async (f) => { await t.settle(f); return t.find(R); };
  for (const [type, side] of [['showL', [-1, 0]], ['showR', [1, 0]], ['showU', [0, -1]], ['showD', [0, 1]]]) {
    await reset(cin(type)); let last = 0;
    for (const f of [10, 20, 30, 45, 70]) {
      const [x, y, w, h] = await at(f), full = side[0] ? 800 : 300, n = side[0] ? w : h; assert.ok(n > last, `${type} ${f} で広がる`); last = n;
      t.near([side[0] ? h : w], [side[0] ? 300 : 800], 6, type); // ゆがまない
      if (side[0]) t.near([x + side[0] * w / 2], [960 + side[0] * 400], 6, `${type} の端`); else t.near([y + side[1] * h / 2], [540 + side[1] * 150], 6, `${type} の端`);
      if (f === 70) t.near([n], [full], 6, type);
    }
  }
  ok('左・右・上・下から、端を動かさずに広がる');
  await reset({ ...cin('showL'), flipH: true }); let [x, , w] = await at(20); t.near([x - w / 2], [560], 6, '反転');
  await reset({ cout: { type: 'showL', dur: D, amp: 100 } }); [x, , w] = await at(270); assert.ok(w > 300 && w < 500, `${w}`); t.near([x - w / 2], [560], 6, '退場');
  await reset({ ...cin('showL'), cropL: 25 }); [x, , w] = await at(30); t.near([x - w / 2], [760], 6, '切り抜き'); assert.ok(w < 400, `${w}`);
  ok('反転・退場・切り抜きでも、画面で見た左から');
  await reset(cin('showL')); const id = await ev(() => __cmc.app.project.clips[0].id);
  await t.edit((p, A, M) => { const c = M.addShape(p, 'rect', 0, 1); Object.assign(c, { w: 10, h: 10, fill: '#00ff00', strokeW: 0, dur: 300, y: 100 }); p.clips[0].cin = null; }); await t.select(id, await ev(() => __cmc.app.project.clips[1].id)); await t.act('group');
  await t.edit((p) => { const g = p.clips.find((c) => c.type === 'group'); g.cin = { type: 'showL', dur: 60, amp: 100 }; }); const a = await at(20), b = await at(40); t.near([a[0] - a[2] / 2], [560], 8, 'グループ'); assert.ok(a[2] < b[2] && b[2] < 790, `${a} ${b}`); ok('グループもまとめて左から');
  // 文字（縁つき）。「動き」の一覧から選ぶ
  await t.edit((p, A, M) => { p.clips = []; const c = M.addText(p, 0, 0); Object.assign(c, { text: '左から広がる', size: 200, color: '#ff0000', stroke: '#ffffff', strokeW: 10, dur: 150 }); const s = M.addShape(p, 'rect', 0, 1); Object.assign(s, { w: 1200, h: 30, y: 220, fill: '#ffcc00', strokeW: 0, dur: 150, cin: { type: 'showL', dur: 60, amp: 100 } }); });
  await t.select(await ev(() => __cmc.app.project.clips[0].id)); await t.w.click('[data-tab=motion]'); await t.w.click('#motionSide [data-side=in]'); await t.w.waitForSelector('[data-show=cin] [data-type=showL]', { state: 'attached', timeout: 5000 }); await t.w.click('[data-show=cin] [data-type=showL]');
  await t.edit((p) => { p.clips[0].cin = { ...p.clips[0].cin, dur: 60 }; });
  const p = await t.project(); assert.equal(p.clips[0].cin.type, 'showL'); for (const f of [15, 30, 45, 70]) { await t.settle(f); t.fs.writeFileSync(t.path.join(import.meta.dirname, 'out', `side-${f}.png`), Buffer.from((await ev(() => document.getElementById('screen').toDataURL())).split(',')[1], 'base64')); }
  ok('「動き」の一覧から選べる'); await t.same('書き出し', 15); ok('書き出しもプレビューと同じ');
});
