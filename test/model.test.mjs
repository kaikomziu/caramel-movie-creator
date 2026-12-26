import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../renderer/js/model.js';

const setup = () => {
  const p = M.newProject();
  const m = { id: 'm', kind: 'video', duration: 10 };
  p.media.push(m);
  return { p, m, c: M.addClip(p, m, 0) };
};

test('分割しても合計の長さと素材の位置がつながる', () => {
  const { p, c } = setup();
  const [r] = M.split(p, 150, []);
  assert.equal(c.dur, 150); assert.equal(r.start, 150); assert.equal(r.dur, 450); assert.equal(r.in, 2.5);
  assert.equal(M.split(p, 150, []).length, 0);
});
test('左を切って詰める', () => {
  const { p, m, c } = setup();
  const b = M.addClip(p, m, 600);
  M.cutLeft(p, 60, [], true);
  assert.deepEqual([c.start, c.dur, c.in, b.start], [0, 540, 1, 540]);
});
test('右を切る（詰めない・詰める）', () => {
  const { p, m, c } = setup();
  const b = M.addClip(p, m, 600);
  M.cutRight(p, 500, [], false);
  assert.deepEqual([c.dur, b.start], [500, 600]);
  M.cutRight(p, 400, [], true);
  assert.deepEqual([c.dur, b.start], [400, 500]);
});
test('削除して詰める（複数）', () => {
  const { p, c } = setup();
  const [b] = M.split(p, 100, []); const [d] = M.split(p, 300, [b.id]); const [e] = M.split(p, 400, [d.id]);
  M.remove(p, [b.id, d.id], true);
  assert.deepEqual(p.clips.map((k) => k.start), [0, 100]); assert.equal(e.in, 400 / 60);
});
test('重なるときは次のレイヤーに置く', () => {
  const { p, m } = setup();
  assert.equal(M.addClip(p, m, 10).layer, 1);
});
test('端のドラッグは素材と隣を超えない', () => {
  const { p, m, c } = setup();
  assert.equal(M.trimTo(p, c, 'r', 9999).dur, 600);
  M.cutLeft(p, 60, [], false);
  const t = M.trimTo(p, c, 'l', -100);
  assert.deepEqual([t.start, t.in, t.dur], [0, 0, 600]);
  const b = M.addClip(p, m, 600); M.cutLeft(p, 700, [b.id], false);
  assert.equal(M.trimTo(p, b, 'l', 500).start, 600);
});
test('時間表示', () => assert.equal(M.timecode(90, 60), '00:00:01.50'));

// ---- キーフレームと切り替え
const A = await import('../renderer/js/anim.js');
test('キーフレームの途中の値と緩急', () => {
  const c = { dur: 100 };
  assert.equal(A.valueAt(c, 'scale', 5), 100);
  A.setKey(c, 'x', 0, 0); A.setKey(c, 'x', 100, 200);
  assert.equal(Math.round(A.valueAt(c, 'x', 50)), 100);
  A.setKey(c, 'x', 0, 0, A.EASES.in[1]); assert.ok(A.valueAt(c, 'x', 50) < 90);
  A.setKey(c, 'x', 0, 0, 'hold'); assert.equal(A.valueAt(c, 'x', 99), 0);
  for (const [, e] of Object.values(A.EASES)) { assert.equal(A.ease(e, 0), 0); assert.equal(A.ease(e, 1), 1); }
});
test('値の変更: キーがあれば再生位置に打つ、最後のキーを消すと固定値', () => {
  const c = { dur: 100 };
  A.setValue(c, 'x', 10, 5); assert.equal(c.x, 5); assert.ok(!c.keys);
  A.setKey(c, 'x', 10, 7); A.setValue(c, 'x', 20, 9); assert.equal(c.keys.x.length, 2);
  A.removeKey(c, 'x', 10); A.removeKey(c, 'x', 20); assert.equal(c.x, 9); assert.ok(!c.keys.x);
});
test('分割・左を切っても動きは同じ時刻のまま', () => {
  const { p, c } = setup();
  A.setKey(c, 'x', 0, 0, A.EASES.smooth[1]); A.setKey(c, 'x', 600, 1000);
  const want = A.valueAt(c, 'x', 300), want2 = A.valueAt(c, 'x', 400);
  const [r] = M.split(p, 200, []);
  assert.equal(A.valueAt(r, 'x', 100), want); assert.equal(c.keys.x[1].t, 600);
  M.cutLeft(p, 250, [r.id], false); assert.equal(A.valueAt(r, 'x', 400 - r.start), want2);
  assert.equal(A.valueAt(M.trimTo(p, r, 'l', 300), 'x', 100), want2);
});
test('速さを変えると長さが変わり、後ろを押し出す', () => {
  const { p, m, c } = setup(); const b = M.addClip(p, m, 600);
  M.setSpeed(p, c, 2); assert.deepEqual([c.dur, b.start], [300, 600]);
  M.setSpeed(p, c, 0.5); assert.deepEqual([c.dur, b.start], [1200, 1200]);
  const [r] = M.split(p, 600, []); assert.equal(r.in, 5);
});
test('速さに上限はなく、戻すと元の長さになる', () => {
  const { p, c } = setup(), dur = c.dur;
  for (const v of [100, 5000, 0.01, 37.7, 1e6]) { M.setSpeed(p, c, v); assert.ok(c.dur >= 1 && Number.isInteger(c.dur)); }
  M.setSpeed(p, c, 1); assert.equal(c.dur, dur);
  M.setSpeed(p, c, 10); const d = c.dur; const [r] = M.split(p, d / 2, [c.id]); M.setSpeed(p, r, 1); assert.equal(r.dur, dur / 2); // 切ったあとは、残ったぶんだけ
  assert.equal(A.audible({ speed: 16 }), true); assert.equal(A.audible({ speed: 17 }), false);
});
test('切り替えの間は前のクリップが下に残り、音も入れ替わる', () => {
  const { p, c } = setup(); const [r] = M.split(p, 300, []);
  r.tin = { type: 'fade', dur: 30 };
  assert.deepEqual(A.itemsAt(p, 300).map((i) => [i.c.id, i.t]), [[c.id, 300], [r.id, 0]]);
  assert.equal(A.itemsAt(p, 330).length, 1); assert.equal(A.extOf(p, c), 30);
  assert.equal(A.gainAt(p, c, 315), 0.5); assert.equal(A.gainAt(p, r, 15), 0.5);
});
test('テキストは左端を先頭より前へも伸ばせる・動きのひな形は全部動く', () => {
  const p = M.newProject(), c = M.addText(p, 100);
  assert.equal(M.trimTo(p, c, 'l', 20).start, 20);
  for (const id of Object.keys(A.MOTIONS)) { const k = structuredClone(c); A.applyMotion(p, k, id, 30); assert.ok(id === 'hand' ? k.shake > 0 : A.keyTimes(k).length > 1, id); }
});

const grouped = () => { // 0〜300 と 300〜600 の 2 つをまとめる
  const { p, c } = setup(); const [b] = M.split(p, 300, []);
  const g = M.group(p, [c.id, b.id], { px: 0, py: 0, pw: 10, ph: 10 });
  return { p, c, b, g };
};
test('グループの左を切って詰めると、中身も詰まる', () => {
  const { p, c, b, g } = grouped();
  M.cutLeft(p, 400, [g.id], true);
  assert.ok(!p.clips.includes(c)); assert.deepEqual([g.start, g.dur, b.start, b.dur], [0, 200, 0, 200]);
});
test('グループの右を切る・解く・消す', () => {
  const { p, c, b, g } = grouped();
  M.cutRight(p, 200, [g.id], false);
  assert.ok(!p.clips.includes(b)); assert.deepEqual([g.dur, c.dur], [200, 200]);
  M.ungroup(p, [g.id]); assert.deepEqual(p.clips, [c]); assert.equal(c.parent, undefined);
  const h = M.group(p, [c.id], { px: 0, py: 0, pw: 1, ph: 1 }); M.remove(p, [h.id], false); assert.equal(p.clips.length, 0);
});

test('カメラ: 長さに数えない・字幕は固定・範囲外では効かない・切り替えでつながる', () => {
  const { p } = setup(), total = M.totalFrames(p);
  p.clips.push({ id: 'v', type: 'voice', layer: 5, start: 0, dur: 10, in: 0 });
  const c = M.addCamera(p, 0, 7); Object.assign(c, { x: 100, scale: 200 });
  assert.equal(c.dur, total); assert.equal(p.clips.find((k) => k.id === 'v').cam, 0);
  c.dur = total * 5; assert.equal(M.totalFrames(p), total);
  c.dur = 100; assert.equal(A.cameraAt(p, 100), null); assert.deepEqual(A.cameraAt(p, 50), { x: 100, y: 0, zoom: 2, rot: 0 });
  const [d] = M.split(p, 50, [c.id]); d.x = 300; d.tin = { type: 'fade', dur: 20 };
  assert.ok(Math.abs(A.cameraAt(p, 50).x - 100) < 1e-6); assert.ok(Math.abs(A.cameraAt(p, 60).x - 200) < 1); assert.equal(A.cameraAt(p, 70).x, 300);
});
