// v0.8.0 の計算: 速度カーブ、登場・退場、粒、声の高さを変えない伸び縮み、立体の行列
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as A from '../renderer/js/anim.js';
import * as M from '../renderer/js/model.js';
import * as C from '../renderer/js/clipanim.js';
import { PARTICLES, particlesAt } from '../renderer/js/particles.js';
import { mul, apply, turn, toQuad } from '../renderer/js/gl.js';
const { stretch } = createRequire(import.meta.url)('../src/warp.js');
const near = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
const make = () => { const p = M.newProject(); Object.assign(p, { width: 1920, height: 1080, fps: 30 }); const m = { id: 'm', kind: 'video', duration: 10, fps: 30, width: 1920, height: 1080, hasAudio: true, path: 'x' }; p.media.push(m); return [p, M.addClip(p, m, 0, 0)]; };

test('速度カーブ: 使う素材の範囲は変わらず、外すと元の長さに戻る', () => {
  for (const [name, pts] of Object.values(A.CURVES)) { const [p, c] = make(); M.setCurve(p, c, pts); near(A.srcTime(p, c, c.dur), 10, 0.12); for (let f = 1, last = 0; f <= c.dur; f++) { const s = A.srcTime(p, c, f); assert.ok(s > last, name); last = s; } M.setCurve(p, c, null); assert.equal(c.dur, 300, name); }
});
test('速度カーブ: 分割しても、同じ時刻に同じ絵が出る', () => {
  const [p, c] = make(); M.setCurve(p, c, A.CURVES.montage[1]); const n = c.dur, want = Array.from({ length: n }, (_, f) => A.srcTime(p, c, f)); M.split(p, 40, [c.id]); assert.equal(p.clips.length, 2);
  for (let f = 0; f < n; f++) { const k = p.clips.find((q) => q.start <= f && f < M.endOf(q)); near(A.srcTime(p, k, f - k.start), want[f], 2e-3); }
  const [a, b] = [...p.clips].sort((x, y) => x.start - y.start); assert.ok(A.flows(p, a, b)); near(A.timeAt(p, a, A.srcTime(p, a, 20)), 20, 0.02);
});
test('登場・退場: 終わったら元の姿、止まった位置から始まらない', () => {
  for (const type of Object.keys(C.CIN)) {
    const [p, c] = make(); c.cin = C.newCin(type, 30); c.cout = C.newCin(type, 30); const mid = C.nudge(p, c, 150); for (const k of ['x', 'y', 'rot', 'rx', 'ry', 'blur', 'cl', 'ct', 'cr', 'cb']) near(mid[k], 0); for (const k of ['sx', 'sy', 'alpha', 'scale']) near(mid[k], 1);
    const s = C.nudge(p, c, 0); assert.ok(['x', 'y', 'rot', 'rx', 'ry', 'blur', 'gl', 'zb', 'wh', 'cl', 'ct', 'cr', 'cb'].some((k) => Math.abs(s[k]) > 0.1) || ['sx', 'sy', 'alpha', 'scale'].some((k) => s[k] < 0.95 || s[k] > 1.05), type); for (let t = 0; t < 300; t += 3) for (const v of Object.values(C.nudge(p, c, t))) assert.ok(Number.isFinite(v), type);
  }
});
test('粒: 時刻だけで決まり、動きが飛ばない', () => {
  const [p] = make(); for (const k of Object.keys(PARTICLES)) { const c = M.addParticle(p, k, 0, 5); assert.deepEqual(particlesAt(c, 1.5, 1920, 1080), particlesAt(c, 1.5, 1920, 1080)); assert.ok(particlesAt(c, 1.5, 1920, 1080).length > 3, k); }
});
test('音の伸び縮み: 長さは指定どおり、声の高さはそのまま、等速なら同じ音', () => {
  const R = 48000, x = new Float32Array(R * 4); for (let i = 0; i < R * 2; i++) x[i * 2] = x[i * 2 + 1] = Math.sin((2 * Math.PI * 440 * i) / R) * 0.5;
  const same = stretch(x, R, (i) => i); for (let i = 3000; i < R - 3000; i++) near(same[i * 2], x[i * 2], 1e-3);
  for (const k of [0.5, 1.7]) { const n = Math.floor((R * 1.9) / k), y = stretch(x, n, (i) => i * k); assert.equal(y.length, n * 2); let z = 0; for (let i = 5001; i < n - 5000; i++) if (y[i * 2 - 2] < 0 && y[i * 2] >= 0) z++; near((z * R) / (n - 10000), 440, 6); }
});
test('四隅の変形と立体の回転', () => {
  const q = [[-90, -60], [120, -50], [100, 70], [-110, 40]], m = toQuad(200, 100, q); [[-100, -50], [100, -50], [100, 50], [-100, 50]].forEach(([x, y], i) => { const r = apply(m, x, y); near(r[0], q[i][0]); near(r[1], q[i][1]); });
  const t = apply(turn(0, 60, 0), 100, 30); near(t[0], 50); near(t[1], 30); const i = apply(mul(turn(0, 0, 900), m), -100, -50); near(i[0], -90);
});
