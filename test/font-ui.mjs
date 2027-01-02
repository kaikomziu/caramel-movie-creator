// 文章の途中でフォントを変える、の画面検査
import { lab } from './lab.mjs';
await lab('font', async (t) => {
  const { ev, w, ok, assert, fs, path } = t, RED = [255, 0, 0];
  const text = (s, set = {}) => t.edit((p, A, M, app, [s, set]) => { p.clips = []; Object.assign(M.addText(p, 0, 0), { text: s, font: 'Yu Gothic UI', bold: false, size: 120, color: '#ff0000', strokeW: 0, dur: 100, ain: null, ...set }); }, [s, set]);
  const size = async (s, set) => { await text(s, set); await t.settle(50); return ev(async () => { const C = await import('/js/compositor.js'), p = __cmc.app.project; return C.sizeOf(p, p.clips[0], 50).w; }); };
  const pic = async (n) => { await t.settle(50); fs.writeFileSync(path.join(import.meta.dirname, 'out', `font-${n}.png`), Buffer.from((await ev(() => document.getElementById('screen').toDataURL())).split(',')[1], 'base64')); };
  const A = 'MS Gothic', B = 'Impact', s = (f, x) => size(x, { font: f });
  // 幅は、それぞれのフォントで測った幅の合計になる
  const a = await s(A, 'WiWi'), b = await s(B, 'mmii'), y = await s('Yu Gothic UI', 'Wm'), all = await size(`<font=${A}>WiWi<font=${B}>mmii</font>Wm`);
  assert.ok(Math.abs(a - b) > 5); t.near([all], [a + b + y], 1.5, '幅'); t.near([await size('<font=MS Gothic>WiWi')], [a], 0.01, '全部'); ok('フォントごとの幅で並ぶ');
  assert.equal(await size('あいう'), await size('あいう</font>')); ok('印は文字として出ない');
  // 行をまたいで続く・折り返し・ふりがな・縁・1 文字ずつのアニメ・ばらす
  const two = await size(`<font=${B}>mmii\nmmii`); t.near([two], [b], 0.01, '次の行も同じ');
  await size(`<font=${A}>かるわか<font=${B}>Impact</font>です！{夜空|よぞら}を見上げて歩く`, { wrap: 700, stroke: '#ffffff', strokeW: 8 }); await pic('wrap'); const still = await t.find(RED, 60);
  await t.edit((p) => { p.clips[0].ain = { type: 'fade', dur: 1, gap: 1.9, order: 'fwd', unit: 'char' }; }); await t.settle(50); const move = await t.find(RED, 60); t.near(still, move, 400, 'アニメ中も同じ所'); await pic('move');
  await size(`<font=${A}>WiWi<font=${B}>mmii</font>Wm`); const was = await t.find(RED, 60); await t.select(await ev(() => __cmc.app.project.clips[0].id)); await ev(() => __cmc.app.burstText?.('char'));
  const parts = await ev(async () => { const C = await import('/js/compositor.js'), p = __cmc.app.project; return ['char', 'line'].map((u) => C.partsOf(p, p.clips[0], 50, u).list.map((q) => q.s)); });
  assert.equal(parts[1][0], `<font=${A}>WiWi<font=${B}>mmii</font>Wm`); assert.equal(parts[0][5], `<font=${B}>m`); assert.equal(parts[0].at(-1), 'm'); assert.ok(was); ok('折り返し・ふりがな・アニメ・ばらすでも、フォントが付いてくる');
  // 設定の欄で、選んだ文字だけ変える
  await text('かるわかです！'); await t.select(await ev(() => __cmc.app.project.clips[0].id)); const area = w.locator('#props textarea, #propBody textarea').first(); await area.evaluate((e) => e.setSelectionRange(0, 4));
  await w.locator('[data-run=partfont]').click(); await w.keyboard.type('Impact'); await w.waitForTimeout(300); await w.keyboard.press('Enter'); await w.waitForTimeout(200);
  assert.equal((await t.project()).clips[0].text, '<font=Impact>かるわか</font>です！'); await w.keyboard.press('Escape'); await area.evaluate((e) => e.setSelectionRange(0, e.value.length)); await w.locator('[data-run=partfontOff]').click(); assert.equal((await ev(async () => (await import('/js/ruby.js')).fontsOf(__cmc.app.project.clips[0].text))).length, 0); ok('選んだ文字だけ変えて、戻せる');
  // 本人の書き方
  await text('<font=keifont>かるわか<font=MS Mincho>です！', { size: 200 }); await pic('keifont'); const k1 = await size('<font=keifont>かるわか'), k2 = await s('けいふぉんと', 'かるわか'), k0 = await s('Yu Gothic UI', 'かるわか'); console.log('keifont', k1, k2, k0);
  await text('<font=keifont>かるわか<font=MS Mincho>です！', { size: 200, dur: 30 }); await t.same('書き出し', 10); ok('書き出しも同じ');
});
