// ほかのソフトとの受け渡しの計算
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../renderer/js/model.js';
import * as A from '../renderer/js/anim.js';
import { toSrt, fromSrt } from '../renderer/js/srt.js';
import { toAviutl, fromAviutl } from '../renderer/js/aviutl.js';
import { toFcpxml, fromFcpxml, parseXml } from '../renderer/js/fcpxml.js';
import { placeItems, fitFps } from '../renderer/js/items.js';

const V = { id: 'v1', path: 'C:\\素材 A&B\\動画 1.mp4', name: '動画 1.mp4', kind: 'video', width: 1280, height: 720, fps: 30, duration: 20, hasAudio: true }, I = { id: 'i1', path: 'C:\\素材 A&B\\絵#1.png', name: '絵#1.png', kind: 'image', width: 400, height: 800 }, S = { id: 's1', path: 'C:\\素材 A&B\\曲.mp3', name: '曲.mp3', kind: 'audio', duration: 30, hasAudio: true };
function sample() {
  const p = { ...M.newProject(), fps: 30 }; p.media.push(V, I, S);
  const v = M.addClip(p, V, 0, 0); v.dur = 150; v.in = 2; v.volume = 50;
  const w = M.addClip(p, V, 200, 0); w.speed = 2; w.in = 4; w.dur = 60;
  const i = M.addClip(p, I, 30, 1); i.dur = 90; i.scale = 50; i.opacity = 80; A.setKey(i, 'x', 0, -300); A.setKey(i, 'x', 60, 300); i.y = 40; i.rotation = 15;
  const t = M.addText(p, 40, 2); t.text = '一行目\n<二> & "行"'; t.dur = 50; t.color = '#ffcc00';
  const s = M.addClip(p, S, 0, 3); s.dur = 260;
  return p;
}
const back = (r, media = [V, I, S]) => { const p = { ...M.newProject(), width: r.size.width, height: r.size.height }; p.fps = fitFps(r.size.fps, r.items); placeItems(p, r.items, new Map(media.map((m) => [m.path.toLowerCase(), structuredClone(m)]))); return p; };
const near = (a, b, d = 0.02, m = '') => assert.ok(Math.abs(a - b) <= d, `${m} ${a} と ${b}`);
function same(p, q) {
  const f = (k) => k.clips.map((c) => ({ kind: M.kindOf(k, c), start: c.start, dur: c.dur, c })).sort((a, b) => a.kind.localeCompare(b.kind) || a.start - b.start), a = f(p), b = f(q);
  assert.equal(a.length, b.length);
  a.forEach((x, n) => {
    const y = b[n]; assert.deepEqual([x.kind, x.start, x.dur], [y.kind, y.start, y.dur]); near(x.c.in, y.c.in, 0.02, 'in'); near(x.c.speed || 1, y.c.speed || 1, 1e-3, 'speed');
    if (x.kind !== 'audio') for (const t of [0, 20, 45]) for (const id of ['x', 'y', 'scale', 'rotation', 'opacity']) near(A.valueAt(x.c, id, t), A.valueAt(y.c, id, t), 0.1, `${x.kind} ${id} ${t}`);
    if (M.mediaOf(p, x.c)?.hasAudio) near(x.c.volume, y.c.volume, 0.2, '音量');
    if (x.kind === 'text') { assert.equal(x.c.text, y.c.text); assert.equal(x.c.color, y.c.color); near(x.c.size, y.c.size, 0.1); }
  });
  const order = (k) => k.clips.filter((c) => M.kindOf(k, c) !== 'audio' && c.start < 60 && M.endOf(c) > 60).sort((m, n) => m.layer - n.layer).map((c) => M.kindOf(k, c)); assert.deepEqual(order(p), order(q));
}
test('SRT: 書いて読むと同じ', () => {
  const p = { ...M.newProject(), fps: 30 }; M.addCaptions(p, [{ start: 1, end: 2.5, text: 'こんにちは\n\n二行目' }, { start: 3661.5, end: 3663, text: '終わり' }]); const s = toSrt(p);
  assert.match(s, /^1\r\n00:00:01,000 --> 00:00:02,500\r\nこんにちは\r\n二行目\r\n\r\n2\r\n01:01:01,500 --> 01:01:03,000\r\n/);
  assert.deepEqual(fromSrt(s), [{ start: 1, end: 2.5, text: 'こんにちは\n二行目' }, { start: 3661.5, end: 3663, text: '終わり' }]);
});
test('SRT: 隠したレイヤーは出さない・字幕があれば題名は混ぜない', () => {
  const p = { ...M.newProject(), fps: 30 }; M.addText(p, 0, 0).text = '題名'; assert.match(toSrt(p), /題名/); M.addCaptions(p, [{ start: 0, end: 1, text: '字幕' }], 1); assert.doesNotMatch(toSrt(p), /題名/); p.hidden = [1]; assert.doesNotMatch(toSrt(p), /字幕/);
});
test('SRT: いろいろな書き方', () => {
  assert.deepEqual(fromSrt('\ufeffWEBVTT\n\nNOTE x\n\n00:01.5 --> 00:03.000 align:start\n<b>太字</b> &amp; <c.a>色</c>\n\n1\n0:0:4,0 --> 0:0:5,0\n{\\an8}上\n2\n0:0:6,0 --> 0:0:7,0\n次'), [{ start: 1.5, end: 3, text: '太字 & 色' }, { start: 4, end: 5, text: '上' }, { start: 6, end: 7, text: '次' }]);
  assert.deepEqual(fromSrt('ただの文章'), []);
});
test('AviUtl2: 書いて読むと同じ', () => { const p = sample(), r = toAviutl(p); assert.deepEqual(r.lost, []); const q = fromAviutl(r.text); assert.deepEqual(q.lost, []); assert.deepEqual(q.size, { width: 1920, height: 1080, fps: 30 }); same(p, back(q)); });
test('AviUtl2: 移せないものを伝える・緩急は点を細かく打つ', () => {
  const p = sample(); M.addCamera(p, 0, 5); p.clips[0].fxGl = 50; const i = p.clips[2]; A.setKey(i, 'x', 0, -300, A.EASES.smooth[1]); const r = toAviutl(p, { project: false }); assert.deepEqual(r.lost.sort(), ['カメラ（1 個）', '動く効果（1 個）'].sort()); assert.ok(!r.text.includes('[project]'));
  const o = fromAviutl(r.text).items.find((k) => k.kind === 'image'), c = { keys: o.keys }; for (let t = 0; t <= 60; t += 5) near(A.valueAt(i, 'x', t), A.valueAt(c, 'x', t), 8, `${t}`);
});
test('AviUtl2: 本物のファイルの形・知らないものは名前を返す', () => {
  const r = fromAviutl(['[project]', 'version=2004700', 'display.scene=0', '[scene.0]', 'scene=0', 'video.width=1280', 'video.height=720', 'video.rate=30000', 'video.scale=1001', '[0]', 'layer=1', 'focus=1', 'frame=0,49,99', '[0.0]', 'effect.name=画像ファイル', 'ファイル=C:\\a.png', '表示番号=0,0,再生範囲,0', '[0.1]', 'effect.name=標準描画', 'X=0.00,100.00,50.00,直線移動,0', 'Y=0.00', '拡大率=30.000', '透明度=0.00', '合成モード=通常', '[0.2]', 'effect.name=知らない効果', '[1]', 'layer=2', 'frame=0,9', '[1.0]', 'effect.name=グループ制御'].join('\r\n'));
  near(r.size.fps, 29.97, 0.001); assert.equal(fitFps(r.size.fps, r.items), 30); assert.equal(r.items.length, 1); assert.deepEqual(r.items[0].keys.x.map((k) => [k.t, k.v]), [[0, 0], [49, 100], [99, 50]]); assert.equal(r.items[0].dur, 100); assert.deepEqual(r.lost, ['知らない効果（1 個）', 'グループ制御（1 個）']);
  assert.throws(() => fromAviutl('なにか'), /AviUtl2/);
});
test('AviUtl2: 震える・時間制御のカーブ・音だけに使う動画', () => {
  const r = fromAviutl(['[project]', 'display.scene=0', '[scene.0]', 'scene=0', 'video.width=1280', 'video.height=720', 'video.rate=120', 'video.scale=1', '[0]', 'layer=1', 'frame=0,99', '[0.0]', 'effect.name=テキスト', 'テキスト=あ', '[0.1]', 'effect.name=標準描画', 'X=0.00,50.00,100.00,直線移動(時間制御),0|0,1,0,0', '透明度=0.00,100.00,直線移動(時間制御),0|0.25,1,0.4,0', '[0.2]', 'effect.name=震える', '振幅=1.0,2.0,直線移動,0', '角度=0.0', '間隔=6.0', '[1]', 'layer=0', 'frame=0,99', '[1.0]', 'effect.name=音声ファイル', `ファイル=${V.path}`, '再生位置=1.000,2.000,再生範囲,0', '[1.1]', 'effect.name=音声再生', '音量=100.00', '[2]', 'layer=3', 'frame=0,99', '[2.0]', 'effect.name=動画ファイル', `ファイル=${V.path}`, '[2.1]', 'effect.name=映像再生'].join('\r\n'));
  assert.deepEqual(r.lost, []); const o = r.items[0], e = A.EASES.smooth[1];
  assert.deepEqual(o.keys.wx.map((k) => [k.t, k.v]), [[0, 1], [99, 2]]); assert.deepEqual(o.keys.wy, o.keys.wx); assert.equal(o.set.wr, 0); assert.equal(o.set.whz, 10);
  assert.deepEqual(o.keys.opacity[0].e, [0.25, 1, 0.6, 1]); assert.deepEqual(o.keys.x[0].e, e); // 中間点があるときは、なめらかな緩急
  const c = back(r).clips, at = (l) => c.find((k) => k.layer === l); assert.equal(at(0).opacity, 0); assert.equal(at(0).volume, 100); assert.equal(at(3).opacity, 100);
});
test('FCPXML: 書いて読むと同じ', () => { const p = sample(), r = toFcpxml(p, '作品 <1>'); parseXml(r.text); const q = fromFcpxml(r.text); assert.deepEqual(q.lost, []); assert.ok(q.items.some((o) => o.file === V.path) && q.items.some((o) => o.file === I.path)); same(p, back(q)); });
test('FCPXML: 本線が速さを変えていても、つないだものの時刻がずれない・本線の始まりの空きと終わり', () => {
  const p = { ...M.newProject(), fps: 30 }; p.media.push(V, I); const w = M.addClip(p, V, 60, 0); w.speed = 0.5; w.in = 3; w.dur = 120; const i = M.addClip(p, I, 100, 1); i.dur = 30; const j = M.addClip(p, I, 10, 1); j.dur = 20; const k = M.addClip(p, I, 400, 2); k.dur = 10; same(p, back(fromFcpxml(toFcpxml(p).text)));
});
test('FCPXML: Resolve の書き方（clip の中の video・素材の時刻が 0 でない・サブの本線）', () => {
  const r = fromFcpxml(`<?xml version="1.0"?><!DOCTYPE fcpxml><fcpxml version="1.10"><resources><format id="r0" frameDuration="1001/30000s" width="1920" height="1080"/><asset id="r1" start="3600s" duration="20s" hasVideo="1" hasAudio="1"><media-rep kind="original-media" src="file://localhost/C:/%E5%8B%95%E7%94%BB.mp4"/></asset></resources><library><event><project><sequence format="r0" tcStart="3600s"><spine><gap offset="0s" duration="2s" start="0s"><spine lane="2" offset="1s"><clip offset="0s" start="3605s" duration="1s"><video offset="3600s" start="3600s" ref="r1" duration="20s"/></clip></spine></gap><asset-clip ref="r1" offset="2s" start="3601s" duration="3s" enabled="1"><adjust-volume amount="-6dB"/></asset-clip><transition offset="4s" duration="1s"/></spine></sequence></project></event></library></fcpxml>`);
  assert.equal(r.items.length, 2); const [a, b] = r.items; assert.equal(a.file, 'C:\\動画.mp4'); near(a.in, 5); assert.equal(a.start, 30); assert.equal(a.layer, 1); near(b.in, 1); assert.equal(b.start, 60); assert.equal(b.layer, 0); near(b.set.volume, 50.1, 0.1); assert.deepEqual(r.lost, ['切り替え（1 個）']);
  assert.throws(() => fromFcpxml('<a><b></a>'), /壊れ/); assert.throws(() => fromFcpxml('<a/>'), /見つかりません/);
});

test('縦横で違う大きさも、書いて読むと同じ', () => {
  for (const [rsX, rsY] of [[150, 100], [100, 250], [60, 90]]) {
    const p = { ...M.newProject(), fps: 30 }; p.media.push(I); const c = M.addClip(p, I, 0, 0); Object.assign(c, { dur: 60, scale: 80, rsX, rsY }); A.setKey(c, 'x', 0, 0); A.setKey(c, 'x', 59, 100);
    for (const r of [fromAviutl(toAviutl(p).text), fromFcpxml(toFcpxml(p).text)]) {
      const q = back(r).clips[0]; assert.deepEqual(r.lost, []);
      for (const t of [0, 30, 59]) for (const id of ['rsX', 'rsY']) near((A.valueAt(q, 'scale', t) * A.valueAt(q, id, t)) / 100, (80 * c[id]) / 100, 0.1, `${id} ${t}`);
    }
  }
});
