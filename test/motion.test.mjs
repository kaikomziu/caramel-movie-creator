// 道すじの曲線・くり返し・自動のゆれ・キーフレームのまとめ操作・文字のアニメの計算
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../renderer/js/model.js';
import * as A from '../renderer/js/anim.js';
import * as T from '../renderer/js/textanim.js';
import { takeLook, applyLook } from '../renderer/js/looks.js';

const near = (a, b, d = 1e-4) => assert.ok(Math.abs(a - b) <= d, `${a} と ${b}`);
const lin = [0, 0, 1, 1];
const make = () => { const p = M.newProject(); p.fps = 30; const c = M.addText(p, 0); c.dur = 120; return [p, c]; };
const at = (c, t) => [A.valueAt(c, 'x', t), A.valueAt(c, 'y', t)];

test('曲げた道すじは、点を必ず通り、同じ速さで進む', () => {
  const [, c] = make();
  A.setKey(c, 'x', 0, 0, lin); A.setKey(c, 'x', 60, 600, lin); A.setKey(c, 'y', 0, 0, lin); A.setKey(c, 'y', 60, 0, lin);
  const flat = [15, 30, 45].map((t) => at(c, t)); assert.ok(A.smoothPath(c)); assert.ok(A.curved(c));
  assert.deepEqual([at(c, 0), at(c, 60)], [[0, 0], [600, 0]]); assert.ok(at(c, 30)[1] < -100);
  const d = []; for (let t = 1; t <= 60; t++) d.push(Math.hypot(at(c, t)[0] - at(c, t - 1)[0], at(c, t)[1] - at(c, t - 1)[1]));
  assert.ok(Math.max(...d) / Math.min(...d) < 1.03, `速さのむら ${Math.max(...d) / Math.min(...d)}`);
  A.straightPath(c); assert.deepEqual([15, 30, 45].map((t) => at(c, t)), flat);
});
test('3 点以上でも角ができない。X だけのキーでも動く', () => {
  const [, c] = make();
  for (const [t, x] of [[0, 0], [30, 300], [60, 300]]) A.setKey(c, 'x', t, x, lin);
  A.setKey(c, 'y', 60, 300, lin); c.y = 0; A.setKey(c, 'y', 30, 0, lin); A.setKey(c, 'y', 0, 0, lin);
  A.smoothPath(c); const o = A.bendOf(c, 30, 'o'), i = A.bendOf(c, 30, 'i'); near(o[0] * i[1] - o[1] * i[0], 0, 1e-6); assert.ok(o[0] > 0 && i[0] < 0);
  const [, e] = make(); A.setKey(e, 'x', 0, 0, lin); A.setKey(e, 'x', 60, 600, lin); e.y = 50; assert.ok(A.smoothPath(e)); assert.deepEqual([at(e, 0), at(e, 60)], [[0, 50], [600, 50]]);
  assert.equal(A.smoothPath(make()[1]), false);
  A.setKey(c, 'x', 30, 310); assert.ok(A.keyAt(c, 'x', 30).o, '値を変えても曲がりは残る');
});
test('くり返し', () => {
  const [, c] = make(); A.setKey(c, 'rotation', 10, 0, lin); A.setKey(c, 'rotation', 30, 90, lin);
  assert.equal(A.valueAt(c, 'rotation', 50), 90); A.setRepeat(c, 'rotation', 'loop'); near(A.valueAt(c, 'rotation', 35), 22.5); near(A.valueAt(c, 'rotation', 55), 22.5); assert.equal(A.valueAt(c, 'rotation', 5), 0);
  A.setRepeat(c, 'rotation', 'turn'); near(A.valueAt(c, 'rotation', 35), 67.5); near(A.valueAt(c, 'rotation', 55), 22.5);
  A.setRepeat(c, 'rotation', 'add'); near(A.valueAt(c, 'rotation', 35), 112.5); near(A.valueAt(c, 'rotation', 2010), 9000, 1e-6);
  A.setKey(c, 'opacity', 0, 0, lin); A.setKey(c, 'opacity', 10, 80, lin); A.setRepeat(c, 'opacity', 'add'); assert.equal(A.valueAt(c, 'opacity', 90), 100);
  A.removeKey(c, 'rotation', 10); A.removeKey(c, 'rotation', 30); assert.equal(c.rep.rotation, undefined); A.setRepeat(c, 'opacity', ''); assert.equal(c.rep, undefined);
});
test('分割しても、曲線・くり返し・ゆれは続きから動く', () => {
  const [p, c] = make(); A.setKey(c, 'x', 0, 0, lin); A.setKey(c, 'x', 40, 400, lin); A.setKey(c, 'y', 0, 0, lin); A.setKey(c, 'y', 40, 90, lin); A.smoothPath(c); for (const id of ['x', 'y']) A.setRepeat(c, id, 'turn');
  Object.assign(c, { wx: 30, wy: 20, wr: 5, ws: 10, wo: 50, whz: 2 });
  const see = (k, f) => [...at(k, f - k.start), ...Object.values(A.wobble(p, k, f - k.start))], want = [25, 70, 100].map((f) => see(c, f));
  const [r] = M.split(p, 25, []); r.dur = 95; [25, 70, 100].forEach((f, i) => see(r, f).forEach((v, n) => near(v, want[i][n], 1e-6)));
  assert.ok(!A.isPlain({ wx: 5 }) && A.isPlain({ whz: 5 }));
  for (let t = 0; t < 120; t++) { const w = A.wobble(p, { ...c, start: 0 }, t); assert.ok(Math.abs(w.x) <= 30 && w.alpha >= 0.5 - 1e-9 && w.alpha <= 1); }
});
test('選んだキーをまとめて動かす・逆にする', () => {
  const [, c] = make(); for (const [t, v] of [[0, 0], [10, 100], [30, 50], [50, 7]]) A.setKey(c, 'x', t, v, lin); A.setKey(c, 'x', 10, 100, [0.6, 0, 0.9, 0.5]);
  A.moveKeys(c, c.keys, new Set([10, 30]), (t) => t + 20); assert.deepEqual(c.keys.x.map((k) => [k.t, k.v]), [[0, 0], [30, 100], [50, 50]]);
  const was = [0, 5, 15, 30, 40, 50].map((t) => A.valueAt(c, 'x', t)); A.reverseKeys(c, new Set([0, 30, 50])); [0, 5, 15, 30, 40, 50].forEach((t, i) => near(A.valueAt(c, 'x', 50 - t), was[i], 1e-3));
  A.reverseKeys(c, new Set([0, 20, 50])); [0, 5, 15, 30, 40, 50].forEach((t, i) => near(A.valueAt(c, 'x', t), was[i], 1e-3));
});
test('文字のアニメ: 始めは見えず、終わればふつう。消えるときは逆', () => {
  const [, c] = make(), n = { char: 8, word: 3, line: 2 };
  for (const type of Object.keys(T.TIN)) for (const order of Object.keys(T.ORDERS)) for (const unit of Object.keys(T.UNITS)) {
    c.ain = { ...T.newIn(type, 30), order, unit }; c.aout = null; const all = T.spans(c, n).in.all;
    assert.equal(T.textMove(c, all, all, 30, 100, n), null); const a = T.textMove(c, 0, 0, 30, 100, n), last = { char: 0, word: 0, line: 0 }; let hidden = 0;
    for (let i = 0; i < n[unit]; i++) { last[unit] = i; const m = a.move(last)[0]; for (const v of Object.values(m)) assert.ok(typeof v === 'string' || Number.isFinite(v)); if (m.a < 0.2) hidden++; }
    assert.ok(hidden >= n[unit] - 2, `${type} ${order} ${unit}`);
    assert.deepEqual(Array.from({ length: 7 }, (_, i) => T.rank(i, 7, order)).filter((r) => r < 0 || r > 6), []);
    c.aout = c.ain; c.ain = null; assert.equal(T.textMove(c, 0, 0, 30, 100, n), null); last[unit] = 0; const z = T.textMove(c, c.dur, c.dur, 30, 100, n).move(last)[0]; assert.equal(z.a, 0, type);
  }
});
test('文字のアニメ: 短いクリップに収め、分割・fps の変更にも付いていく', () => {
  const [p, c] = make(); c.ain = T.newIn('pop', 30); c.aout = T.newIn('fade', 30); c.dur = 10; const s = T.spans(c, { char: 100 }); near(s.in.all + s.out.all, 10); c.dur = 120;
  M.changeFps(p, 60); near(c.ain.gap / 60, 0.05); assert.equal(c.ain.dur, 24);
  const [r] = M.split(p, 100, []); assert.ok(c.ain && !c.aout && !r.ain && r.aout);
  for (const type of Object.keys(T.TLOOP)) { c.aloop = T.newLoop(type); c.ain = null; for (const f of [0, 13, 999]) for (const v of Object.values(T.textMove(c, 5, f, 60, 80, { char: 5 }).move({ char: 3 })[0])) assert.ok(typeof v === 'string' || Number.isFinite(v)); }
});
test('お気に入りに、文字のアニメ・ゆれ・くり返し・曲線も入る', () => {
  const [p, c] = make(), d = M.addText(p, 200); Object.assign(c, { ain: T.newIn('rise', 30), aloop: T.newLoop('wave'), wx: 12 });
  A.setKey(c, 'x', 0, 0, lin); A.setKey(c, 'x', 30, 300, lin); A.setKey(c, 'y', 0, 0, lin); A.setKey(c, 'y', 30, 0, lin); A.smoothPath(c); A.setRepeat(c, 'x', 'turn');
  const look = JSON.parse(JSON.stringify(takeLook(p, c, ['motion']))), q = { ...p, width: p.width * 2, height: p.height * 2, fps: 60 }; assert.ok(applyLook(q, d, look));
  assert.deepEqual([d.ain.type, d.ain.dur, d.aloop.type, d.wx, d.rep.x], ['rise', 24, 'wave', 24, 'turn']); near(d.keys.x[0].o, c.keys.x[0].o * 2); assert.equal(d.size, p.height / 10);
  const cam = M.addCamera(p, 0, 9); assert.equal(applyLook(p, cam, look), false);
});
