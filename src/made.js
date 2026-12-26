// 元の素材から作り直した素材（逆再生・ノイズ除去）と、音量の計測、マイクの録音の保存
// 作ったものは userData/made に置く。消えていても、プロジェクトの media.made から同じものを作り直せる
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { run, probe, idOf } = require('./media');

const n6 = (x) => Number(x.toFixed(6)).toString();
const COLOR = (m) => `scale=${m.assume709 ? 'in_color_matrix=bt709:' : ''}out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv`;
const X264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '15', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];

// how: { how: 'rev', a, b } = a〜b 秒を逆向きに / { how: 'clean', nr } = 「サー」を nr dB 減らす
async function make(file, how, dir, onProgress = () => {}) {
  const st = fs.statSync(file), m = await probe(file), ext = m.kind === 'audio' ? 'wav' : how.how === 'clean' && !/\.(mp4|mov|m4v)$/i.test(file) ? 'mkv' : 'mp4';
  const key = crypto.createHash('sha1').update(JSON.stringify([3, idOf(file), Math.round(st.mtimeMs), st.size, how])).digest('hex').slice(0, 20), out = path.join(dir, `${key}.${ext}`);
  if (fs.existsSync(out)) { const n = new Date(); fs.utimesSync(out, n, n); return out; }
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${out}.part.${ext}`, work = fs.mkdtempSync(path.join(os.tmpdir(), 'cmc-made-'));
  try { await (how.how === 'rev' ? reverse : clean)(file, m, how, tmp, work, onProgress); fs.renameSync(tmp, out); return out; } finally { fs.rmSync(work, { recursive: true, force: true }); fs.rmSync(tmp, { force: true }); }
}

// 逆向き。全部を一度に覚えるとメモリが足りなくなるので、後ろから 1〜2 秒ずつ作ってつなぐ
async function reverse(file, m, { a, b }, out, work, onProgress) {
  const wav = path.join(work, 'a.wav');
  if (m.hasAudio) await run('ffmpeg', ['-v', 'error', '-nostdin', '-ss', n6(a), '-t', n6(b - a), '-i', file, '-map', '0:a:0', '-af', `aresample=48000:async=1:first_pts=0,apad,atrim=end_sample=${Math.round((b - a) * 48000)},areverse`, '-ac', '2', '-c:a', 'pcm_s16le', wav]);
  if (m.kind === 'audio') { fs.copyFileSync(wav, out); return; }
  const fps = m.fps || 30, first = Math.round(a * fps), total = Math.max(1, Math.round((b - a) * fps)), step = Math.max(8, Math.min(Math.round(fps * 2), Math.floor(2.5e8 / (m.width * m.height * 1.5)))), list = [];
  for (let to = total; to > 0; to -= step) {
    const from = Math.max(0, to - step), part = path.join(work, `${list.length}.mp4`), at = Math.max(0, (first + from - 0.5) / fps), seek = Math.max(0, at - 1);
    await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-ss', n6(seek), '-i', file, '-map', `0:${m.videoIndex}`, '-an', '-vf', `setpts=PTS-${n6(at - seek)}/TB,fps=${n6(fps)}:start_time=0:round=down,trim=end_frame=${to - from},reverse,setpts=N/${n6(fps)}/TB,setsar=1,scale=${Math.ceil(m.width / 2) * 2}:${Math.ceil(m.height / 2) * 2},${COLOR(m)}`, '-r', n6(fps), '-frames:v', String(to - from), ...X264, '-g', '15', part]);
    list.push(part); onProgress(1 - from / total);
  }
  const txt = path.join(work, 'list.txt'); fs.writeFileSync(txt, list.map((f) => `file '${f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-f', 'concat', '-safe', '0', '-i', txt, ...(m.hasAudio ? ['-i', wav] : []), '-map', '0:v', ...(m.hasAudio ? ['-map', '1:a', '-c:a', 'aac', '-b:a', '320k'] : []), '-c:v', 'copy', '-movflags', '+faststart', out]);
}

// 音だけを処理する。映像はそのまま写す
// nf は、測った大きさより 4dB 上にすると、ちょうど nr だけ減る（実測）
async function clean(file, m, { nr }, out) {
  const nf = await floorOf(file), af = `highpass=f=60,afftdn=nr=${n6(nr)}:nf=${n6(Math.min(-20, nf + 4))}:tn=0`;
  await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-i', file, ...(m.kind === 'audio' ? ['-map', '0:a:0', '-af', af, '-c:a', 'pcm_s16le'] : ['-map', `0:${m.videoIndex}`, '-map', '0:a:0', '-c:v', 'copy', '-af', af, '-c:a', 'aac', '-b:a', '320k', ...(out.endsWith('mkv') ? [] : ['-movflags', '+faststart'])]), out]);
}
// 静かなところの音の大きさ (dB)。これをノイズの大きさとみなす
async function floorOf(file) {
  const b = await run('ffmpeg', ['-v', 'error', '-nostdin', '-i', file, '-map', '0:a:0', '-af', 'highpass=f=60', '-ac', '1', '-ar', '48000', '-t', '300', '-f', 'f32le', 'pipe:1'], { encoding: 'buffer' });
  const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3))), l = [], N = 4800;
  for (let i = 0; i + N <= x.length; i += N) { let s = 0; for (let k = 0; k < N; k++) s += x[i + k] ** 2; const db = 10 * Math.log10(s / N + 1e-12); if (db > -90) l.push(db); }
  l.sort((p, q) => p - q);
  return Math.min(-20, Math.max(-80, l.length ? l[Math.floor(l.length * 0.08)] : -50));
}

// 使っている範囲の音の大きさ { lufs, peak }（どちらも dB）。音がなければ null
async function loudness(file, a, b) {
  const { spawn } = require('node:child_process'), { findTool } = require('./media');
  const log = await new Promise((res, rej) => {
    const p = spawn(findTool('ffmpeg'), ['-hide_banner', '-nostdin', '-ss', n6(Math.max(0, a)), '-t', n6(Math.max(0.5, b - a)), '-i', file, '-map', '0:a:0', '-af', 'apad=pad_dur=0.4,ebur128=peak=true:framelog=quiet', '-f', 'null', '-'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let t = ''; p.stderr.on('data', (d) => { t = (t + d).slice(-6000); }); p.on('error', rej); p.on('close', (c) => (c ? rej(new Error(t.trim().split('\n').at(-1))) : res(t)));
  });
  const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(log)?.[1]), peak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(log)?.[1]);
  return Number.isFinite(lufs) && lufs > -69 && Number.isFinite(peak) ? { lufs, peak } : null;
}

// マイクの録音（webm）を wav にして置く
async function saveMic(bytes, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const z = (n) => String(n).padStart(2, '0'), d = new Date(), name = `録音 ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`; let out = path.join(dir, `${name}.wav`);
  for (let i = 2; fs.existsSync(out); i++) out = path.join(dir, `${name} (${i}).wav`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cmc-mic-')), src = path.join(work, 'in.webm');
  try { fs.writeFileSync(src, Buffer.from(bytes)); await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-i', src, '-af', 'aresample=48000:async=1:first_pts=0', '-c:a', 'pcm_s16le', out]); } finally { fs.rmSync(work, { recursive: true, force: true }); }
  return out;
}
// 長く使っていないものは消す（消えても、開いたときに作り直せる）
function prune(dir, days = 60) {
  try { for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); if (/^[0-9a-f]{20}\./.test(f) && Date.now() - fs.statSync(p).mtimeMs > days * 864e5) fs.rmSync(p, { force: true }); } } catch { /* まだ何も作っていない */ }
}
module.exports = { prune, make, loudness, saveMic, floorOf };
