// 文字PV・animation meme 用の計算（拍・飾り・絵の切り替え・コマ描き）
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as M from '../renderer/js/model.js';
import * as A from '../renderer/js/anim.js';
import { beatsIn, countAt, frameOf, nearBeat, cutAtBeats, detectBeat } from '../renderer/js/beat.js';
import { flipIndex } from '../renderer/js/flip.js';
import { celAt, drawFrames, packPoints, unpackPoints } from '../renderer/js/cels.js';
import { DECOS } from '../renderer/js/deco.js';
const proj = (o = {}) => ({ ...M.newProject(), width: 1280, height: 720, fps: 30, ...o });
const img = (id) => ({ id, kind: 'image', path: `${id}.png`, name: id, width: 100, height: 100 });

test('拍: 境目のコマは、どの数え方でも同じ', () => {
  for (const bpm of [128, 174.3, 90]) for (const fps of [24, 30, 60]) {
    const p = proj({ fps, beat: { bpm, at: 0.37, per: 4, show: true, snap: true } });
    for (const step of [0.25, 1, '1.0', 4]) for (const { f, n } of beatsIn(p, 0, 900, Number(step))) { const k = countAt(p, f, step); assert.equal(frameOf(p, k * step), f); assert.ok(countAt(p, f - 1, step) < k); assert.ok(k * step >= n); assert.equal(nearBeat(p, f, step), f); }
  }
});
test('拍で切る: 長さと素材の位置がつながる・グループの中身も切れる・カメラは切らない', () => {
  const p = proj({ beat: { bpm: 120, at: 0, per: 4 } }); p.media.push({ id: 'v', kind: 'video', hasAudio: true, duration: 20, width: 100, height: 100, path: 'v' });
  const a = M.addClip(p, p.media[0], 7, 0); a.dur = 100; const r = cutAtBeats(p, [a.id], 1), l = p.clips.filter((c) => r.ids.includes(c.id)).sort((x, y) => x.start - y.start);
  assert.equal(r.cuts, 7); assert.equal(l.length, 8); assert.deepEqual(l.map((c) => c.start), [7, 15, 30, 45, 60, 75, 90, 105]); assert.equal(M.endOf(l.at(-1)), 107);
  for (const c of l) assert.ok(Math.abs(A.srcTime(p, c, 0) - (c.start - 7) / 30) < 1e-6);
  const q = proj({ beat: { bpm: 120, at: 0, per: 4 } }), t = M.addText(q, 0, 0); t.dur = 60; const g = M.group(q, [t.id], { px: 0, py: 0, pw: 10, ph: 10 }), s = cutAtBeats(q, [g.id], 2);
  assert.equal(s.cuts, 1); assert.equal(s.ids.length, 2); assert.equal(q.clips.filter((c) => c.type === 'group').length, 2); const kids = q.clips.filter((c) => c.type === 'text'); assert.equal(kids.length, 2); assert.notEqual(kids[0].parent, kids[1].parent);
  const cam = M.addCamera(q, 0, 5); assert.equal(cutAtBeats(q, [cam.id], 1).cuts, 0);
});
test('BPM の検出: 太鼓の音から、BPM と拍の場所', () => {
  for (const [bpm, at] of [[128, 0.5], [150, 0.77], [172.5, 1.1]]) {
    const n = 60 * 40, d = new Uint8Array(n * 32); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) { const t = i / 60 - at, b = 60 / bpm; for (let k = 0; k < 32; k++) { let v = 12 * rnd(); if (t >= 0) { const x = t % b, y = (t + b) % (2 * b); if (k < 9) v += 190 * Math.exp(-9 * x); else if (k > 14) v += 120 * Math.exp(-14 * y); } d[i * 32 + k] = Math.min(255, v); } }
    const r = detectBeat(d), one = 60 / bpm, e = (((r.at - at) % one) + one * 1.5) % one - one / 2; assert.equal(r.bpm, bpm); assert.ok(Math.abs(e) < 0.02, `${e}`);
  }
  assert.equal(detectBeat(new Uint8Array(60 * 32 * 10)), null); assert.equal(detectBeat(new Uint8Array(32)), null);
});
test('絵の切り替え: 順番・行き来・1 回・ランダム・まばたき・左を切っても続きから', () => {
  const p = proj({ beat: { bpm: 120, at: 0, per: 4 } }); p.media.push(img('a'), img('b'), img('c')); const c = M.addFlip(p, ['a', 'b', 'c'], 0); c.dur = 300; c.flBy = 'frames'; c.flN = 5;
  const seq = (o, n = 12, every = 5) => Array.from({ length: n }, (_, i) => flipIndex(p, { ...c, ...o }, i * every, 3)).join('');
  assert.equal(seq({}), '012012012012'); assert.equal(seq({ flOrder: 'turn' }), '012101210121'); assert.equal(seq({ flOrder: 'once' }), '012222222222');
  const r = seq({ flOrder: 'random' }, 40); assert.ok(![...r].some((v, i) => v === r[i - 1])); assert.equal(new Set(r).size, 3);
  assert.equal(seq({ flBy: 'beat', flBeat: '1.0' }, 6, 15), '012012');
  const bl = Array.from({ length: 300 }, (_, i) => flipIndex(p, { ...c, flBy: 'blink', flSec: 3 }, i, 3)); assert.ok(bl.includes(2) && bl.filter((v) => !v).length > 270);
  const [right] = M.split(p, 47, [c.id]); for (let t = 0; t < 60; t++) assert.equal(flipIndex(p, right, t, 3), Math.floor((47 + t) / 5) % 3);
  const n = p.clips[0].flN; M.changeFps(p, 60); assert.equal(p.clips[0].flN, n * 2);
});
test('絵の切り替えに、並んだ画像をまとめる', () => {
  const p = proj(); p.media.push(img('a'), img('b')); const a = M.addClip(p, p.media[0], 10, 0), b = M.addClip(p, p.media[1], M.endOf(a), 0), end = M.endOf(b); a.x = 40; const f = M.toFlip(p, [a.id, b.id]);
  assert.deepEqual([f.pics, f.start, M.endOf(f), f.x, p.clips.length], [['a', 'b'], 10, end, 40, 1]); assert.equal(M.toFlip(p, [f.id]), null);
});
test('コマ描き: 見せるコマ・長さ・点の書き方', () => {
  const p = proj(), c = M.addDraw(p, 0); c.cels = [{ n: 1, s: [] }, { n: 2, s: [] }, { n: 1, s: [] }]; assert.equal(drawFrames(p, c), 10);
  const l = (o = {}, n = 20) => Array.from({ length: n }, (_, t) => celAt(p, { ...c, ...o }, t)).join(''); assert.equal(l(), '00011111220001111122'); assert.equal(l({ drOnce: true }), '00011111222222222222');
  const pts = [[10.4, 20.6, 100], [-5, 30, 40], [1900, 2, 100]]; assert.deepEqual(unpackPoints(packPoints(pts)), [[10, 21, 100], [-5, 30, 40], [1900, 2, 100]]);
});
test('背景は、いちばん奥（動画があればそのすぐ手前）に入り、レイヤーの指定もずれない', () => {
  const p = proj(); p.media.push({ id: 'v', kind: 'video', duration: 5, width: 100, height: 100, path: 'v' }); M.addClip(p, p.media[0], 0, 0); const t = M.addText(p, 0, 1); t.auLayer = 1; t.talk = 'layer:1'; p.hidden = [1];
  const d = M.addDeco(p, 'stripe', 0, 2); assert.deepEqual([d.layer, t.layer, t.auLayer, t.talk, p.hidden], [1, 2, 2, 'layer:2', [2]]);
  const q = proj(), s = M.addText(q, 0, 0); assert.equal(M.addDeco(q, 'dot', 0, 1).layer, 0); assert.equal(s.layer, 1); assert.equal(M.addDeco(q, 'focus', 0, 2).layer, 2);
  for (const [k, v] of Object.entries(DECOS)) assert.ok(v.name && v.use && v.draw, k);
});
