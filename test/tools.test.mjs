// 無音カット・お気に入り・自動字幕の計算
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as M from '../renderer/js/model.js';
import * as A from '../renderer/js/anim.js';
import { soundTargets, findSilence, cutTime } from '../renderer/js/silence.js';
import { takeLook, applyLook } from '../renderer/js/looks.js';
const caption = createRequire(import.meta.url)('../src/caption.js');

// 10 秒の素材。0〜2 秒と 5〜6 秒と 8〜10 秒に音がある
const setup = () => {
  const p = M.newProject();
  p.media.push({ id: 'm', kind: 'video', duration: 10, hasAudio: true }, { id: 'b', kind: 'audio', duration: 10, hasAudio: true });
  const c = M.addClip(p, p.media[0], 0), pk = new Uint8Array(500);
  for (const [a, b] of [[0, 2], [5, 6], [8, 10]]) pk.fill(200, a * 50, b * 50);
  return { p, c, pk, o: { db: -35, min: 0.4, pad: 0 } };
};
test('無音の範囲: 長さ・残す間・速さ・全部無音', () => {
  const { p, c, pk, o } = setup();
  assert.deepEqual(findSilence(p, [c], () => pk, o).ranges, [[120, 300], [360, 480]]);
  assert.deepEqual(findSilence(p, [c], () => pk, { ...o, pad: 0.1 }).ranges, [[126, 294], [366, 474]]);
  assert.deepEqual(findSilence(p, [c], () => pk, { ...o, min: 2.5 }).ranges, [[120, 300]]);
  assert.deepEqual(findSilence(p, [c], () => new Uint8Array(500), o).sound, false);
  assert.deepEqual(findSilence(p, [c], () => pk, { ...o, keep: [{ start: 130, dur: 20 }] }).ranges, [[150, 300], [360, 480]]); // 10 コマの無音は短いので残る
  M.setSpeed(p, c, 2); assert.deepEqual(findSilence(p, [c], () => pk, o).ranges, [[60, 150], [180, 240]]);
});
test('2 つの声が重なるときは、両方が黙っているところだけ', () => {
  const { p, c, pk, o } = setup(), d = M.addClip(p, p.media[1], 0, 1), q = new Uint8Array(500).fill(200, 150, 200);
  assert.deepEqual(findSilence(p, [c, d], (k) => (k === c ? pk : q), o).ranges, [[120, 180], [240, 300], [360, 480]]);
});
test('切って詰める: 素材の位置・切り替え・ほかのレイヤー', () => {
  const { p, c } = setup();
  c.tin = { type: 'fade', dur: 10 }; c.tout = { type: 'fade', dur: 10 }; A.setKey(c, 'x', 0, 0); A.setKey(c, 'x', 400, 100);
  const text = M.addText(p, 330, 3), gone = M.addText(p, 150, 4), bgm = M.addClip(p, p.media[1], 0, 6), id = c.id; gone.dur = 60; text.dur = 200;
  const map = cutTime(p, [c.id], [[120, 300], [360, 480]], true), l = p.clips.filter((k) => k.layer === 0).sort((a, b) => a.start - b.start);
  assert.deepEqual(l.map((k) => [k.start, k.dur, k.in]), [[0, 120, 0], [120, 60, 5], [180, 120, 8]]); assert.equal(l[0].id, id); assert.equal(new Set(l.map((k) => k.id)).size, 3);
  assert.deepEqual(l.map((k) => [!!k.tin, !!k.tout]), [[true, false], [false, false], [false, true]]);
  assert.ok(Math.abs(A.valueAt(l[1], 'x', 0) - 75) < 1e-6 || l[1].keys.x[0].t === -300); // 動きは切る前と同じ
  assert.deepEqual([text.start, text.dur], [150, 80]); assert.ok(!p.clips.includes(gone)); assert.deepEqual([bgm.start, bgm.dur, bgm.in], [0, 300, 0]);
  assert.equal(map(330), 150); assert.equal(map(200), 120);
});
test('切って詰める: 選んだレイヤーだけ', () => {
  const { p, c } = setup(), t = M.addText(p, 400, 3);
  cutTime(p, [c.id], [[120, 300]], false); assert.equal(t.start, 400); assert.equal(M.totalFrames(p), 580);
});
test('切る対象の選び方', () => {
  const { p, c } = setup(); assert.deepEqual(soundTargets(p, []), [c]);
  const d = M.addClip(p, p.media[1], 0, 1); assert.deepEqual(soundTargets(p, []), []); assert.deepEqual(soundTargets(p, [d.id]), [d]);
});
test('お気に入り: 見た目だけ・大きさの違う画面・種類の違うもの', () => {
  const p = M.newProject(), a = M.addText(p, 0), b = M.addText(p, 0, 1), s = M.addShape(p, 'rect', 0, 2), v = M.addCamera(p, 0, 5);
  Object.assign(a, { text: 'もと', color: '#ff0000', size: 100, x: 50, glow: 30 }); b.blur = 9;
  const k = takeLook(p, a, ['look']);
  assert.ok(applyLook(p, b, k)); assert.deepEqual([b.text, b.color, b.size, b.x, b.glow, b.blur], ['テキスト', '#ff0000', 100, 0, 30, undefined]);
  const w = s.w; assert.ok(applyLook(p, s, k)); assert.equal(s.w, w); assert.equal(s.fill, '#d68534'); assert.equal(s.font, undefined); assert.equal(s.glow, 30);
  assert.equal(applyLook(p, v, k), false);
  const q = { ...M.newProject(), width: 1280, height: 720 }, c = M.addText(q, 0); applyLook(q, c, k); assert.ok(Math.abs(c.size - 200 / 3) < 1e-6);
});
test('お気に入り: 動きは始まりと終わりに合わせ、いまの場所を中心に動かす', () => {
  const p = M.newProject(), a = M.addText(p, 0), b = M.addText(p, 0, 1), c = M.addText(p, 0, 2);
  a.dur = 180; for (const [t, v] of [[0, 0], [30, 100], [150, 100], [179, 0]]) A.setKey(a, 'opacity', t, v);
  A.setKey(a, 'x', 0, 100); A.setKey(a, 'x', 30, 500); a.tin = { type: 'fade', dur: 20 };
  const k = takeLook(p, a, ['motion']);
  b.dur = 600; b.x = 10; applyLook(p, b, k); assert.deepEqual(b.keys.opacity.map((q) => q.t), [0, 30, 570, 599]); assert.deepEqual(b.keys.x.map((q) => q.v), [-390, 10]); assert.equal(b.tin.dur, 20);
  c.dur = 40; applyLook(p, c, k); const ts = c.keys.opacity.map((q) => q.t); assert.deepEqual(ts, [...ts].sort((x, y) => x - y)); assert.ok(ts.at(-1) <= 40);
});
test('自動字幕: 1 つのレイヤーに並べる・前の見た目を使う', () => {
  const { p } = setup(), l = M.addCaptions(p, [{ start: 0, end: 1, text: 'あ' }, { start: 0.9, end: 2, text: 'い' }, { start: 2, end: 2, text: '空' }], 1);
  assert.deepEqual(l.map((c) => [c.start, c.dur, c.layer]), [[0, 60, 1], [60, 60, 1]]); l[0].color = '#ffff00';
  assert.equal(M.addCaptions(p, [{ start: 0, end: 1, text: 'う' }], 1)[0].color, '#ffff00');
});
test('自動字幕: 結果の読み取りと長い文の分け方', () => {
  // 声が 2〜4 秒と 20〜21 秒、そのあと 40 秒鳴り続ける
  const pcm = new Int16Array(16000 * 70); for (const [x, y] of [[2, 4], [20, 21], [25, 65]]) pcm.fill(9000, x * 16000, y * 16000);
  const w = caption.plan(pcm); assert.ok(w.wins.length >= 2 && w.wins.every((k) => k.len <= 1500), JSON.stringify(w.wins));
  const at = w.wins[0].parts[1].at * 20;
  const l = caption.parse(`{"start":0,"end":${at - 100},"text":" こんにちは"}\n{"start":${at},"end":${at + 1100},"text":"さようなら"}\n{"start":${at},"end":${at + 100},"text":"♪"}\n{"start":29500,"end":29990,"text":"ご視聴ありがとうございました"}\nこわれた行\n`, w);
  assert.deepEqual(l.map((k) => k.text), ['こんにちは', 'さようなら']);  // 時刻が 0.5 秒遅れても、声の出だしにそろう
  assert.ok(Math.abs(caption.parse('{"start":700,"end":2000,"text":"あ"}', w)[0].start - 2) < 0.1);
  assert.ok(Math.abs(l[0].start - 2) < 0.15 && Math.abs(l[0].end - 4) < 0.15, JSON.stringify(l)); assert.ok(Math.abs(l[1].start - 20) < 0.15 && Math.abs(l[1].end - 21) < 0.15);
  // 次の文の始まりが早すぎて、前の文にかかっていても直る
  const m = caption.parse(`{"start":0,"end":${at - 500},"text":"こんにちは"}\n{"start":${at - 500},"end":${at + 1100},"text":"さようなら"}`, w);
  assert.ok(Math.abs(m[1].start - 20) < 0.15 && Math.abs(m[0].end - 4) < 0.25, JSON.stringify(m));
  // 2 つの文が 1 つにまとめられていても、間で分ける
  const u = caption.parse(`{"start":0,"end":${at + 1100},"text":"きょうはいい天気ですね。そうですね。"}`, w);
  assert.deepEqual(u.map((k) => k.text), ['きょうはいい天気ですね。', 'そうですね。']); assert.ok(Math.abs(u[1].start - 20) < 0.15 && Math.abs(u[0].end - 4) < 0.15, JSON.stringify(u));
  const s = caption.splitLong({ start: 0, end: 10, text: `${'あ'.repeat(25)}、${'い'.repeat(25)}。` }); assert.equal(s.length, 2); assert.equal(s[0].end, s[1].start); assert.ok(Math.abs(s[1].end - 10) < 1e-6);
});
