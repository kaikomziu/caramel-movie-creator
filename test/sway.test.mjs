// 髪揺れの計算: 根元が動かない・同じ時刻なら同じ形・分割しても続き・レイヤーの指定・お気に入り
import test from 'node:test';
import assert from 'node:assert/strict';
import { newSway, swaysAt, moved, curveOf, SWAYS } from '../renderer/js/sway.js';
import { isPlain, setKey } from '../renderer/js/anim.js';
import { takeLook, applyLook } from '../renderer/js/looks.js';

const LINE = [[0.5, 0.1], [0.5, 0.3], [0.5, 0.5], [0.5, 0.7], [0.5, 0.9]];
const make = (o = {}) => { const c = { id: 'a', mediaId: 'm', start: 0, dur: 300, layer: 0, in: 0, scale: 100, opacity: 100, x: 0, y: 0, sway: [newSway(LINE)], ...o }; return [{ width: 1000, height: 1000, fps: 30, layers: 4, hidden: [], clips: [c], media: [{ id: 'm', kind: 'image', width: 1000, height: 1000 }] }, c]; };
const at = (p, c, t) => swaysAt(p, c, t, 1000, 1000)[0], tip = (p, c, t) => at(p, c, t).to.at(-1)[0] - 500;

test('根元は動かず、毛先は動き、長さは変わらない。幅の外は動かない', () => {
  const [p, c] = make(); let most = 0;
  for (let t = 0; t < 90; t += 3) {
    const l = at(p, c, t); most = Math.max(most, Math.abs(l.to.at(-1)[0] - 500)); assert.deepEqual(l.to[0], l.from[0]);
    const n = l.to.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - l.to[i][0], q[1] - l.to[i][1]), 0); assert.ok(Math.abs(n - 800) < 1); assert.equal(moved(l, 100, 500), null);
  }
  assert.ok(most > 40);
});
test('強さ 0・風 0 なら何もしない。時刻が同じなら同じ形', () => {
  const [p, c] = make(); assert.deepEqual(at(p, c, 40), at(p, c, 40)); c.swA = 0; assert.equal(swaysAt(p, c, 40, 1000, 1000), null); delete c.sway; assert.equal(swaysAt(p, c, 40, 1000, 1000), null);
});
test('動きに遅れてついてきて、おさまる。グループの動きでも同じ', () => {
  const still = (c) => { c.sway = [{ ...newSway(LINE), amp: 0 }]; }, run = (k) => { setKey(k, 'x', 30, 0, [0, 0, 1, 1]); setKey(k, 'x', 42, 300, [0, 0, 1, 1]); };
  const [p, c] = make(); still(c); run(c); assert.ok(Math.abs(tip(p, c, 20)) < 1e-6 && tip(p, c, 36) < -20 && tip(p, c, 50) > 15 && Math.abs(tip(p, c, 200)) < 2);
  const [q, d] = make({ parent: 'g' }); still(d); const g = { id: 'g1', type: 'group', gid: 'g', start: 0, dur: 300, layer: 1, px: 0, py: 0, scale: 100, x: 0, y: 0 }; q.clips.push(g); run(g); assert.ok(Math.abs(tip(q, d, 36) - tip(p, c, 36)) < 1e-6);
});
test('途中から始まるクリップも、時刻が同じなら同じ揺れ（分割しても続く）', () => { const [p, c] = make(), d = { ...c, start: 100, dur: 200 }; assert.ok(Math.abs(tip(p, c, 130) - tip(p, d, 30)) < 1e-9); });
test('線は同じ間隔に分ける。短い線や重なった点でも壊れない', () => {
  const l = curveOf([[0, 0], [0.1, 0], [1, 0]], 100, 100, 10); assert.ok(l.every((q, i) => Math.abs(q[0] - i * 10) < 1.5)); const [p, c] = make(); c.sway = [newSway([[0.5, 0.5], [0.5, 0.5]])]; assert.ok(at(p, c, 10).to.flat().every(Number.isFinite));
});
test('速い書き出しに回さない。お気に入りに入る', () => {
  const [p, c] = make(); assert.equal(isPlain(c), false); assert.equal(isPlain({ ...c, sway: undefined }), true);
  const look = takeLook(p, c, ['motion']), [q, d] = make({ sway: undefined }); applyLook(q, d, look); assert.equal(d.sway?.length, 1); assert.ok(Object.keys(SWAYS).includes(d.sway[0].kind));
});
