// 字幕の翻訳をタイムラインに入れる計算
import test from 'node:test'; import assert from 'node:assert/strict';
import * as M from '../renderer/js/model.js'; import * as T from '../renderer/js/trans.js'; import { toSrt, langsOf } from '../renderer/js/srt.js';
const high = (c) => c.size * 1.3, base = () => { const p = M.newProject(); M.addCaptions(p, [{ start: 0, end: 1, text: '{漢字|かんじ}です' }, { start: 2, end: 3, text: 'ふたつめ' }], 1); return p; };
test('両方出す', () => {
  const p = base(), l = T.targets(p); assert.deepEqual(l.map(T.wordsOf), ['漢字です', 'ふたつめ']);
  const a = T.put(p, l, ['Kanji.', 'Second.'], 'en', true, high); assert.equal(p.clips.length, 4); assert.deepEqual(a.map((c) => [c.text, c.start, c.dur, c.tr]), l.map((c, i) => [['Kanji.', 'Second.'][i], c.start, c.dur, 'en']));
  assert.ok(a.every((c, i) => c.layer > l[i].layer && c.size < l[i].size && Math.abs(c.y - l[i].y) >= (high(c) + high(l[i])) / 2)); assert.equal(a[0].layer, a[1].layer);
  for (const c of a) assert.ok(p.height / 2 + Math.abs(c.y) + high(c) / 2 <= p.height);
  // 見た目を直してから別の言葉にすると、入れ替わって見た目は残る
  for (const c of a) { c.color = '#ff0000'; c.y = 100; } const b = T.put(p, T.targets(p), ['하나', '둘'], 'ko', true, high); assert.equal(p.clips.length, 4); assert.deepEqual(b.map((c) => [c.color, c.y, c.tr]), [['#ff0000', 100, 'ko'], ['#ff0000', 100, 'ko']]);
  assert.deepEqual(langsOf(p), ['ko']); assert.match(toSrt(p), /漢字です/); assert.doesNotMatch(toSrt(p), /하나/); assert.match(toSrt(p, 'ko'), /하나[\s\S]*둘/); assert.doesNotMatch(toSrt(p, 'ko'), /漢字/);
});
test('下に入らないときは、全部を上に置く', () => { const p = base(), l = T.targets(p); l[1].y = p.height * 0.47; const a = T.put(p, l, ['a', 'b'], 'en', true, high); assert.ok(a.every((c, i) => c.y < l[i].y)); });
test('訳だけ出す・元に戻す', () => {
  const p = base(), l = T.targets(p); T.put(p, l, ['a', 'b'], 'en', false, high); assert.equal(p.clips.length, 2); assert.deepEqual(l.map((c) => c.text), ['a', 'b']); assert.deepEqual(T.targets(p).map(T.wordsOf), ['漢字です', 'ふたつめ']);
  T.put(p, T.targets(p), ['x', 'y'], 'fr', true, high); assert.equal(p.clips.length, 4); assert.equal(l[0].text, '{漢字|かんじ}です'); T.restore(p, T.targets(p)); assert.equal(p.clips.length, 2); assert.ok(l.every((c) => c.src === undefined));
});
test('セリフは声と文字を残して、字幕だけ訳にする', () => {
  const p = M.newProject(), c = M.addVoice(p, { id: 'm', duration: 2 }, { who: 'A', text: 'やあ', voice: {} }, 0); const [t] = T.put(p, T.targets(p), ['Hi'], 'en', false, high);
  assert.deepEqual([c.text, c.sub, t.text, t.y, t.size], ['やあ', false, 'Hi', c.y, c.size]); assert.equal(T.targets(p).length, 1); T.restore(p, [c]); assert.equal(c.sub, true); assert.equal(p.clips.length, 1); c.sub = false; assert.equal(T.targets(p).length, 0);
});
test('選んだものだけ', () => { const p = base(), [a, b] = T.targets(p); assert.deepEqual(T.targets(p, [b.id]), [b]); T.put(p, [b], ['b'], 'en', true, high); assert.deepEqual(T.targets(p, []).map((c) => c.id), [a.id, b.id]); });
