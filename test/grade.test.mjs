// 色の仕上げと親子付けの計算
import test from 'node:test';
import assert from 'node:assert/strict';
import { toneTable, parseCube, pack, lutOf, gradeAt } from '../renderer/js/grade.js';
import { attach, detach, rigAt, at6, canBoss, bossOf } from '../renderer/js/rig.js';
import * as M from '../renderer/js/model.js';
import * as A from '../renderer/js/anim.js';
import { takeLook, applyLook } from '../renderer/js/looks.js';

test('トーンカーブ: 点を通り、行きすぎず、下がらない', () => {
  const t = toneTable([[0, 0], [0.25, 0.1], [0.3, 0.7], [1, 1]]); assert.ok(Math.abs(t[64] - 0.1) < 0.03); for (let i = 1; i < 256; i++) assert.ok(t[i] >= t[i - 1] - 1e-6);
  toneTable([[0, 0], [1, 1]]).forEach((v, i) => assert.ok(Math.abs(v - i / 255) < 1e-6)); assert.ok([...toneTable([[0.2, 0], [0.8, 1]])].every((v) => v >= 0 && v <= 1));
});
test('.cube: 3D・1D・範囲の指定・細かすぎるもの・壊れたもの', () => {
  const cube = (n, f, head = '') => { const l = []; for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) l.push(f(r / (n - 1), g / (n - 1), b / (n - 1)).join(' ')); return `TITLE "a"\n# x\nLUT_3D_SIZE ${n}\n${head}${l.join('\r\n')}\n`; };
  const a = parseCube(cube(4, (r, g, b) => [b, g, r])); assert.equal(a.n, 4); assert.deepEqual([...a.bytes.slice(3, 6)], [0, 0, 85]); // 赤が 1/3 → 青が 85
  const big = parseCube(cube(40, (r, g, b) => [r * r, g, b])); assert.equal(big.n, 33); assert.ok(Math.abs(big.bytes[16 * 3] - 64) <= 1);
  const one = parseCube('LUT_1D_SIZE 3\n0 0 0\n0.8 0.5 0.5\n1 1 1\n'); assert.ok(Math.abs(one.bytes[16 * 3] - 204) <= 1);
  const wide = parseCube(cube(2, (r, g, b) => [r, g, b], 'DOMAIN_MIN -1 -1 -1\nDOMAIN_MAX 1 1 1\n')); assert.equal(wide.bytes[0], 128);
  for (const s of ['', 'LUT_3D_SIZE 4\n0 0 0', 'LUT_3D_SIZE 2\n' + '0 a 0\n'.repeat(8)]) assert.throws(() => parseCube(s), /読めません/);
  const p = { luts: [{ id: 'k', name: 'x', n: a.n, data: pack(a.bytes) }], clips: [] }; assert.deepEqual([...lutOf(p, 'k').bytes], [...a.bytes]); assert.equal(gradeAt(p, { lut: 'nai' }, 0), null); assert.ok(gradeAt(p, { lut: 'k' }, 0).lut); assert.equal(gradeAt(p, { lut: 'k', lutA: 0 }, 0), null); assert.equal(gradeAt(p, {}, 0), null);
  // お気に入りは、LUT の中身ごと別のプロジェクトへ
  const q = Object.assign(M.newProject(), { luts: p.luts }), c = M.addShape(q, 'rect', 0, 0); c.lut = 'k'; const z = M.newProject(), d = M.addShape(z, 'rect', 0, 0); applyLook(z, d, takeLook(q, c, ['look'])); assert.equal(d.lut, 'k'); assert.equal(z.luts.length, 1);
});
test('色を変えたクリップは、ffmpeg だけの道に乗せない', () => { for (const o of [{ temp: 5 }, { tone: { m: [[0, 0.1], [1, 1]] } }, { lut: 'a' }, { rig: { to: 'a', m: [] } }]) assert.equal(A.isPlain({ mediaId: 'a', ...o }), false, JSON.stringify(o)); assert.equal(A.isPlain({ mediaId: 'a' }), true); });
test('親子付け: 付けた瞬間は動かず、親と回り、外しても残る。輪は作れない', () => {
  const p = M.newProject(), mk = (o) => Object.assign(M.addShape(p, 'rect', 0, 0), { dur: 60, ...o }), body = mk({ x: 10, y: 20, rotation: 30, scale: 50 }), arm = mk({ x: 110, y: 20 }), hand = mk({ x: 160, y: 20 });
  const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${a} ≠ ${b}`)); assert.ok(attach(p, arm, body, 0, 'B')); assert.ok(attach(p, hand, arm, 0, 'A')); near(rigAt(p, hand, 0), [1, 0, 0, 1, 0, 0]);
  assert.ok(!canBoss(p, body, hand)); assert.ok(!attach(p, body, hand, 0, 'C')); A.setKey(body, 'rotation', 0, 30); A.setKey(body, 'rotation', 30, 120); body.scale = 100; near(at6(rigAt(p, hand, 30), [160, 20]), [10, 320]); near(at6(rigAt(p, hand, 200), [160, 20]), [10, 320]);
  const m = rigAt(p, hand, 30), was = at6(m, [160, 20]); body.flipH = true; const f = at6(rigAt(p, hand, 30), [160, 20]); detach(p, hand, 30); near([Math.round(hand.x), Math.round(hand.y)], f.map(Math.round)); assert.equal(hand.flipH, true); assert.ok(was);
  M.split(p, 20, [body.id]); const two = p.clips.filter((c) => c.rn === 'B'); assert.equal(two.length, 2); assert.equal(bossOf(p, arm, 25).start, 20); assert.equal(bossOf(p, arm, 5).start, 0);
});
