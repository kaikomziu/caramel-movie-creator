// どこまでも続く背景: カメラを動かしても引いても端が出ないか、もようの位置が変わらないか、切り替え・書き出し
// 引数: calc（1 コマずつの計算） / ui（画面からの操作と書き出し）
import { lab } from './lab.mjs';
const only = process.argv[2] || 'calc';
await lab(`endless-${only}`, async (t) => {
  const { w, ev, ok, assert } = t;
  await t.edit((p) => { Object.assign(p, { width: 1280, height: 720, fps: 30 }); });
  if (only === 'calc') {
  // 小さな canvas に 1 コマ描いて、黒い（描かれていない）点の数と画素を返す
  await ev(async () => {
    const C = await import('./js/compositor.js'), { DECOS } = await import('./js/deco.js'), { M } = __cmc;
    window.back = Object.keys(DECOS).filter((k) => DECOS[k].back);
    const pic = new OffscreenCanvas(400, 225), q = pic.getContext('2d'); q.fillStyle = '#c04040'; q.fillRect(0, 0, 400, 225); q.fillStyle = '#40c0f0'; q.fillRect(20, 20, 120, 80);
    window.make = (kind, set = {}, cam = null) => { const p = { ...M.newProject(), width: 1280, height: 720, fps: 30 }; let c; if (kind === 'image') { p.media = [{ id: 'm', kind: 'image', width: 400, height: 225, name: 'a', src: 'a' }]; c = { id: 'c', mediaId: 'm', layer: 0, start: 0, dur: 90, in: 0, keys: {}, endless: 'tile' }; p.clips = [c]; } else c = M.addDeco(p, kind, 0, 0); Object.assign(c, { dur: 90, seed: 5, fill: '#d68534', fill2: '#ffe3bf' }, set); if (cam) Object.assign(M.addCamera(p, 0, 5), { start: 0, dur: 90 }, cam); return p; };
    window.paint = (p, f = 10) => { const g = new OffscreenCanvas(640, 360).getContext('2d', { willReadFrequently: true }), a = performance.now(); C.renderFrame(g, p, f, 0.5, () => pic); const d = g.getImageData(0, 0, 640, 360).data, ms = performance.now() - a; let black = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] < 60) black++; return { d, black, ms }; };
    window.gap = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) n += Math.abs(a[i] - b[i]); return n / a.length; };
  });
  const cams = [{ x: 3000, y: -2000 }, { scale: 30 }, { scale: 8, rotation: 25 }, { scale: 1 }, { x: -9000, y: 5000, scale: 250, rotation: -70 }];
  for (const l of await ev((cams) => [...back, 'image'].map((k) => { const off = paint(make(k, { endless: '' })), on = paint(make(k)); return [k, gap(off.d, on.d), paint(make(k, { endless: '' }, cams[0])).black, cams.map((c) => paint(make(k, {}, c)).black), cams.map((c) => Math.round(paint(make(k, {}, c)).ms))]; }), cams)) {
    console.log('  ', l[0], `差 ${l[1].toFixed(3)}`, '切:', l[2], '入:', l[3].join(' '), 'ms', l[4].join(' ')); assert.ok(l[1] < 0.6, `${l[0]} カメラなしで絵が変わる`); assert.ok(l[2] > 200000, `${l[0]} 切なら端が出るはず`); assert.ok(l[0] === 'drift' ? l[3].every((n, i) => i === 3 || n < 229000) : l[3].every((n) => n === 0), `${l[0]} 端が出た`); // drift は下地が透明
  }
  ok('カメラを動かしても引いても端が出ず、動かさなければ前と同じ絵');
  const fx = await ev(() => Object.fromEntries(Object.entries({ blur: { blur: 40 }, glow: { glow: 50 }, tone: { temp: 40 }, wave: { fxWave: 0, fxNoise: 30 }, mosaic: { mosaic: 20 }, mirror: { endless: 'mirror' }, crop: { cropL: 10, cropB: 10 }, blend: { blend: 'screen' }, rot: { rotation: 30, scale: 40 } }).map(([k, s]) => [k, ['check', 'image'].map((q) => paint(make(q, s, { x: 2000, scale: 40 })).black)]))); console.log('  ', JSON.stringify(fx)); for (const [k, l] of Object.entries(fx)) assert.deepEqual(l, [0, 0], k);
  const mk = await ev(() => paint(make('check', { mask: 'ellipse', maskW: 50, maskH: 50 })).black); assert.ok(mk > 100000 && mk < 220000, `マスク ${mk}`); const tilt = await ev(() => paint(make('check', { rx: 40 })).black); assert.equal(tilt, 0); ok('ぼかし・色・モザイク・マスク・立体と一緒に使える');
  // 切り替え・登場: 出入りして見える（途中では黒が見え、終わりには画面がうまる）
  const act = await ev(() => ['tin', 'cin'].flatMap((id) => (id === 'tin' ? ['slideL', 'wipeL', 'zoom', 'circle'] : ['slam', 'door']).map((type) => { const p = make('check', { [id]: { type, dur: 20, amp: 100 } }, { x: 1500, scale: 50 }); return [type, ...[2, 19, 21].map((f) => paint(p, f).black)]; }))); console.log('  ', JSON.stringify(act)); for (const [k, a, , c] of act) assert.ok((a > 20000 || k === 'slam' || k === 'door') && c === 0, k); ok('切り替えと登場で、ちゃんと出入りする');
  // まとめて動かす（グループのモーションブラー）でも、中身が欠けない
  const grp = await ev(() => { const { M } = __cmc, go = (mblur) => { const p = { ...M.newProject(), width: 1280, height: 720, fps: 30 }; const a = Object.assign(M.addShape(p, 'rect', 0, 0), { id: 'a', dur: 60, x: -400, w: 200, h: 200, fill: '#ffffff', strokeW: 0 }), z = Object.assign(M.addShape(p, 'rect', 0, 1), { id: 'z', dur: 60, x: 400, w: 200, h: 200, fill: '#ffffff', strokeW: 0 }); M.group(p, [a.id, z.id], { px: 0, py: 0, pw: 1000, ph: 200 }); const g = p.clips.find((c) => c.type === 'group'); Object.assign(g, { mblur, mb: 80, keys: { y: [{ t: 0, v: -100 }, { t: 30, v: 100 }] } }); const { d } = paint(p, 15); const sum = (x0) => { let n = 0; for (let y = 0; y < 360; y++) for (let x = x0; x < x0 + 320; x++) n += d[(y * 640 + x) * 4]; return n; }; return [sum(0), sum(320)]; }; return [go(false), go(true)]; }).catch((x) => x.message); console.log('   グループ', JSON.stringify(grp)); for (const i of [0, 1]) assert.ok(Math.abs(grp[1][i] / grp[0][i] - 1) < 0.05, 'グループの中身が欠けた'); ok('グループのモーションブラーで、中身が全部映る');
  return;
  }
  // 画面から: 追加した背景は、はじめから続く。画像では選べる
  await t.act('addDeco'); await w.waitForTimeout(100); await w.locator('#ctx button', { hasText: '無地' }).first().click(); const q = (await t.project()).clips.find((k) => k.dcKind === 'plain'); await t.select(q.id); for (const id of ['fill', 'endless']) assert.equal(await w.locator(`[data-opt=${id}]`).first().isVisible(), true, id); for (const id of ['dcN', 'dcSize', 'dcA', 'seed', 'dcText']) assert.equal(await w.locator(`[data-opt=${id}]`).first().isVisible().catch(() => false), false, id); await t.settle(5); assert.deepEqual(await t.pixel([20, 20]), [255, 255, 255]); await t.shot('plain'); await t.edit((p) => { p.clips = p.clips.filter((k) => k.dcKind !== 'plain'); }); ok('無地は真っ白で、色の欄だけが出る');
  await t.act('addDeco'); await w.waitForTimeout(100); await w.locator('#ctx button', { hasText: '市松もよう' }).first().click(); const c = (await t.project()).clips[0]; assert.equal(c.endless, 'tile'); await t.select(c.id); assert.equal(await w.locator('[data-opt=endless]').first().inputValue(), 'tile');
  await t.edit((p, A, M) => { Object.assign(p.clips[0], { fill: '#8c5222', fill2: '#ffe3bf', dur: 90 }); Object.assign(M.addDeco(p, 'drift', 0, 1), { layer: 1, dur: 90, cam: 150 }); const s = Object.assign(M.addShape(p, 'star', 0, 2), { dur: 90, fill: '#d63a5a' }), k = Object.assign(M.addCamera(p, 0, 3), { start: 0, dur: 90 }); k.keys = { x: [{ t: 0, v: 0 }, { t: 80, v: 4000 }], scale: [{ t: 0, v: 100 }, { t: 80, v: 25 }], rotation: [{ t: 0, v: 0 }, { t: 80, v: 40 }] }; });
  for (const f of [0, 40, 80]) { await t.settle(f); await t.shot(`cam${f}`); } await t.same('cam', 5, 8); ok('画面から追加でき、書き出しも同じ絵');
});
