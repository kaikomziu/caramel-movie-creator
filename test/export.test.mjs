// 実際に動画を作って書き出し、フレーム数・色・音を確かめる
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import * as M from '../renderer/js/model.js';
const require = createRequire(import.meta.url);
const media = require('../src/media.js');
const { startExport, planChunks } = require('../src/exporter.js');
// 時間のかかる書き出しを同時に走らせる
const jobs = [];
const test = (name, fn) => jobs.push([name, fn]);
const dir = path.resolve(import.meta.dirname, 'out');
fs.mkdirSync(dir, { recursive: true });
const ff = (...a) => execFileSync(media.findTool('ffmpeg'), ['-v', 'error', '-y', ...a], { maxBuffer: 1 << 28 });

// 1 秒ごとに 赤→緑→青→白 と変わり、その間だけ高さの違う音が鳴る動画（日本語と空白の入った名前）
const src = path.join(dir, '素材 テスト.mp4');
const cols = ['red', 'lime', 'blue', 'white'];
ff(...cols.flatMap((c, i) => ['-f', 'lavfi', '-i', `color=${c}:s=1280x720:r=30:d=1`, '-f', 'lavfi', '-i', `sine=f=${(i + 1) * 400}:r=48000:d=1`]),
  '-filter_complex', `${cols.map((_, i) => `[${2 * i}][${2 * i + 1}]`).join('')}concat=n=4:v=1:a=1[v0][a];[v0]scale=out_color_matrix=bt709,format=yuv420p[v]`,
  '-map', '[v]', '-map', '[a]', '-colorspace', 'bt709', '-c:v', 'libx264', '-g', '250', src);
const png = path.join(dir, 'half.png');
ff('-f', 'lavfi', '-i', 'color=yellow:s=200x200,format=rgba', '-frames:v', '1', png);

const pixel = (file, frame, x, y) => [...ff('-i', file, '-vf', `select=eq(n\\,${frame}),scale=in_color_matrix=bt709,format=rgb24,crop=1:1:${x}:${y}`, '-frames:v', '1', '-f', 'rawvideo', 'pipe:1')];
const near = (a, b, msg) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 18), `${msg}: ${a} / 期待 ${b}`);
const freq = (file, t) => { // ゼロ交差で音の高さを測る
  const b = ff('-ss', String(t), '-t', '0.2', '-i', file, '-ac', '1', '-ar', '48000', '-f', 's16le', 'pipe:1');
  let n = 0; for (let i = 2; i < b.length; i += 2) if ((b.readInt16LE(i) >= 0) !== (b.readInt16LE(i - 2) >= 0)) n++;
  return n / 2 / (b.length / 2 / 48000);
};
const count = (f) => Number(execFileSync(media.findTool('ffprobe'), ['-v', 'error', '-select_streams', 'v', '-count_frames', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', f]).toString().trim().replace(',', ''));

for (const encoder of ['cpu', 'auto']) {
  test(`カットした動画の書き出し (${encoder})`, async () => {
    const m = await media.probe(src);
    const p = { ...M.newProject(), width: 640, height: 360, fps: 60 };
    p.media.push(m);
    M.addClip(p, m, 0);
    M.split(p, 60, []); M.split(p, 120, []); M.split(p, 180, []);
    const ids = p.clips.sort((a, b) => a.start - b.start).map((c) => c.id);
    M.remove(p, [ids[1]], true); // 緑を消して詰める → 赤・青・白
    const im = await media.probe(png);
    p.media.push(im);
    const ic = M.addClip(p, im, 90, 1); Object.assign(ic, { dur: 30, scale: 50, x: -200, opacity: 50 });
    const out = path.join(dir, `out-${encoder}.mp4`);
    const r = await startExport(p, out, { encoder, quality: 'high' }).promise;
    console.log('  エンコーダー:', r.encoder);
    assert.equal(count(out), 180);
    near(pixel(out, 59, 500, 180), [255, 0, 0], '59 は赤');
    near(pixel(out, 60, 500, 180), [0, 0, 255], '60 は青');
    near(pixel(out, 119, 500, 180), [0, 0, 255], '119 は青');
    near(pixel(out, 120, 500, 180), [255, 255, 255], '120 は白');
    near(pixel(out, 89, 120, 180), [0, 0, 255], '画像の前');
    near(pixel(out, 90, 120, 180), [128, 128, 128], '半透明の画像');
    near(pixel(out, 120, 120, 180), [255, 255, 255], '画像の後');
    for (const [t, f] of [[0.4, 400], [1.4, 1200], [2.4, 1600]]) assert.ok(Math.abs(freq(out, t) - f) < 30, `${t}秒の音 ${freq(out, t)}`);
    assert.ok(!fs.readdirSync(dir).some((n) => n.includes(`out-${encoder}.cmc-part`)));
  });
}
test('細かいカットが 150 個あっても書き出せる', async () => {
  const m = await media.probe(src);
  const p = { ...M.newProject(), width: 320, height: 180, fps: 30 };
  p.media.push(m);
  for (let i = 0; i < 150; i++) Object.assign(M.addClip(p, m, i * 3), { layer: 0, start: i * 3, dur: 3, in: (i % 4) + 0.2 });
  const out = path.join(dir, 'many.mp4');
  await startExport(p, out, { encoder: 'cpu' }).promise;
  assert.equal(count(out), 450);
  near(pixel(out, 3 * 101, 100, 100), [0, 255, 0], '101 個目は緑');
});
test('素材への上書きは断る・中止で途中のファイルを残さない', async () => {
  const m = await media.probe(src);
  const p = { ...M.newProject() }; p.media = [m]; p.clips = [];
  M.addClip(p, m, 0);
  await assert.rejects(startExport(p, src).promise, /同じファイル/);
  const out = path.join(dir, 'cancel.mp4');
  const job = startExport(p, out, { encoder: 'cpu' }, (s) => { if (s.phase === 'video') job.cancel(); });
  await assert.rejects(job.promise, /canceled/);
  assert.ok(!fs.existsSync(out) && !fs.readdirSync(dir).some((n) => n.includes('cancel.cmc-part')));
});
test('区間分けはすき間なく並ぶ', () => {
  const clips = Array.from({ length: 30 }, (_, i) => ({ start: i * 10, dur: 10 }));
  const ch = planChunks(clips, 320, 8);
  assert.equal(ch[0].a, 0); assert.equal(ch.at(-1).b, 320);
  ch.forEach((c, i) => { if (i) assert.equal(c.a, ch[i - 1].b); assert.ok(c.clips.length <= 8); });
});
nodeTest('書き出し', { concurrency: 3 }, (t) => Promise.all(jobs.map(([n, f]) => t.test(n, f))));

test('プログラムから開く: 引数からファイルだけ取り出す・登録の内容', () => {
  const { filesIn, regText } = createRequire(import.meta.url)('../src/openwith.js'), here = import.meta.dirname;
  assert.deepEqual(filesIn(['--type=x', '.', 'export.test.mjs', 'ない.mp4', here, ''], here), [path.join(here, 'export.test.mjs')]);
  const on = regText('C:\\a b\\CaramelMovieCreator.exe', true), off = regText(null);
  assert.ok(on.includes('@="\\"C:\\\\a b\\\\CaramelMovieCreator.exe\\" \\"%1\\""'));
  assert.ok(!on.includes('Classes\\.cmcproj]')); assert.ok(regText('C:\\x.exe', false).includes('Classes\\.cmcproj]')); // 選ばれているものは変えない
  assert.ok(!/UserChoice|LOCAL_MACHINE/.test(on + off)); assert.ok(!/\[-[^\]]*\\\.\w+[\]\\]/.test(off)); // 拡張子の登録そのものは消さない
});
