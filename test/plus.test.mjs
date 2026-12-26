// v0.13.0 の計算: ロック・目印・クリップの止め方・作り直し・追いかけ
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../renderer/js/model.js';
import { srcTime } from '../renderer/js/anim.js';
import { Tracker, smooth, thin } from '../renderer/js/track.js';

const media = (id, duration = 10) => ({ id, name: id, path: `C:/${id}.mp4`, kind: 'video', duration, fps: 30, width: 640, height: 360, hasAudio: true });
const make = () => { const p = M.newProject(); p.media.push(media('a'), media('b', 4)); return p; };

test('止めると、前・止まった絵・続きに分かれ、続きは同じ時刻から始まる', () => {
  const p = make(), c = M.addClip(p, p.media[0], 0, 0); c.in = 2; c.dur = 90;
  M.freeze(p, 30, [c.id], 1); const [a, f, b] = p.clips.toSorted((x, y) => x.start - y.start);
  assert.deepEqual([a.dur, f.dur, b.start], [30, p.fps, 30 + p.fps]); assert.ok(f.frz);
  assert.equal(srcTime(p, f, 0), srcTime(p, f, 20)); assert.ok(Math.abs(srcTime(p, b, 0) - 2 - 30 / p.fps) < 1e-9);
});
test('逆再生は、使っていた範囲だけを裏返し、戻すと同じところに戻る', () => {
  const p = make(), c = M.addClip(p, p.media[0], 0, 0); c.in = 3; c.dur = 60; const [a, b] = M.usedRange(p, c), r = media('r', b - a); p.media.push(r);
  M.remade(p, c, { nr: 0, rev: { a, b } }, r); assert.deepEqual([c.mediaId, c.org, c.in, c.dur], ['r', 'a', 0, 60]);
  M.split(p, 20, [c.id]); const l = p.clips.toSorted((x, y) => x.start - y.start); for (const k of l) M.remade(p, k, { nr: 0, rev: null }, p.media[0]);
  assert.ok(Math.abs(l[0].in - (b - 20 / p.fps)) < 1e-9 && Math.abs(l[1].in - 3) < 1e-9, `${l.map((k) => k.in)}`); assert.equal(l[0].org, undefined); // 前半は、元の素材の後ろのほう
});
test('ロックしたレイヤーは避けて置く。fps を変えると、目印と範囲も合わせて動く', () => {
  const p = make(); p.locked = [0]; const c = M.addClip(p, p.media[0], 0, 0); assert.notEqual(c.layer, 0);
  p.fps = 30; p.marks = [{ f: 30, name: 'x', color: '#fff' }]; p.range = [30, 90]; M.changeFps(p, 60); assert.equal(p.marks[0].f, 60); assert.deepEqual(p.range, [60, 180]);
});
test('追いかけ: 動く模様に、1 px 以内で付いていく', () => {
  const W = 200, H = 120, im = (cx, cy) => { const d = new Float32Array(W * H).fill(90); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x - cx, v = y - cy; if (Math.abs(u) < 14 && Math.abs(v) < 14) d[y * W + x] = 128 + 90 * Math.sin(u * 0.5) * Math.cos(v * 0.35); } return { w: W, h: H, d }; };
  const at = (i) => [50 + i * 3, 60 + 20 * Math.sin(i / 6)], t = new Tracker(im(...at(0)), ...at(0), 32, 32); let far = 0;
  for (let i = 1; i < 30; i++) { assert.ok(t.next(im(...at(i)))); far = Math.max(far, Math.hypot(t.x - at(i)[0], t.y - at(i)[1])); } assert.ok(far < 1, `${far}`);
  assert.ok(new Tracker({ w: 50, h: 50, d: new Float32Array(2500).fill(80) }, 25, 25, 20, 20).plain);
  const line = Array.from({ length: 50 }, (_, i) => [i, i * 2 + (i % 2) * 0.4]); assert.deepEqual(thin(smooth(line), [0.6]).map((r) => r[0]), [0, 49]);
});
