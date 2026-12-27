// 字幕の表の計算
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../renderer/js/model.js';
import { listOf, clock, parseClock, setTime, shiftAll, countHits, replaceIn, splitAt, joinNext } from '../renderer/js/subs.js';
const make = () => { const p = Object.assign(M.newProject(), { fps: 30 }), l = M.addCaptions(p, [{ start: 1, end: 3, text: 'あいうえ' }, { start: 3, end: 5, text: 'かきくけ' }, { start: 6, end: 8, text: 'hello' }], 0); return { p, l }; };
test('時刻の表示と読み取り', () => {
  assert.equal(clock(45, 30), '0:01.50'); assert.equal(clock(30 * 3725, 30), '1:02:05.00'); assert.equal(parseClock('1:02:05'), 3725); assert.equal(parseClock('１：２３．４５'), 83.45); assert.equal(parseClock(' .5'), 0.5); assert.equal(parseClock('83'), 83); for (const s of ['', 'a', '1:', '1:2:3:4', '-1']) assert.equal(parseClock(s), null, s);
  for (const fps of [24, 30, 60]) for (let f = 0; f < 500; f++) assert.equal(Math.round(parseClock(clock(f, fps)) * fps), f);
});
test('時刻を変える: となりで止まる、ひっくり返らない', () => {
  const { p, l: [a, b] } = make(); assert.ok(setTime(p, a, 'r', 60)); assert.equal(M.endOf(a), 60); setTime(p, a, 'r', 200); assert.equal(M.endOf(a), 90); setTime(p, b, 'l', 10); assert.equal(b.start, 90); setTime(p, b, 'l', 900); assert.equal(b.dur, 1); setTime(p, a, 'r', 0); assert.equal(a.dur, 1);
});
test('ずらす・置き換える・分ける・つなぐ', () => {
  const { p, l } = make(); assert.equal(shiftAll(p, l, -31), false); assert.equal(l[0].start, 30); assert.ok(shiftAll(p, l, 15)); assert.deepEqual(l.map((c) => c.start), [45, 105, 195]); assert.equal(shiftAll(p, [l[0]], 10), false);
  assert.equal(countHits(l, 'l'), 2); assert.equal(replaceIn(l, 'l', 'L$&').length, 1); assert.equal(l[2].text, 'heL$&L$&o'); assert.equal(replaceIn(l, '', 'x').length, 0);
  assert.equal(splitAt(p, l[0], 0), null); const r = splitAt(p, l[0], 1); assert.equal(l[0].text, 'あ'); assert.equal(r.text, 'いうえ'); assert.equal(l[0].dur, 15); assert.equal(r.dur, 45); assert.equal(listOf(p).length, 4);
  assert.ok(joinNext(p, l[0], r)); assert.equal(l[0].text, 'あいうえ'); assert.equal(l[0].dur, 60); assert.equal(listOf(p).length, 3); assert.equal(joinNext(p, l[2], undefined), false);
  M.addText(p, 0, 3); assert.equal(listOf(p).length, 3); assert.equal(listOf(p, true).length, 4);
});
