// 線のぷるぷるの計算: コマ落とし・分割しても続き・はじめの間隔・フレームレートの変更・お気に入り・速い書き出し
import test from 'node:test';
import assert from 'node:assert/strict';
import { boilAt, poseAt, stepOf } from '../renderer/js/boil.js';
import { isPlain } from '../renderer/js/anim.js';
import { changeFps } from '../renderer/js/model.js';
import { takeLook, applyLook } from '../renderer/js/looks.js';

const make = (o = {}) => { const c = { id: 'a', mediaId: 'm', start: 0, dur: 120, layer: 0, in: 0, boil: true, ...o }; return [{ width: 1920, height: 1080, fps: 30, layers: 4, hidden: [], clips: [c], media: [{ id: 'm', kind: 'image', width: 1920, height: 1080 }] }, c]; };
test('決めたコマ数だけ同じ形が続き、3 つの形を順にくり返す', () => {
  const [p, c] = make({ blN: 4 }); assert.deepEqual(Array.from({ length: 14 }, (_, t) => poseAt(p, c, t)), [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 0, 0]);
  const d = { ...c, start: 6 }; assert.equal(poseAt(p, d, 3), poseAt(p, c, 9)); assert.equal(poseAt(p, c, 3.6), 1); assert.ok(poseAt(p, c, -1) >= 0); // 分割しても続き・半端な時刻・始まりより前
});
test('はじめは 1 秒に 8 回くらい。フレームレートを変えても速さは同じ', () => {
  assert.deepEqual([24, 30, 60, 5].map((fps) => stepOf({ fps })), [3, 4, 8, 1]); const [p, c] = make({ blN: 5 }); changeFps(p, 60); assert.equal(c.blN, 10); const [q, d] = make(); changeFps(q, 60); assert.equal(d.blN, undefined);
});
test('切・強さ 0 なら掛けない。細かいときは裏返らない大きさに抑える', () => {
  const [p, c] = make(); assert.ok(boilAt(p, c, 0).amp > 1); assert.equal(boilAt(p, { ...c, boil: false }, 0), null); assert.equal(boilAt(p, { ...c, blA: 0 }, 0), null);
  const o = boilAt(p, { ...c, blA: 100, blF: 100 }, 0); assert.ok(o.amp <= o.cell * 0.3);
});
test('速い書き出しに回さない。お気に入りに入る', () => {
  const [p, c] = make({ blN: 4, blA: 40 }); assert.equal(isPlain(c), false); assert.equal(isPlain({ ...c, boil: false }), true);
  const look = takeLook(p, c, ['motion']), [q, d] = make({ boil: false }); q.fps = 60; applyLook(q, d, look); assert.deepEqual([d.boil, d.blN, d.blA], [true, 8, 40]);
});
