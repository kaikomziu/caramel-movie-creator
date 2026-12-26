// 書き出し。
// 1) 音声を先に全部ミックスして一時ファイルへ
// 2) 映像はクリップの切れ目で区間に分け、区間ごとに合成した生の映像を 1 つのエンコーダーへ流し込む
//    （クリップが何百個あっても同時に開く素材が増えすぎず、つなぎ目も劣化しない）
//    動きも効果もない区間は ffmpeg だけで合成する（速い）。それ以外は compose（書き出し用の画面の合成処理）に任せる
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { findTool, run, peaks } = require('./media');
const { warpAudio } = require('./warp');
const A = require('../renderer/js/anim.js');
const D = require('../renderer/js/duck.js');

const RATE = 48000;
const PREROLL = 0.5; // 頭出しのずれを防ぐため、少し手前から読む
const QUALITY = {
  high: { crf: 17, cq: 19, audio: '256k' },
  normal: { crf: 21, cq: 25, audio: '192k' },
  small: { crf: 27, cq: 32, audio: '128k' },
};
// 書き出せる形。alpha: 背景を透明にできる  sound: 音だけ  mute: 音なし
const FORMATS = {
  mp4: { ext: 'mp4', name: 'MP4 動画' }, gif: { ext: 'gif', name: 'GIF アニメ', alpha: true, mute: true },
  webm: { ext: 'webm', name: 'WebM 動画（背景が透明）', alpha: true }, mov: { ext: 'mov', name: 'MOV 動画（背景が透明）', alpha: true },
  wav: { ext: 'wav', name: 'WAV 音声', sound: true }, mp3: { ext: 'mp3', name: 'MP3 音声', sound: true },
};
const GIF_MAX = 60; // 秒。色を決めるために全部のコマを覚えておくので、長いとメモリが足りなくなる
const end = (c) => c.start + c.dur;
const num = (n) => Number(n).toFixed(6);

function usable(project, kind) {
  const media = new Map(project.media.map((m) => [m.id, m]));
  const hidden = new Set(project.hidden || []);
  return project.clips
    .map((c) => ({ ...c, media: media.get(c.mediaId), orig: c, ext: A.extOf(project, c) }))
    .filter((c) => (c.media || c.type) && !hidden.has(c.layer))
    .filter((c) => (kind === 'audio' ? c.media?.hasAudio && A.audible(c) && (c.volume > 0 || c.keys?.volume) : c.type ? !(c.type === 'voice' && c.sub === false) : (c.media.kind !== 'audio' && (c.opacity > 0 || c.keys?.opacity))))
    .sort((a, b) => a.layer - b.layer);
}

function totalFrames(project) {
  const hidden = new Set(project.hidden || []);
  return project.clips.filter((c) => !hidden.has(c.layer) && c.type !== 'camera' && c.type !== 'adjust').reduce((m, c) => Math.max(m, end(c)), 0);
}

// 分割しただけでつながっているクリップは 1 本に戻す（素材を何度も開かずに済む）
function join(project) {
  const clips = [];
  const same = (c) => JSON.stringify({ ...c, id: 0, start: 0, dur: 0, in: 0, tin: 0, tout: 0, full: 0, span: 0, curve: 0 }, (_k, v) => v ?? undefined); // 消した印の null は無視する
  for (const c of [...project.clips].sort((a, b) => a.layer - b.layer || a.start - b.start)) {
    const a = clips.at(-1), still = (k) => !k.ain && !k.aout && !k.cin && !k.cout;
    if (a && !c.type && a.layer === c.layer && end(a) === c.start && !a.tout && !c.tin && still(a) && still(c) && !Object.keys(c.keys || {}).length && !Object.keys(a.keys || {}).length &&
      same({ ...a, keys: 0 }) === same({ ...c, keys: 0 }) && A.flows(project, a, c)) { a.dur += c.dur; a.tout = c.tout; } else clips.push({ ...c });
  }
  return { ...project, clips };
}

// 切り替えの下敷きになって延びるぶんも含めた終わり
const last = (c) => end(c) + (c.ext || 0);
// クリップの見え方が動く範囲。null なら最初から最後まで
function busy(project, c) {
  if (c.media?.psd || !A.isPlain(c.orig)) return null; // 立ち絵は ffmpeg では描けない
  const list = [], i = A.inLen(c.orig), o = A.outLen(project, c.orig);
  if (i) list.push([c.start, c.start + i]);
  if (o) list.push([end(c) - o, end(c)]);
  if (c.ext) list.push([end(c), last(c)]);
  return list;
}

// 1 区間に入るクリップが max 個以下になるように分ける。project を渡すと、合成が要る区間（complex）も分ける
// from: 範囲だけを書き出すときの始まり
function planChunks(clips, total, max, project, from = 0) {
  const moves = project ? clips.map((c) => [c, busy(project, c)]) : [];
  const edges = [...new Set([from, total, ...clips.flatMap((c) => [c.start, end(c), last(c)]), ...moves.flatMap(([, l]) => (l || []).flat())])].filter((f) => f >= from && f <= total).sort((a, b) => a - b);
  const within = (a, b) => clips.filter((c) => c.start < b && last(c) > a);
  const complex = (a, b) => moves.some(([c, l]) => (l ? l.some(([s, e]) => s < b && e > a) : c.start < b && last(c) > a));
  const chunks = [];
  let a = from;
  for (let i = 1; i < edges.length; i++) {
    const next = edges[i + 1], cx = complex(edges[i - 1], edges[i]);
    if (next === undefined || (!cx && within(a, next).length > max) || cx !== complex(edges[i], next)) {
      chunks.push({ a, b: edges[i], clips: within(a, edges[i]), complex: cx });
      a = edges[i];
    }
  }
  return chunks;
}

// クリップのうち区間に入る部分
function part(c, chunk, fps) {
  const s = Math.max(c.start, chunk.a), speed = c.speed || 1;
  const n = Math.min(last(c), chunk.b) - s;
  const src = A.srcTime({ fps }, c, s - c.start);
  const seek = Math.max(0, src - PREROLL);
  if (c.curve || c.frz) { // 速さが変わるときと、止めているときは、使う範囲の素材のコマを全部読んで、合成する側が選ぶ
    const rate = c.media.fps || 30, first = Math.floor(src * rate + 1e-6), to = A.srcTime({ fps }, c, s - c.start + n), late = A.LATE / Math.max(fps, rate);
    return { off: s - chunk.a, t: s - c.start, n, pre: src - seek, seek, speed, read: to - seek + 0.5, rate, first, pick: (t) => Math.max(0, Math.floor((A.srcTime({ fps }, c, t) + late) * rate + 1e-6) - first) };
  }
  return { off: s - chunk.a, t: s - c.start, n, pre: src - seek, seek, speed, read: src - seek + (n / fps) * speed + 0.5 };
}
// 素材の時間 → 使い始めを 0 とした再生時間
// 速さを変えたときは、プレビュー（player.js の sync）と同じ「その時刻 + LATE コマ」に映っているコマを選ぶ
const retime = (p, fps, m) => (p.pick ? `settb=1/1000000,setpts=PTS+${num(p.seek - (p.first + 0.5) / p.rate)}/TB,fps=${num(p.rate)}:start_time=0:round=up` : p.speed === 1 ? `setpts=PTS-${num(p.pre)}/TB,fps=${fps}:start_time=0`
  : `settb=1/1000000,setpts=(PTS-${num(p.pre + A.LATE / Math.max(fps, m.fps || 0))}/TB)/${num(p.speed)},fps=${fps}:start_time=0:round=up`);
const matrix = (m) => `${m.assume709 ? 'in_color_matrix=bt709:' : ''}out_color_matrix=bt709:out_range=tv`;

// 合成処理に渡す、1 クリップぶんの生のコマ（w × h の yuv420p）
function frameArgs(c, p, fps, w, h) {
  return ['-v', 'error', '-nostdin', '-ss', num(p.seek), '-t', num(p.read), '-i', c.media.path, '-map', `0:${c.media.videoIndex ?? 'v:0'}`,
    '-vf', `${retime(p, fps, c.media)}${p.pick ? '' : `,trim=end_frame=${p.n}`},scale=${w}:${h}:flags=bicubic:${matrix(c.media)},format=yuv420p`, '-f', 'rawvideo', 'pipe:1'];
}

function videoArgs(project, chunk) {
  const { width: W, height: H, fps } = project;
  const frames = chunk.b - chunk.a;
  const args = ['-v', 'error', '-nostdin'];
  const f = [`color=c=black:s=${W}x${H}:r=${fps}:d=${num(frames / fps + 1)},format=yuv420p,setparams=colorspace=bt709:range=tv[b0]`];
  chunk.clips.forEach((c, i) => {
    const m = c.media;
    const p = part(c, chunk, fps);
    const fit = Math.min(W / m.width, H / m.height) * (c.scale / 100);
    const w = Math.max(2, Math.round(m.width * fit)), h = Math.max(2, Math.round(m.height * fit));
    let chain;
    if (m.kind === 'image') {
      args.push('-i', m.path);
      chain = `[${i}:v:0]trim=end_frame=1,`;
    } else {
      args.push('-ss', num(p.seek), '-t', num(p.read), '-i', m.path);
      chain = `[${i}:${m.videoIndex ?? 'v:0'}]${retime(p, fps, m)},trim=end_frame=${p.n},`;
    }
    chain += `scale=${w}:${h}:flags=bicubic:${matrix(m)},setsar=1,`;
    chain += m.kind === 'image' || c.opacity < 100 ? 'format=yuva420p' : 'format=yuv420p';
    if (c.opacity < 100) chain += `,lutyuv=a=val*${num(c.opacity / 100)}`;
    if (m.kind === 'image') chain += `,loop=loop=-1:size=1:start=0,setpts=N/${fps}/TB,trim=end_frame=${p.n}`;
    f.push(`${chain},setpts=PTS+${num(p.off / fps)}/TB[v${i}]`);
    const x = Math.round((W - w) / 2 + c.x), y = Math.round((H - h) / 2 + c.y);
    f.push(`[b${i}][v${i}]overlay=x=${x}:y=${y}:eof_action=repeat:enable='gte(t,${num((p.off - 0.5) / fps)})*lt(t,${num((p.off + p.n - 0.5) / fps)})'[b${i + 1}]`);
  });
  args.push('-filter_complex', f.join(';'), '-map', `[b${chunk.clips.length}]`, '-frames:v', String(frames),
    '-pix_fmt', 'yuv420p', '-f', 'rawvideo', 'pipe:1');
  return args;
}

// 音量が変わるクリップは、音量の変化を波形のファイルにして掛け算する
function gainFile(project, c, p, dir, name) {
  const spf = RATE / project.fps, buf = new Float32Array(Math.round(p.n * spf));
  let g0 = A.gainAt(project, c.orig, p.t);
  for (let f = 0; f < p.n; f++) {
    const g1 = A.gainAt(project, c.orig, p.t + f + 1);
    for (let i = 0; i < spf; i++) buf[f * spf + i] = g0 + ((g1 - g0) * i) / spf;
    g0 = g1;
  }
  const file = path.join(dir, name);
  fs.writeFileSync(file, Buffer.from(buf.buffer));
  return file;
}
// atempo は 1 回で 0.5 倍までなので、もっと遅いときは重ねる
function tempo(s) {
  const l = [];
  for (; s < 0.5; s /= 0.5) l.push('atempo=0.5');
  if (Math.abs(s - 1) > 1e-6) l.push(`atempo=${num(s)}`);
  return l.length ? `${l.join(',')},` : '';
}

// 速度カーブの付いた音を、先に 1 本ずつ作っておく。audioArgs に渡す
async function warpAll(project, dir, track) {
  const made = new Map(), { fps } = project;
  for (const c of usable(project, 'audio')) {
    if (!c.curve) continue;
    const n = last(c) - c.start, from = Math.max(0, c.in - 0.1), file = path.join(dir, `warp-${made.size}.f32`);
    await warpAudio(c.media.path, from, A.srcTime(project, c, n) - from + 0.2, Math.round((n * RATE) / fps), (s) => A.srcTime(project, c, s * fps), file, track);
    made.set(c.id, file);
  }
  return made;
}

function audioArgs(project, chunk, dir, warped) {
  const { fps } = project;
  const spf = RATE / fps;
  const total = Math.round((chunk.b - chunk.a) * spf);
  const args = ['-v', 'error', '-nostdin'];
  let inputs = 0;
  const f = [`anullsrc=r=${RATE}:cl=stereo,atrim=end_sample=${total},aformat=sample_fmts=fltp[a0]`];
  chunk.clips.forEach((c, i) => {
    const p = part(c, chunk, fps);
    const pre = Math.round(p.pre * RATE), n = Math.round(p.n * spf), me = inputs++;
    const ready = warped?.get(c.id); let chain;
    if (ready) {
      args.push('-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-skip_initial_bytes', String(Math.round(p.t * spf) * 8), '-i', ready);
      chain = `[${me}:a:0]aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=end_sample=${n},`;
    } else {
      args.push('-ss', num(p.seek), '-t', num(p.read), '-i', c.media.path);
      chain = `[${me}:a:0]aresample=${RATE}:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,` +
        `atrim=start_sample=${pre},asetpts=PTS-STARTPTS,${tempo(p.speed)}apad,atrim=end_sample=${n},`;
    }
    if (A.gainMoves(project, c.orig)) {
      args.push('-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', gainFile(project, c, p, dir, `gain${chunk.a}-${i}.f32`));
      f.push(`[${inputs++}:a]aformat=sample_fmts=fltp,pan=stereo|c0=c0|c1=c0[g${i}]`, `${chain}aformat=sample_fmts=fltp[s${i}]`);
      chain = `[s${i}][g${i}]amultiply,`;
    } else chain += `volume=${num((c.volume / 100) * A.lvOf(c))},`;
    f.push(`${chain}adelay=delays=${Math.round(p.off * spf)}S:all=1[a${i + 1}]`);
  });
  const n = chunk.clips.length + 1;
  f.push(`${Array.from({ length: n }, (_, i) => `[a${i}]`).join('')}amix=inputs=${n}:duration=first:normalize=0[out]`);
  args.push('-filter_complex', f.join(';'), '-map', '[out]', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', 'pipe:1');
  return args;
}

let nvenc = null;
async function hasNvenc() {
  if (nvenc === null) {
    nvenc = await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=320x240:d=0.1', '-c:v', 'h264_nvenc', '-f', 'null', '-'])
      .then(() => true, () => false);
  }
  return nvenc;
}

// 書き出し用の画面が必要か
const needsCompositor = (project, opt = {}) => {
  const k = FORMATS[opt.format] || FORMATS.mp4, [a, b] = spanOf(project, opt); if (k.sound) return false;
  return (k.alpha && opt.alpha !== false) || planChunks(usable(project, 'video'), b, 8, project, a).some((c) => c.complex);
};
// 書き出す範囲 [始まり, 終わり)
function spanOf(project, opt) {
  const total = totalFrames(project), r = opt.range; if (!r) return [0, total];
  return [Math.max(0, Math.min(total, Math.round(r[0]))), Math.max(0, Math.min(total, Math.round(r[1])))];
}

function check(project, out, opt) {
  const { width, height, fps } = project;
  if (![width, height].every((n) => Number.isInteger(n) && n >= 16 && n <= 7680 && n % 2 === 0)) throw new Error('画面サイズが正しくありません');
  if (!Number.isInteger(fps) || RATE % fps || fps < 1 || fps > 240) throw new Error('フレームレートが正しくありません');
  if (!totalFrames(project)) throw new Error('タイムラインに何もありません');
  const [a, b] = spanOf(project, opt); if (b <= a) throw new Error('選んだ範囲に何もありません');
  if (opt.format === 'gif' && b - a > GIF_MAX * fps) throw new Error(`GIF は ${GIF_MAX} 秒までです。タイムラインで範囲を選んでから書き出してください`);
  for (const m of project.media) {
    if (!project.clips.some((c) => c.mediaId === m.id || c.pics?.includes(m.id))) continue;
    if (path.resolve(m.path).toLowerCase() === path.resolve(out).toLowerCase()) throw new Error('編集中の素材と同じファイルには書き出せません。別の名前にしてください');
    if (!fs.existsSync(m.path)) throw new Error(`素材が見つかりません: ${m.path}`);
  }
}

// MP4 以外のエンコーダーの設定。alpha なら、流れてくるのは透明さの付いた RGBA
function other(kind, project, opt, q, af, alpha) {
  const sound = ['-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', af, '-map', '0:v', '-map', '1:a'], tag = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
  if (kind.ext === 'gif') {
    const w = Math.min(project.width, opt.gifWidth || 480), fps = Math.min(project.fps, opt.gifFps || 15), src = alpha ? '' : 'setparams=colorspace=bt709:range=tv,';
    return ['-filter_complex', `[0:v]${src}fps=${fps},scale=${w}:-1:flags=lanczos,split[a][b];[a]palettegen=reserve_transparent=${alpha ? 1 : 0}:stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a:diff_mode=rectangle${alpha ? ':alpha_threshold=128' : ''}`, '-loop', '0'];
  }
  const vf = (f) => ['-vf', `scale=out_color_matrix=bt709:out_range=tv,format=${f},setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv`];
  if (kind.ext === 'webm') return [...sound, ...vf('yuva420p'), '-c:v', 'libvpx-vp9', '-crf', String(q.crf + 7), '-b:v', '0', '-auto-alt-ref', '0', '-row-mt', '1', '-cpu-used', '4', '-deadline', 'good', ...tag, '-c:a', 'libopus', '-b:a', q.audio];
  return [...sound, ...vf('yuva444p10le'), '-c:v', 'prores_ks', '-profile:v', '4444', '-alpha_bits', '16', '-vendor', 'apl0', ...tag, '-c:a', 'pcm_s16le'];
}

function startExport(project, out, opt = {}, onProgress = () => {}, compose = null) {
  const procs = new Set();
  let canceled = false;
  project = join(project);
  const start = (args, stdio) => {
    const p = spawn(findTool('ffmpeg'), args, { windowsHide: true, stdio });
    p.log = '';
    p.stderr.on('data', (d) => { p.log = (p.log + d).slice(-4000); });
    procs.add(p);
    p.done = new Promise((res, rej) => {
      p.on('error', rej);
      p.on('close', (code) => { procs.delete(p); code === 0 ? res() : rej(new Error(p.log.trim() || `ffmpeg が終了しました (${code})`)); });
    });
    p.done.catch(() => {});
    return p;
  };
  const stopIfCanceled = () => { if (canceled) throw new Error('canceled'); };
  // 子プロセスの出力を dest に流す。dest は閉じない
  const pour = async (args, dest, onBytes, feed) => {
    const p = start(args, [feed ? 'pipe' : 'ignore', 'pipe', 'pipe']);
    p.stdin?.on('error', () => {});
    const fed = feed?.(p.stdin).then(() => p.stdin.end(), (e) => { p.kill(); throw e; });
    fed?.catch(() => {});
    let size = 0;
    for await (const b of p.stdout) {
      size += b.length;
      onBytes?.(b.length);
      if (!dest.write(b)) await new Promise((r) => { const f = () => { dest.off('drain', f); dest.off('close', f); r(); }; dest.on('drain', f); dest.on('close', f); });
      if (dest.destroyed) { p.kill(); break; }
    }
    await fed;
    if (!dest.destroyed) await p.done;
    return size;
  };

  const work = async () => {
    check(project, out, opt);
    const q = QUALITY[opt.quality] || QUALITY.normal, kind = FORMATS[opt.format] || FORMATS.mp4, alpha = !!kind.alpha && opt.alpha !== false;
    const [from, to] = spanOf(project, opt), total = to - from;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cmc-'));
    const tmpOut = path.join(path.dirname(out), `.${path.basename(out, path.extname(out))}.cmc-part.${kind.ext}`);
    try {
      const af = path.join(dir, 'audio.f32');
      const as = fs.createWriteStream(af);
      const aTotal = total / project.fps * RATE * 8;
      let aDone = 0;
      onProgress({ phase: 'audio', ratio: 0 });
      if (!kind.mute) await D.listen(project, (m) => peaks(m.path)); // 声に合わせて曲を下げるものがあれば、声の出ているところを調べる
      stopIfCanceled();
      const warped = kind.mute ? null : await warpAll(project, dir, (p) => { procs.add(p); p.done = new Promise((r) => p.on('close', () => { procs.delete(p); r(); })); });
      for (const ch of kind.mute ? [] : planChunks(usable(project, 'audio'), to, 24, null, from)) {
        stopIfCanceled();
        await pour(audioArgs(project, ch, dir, warped), as, (n) => { aDone += n; onProgress({ phase: 'audio', ratio: 0.1 * Math.min(1, aDone / aTotal) }); });
      }
      await new Promise((r, j) => { as.on('error', j); as.end(r); });
      stopIfCanceled();

      if (kind.sound) {
        const enc = start(['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', af, ...(kind.ext === 'wav' ? ['-c:a', 'pcm_s16le'] : ['-c:a', 'libmp3lame', '-b:a', opt.quality === 'small' ? '128k' : opt.quality === 'high' ? '320k' : '192k']), tmpOut], ['ignore', 'ignore', 'pipe']);
        await enc.done; stopIfCanceled();
        fs.renameSync(tmpOut, out); onProgress({ phase: 'done', ratio: 1 });
        return { path: out, encoder: kind.ext.toUpperCase() };
      }
      const gpu = kind.ext === 'mp4' && opt.encoder !== 'cpu' && await hasNvenc();
      const enc = start(['-v', 'error', '-y',
        '-f', 'rawvideo', '-pix_fmt', alpha ? 'rgba' : 'yuv420p', '-s', `${project.width}x${project.height}`, '-r', String(project.fps), '-i', 'pipe:0',
        ...(kind.ext === 'mp4' ? ['-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', af, '-map', '0:v', '-map', '1:a',
        // 流し込む映像は BT.709 だと宣言する（ないと ffmpeg が余計な色変換を入れて色がずれる）
        '-vf', 'setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv',
        ...(gpu ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', String(q.cq), '-b:v', '0']
          : ['-c:v', 'libx264', '-preset', 'medium', '-crf', String(q.crf)]),
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
        '-c:a', 'aac', '-b:a', q.audio, '-movflags', '+faststart'] : other(kind, project, opt, q, af, alpha)), tmpOut], ['pipe', 'ignore', 'pipe']);
      enc.stdin.on('error', () => {}); // エンコーダーが落ちた理由は enc.done で受け取る
      const frameSize = project.width * project.height * (alpha ? 4 : 1.5);
      const t0 = Date.now();
      let done = 0;
      for (const ch of planChunks(usable(project, 'video'), to, 8, project, from)) {
        stopIfCanceled(); if (alpha) ch.complex = true;
        if (ch.complex && !compose) throw new Error('この内容の書き出しには合成用の画面が必要です');
        // 合成処理が yuv420p を直接作れるときは、そのままエンコーダーへ
        const count = (n) => {
          done += n;
          const frame = done / frameSize;
          onProgress({ phase: 'video', ratio: 0.1 + 0.89 * (frame / total), frame: Math.floor(frame), total, speed: frame / project.fps / Math.max(0.001, (Date.now() - t0) / 1000) });
        };
        const env = { project, alpha, chunk: ch, start, part, frameArgs, stopIfCanceled };
        if (ch.complex && (alpha || project.width % 4 === 0)) { await compose({ ...env, stdin: enc.stdin, yuv: !alpha, count }); if (enc.stdin.destroyed) break; continue; }
        const args = ch.complex ? ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${project.width}x${project.height}`, '-r', String(project.fps), '-i', 'pipe:0',
          '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-f', 'rawvideo', 'pipe:1'] : videoArgs(project, ch);
        const size = await pour(args, enc.stdin, count, ch.complex ? (stdin) => compose({ ...env, stdin }) : null);
        if (enc.stdin.destroyed) break;
        if (size !== frameSize * (ch.b - ch.a)) throw new Error('映像の合成が途中で終わりました');
      }
      enc.stdin.end();
      await enc.done;
      stopIfCanceled();
      fs.renameSync(tmpOut, out);
      onProgress({ phase: 'done', ratio: 1 });
      return { path: out, encoder: kind.ext === 'mp4' ? (gpu ? 'NVENC' : 'x264') : kind.ext.toUpperCase() };
    } finally {
      for (const p of procs) p.kill();
      await Promise.allSettled([...procs].map((p) => p.done));
      fs.rmSync(tmpOut, { force: true, maxRetries: 5 });
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    }
  };
  return {
    promise: work().catch((e) => { throw canceled ? new Error('canceled') : e; }),
    cancel() { canceled = true; for (const p of procs) p.kill(); },
  };
}

module.exports = { FORMATS, needsCompositor, startExport, planChunks, totalFrames, usable, audioArgs, warpAll };
