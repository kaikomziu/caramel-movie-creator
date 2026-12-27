// アンカーポイントの計算: 動かしても絵がずれない・軸は動かない・キーフレーム・書き出し・お気に入り
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../renderer/js/anim.js';
import { anchorOf, shiftOf, markOf, setAnchor, hold, baked, hasAnchor } from '../renderer/js/anchor.js';
import { plainSize } from '../renderer/js/items.js';
import { takeLook, applyLook } from '../renderer/js/looks.js';
import { toAviutl, fromAviutl } from '../renderer/js/aviutl.js';
import { toFcpxml, fromFcpxml } from '../renderer/js/fcpxml.js';

const make = (o = {}) => { const c = { id: 'a', mediaId: 'm', start: 0, dur: 61, layer: 0, in: 0, x: 10, y: -20, scale: 100, ...o }; return [{ width: 1920, height: 1080, fps: 30, layers: 4, hidden: [], clips: [c], media: [{ id: 'm', kind: 'image', path: 'C:\\a.png', name: 'a.png', width: 1000, height: 1000 }] }, c]; };
const v = A.valueAt, near = (a, b, e = 0.02) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < e, `${a} ≠ ${b}`));
const center = (c, t) => { const s = v(c, 'scale', t) / 100, d = shiftOf(c, anchorOf(c, t, 1080, 1080), s, s, (v(c, 'rotation', t) * Math.PI) / 180); return [v(c, 'x', t) + d[0], v(c, 'y', t) + d[1]]; };
const mark = (c, t) => { const d = markOf(c, anchorOf(c, t, 1080, 1080)); return [v(c, 'x', t) + d[0], v(c, 'y', t) + d[1]]; };

test('はじめは真ん中。使っていなければ、何も足さない', () => { const [, c] = make(); assert.equal(hasAnchor(c), false); assert.equal(anchorOf(c, 0, 100, 100), null); assert.deepEqual(shiftOf(c, null, 2, 2, 1), [0, 0]); assert.equal(A.isPlain(c), true); assert.equal(A.isPlain({ ...c, anX: 50 }), false); });
test('アンカーを動かしても、絵の場所は変わらない。回しても拡大しても、アンカーは動かない', () => {
  for (const o of [{}, { scale: 40, rotation: 33 }, { scale: 180, rotation: -120, flipH: true }]) {
    const [, c] = make(o), was = center(c, 0); for (const at of [{ anX: -50, anY: -50 }, { anX: 12.5 }, { anY: 80 }]) { setAnchor(c, 0, at, center); near(center(c, 0), was); }
    const m = mark(c, 0); c.rotation = 200; c.scale = 25; near(mark(c, 0), m, 1e-9); setAnchor(c, 0, { anX: 999 }, center); assert.equal(c.anX, 500);
  }
});
test('位置が動いているときは、道すじごとずらす。反転しても絵は飛ばない', () => {
  const [, c] = make({ scale: 50 }); A.setKey(c, 'x', 0, -300); A.setKey(c, 'x', 60, 300); const was = [0, 20, 60].map((t) => center(c, t)); setAnchor(c, 20, { anX: 50, anY: 50 }, center); [0, 20, 60].forEach((t, i) => near(center(c, t), was[i])); assert.equal(c.keys.x.length, 2);
  const at = center(c, 20); hold(c, 20, center, () => { c.flipH = true; }); near(center(c, 20), at);
});
test('アンカーにキーフレームを打っても、縮めた絵は全部のコマで止まったまま', () => {
  const [, c] = make({ scale: 50, rotation: 30 }), was = center(c, 0); A.setKey(c, 'anX', 0, 0); setAnchor(c, 40, { anX: 50 }, center); assert.equal(c.keys.anX.length, 2); assert.equal(c.keys.x.length, 2); for (let t = 0; t <= 60; t += 5) near(center(c, t), was, 0.05);
});
test('アンカーを持たない形式へは、中心の動きに直して書く', () => {
  const [p, c] = make({ scale: 50, anX: -50, anY: -50 }); A.setKey(c, 'rotation', 0, 0, A.EASES.linear[1]); A.setKey(c, 'rotation', 60, 180, A.EASES.linear[1]); const [read, fine] = baked(c, plainSize(p)); assert.equal(fine, true); near([read(c, 'x', 20), read(c, 'y', 20)], center(c, 20), 1e-6);
  const a = fromAviutl(toAviutl(p).text), f = fromFcpxml(toFcpxml(p).text);
  for (const [name, r] of [['AviUtl2', a], ['FCPXML', f]]) { assert.deepEqual(r.lost, [], name); const o = r.items[0], k = { ...o.set, keys: o.keys }; for (const t of [0, 13, 30, 47, 60]) near([v(k, 'x', t), v(k, 'y', t), v(k, 'rotation', t)], [...center(c, t), v(c, 'rotation', t)], 1.2); }
  const [q, d] = make(); assert.equal(baked(d, plainSize(q))[0], v);
});
test('お気に入りの「位置と大きさ」に入る', () => { const [p, c] = make({ anX: 50, anY: -25 }), [q, d] = make(); applyLook(q, d, takeLook(p, c, ['place'])); assert.deepEqual([d.anX, d.anY], [50, -25]); });
