// ふりがなの書き方と置き方
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRuby, plainOf, readOf, putRuby, layRuby, hasRuby } from '../renderer/js/ruby.js';
import * as M from '../renderer/js/model.js';
import { toSrt } from '../renderer/js/srt.js';
import { toAviutl } from '../renderer/js/aviutl.js';
import { toFcpxml } from '../renderer/js/fcpxml.js';

test('読み取り: 文字と印に分ける。似ているだけの文字はそのまま', () => {
  assert.deepEqual(parseRuby('今日は{晴天|せいてん}だ'), { s: '今日は晴天だ', marks: [{ at: 3, len: 2, yomi: 'せいてん' }] }); assert.equal(plainOf('｛空｜そら｝{a|b'), '空{a|b'); assert.equal(readOf('{昨日|き のう}の{空|}'), 'きのうの空'); for (const s of ['{a}', 'a|b', '{a\n|b}', '']) { assert.equal(plainOf(s), s); assert.equal(hasRuby(s), false); } assert.equal(plainOf(undefined), '');
});
test('付ける・付け直す・外す', () => {
  const r = putRuby('夜空を見た', 0, 2, ' よぞら '); assert.equal(r.text, '{夜空|よぞら}を見た'); const q = putRuby(r.text, 1, 3, 'よる ぞら'); assert.equal(q.text, '{夜空|よる ぞら}を見た'); assert.equal(putRuby(q.text, 2, 3, '').text, '夜空を見た'); assert.equal(putRuby(r.text, 1, 9, 'x').text, '{夜空を|x}見た'); assert.equal(putRuby('a\nb', 0, 3, 'x'), null); assert.equal(putRuby('ab', 0, 1, '{|}').text, 'ab');
});
test('置き場所: 真ん中にそろう・長すぎると縮む・1 文字ずつ', () => {
  const ch = [{ at: 0, x: 0, w: 100 }, { at: 1, x: 100, w: 100 }], a = layRuby(ch, 'そら', () => 45, 45); assert.ok(Math.abs((a[0].x + a[1].x) / 2 - 100) < 1e-6); assert.deepEqual(a.map((q) => q.at), [0, 1]);
  const l = layRuby(ch, 'あいうえおかきく', () => 45, 45), w = l.at(-1).x + l.at(-1).w / 2 - (l[0].x - l[0].w / 2); assert.ok(Math.abs(w - 236) < 1e-6); assert.equal(l.filter((q) => q.at === 0).length, 4); const e = layRuby(ch, 'き のう', () => 45, 45); assert.equal(e[0].x, 50); assert.deepEqual(e.map((q) => q.at), [0, 1, 1]);
});
test('外へ出すときは、ふりがなの印を残さない', () => {
  const p = M.newProject(), c = Object.assign(M.addText(p, 0, 0), { text: '{夜空|よぞら}' }); assert.equal(M.nameOf(p, c), '夜空'); assert.match(toSrt(p), /\r\n夜空\r\n/); const a = toAviutl(p, { sizeOf: () => ({ w: 1, h: 1 }) }); assert.ok(!a.text.includes('よぞら') && a.lost.join().includes('ふりがな')); assert.ok(!toFcpxml(p, 'x', () => ({ w: 1, h: 1 })).text.includes('よぞら'));
});
