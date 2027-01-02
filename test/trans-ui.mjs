// 字幕の翻訳を画面から試す。CMC_TRANS に翻訳データのフォルダー（userData の translate と同じ形）があれば、本物で訳す
import { execFileSync } from 'node:child_process';
import { lab } from './lab.mjs';
const real = process.env.CMC_TRANS, alive = () => /llama-server/i.test(execFileSync('tasklist', { encoding: 'utf8' }));
await lab('trans', async (t) => {
  const { w, ev, assert, ok, fs, path } = t, caps = async () => (await t.project()).clips.filter((c) => c.type === 'text'), msg = (s) => w.waitForFunction((s) => document.getElementById('stMsg').textContent.includes(s), s, { timeout: 170000 });
  await t.act('trans'); await msg('先に字幕');
  await t.edit((p, A, M) => { Object.assign(p, { width: 1280, height: 720, fps: 30 }); const l = ['こんにちは、かるわかです。', '今日は新しいゲームを', '遊んでいきたいと思います！', 'まずは設定画面を開いて、音量を下げておきましょう。', 'うわっ、びっくりした！', '敵が3体もいるじゃん。', 'ここは逃げたほうがよさそうだね。', 'よし、なんとか助かった。', '次のステージは森みたいです。', 'チャンネル登録と高評価、よろしくお願いします。']; M.addCaptions(p, l.map((text, i) => ({ start: i * 2, end: i * 2 + 1.8, text }))); });
  await w.click('[data-tab=voice]'); await w.click('[data-act=trans]'); assert.match(await w.textContent('#dlg'), /字幕 10 個.*外に送りません/s); assert.match(await w.textContent('#dlg'), /2\.\d GB/); assert.equal(await w.textContent('#go'), 'ダウンロードして翻訳'); await t.shot('first'); await w.click('#no'); ok('はじめの画面（大きさとライセンスが出る）');
  if (!real) { console.log('   CMC_TRANS がないので画面だけ'); return; }
  const to = path.join(t.user, 'translate'); fs.cpSync(path.join(real, 'llama-b13880'), path.join(to, 'llama-b13880'), { recursive: true }); fs.linkSync(path.join(real, 'Qwen3.5-4B-Q4_K_M.gguf'), path.join(to, 'Qwen3.5-4B-Q4_K_M.gguf'));
  const had = alive(), go = async (lang, both) => { await t.act('trans'); await w.selectOption('#to', lang); await w.selectOption('#bo', both ? '1' : ''); const t0 = Date.now(); await w.click('#go'); await w.waitForFunction(() => !document.getElementById('dlg').open || !document.getElementById('er').hidden, null, { timeout: 170000 }); assert.equal(await ev(() => document.getElementById('dlg').open), false); return ((Date.now() - t0) / 1000).toFixed(1); };
  let s = await go('en', true), l = await caps(); const en = l.filter((c) => c.tr === 'en'); assert.equal(l.length, 20); console.log(`   英語 ${s} 秒\n${en.map((c) => `     ${l.find((k) => k.id === c.of).text} → ${c.text}`).join('\n')}`);
  assert.ok(en.every((c) => /[a-z]/i.test(c.text) && !/[ぁ-んァ-ヶ一-龠]/.test(c.text))); assert.match(en[5].text, /three|3/i); assert.match(en[8].text, /stage|level/i); assert.match(en[9].text, /subscribe/i); ok('英語と両方出す');
  await ev(() => __cmc.app.select([])); await t.settle(100); await t.shot('both');
  const over = await ev(async () => { const { boxOf } = await import('./js/compositor.js'), p = __cmc.app.project; return p.clips.filter((c) => c.tr).map((c) => { const o = p.clips.find((k) => k.id === c.of), a = boxOf(p, o, 5), b = boxOf(p, c, 5); return [Math.abs(a.y - b.y) - (a.h + b.h) / 2, b.y + b.h / 2, b.y - b.h / 2]; }); }); assert.ok(over.every(([g, b, a]) => g >= 0 && b <= 720 && a >= 0), JSON.stringify(over)); ok('元の字幕と重ならず、画面に収まる');
  s = await go('ko', false); l = await caps(); assert.equal(l.length, 10); assert.ok(l.every((c) => /[가-힣]/.test(c.text) && c.src)); console.log(`   韓国語 ${s} 秒: ${l[0].text} / ${l[4].text}`); ok('訳だけにする（前の訳は消える）');
  await t.act('trans'); await w.click('#bk'); assert.equal((await caps())[0].text, 'こんにちは、かるわかです。'); await t.act('undo'); assert.match((await caps())[0].text, /[가-힣]/); await t.act('redo'); ok('元の文に戻す');
  // 途中でやめる
  await t.act('trans'); await w.click('#go'); await w.waitForTimeout(700); await w.click('#no'); await w.waitForSelector('#er:has-text("中止しました")'); assert.equal((await caps())[0].src, undefined); await w.click('#no'); await w.waitForTimeout(500); if (!had) assert.ok(!alive(), '翻訳のプログラムが残っている'); ok('中止・後片付け');
  await go('en', true); const f = path.join(t.lib, 'x.en.srt'); await t.e.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async (_w, o) => { globalThis.__at = o.defaultPath; return { canceled: false, filePath: f }; }; }, f);
  ev(() => { __cmc.act('toSrt'); }); await w.selectOption('#lg', 'en'); await w.click('#ok'); await msg('に書き出しました'); assert.match(await t.e.evaluate(() => globalThis.__at), /\.en\.srt$/); const srt = fs.readFileSync(f, 'utf8'); assert.ok(!/[ぁ-ん]/.test(srt) && /^10\r?$/m.test(srt)); ok('言葉ごとに SRT へ書き出す');
});
