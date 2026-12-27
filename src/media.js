// ffmpeg の場所探し・素材の情報取得・プレビュー用変換・波形
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { parsePsd } = require('../renderer/js/psd.js');

const VIDEO = ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', 'wmv', 'flv', 'ts', 'mts', 'm2ts', 'mpg', 'mpeg'];
const AUDIO = ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'flac', 'wma'];
const IMAGE = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'psd'];

function kindOf(file) {
  const e = path.extname(file).slice(1).toLowerCase();
  if (VIDEO.includes(e)) return 'video';
  if (AUDIO.includes(e)) return 'audio';
  if (IMAGE.includes(e)) return 'image';
  return null;
}

const found = {};
function findTool(name) {
  if (found[name]) return found[name];
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  const dirs = [];
  // 同梱した場合 → PATH → winget の順に探す
  if (process.resourcesPath) dirs.push(path.join(process.resourcesPath, 'bin'));
  dirs.push(...(process.env.PATH || '').split(path.delimiter).filter(Boolean));
  const winget = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  try {
    for (const d of fs.readdirSync(winget).filter((n) => /ffmpeg/i.test(n))) {
      for (const s of fs.readdirSync(path.join(winget, d))) dirs.push(path.join(winget, d, s, 'bin'));
    }
  } catch { /* winget で入れていないだけなので無視してよい */ }
  for (const d of dirs) {
    const p = path.join(d, exe);
    if (fs.existsSync(p)) return (found[name] = p);
  }
  throw new Error(`${name} が見つかりません。ffmpeg をインストールしてください（winget install Gyan.FFmpeg）`);
}

function run(tool, args, opt = {}) {
  return new Promise((resolve, reject) => {
    execFile(findTool(tool), args, { maxBuffer: 1 << 29, windowsHide: true, ...opt }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(stderr || err.message).trim().split('\n').slice(-4).join('\n')));
      else resolve(stdout);
    });
  });
}

const idOf = (file) => crypto.createHash('sha1').update(path.resolve(file).toLowerCase()).digest('hex').slice(0, 16);

async function probe(file) {
  const kind = kindOf(file);
  if (!kind) throw new Error('対応していない形式です');
  if (/\.psd$/i.test(file)) {
    const u8 = await fs.promises.readFile(file), { width, height } = parsePsd(u8);
    return { id: idOf(file), path: path.resolve(file), name: path.basename(file), kind, hasAudio: false, width, height, psd: true };
  }
  const j = JSON.parse(await run('ffprobe', ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file]));
  const v = j.streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
  const a = j.streams.find((s) => s.codec_type === 'audio');
  if (kind !== 'audio' && !v) throw new Error('映像が入っていません');
  if (kind === 'audio' && !a) throw new Error('音声が入っていません');
  const m = { id: idOf(file), path: path.resolve(file), name: path.basename(file), kind, hasAudio: !!a && kind !== 'image' };
  if (kind !== 'audio') {
    const rot = Math.abs(Number(v.side_data_list?.find((s) => s.rotation !== undefined)?.rotation || 0));
    const [w, h] = rot % 180 === 90 ? [v.height, v.width] : [v.width, v.height];
    // 縦横比つきピクセルの動画は表示サイズに直す
    const [sn, sd] = (v.sample_aspect_ratio || '1:1').split(':').map(Number);
    m.width = sn > 0 && sd > 0 && rot % 180 !== 90 ? Math.round((w * sn) / sd) : w;
    m.height = h;
    m.videoIndex = v.index;
    // 色の情報がない HD 動画は、プレビューと同じく BT.709 とみなす
    m.assume709 = kind === 'video' && (!v.color_space || v.color_space === 'unknown') && h >= 720;
    const [n, d] = (v.avg_frame_rate || '0/1').split('/').map(Number);
    m.fps = d ? n / d : 0;
  }
  if (kind !== 'image') {
    m.duration = Number(j.format.duration) || Number((v || a).duration) || 0;
    if (!(m.duration > 0)) throw new Error('長さがわからないファイルです');
  }
  return m;
}

// アプリ内で再生できない形式だけ、軽い mp4 に変換する（書き出しには元のファイルを使う）
async function makeProxy(file, dir) {
  const st = fs.statSync(file);
  const out = path.join(dir, `${idOf(file)}-${Math.round(st.mtimeMs)}-${st.size}.mp4`);
  if (fs.existsSync(out)) return out;
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${out}.part.mp4`;
  await run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-map', '0:V:0?', '-map', '0:a:0?',
    '-vf', "scale=-2:'min(720,ih)',format=yuv420p", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-g', '30',
    '-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-movflags', '+faststart', tmp]);
  fs.renameSync(tmp, out);
  return out;
}

// 時間を動かしたときにすぐ絵が出るように、小さくてどこからでも読める動画を作る（音なし・プレビュー専用）
let lightProc = null;
async function makeLight(file, dir) {
  const st = fs.statSync(file), out = path.join(dir, `${idOf(file)}-${Math.round(st.mtimeMs)}-${st.size}.mp4`);
  if (fs.existsSync(out)) { const n = new Date(); fs.utimesSync(out, n, n); return out; }
  fs.mkdirSync(dir, { recursive: true });
  const m = await probe(file), tmp = `${out}.part.mp4`;
  const fps = m.fps > 31 ? 'fps=30,' : '';
  await new Promise((res, rej) => {
    const p = lightProc = spawn(findTool('ffmpeg'), ['-v', 'error', '-nostdin', '-y', '-threads', '4', '-i', file, '-map', `0:${m.videoIndex}`, '-an',
      '-vf', `${fps}scale=-2:'min(480,ih)':flags=fast_bilinear:${m.assume709 ? 'in_color_matrix=bt709:' : ''}out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv`,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'fastdecode', '-crf', '27', '-g', '5', '-bf', '0', '-threads', '4', '-movflags', '+faststart', tmp], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    try { os.setPriority(p.pid, os.constants.priority.PRIORITY_LOW); } catch { /* 下げられなくても動く */ }
    let log = ''; p.stderr.on('data', (d) => { log = (log + d).slice(-2000); });
    p.on('error', rej);
    p.on('close', (code) => { lightProc = null; if (code === 0) res(); else { fs.rmSync(tmp, { force: true, maxRetries: 3 }); rej(new Error(log.trim() || '軽い動画を作れません')); } });
  });
  fs.renameSync(tmp, out);
  return out;
}
// 軽い動画ができるまでの下書き。キーフレームだけを抜き出すので、長い動画でもすぐできる
async function makeRough(file, dir) {
  const st = fs.statSync(file), name = `${idOf(file)}-${Math.round(st.mtimeMs)}-${st.size}`, out = path.join(dir, `${name}.rough.mp4`);
  if (fs.existsSync(path.join(dir, `${name}.mp4`))) { try { fs.rmSync(out, { force: true }); } catch { /* 使用中なら次の機会に */ } return null; } // 軽い動画がもうある
  if (fs.existsSync(out)) return out;
  fs.mkdirSync(dir, { recursive: true });
  const m = await probe(file), tmp = `${out}.part.mp4`;
  if (m.duration < 10) return null; // 短いものは、軽い動画がすぐできる
  try {
    await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-threads', '4', '-skip_frame', 'nokey', '-i', file, '-map', `0:${m.videoIndex}`, '-an', '-fps_mode', 'passthrough',
      '-vf', `scale=-2:'min(360,ih)':flags=fast_bilinear:${m.assume709 ? 'in_color_matrix=bt709:' : ''}out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv`,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28', '-g', '1', '-bf', '0', '-threads', '4', '-movflags', '+faststart', tmp]);
    fs.renameSync(tmp, out);
  } catch (e) { fs.rmSync(tmp, { force: true, maxRetries: 3 }); throw e; }
  return out;
}
const stopLight = () => lightProc?.kill();
// 古いものから消して、合計を max バイトまでにする。作りかけも片付ける
function pruneLight(dir, max) {
  let list; try { list = fs.readdirSync(dir).map((n) => { const f = path.join(dir, n), s = fs.statSync(f); return { f, t: s.mtimeMs, size: s.size }; }); } catch { return; }
  let sum = 0;
  for (const k of list.sort((a, b) => b.t - a.t)) { const part = k.f.endsWith('.part.mp4'); if (!part) sum += k.size; if (part || sum > max) fs.rmSync(k.f, { force: true }); }
}

const PEAKS_PER_SEC = 50;
// 波形: 1/50 秒ごとの最大音量（0〜255）
function peaks(file) {
  return new Promise((resolve, reject) => {
    const p = spawn(findTool('ffmpeg'), ['-v', 'error', '-i', file, '-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0',
      '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const out = [];
    const step = 8000 / PEAKS_PER_SEC;
    let max = 0, n = 0, rest = null;
    p.stdout.on('data', (b) => {
      if (rest) b = Buffer.concat([rest, b]);
      const len = b.length & ~1;
      rest = len < b.length ? b.subarray(len) : null;
      for (let i = 0; i < len; i += 2) {
        const v = Math.abs(b.readInt16LE(i));
        if (v > max) max = v;
        if (++n === step) { out.push(Math.min(255, max >> 7)); max = 0; n = 0; }
      }
    });
    p.on('error', reject);
    p.on('close', () => resolve(Uint8Array.from(out)));
  });
}

module.exports = { EXTS: [...VIDEO, ...AUDIO, ...IMAGE], findTool, probe, makeProxy, makeLight, makeRough, stopLight, pruneLight, peaks, kindOf, idOf, run };
