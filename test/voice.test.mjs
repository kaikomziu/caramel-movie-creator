// ゆっくりの声（AquesTalkPlayer の呼び出し）。本物があれば（CMC_AQUES に exe の場所）、声も作ってみる
import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const require = createRequire(import.meta.url), A = require('../src/aques.js'), V = require('../src/voice.js'), media = require('../src/media.js'), real = process.env.CMC_AQUES;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cmc-voice-')); test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('プリセットを読む（Shift_JIS・カンマや " の入った名前）', () => {
  const name = Buffer.from([0x82, 0xea, 0x82, 0xa2, 0x82, 0xde]), b = Buffer.concat([Buffer.from('n,b,e\r\n"'), name, Buffer.from('","true","AquesTalk1","f1",100,100,100,100,100,100,"memo"\r\n"a,""b""","false","AquesTalk10","F1E",100,100,100,100,100,100,""\r\n\r\n')]);
  assert.deepEqual(A.parsePresets(b), [{ name: 'れいむ', styles: [{ id: 'れいむ', name: 'memo' }] }, { name: 'a,"b"', styles: [{ id: 'a,"b"', name: 'AquesTalk10' }] }]);
});
test('読むのが止まる文字を取りのぞく', () => { assert.equal(A.clean('引用😀"半角"❤️'), '引用 半角 ❤'); assert.equal(A.clean('😀'), ''); });
test('速さと高さ', () => { assert.equal(A.filterOf(1, 0.1, 8000), 'asetrate=10400,aresample=44100,atempo=0.769231'); assert.equal(A.filterOf(2, 0, 8000), 'aresample=44100,atempo=2.000000'); assert.match(A.filterOf(0.5, 0.15, 8000), /atempo=0\.58\d+,atempo=0\.58\d+$/); });
test('よく置かれる所から探す', () => { assert.equal(A.find([dir]), null); const d = path.join(dir, 'aquestalkplayer_1', 'aquestalkplayer'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'AquesTalkPlayer.exe'), ''); assert.equal(A.find([dir]), path.join(d, 'AquesTalkPlayer.exe')); });
test('本物で声を作る', { skip: !real }, async () => {
  A.setExe(real); const e = (await V.list()).find((k) => k.id === 'aquestalk'); assert.ok(e.voices.some((v) => v.name === 'れいむ') && e.voices.some((v) => v.name === 'まりさ'));
  const make = async (o) => (await media.probe(await V.synth({ engine: 'aquestalk', voice: 'れいむ', text: 'ゆっくりしていってね', ...o }, dir))).duration, d = await make({});
  assert.ok(d > 1 && d < 2.5, d); assert.ok(Math.abs(await make({ speed: 2 }) - d / 2) < 0.08); assert.ok(Math.abs(await make({ pitch: 0.1 }) - d) < 0.08); assert.ok(await make({ text: 'ゆっくり😀していってね"よ"' }) > d);
  await assert.rejects(make({ voice: 'ない声' }), /見つかりません/); await assert.rejects(make({ text: '……' }), /読めません/); assert.deepEqual(fs.readdirSync(dir).filter((n) => /part/.test(n)), []);
});
