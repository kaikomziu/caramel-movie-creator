// 外のソフトとのやりとり（OBS・AI・見張り・PSD）の検査。本物の代わりに、偽の相手を使う
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { face } from './psd-make.mjs';
import { parsePsd, pixelsOf, guess, toggle, faceOf, shown } from '../renderer/js/psd.js';
const require = createRequire(import.meta.url), { Obs } = require('../src/obs.js'), { serve } = require('../src/mcp.js'), { Folder, Changes, decode } = require('../src/links.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), till = async (f) => { for (let i = 0; i < 120; i++) { if (f()) return; await wait(50); } throw new Error('時間切れ'); };
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cmc-link-'));

// 偽の OBS。本物と同じ順番で返事をする
const sha = (s) => crypto.createHash('sha256').update(s).digest('base64');
function fake(password) {
  return class {
    constructor() { this.rec = false; setTimeout(() => this.say(0, { rpcVersion: 1, ...(password && { authentication: { salt: 'しお', challenge: 'ch' } }) })); }
    say(op, d) { this.onmessage?.({ data: JSON.stringify({ op, d }) }); }
    send(t) {
      const { op, d } = JSON.parse(t);
      setTimeout(() => {
        if (op === 1) { if (password && d.authentication !== sha(sha(`${password}しお`) + 'ch')) this.onclose?.({ code: 4009 }); else this.say(2, {}); }
        if (op === 6) {
          const ok = (r) => this.say(7, { requestId: d.requestId, requestStatus: { result: true, code: 100 }, responseData: r }), ev = (s, f) => this.say(5, { eventType: 'RecordStateChanged', eventData: { outputState: `OBS_WEBSOCKET_OUTPUT_${s}`, outputPath: f } });
          if (this.busy === undefined) this.busy = 2; // 起動直後は「準備中」と断る
          if (this.busy-- > 0) this.say(7, { requestId: d.requestId, requestStatus: { result: false, code: 207, comment: 'not ready' } });
          else if (d.requestType === 'GetRecordStatus') ok({ outputActive: this.rec });
          else if (d.requestType === 'StartRecord') { if (this.rec) this.say(7, { requestId: d.requestId, requestStatus: { result: false, code: 500, comment: 'もう録画中' } }); else { this.rec = true; ok(); ev('STARTING'); ev('STARTED', 'a.mkv'); } } else { this.rec = false; ok({ outputPath: 'a.mkv' }); ev('STOPPING'); ev('STOPPED', 'a.mkv'); }
        }
      });
    }
    close() {}
  };
}
test('OBS: つなぐ・録画の開始と停止・ファイルの受け取り', async () => {
  const got = [], o = new Obs((s) => got.push(s), fake('ひみつ')); await o.connect(4455, 'ひみつ'); await o.record(true); await wait(10); assert.equal(o.state, 'rec'); await assert.rejects(o.record(true), /もう録画中/); await o.record(false); await wait(10);
  assert.deepEqual(got.map((s) => s.state), ['on', 'rec', 'on']); assert.equal(got.at(-1).file, 'a.mkv'); o.close(); assert.equal(o.state, 'off');
});
test('OBS: パスワード違い・未入力・起動していない', async () => {
  await assert.rejects(new Obs(() => {}, fake('x')).connect(4455, 'y'), /パスワードが違います/); await assert.rejects(new Obs(() => {}, fake('x')).connect(4455, ''), /パスワードを入れて/); await assert.rejects(new Obs(() => {}).connect(9, ''), /つながりません/);
});
test('MCP: 合言葉とブラウザからの呼び出しの確認・道具の一覧と失敗', async () => {
  const s = await serve({ port: 0, token: 'tok', version: '1', guide: 'g', ask: async (n, a) => { if (n === null) return [{ name: 'x' }]; if (n === 'bad') throw new Error('だめ'); return n === 'pic' ? { image: 'AA==' } : { n, a }; } }), url = `http://127.0.0.1:${s.port}/mcp`;
  const post = (b, h = {}) => fetch(url, { method: 'POST', headers: { authorization: 'Bearer tok', 'content-type': 'application/json', ...h }, body: typeof b === 'string' ? b : JSON.stringify(b) }), call = async (method, params, id = 1) => (await post({ jsonrpc: '2.0', id, method, params })).json();
  try {
    assert.equal((await post({}, { authorization: 'Bearer no' })).status, 401); assert.equal((await post({}, { origin: 'https://example.com' })).status, 403); assert.equal((await fetch(url, { headers: { authorization: 'Bearer tok' } })).status, 405); assert.equal((await post('{')).status, 400);
    const other = await new Promise((r) => http.get({ port: s.port, host: '127.0.0.1', path: '/mcp', headers: { host: 'evil.example:80', authorization: 'Bearer tok' } }, (x) => { x.resume(); r(x.statusCode); })); assert.equal(other, 403);
    assert.equal((await call('initialize', { protocolVersion: '2025-06-18' })).result.protocolVersion, '2025-06-18'); assert.equal((await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
    assert.deepEqual((await call('tools/list')).result.tools, [{ name: 'x' }]); assert.equal((await call('tools/call', { name: 'get', arguments: { q: 1 } })).result.content[0].text, '{"n":"get","a":{"q":1}}');
    const e = (await call('tools/call', { name: 'bad' })).result; assert.equal(e.isError, true); assert.equal(e.content[0].text, 'だめ'); assert.equal((await call('tools/call', { name: 'pic' })).result.content[0].type, 'image'); assert.equal((await call('nope')).error.code, -32601);
  } finally { s.close(); }
});
test('見張り: 増えたファイルだけを、書き終わってから知らせる', async () => {
  const dir = temp(), got = [], f = new Folder((l) => got.push(...l.map((x) => path.basename(x))), 100); fs.writeFileSync(path.join(dir, '前から.png'), 'x'); f.set(dir);
  try {
    fs.writeFileSync(path.join(dir, 'メモ.txt'), 'x'); const w = path.join(dir, '録画.mp4'); for (let i = 0; i < 8; i++) { fs.appendFileSync(w, 'x'.repeat(100)); await wait(60); } assert.deepEqual(got, []);
    await till(() => got.length); assert.deepEqual(got, ['録画.mp4']); await wait(300); assert.equal(got.length, 1);
    fs.rmSync(w); await wait(250); fs.writeFileSync(w, 'また'); await till(() => got.length === 2);
  } finally { f.set(null); fs.rmSync(dir, { recursive: true }); }
});
test('外部編集: 中身が変わったら 1 回だけ知らせる', async () => {
  const dir = temp(), a = path.join(dir, 'a.png'), got = [], c = new Changes((id) => got.push(id)); fs.writeFileSync(a, '1'); c.note('i', a);
  try { await c.check(); await wait(50); assert.deepEqual(got, []); fs.writeFileSync(a, '22'); await c.check(); await till(() => got.length); await c.check(); await wait(900); assert.deepEqual(got, ['i']); } finally { c.stop(); fs.rmSync(dir, { recursive: true }); }
});
test('文字コードの見分け', () => { assert.equal(decode(Buffer.from('字幕', 'utf8')), '字幕'); assert.equal(decode(Buffer.from([0x8e, 0x9a, 0x96, 0x8b])), '字幕'); assert.equal(decode(Buffer.from('\ufeff字幕', 'utf16le')), '字幕'); });
for (const zip of [0, 1]) test(`PSD を読む（圧縮 ${zip ? 'あり' : 'なし'}）`, () => {
  const p = parsePsd(new Uint8Array(face(zip))); assert.deepEqual([p.width, p.height], [200, 200]); assert.deepEqual(p.root.kids.map((l) => l.name), ['体', '影', '帽子', '!目', '!口']); assert.deepEqual(p.root.kids[4].kids.map((l) => l.name), ['*ん', '*う', '*あ']);
  const a = pixelsOf(p, p.all.get('!口/*あ')); assert.deepEqual([a.w, a.h, ...a.data.slice(0, 4), ...a.data.slice(-4)], [80, 40, 255, 0, 0, 255, 255, 0, 0, 255]); assert.equal(p.root.kids[1].clip, true);
  const s = pixelsOf(p, p.all.get('影')); assert.equal(s.data[3], 0); assert.equal(s.data[(185 * 200 + 5) * 4 + 3], 255);
  const g = guess(p); assert.deepEqual(g, { mouth: ['!口/*ん', '!口/*う', '!口/*あ'], eyes: ['!目/*ふつう', '!目/*閉じ'] });
  const on = faceOf(p, g, 2, true), see = [...p.all.values()].filter((l) => !l.kids && shown(l, on)).map((l) => l.name); assert.deepEqual(see, ['体', '影', '*閉じ', '*あ']);
  const t = toggle(p, {}, '!口/*う', true); assert.deepEqual([shown(p.all.get('!口/*う'), t), shown(p.all.get('!口/*ん'), t)], [true, false]); assert.equal(shown(p.all.get('帽子'), toggle(p, {}, '帽子', true)), true);
});
test('PSD: 使えない形式は日本語で断る', () => { const b = new Uint8Array(face(1)); b[23] = 16; assert.throws(() => parsePsd(b), /8bit/); assert.throws(() => parsePsd(new Uint8Array(30)), /PSD ではありません/); });
