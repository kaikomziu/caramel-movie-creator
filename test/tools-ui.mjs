// 自動保存・最近使ったプロジェクト・無音カット・お気に入りを画面から操作する。引数: tools（無音カット・お気に入り）/ auto（自動保存）/ caption（自動字幕。認識データと Windows の日本語の声が要る）
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ff } from './compare.mjs';
const require = createRequire(import.meta.url), only = process.argv[2] || 'tools', out = path.resolve(import.meta.dirname, 'out'), user = path.join(out, `user-${only}`), lib = path.join(out, `lib-${only}`);
fs.rmSync(user, { recursive: true, force: true }); for (const d of [user, lib]) fs.mkdirSync(d, { recursive: true });
fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ lastDir: lib }));
const exe = process.env.CMC_EXE, errors = []; let failed = true, e, w; const ok = (m) => console.log('OK', m);
async function launch() {
  e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
  w = await e.firstWindow(); w.on('pageerror', (x) => errors.push(x.message)); w.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await w.waitForSelector('.file, #files .empty'); await w.evaluate(() => __cmc.props.pick('all'));
}
const quit = () => e.evaluate(({ app }) => app.exit(0)).catch(() => {}).then(() => e.close().catch(() => {}));
const clips = () => w.evaluate(() => structuredClone(__cmc.app.project.clips)), msg = () => w.textContent('#stMsg'), count = (n) => w.waitForFunction((n) => __cmc.app.project.clips.length === n, n, { timeout: 20000 });
const answer = (n) => e.evaluate(({ dialog }, n) => { dialog.showMessageBoxSync = () => n; }, n), shot = (n) => w.screenshot({ path: path.join(out, `tools-${n}.png`) });
const autos = () => { try { return fs.readdirSync(path.join(user, 'autosave')).filter((n) => n.endsWith('.json')); } catch { return []; } };
const till = async (f, what) => { for (let i = 0; i < 100; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error(`時間切れ: ${what}`); };
const talk = path.join(lib, 'talk.mp4'), proj = path.join(lib, '作品.cmcproj');
function sample() {
  // 0〜2・5〜6・8〜10 秒だけ音が鳴る
  ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=10', '-f', 'lavfi', '-i', "aevalsrc='0.5*sin(880*t)*(lt(t,2)+between(t,5,6)+gt(t,8))':d=10", '-pix_fmt', 'yuv420p', '-shortest', talk);
}
async function tools() {
  sample(); await launch(); await w.dblclick('.file:has-text("talk.mp4")').catch(async () => { await w.evaluate((f) => __cmc.placeFiles([f], 0, 0), talk); }); await count(1);
  await w.evaluate(() => __cmc.act('addText')); await w.keyboard.press('Escape'); await count(2);
  await w.evaluate(() => { const { app, M } = __cmc, t = app.project.clips[1]; app.edit(() => { t.start = 250; t.dur = 30; }); app.select([app.project.clips[0].id]); document.activeElement.blur(); });
  await w.keyboard.press('m'); await w.waitForSelector('#wave'); await w.waitForTimeout(150); assert.match(await w.textContent('#sum'), /2 か所/); await shot('silence');
  await w.locator('#min').fill('2.6'); assert.match(await w.textContent('#sum'), /1 か所/);
  await w.locator('#db').fill('-10'); await w.locator('#db').fill('-35'); await w.locator('#min').fill('0.4'); await w.locator('#pad').fill('0'); await w.click('#ok'); await count(4);
  const c = await clips(), v = c.filter((k) => k.layer === 0).sort((a, b) => a.start - b.start), t = c.find((k) => k.type === 'text');
  assert.ok(Math.abs(v.reduce((n, k) => n + k.dur, 0) - 150) <= 4, JSON.stringify(v.map((k) => k.dur))); assert.ok(Math.abs(t.start - 100) <= 4, `字幕 ${t.start}`); ok(`無音カット: ${await msg()}`);
  await w.keyboard.press('Control+z'); await count(2); assert.equal((await clips())[0].dur, 300); ok('無音カットを元に戻す'); await w.keyboard.press('Control+y'); await count(4);
  // お気に入り
  await w.evaluate(() => { const { app } = __cmc, t = app.project.clips.find((k) => k.type === 'text'); app.edit(() => { t.color = '#ffff00'; t.size = 77; t.glow = 40; }); app.select([t.id]); });
  await w.click('[data-tab=looks]'); await w.fill('#lookName', '黄色い字幕'); await w.click('#lookAdd'); await w.waitForSelector('.look'); await shot('looks');
  await w.evaluate(() => { document.activeElement.blur(); localStorage.removeItem('keep'); __cmc.act('addText'); }); await count(5); await w.evaluate(() => document.activeElement.blur());
  await w.click('.look button'); let n = (await clips()).at(-1); assert.deepEqual([n.color, n.size, n.glow, n.text], ['#ffff00', 77, 40, 'テキスト']); ok(await msg());
  await w.keyboard.press('Control+z'); n = (await clips()).at(-1); assert.notEqual(n.color, '#ffff00'); ok('お気に入りを元に戻す');
  await w.evaluate(() => { const { app } = __cmc; app.select([app.project.clips.find((k) => k.color === '#ffff00').id]); }); await w.keyboard.press('Control+Shift+C');
  await w.evaluate(() => __cmc.app.select([__cmc.app.project.clips.at(-1).id])); await w.keyboard.press('Control+Shift+V'); assert.equal((await clips()).at(-1).color, '#ffff00'); ok('見た目のコピーと貼り付け');
}
async function auto() {
  sample(); await launch(); await w.evaluate((f) => __cmc.placeFiles([f], 0, 0), talk); await count(1);
  await w.evaluate(() => { for (let i = 0; i < 4; i++) __cmc.act('addText'); document.activeElement.blur(); }); await count(5);
  await w.click('[data-tab=looks]'); await w.fill('#lookName', '見た目'); await w.click('#lookAdd'); await w.waitForSelector('.look');
  // 自動保存。落ちたことにして、起動し直す
  await till(() => autos().length === 1, '自動保存'); await w.waitForTimeout(3600); const before = await clips(); await quit();
  await launch(); await w.waitForSelector('text=前回の続きがあります'); await shot('restore'); await w.click('text=続きから編集する'); await count(5);
  assert.deepEqual(await clips(), before); assert.match(await e.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()), /^\*?無題/); assert.equal(await w.locator('.look').count(), 1); ok('落ちても続きから戻せる・お気に入りも残っている');
  // 保存したら控えは消える
  await e.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, proj);
  await w.keyboard.press('Control+s'); await till(() => fs.existsSync(proj) && !autos().length, '保存で控えが消える'); ok('保存すると控えは消える');
  const recent = await e.evaluate(({ Menu }) => Menu.getApplicationMenu().items[0].submenu.items.find((i) => i.label === '最近使ったプロジェクト').submenu.items.map((i) => i.label)); assert.deepEqual(recent, [proj]);
  // 変更を破棄して新規 → 自動保存から戻す
  await w.evaluate(() => { __cmc.act('addText'); document.activeElement.blur(); }); await count(6); await answer(0); await w.keyboard.press('Control+n'); await count(0);
  await e.evaluate(({ Menu }) => Menu.getApplicationMenu().items[0].submenu.items.find((i) => i.label === '最近使ったプロジェクト').submenu.items[0].click()); await count(5); ok('最近使ったプロジェクトから開く');
  await w.evaluate(() => { __cmc.act('restore'); }); await w.click('.autos button[data-id]'); await count(6); assert.equal(await w.evaluate(() => __cmc.app.file), proj); ok('破棄した変更を、自動保存から戻す');
  await w.waitForTimeout(300); await quit();
  await launch(); await w.click('text=あとで'); await w.waitForTimeout(200); await quit(); await launch(); await w.waitForTimeout(800); assert.equal(await w.evaluate(() => document.getElementById('dlg').open), false); assert.equal(autos().length, 1); ok('「あとで」にしたら、次からは聞かない（控えは残る）');
  await w.evaluate(() => { __cmc.act('caption'); }); assert.match(await msg(), /声の入っている/); await w.evaluate((f) => __cmc.placeFiles([f], 0, 0), talk); await count(1); await w.evaluate(() => { __cmc.act('caption'); }); await w.waitForSelector('#go:has-text("ダウンロードして作る")'); await shot('caption'); await w.click('#no'); ok('自動字幕の画面（まだ認識データがないとき）');
}
async function captions() {
  const model = 'ggml-large-v3-turbo-q5_0.bin', from = path.join(process.env.APPDATA, 'CaramelMovieCreator', 'whisper', model);
  if (!fs.existsSync(from)) { console.log('飛ばしました: 認識データがありません'); return; }
  fs.mkdirSync(path.join(user, 'whisper'), { recursive: true }); fs.linkSync(from, path.join(user, 'whisper', model));
  const say = ['こんにちは。今日は動画の編集のしかたを説明します。', 'まず、左の一覧から動画を選んでください。', '次に、いらないところを切って、短くまとめます。'];
  const ps = path.join(lib, 'say.ps1');
  fs.writeFileSync(ps, `\ufeffAdd-Type -AssemblyName System.Speech\n$s=New-Object System.Speech.Synthesis.SpeechSynthesizer\n$s.SelectVoice(($s.GetInstalledVoices()|?{$_.VoiceInfo.Culture.Name -eq 'ja-JP'})[0].VoiceInfo.Name)\n${say.map((t, i) => `$s.SetOutputToWaveFile("$($args[0])\\s${i}.wav");$s.Speak('${t}')`).join('\n')}\n$s.SetOutputToNull()`);
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps, lib]);
  // 10 秒ごとに 1 文ずつ、2 分。うしろに小さな音楽（和音）を流す
  const f = path.join(lib, 'long.mp4'), n = 12;
  ff('-f', 'lavfi', '-i', 'color=0x334455:s=640x360:r=30:d=120', '-f', 'lavfi', '-i', 'aevalsrc=0.004*(sin(1382*t)+sin(1741*t)+sin(2073*t)):d=120', ...say.flatMap((_, i) => ['-i', path.join(lib, `s${i}.wav`)]),
    '-filter_complex', `${say.map((_, i) => `[${i + 2}]aresample=48000,asplit=${n / 3}${Array.from({ length: n / 3 }, (_, k) => `[v${k * 3 + i}]`).join('')}`).join(';')};${Array.from({ length: n }, (_, k) => `[v${k}]adelay=${k * 10000 + 1000}:all=1[d${k}]`).join(';')};[1]${Array.from({ length: n }, (_, k) => `[d${k}]`).join('')}amix=inputs=${n + 1}:duration=first:normalize=0[o]`, '-map', '0:v', '-map', '[o]', '-pix_fmt', 'yuv420p', f);
  await launch(); await w.evaluate((f) => __cmc.placeFiles([f], 0, 0), f); await count(1); await w.evaluate(() => document.activeElement.blur());
  await w.click('[data-tab=voice]'); await w.click('[data-act=caption]'); await w.waitForSelector('#go:has-text("字幕を作る")'); const t0 = Date.now(); await w.click('#go'); await w.waitForFunction(() => !document.getElementById('dlg').open || !document.getElementById('er').hidden, null, { timeout: 60000 });
  let c = (await clips()).filter((k) => k.cap).sort((a, b) => a.start - b.start); console.log(`   ${c.length} 個・${((Date.now() - t0) / 1000).toFixed(1)} 秒`, c.slice(0, 4).map((k) => `${(k.start / 30).toFixed(1)} ${k.text}`));
  // 文ごとに、出る時刻が実際の声と合っているか
  for (let k = 0; k < n; k++) { const s = c.find((q) => Math.abs(q.start / 30 - (k * 10 + 1)) < 0.5); assert.ok(s, `${k * 10 + 1} 秒の字幕がない: ${JSON.stringify(c.map((q) => [q.start / 30, q.text]))}`); assert.match(s.text, [/こんにちは/, /左の一覧/, /次に/][k % 3]); }
  assert.ok(c.length <= n * 2); assert.equal(new Set(c.map((k) => k.layer)).size, 1); assert.equal((await w.evaluate(() => __cmc.app.selection)).length, c.length); ok('12 個の文に、声と同じ時刻で字幕が付く（後ろで音楽が鳴っていても）'); await w.waitForTimeout(300); await shot('captioned');
  await w.evaluate(() => { const i = document.querySelector('#propBody input[type=number][data-prop=size]'); i.value = 50; i.dispatchEvent(new Event('input')); i.dispatchEvent(new Event('change')); }); assert.ok((await clips()).filter((k) => k.cap).every((k) => k.size === 50)); ok('全部の字幕の見た目をまとめて変える');
  await w.evaluate(() => { __cmc.app.select([__cmc.app.project.clips[0].id]); __cmc.act('caption'); }); await w.waitForSelector('#rp'); await w.click('#go'); await w.waitForFunction(() => !document.getElementById('dlg').open, null, { timeout: 60000 });
  const c2 = (await clips()).filter((k) => k.cap); assert.equal(c2.length, c.length); assert.ok(c2.every((k) => k.size === 50 && !c.some((q) => q.id === k.id))); ok('作り直すと入れ替わり、見た目は引き継ぐ');
  await w.evaluate(() => { __cmc.app.select([__cmc.app.project.clips[0].id]); __cmc.act('caption'); }); await w.waitForSelector('#rp'); await w.click('#go'); await w.waitForTimeout(500); await w.click('#no'); await w.waitForSelector('#er:has-text("中止しました")'); assert.equal((await clips()).filter((k) => k.cap).length, c.length); await w.click('#no'); ok('途中で中止しても、前の字幕は残る');
}
try { await { tools, auto, caption: captions }[only](); assert.deepEqual(errors, []); failed = false; } catch (x) { console.error('失敗:', x.stack.split('\n').slice(0, 8).join('\n'), errors); await shot('fail').catch(() => {}); } finally { await quit(); }
process.exit(failed ? 1 : 0);
