// 自動字幕。ffmpeg に入っている whisper で、タイムラインの声を文字にする（PC の中だけで動く）
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { findTool, run } = require('./media');
const { usable, planChunks, totalFrames, audioArgs, warpAll } = require('./exporter');

// 認識データ。中身が変わらないように版（コミット）とハッシュを決めておく
const W = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/';
const MODELS = {
  turbo: { label: '高精度', name: 'ggml-large-v3-turbo-q5_0.bin', size: 574041195, sha: '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2', url: W },
  small: { label: '軽い', name: 'ggml-small-q5_1.bin', size: 190085487, sha: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb', url: W },
};
let dir, abort = null, proc = null;
const init = (d) => { dir = d; };
const have = (m) => { try { return fs.statSync(path.join(dir, m.name)).size === m.size; } catch { return false; } };
const models = () => Object.entries(MODELS).map(([id, m]) => ({ id, label: m.label, size: m.size, ready: have(m) }));

async function download(id, onProgress) {
  if (abort) throw new Error('すでにダウンロードしています');
  const list = [MODELS[id]].filter((m) => !have(m)), total = list.reduce((n, m) => n + m.size, 0);
  let done = 0;
  abort = new AbortController();
  fs.mkdirSync(dir, { recursive: true });
  try {
    for (const m of list) {
      const part = path.join(dir, `${m.name}.part`), h = crypto.createHash('sha256'), fd = await fs.promises.open(part, 'w');
      try {
        const r = await fetch(m.url + m.name, { signal: abort.signal });
        if (!r.ok) throw new Error(`ダウンロードできませんでした（${r.status}）`);
        for await (const b of r.body) { h.update(b); await fd.write(b); done += b.length; onProgress({ phase: 'download', ratio: done / total }); }
        await fd.close();
        if (h.digest('hex') !== m.sha) throw new Error('ダウンロードしたデータが壊れています。もう一度試してください');
        fs.renameSync(part, path.join(dir, m.name));
      } catch (e) { await fd.close().catch(() => {}); fs.rmSync(part, { force: true }); throw e; }
    }
  } catch (e) {
    if (abort.signal.aborted) throw new Error('canceled');
    throw e.message === 'fetch failed' || e.message === 'terminated' ? new Error('ダウンロードできませんでした。ネットの接続を確かめてください') : e;
  } finally { abort = null; }
}

// 長い文は、読点などで分けて、文字数に合わせて時間を割りふる
function splitLong(s, max = 36) {
  if (s.text.length <= max) return [s];
  const parts = s.text.match(/[^、。！？!?,.\s]+[、。！？!?,.\s]*/g) || [s.text], rows = [];
  for (const t of parts) { if (rows.length && (rows.at(-1) + t).trim().length <= max) rows[rows.length - 1] += t; else rows.push(t); }
  const len = rows.reduce((n, t) => n + t.length, 0);
  let at = s.start;
  return rows.map((t) => { const start = at; at += ((s.end - s.start) * t.length) / len; return { start, end: at, text: t.trim() }; }).filter((k) => k.text);
}
// ---- 声のあるところだけを、whisper が 1 回に聞ける 30 秒ずつに詰める
// 1 回の時間は声の長さによらずほぼ同じなので、詰めるほど速い。無音を聞かせると、言っていない文が出るのも防げる
const RATE = 16000, WIN = 30, STEP = RATE / 50, GAP = 0.8;
function plan(pcm) {
  const n = Math.ceil(pcm.length / STEP), lv = new Float32Array(n);
  for (let i = 0; i < n; i++) { let m = 0; for (let k = i * STEP; k < Math.min(pcm.length, (i + 1) * STEP); k++) m = Math.max(m, Math.abs(pcm[k])); lv[i] = m / 32768; }
  // うしろで鳴り続けている音楽や雑音は、声とみなさない（静かなほうから 1 割の大きさを、背景の音とする）
  const by = Float32Array.from(lv).sort(), loud = by[Math.floor(n * 0.95)] || 0, th = Math.max(0.004, loud * 0.02, Math.min(loud * 0.3, by[Math.floor(n * 0.1)] * 2.5));
  // 音のある区間。短い切れ目はつなげ、前後に少し余裕を持たせる
  const runs = [], g = (GAP * 50) / 2;
  for (let i = 0; i < n; i++) if (lv[i] >= th) { const a = Math.max(0, i - g / 2), b = Math.min(n, i + 1 + g / 2); if (runs.length && a <= runs.at(-1)[1]) runs.at(-1)[1] = b; else runs.push([a, b]); }
  const wins = [];
  let cur = null;
  const room = () => (cur ? (WIN - 1) * 50 - cur.len : 0);
  const open = () => { cur = { len: 0, parts: [] }; wins.push(cur); };
  for (let [a, b] of runs) {
    if (!cur || (b - a > room() && cur.len > 50 * 8)) open();
    while (b - a > room()) { // 切れ目のない音は、終わりのほうのいちばん静かなところで分ける
      const end = a + room(); let q = end;
      for (let i = Math.max(a + 1, end - 50 * 6); i < end; i++) if (lv[i] < lv[q] || q === end) q = i;
      cur.parts.push({ at: cur.len, a, b: q }); cur.len += q - a; a = q; open();
    }
    cur.parts.push({ at: cur.len, a, b }); cur.len += b - a + g / 2;
  }
  return { wins: wins.filter((w) => w.parts.length), lv, th };
}
// 1 つにまとめられた文を、声の間で分ける。文字数と声の長さの割合が合う組み合わせのうち、いちばん細かいものを選ぶ
function align(text, blocks) {
  const all = [[text, blocks[0][0], blocks.at(-1)[1]]], ss = text.match(/[^。！？!?]+[。！？!?]*/g) || [text], S = ss.length, B = blocks.length;
  if (S < 2 || B < 2 || S * B > 2000) return all;
  const sum = (l, f) => l.reduce((n, k) => n + f(k), 0), chars = (t) => t.replace(/[、。！？!?\s]/g, '').length + 1, dur = (k) => k[1] - k[0], rate = sum(ss, chars) / sum(blocks, dur);
  const best = Array.from({ length: S + 1 }, () => Array(B + 1).fill(null)); best[0][0] = { n: 0, cost: 0 };
  for (let i = 1; i <= S; i++) for (let j = 1; j <= B; j++) for (let x = 0; x < i; x++) for (let y = 0; y < j; y++) {
    const from = best[x][y]; if (!from) continue;
    const off = Math.abs(Math.log(sum(ss.slice(x, i), chars) / sum(blocks.slice(y, j), dur) / rate)), n = from.n + 1, cost = from.cost + off;
    if (off < 0.9 && (!best[i][j] || n > best[i][j].n || (n === best[i][j].n && cost < best[i][j].cost))) best[i][j] = { n, cost, x, y };
  }
  if (!best[S][B]) return all;
  const out = [];
  for (let i = S, j = B; i;) { const k = best[i][j]; out.unshift([ss.slice(k.x, i).join('').trim(), blocks[k.y][0], blocks[j - 1][1]]); [i, j] = [k.x, k.y]; }
  return out;
}
// whisper の結果（1 行に 1 つの JSON。時刻はミリ秒）を、元の時刻に戻す。記号だけの行や、音のないところの文は捨てる
function parse(text, { wins, lv, th }) {
  const out = [];
  for (const l of text.split(/\r?\n/)) {
    let k; try { k = JSON.parse(l); } catch { continue; }
    const t = String(k.text || '').trim(), w = Math.floor(k.start / 1000 / WIN + 1e-6), win = wins[w];
    if (!win || !t || /^[\s♪♫・…。、.,\-]*$/.test(t) || /^[（(［\[【*][^）)］\]】*]*[）)］\]】*]$/.test(t)) continue;
    let s = k.start / 20 - w * WIN * 50;
    const e = Math.min(win.len, k.end / 20 - w * WIN * 50);
    // 早すぎて前の文の終わりにかかっているときは、間をはさんだ次の声からにして、前の文を終わりまで延ばす
    const i0 = win.parts.findLastIndex((p) => p.at <= s), old = win.parts[i0], next = win.parts[i0 + 1];
    if (old && next && s - old.at > 10 && next.at - s <= 40 && next.a - old.b >= 25 && e - next.at > next.at - s) {
      const p = out.at(-1);
      if (p && p.end * 50 > old.a && p.end * 50 < old.b) p.end = old.b / 50;
      s = next.at;
    }
    const blocks = []; // 重なっている区間のうち、実際に音のあるところ。0.5 秒以上の間で分ける
    for (const p of win.parts) {
      const x = p.a + Math.max(0, s - p.at), y = Math.min(p.b, p.a + e - p.at);
      for (let i = Math.floor(x); i < y; i++) if (lv[i] >= th) { if (blocks.length && i - blocks.at(-1)[1] < 25) blocks.at(-1)[1] = i + 1; else blocks.push([i, i + 1]); }
    }
    if (!blocks.length) continue;
    // whisper の時刻は 0.5 秒ほど遅れることがあるので、近くに声の出だしがあれば、そこにそろえる
    const run = win.parts.find((p) => p.a <= blocks[0][0] && blocks[0][0] < p.b);
    if (run) { let i = run.a; while (lv[i] < th) i++; if (blocks[0][0] - i <= 35 && (!out.length || out.at(-1).end * 50 <= i + 5)) blocks[0][0] = i; }
    for (const [text, a0, b0] of align(t, blocks)) {
      const a = Math.max(out.length ? out.at(-1).end * 50 : 0, a0 - 3), b = Math.max(b0, a + 15) + 5;
      if (out.length && out.at(-1).text === text && a / 50 - out.at(-1).end < 0.5) { out.at(-1).end = b / 50; continue; } // 同じ文のくり返し
      out.push({ start: a / 50, end: b / 50, text });
    }
  }
  out.forEach((k, i) => { if (out[i + 1]) k.end = Math.min(k.end, Math.max(k.start + 0.1, out[i + 1].start)); });
  return out.flatMap((k) => splitLong(k));
}

// 子プロセスに流す。相手が終わっていたら false
async function put(p, b) {
  if (p.exitCode !== null || p.stdin.destroyed) return false;
  if (!p.stdin.write(b)) await Promise.race([new Promise((r) => { p.stdin.once('drain', r); }), p.done.catch(() => {})]);
  return p.exitCode === null && !p.stdin.destroyed;
}

// project のうち ids のクリップの声を文字にする。時刻はタイムラインの秒
async function transcribe(project, ids, { model, lang }, onProgress) {
  if (proc) throw new Error('すでに文字起こし中です');
  const m = MODELS[model];
  if (!m || !have(m)) throw new Error('認識データがありません');
  if (!/^(auto|[a-z]{2})$/.test(lang)) throw new Error('言語が正しくありません');
  const own = proc = { stop: false, kids: new Set() };
  const out = `out-${process.pid}-${Date.now()}.json`, work = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'cmc-cap-'));
  try {
    if (!/\bwhisper\b/.test(await run('ffmpeg', ['-hide_banner', '-filters']))) throw new Error('この ffmpeg には文字起こしの機能がありません。新しいものに入れ替えてください（winget upgrade Gyan.FFmpeg）');
    // 音量や切り替えに左右されないように、声だけをそのままの大きさで聞かせる
    const clips = project.clips.filter((c) => ids.includes(c.id)), from = Math.min(...clips.map((c) => c.start));
    const p = { ...project, hidden: [], clips: clips.map((c) => ({ ...c, start: c.start - from, volume: 100, keys: {}, tin: null, tout: null })) };
    const total = totalFrames(p), bytes = (total / p.fps) * 48000 * 8;
    const start = (args, stdio, cwd) => {
      const k = spawn(findTool('ffmpeg'), args, { windowsHide: true, stdio, cwd });
      let log = ''; k.stderr.on('data', (d) => { log = (log + d).slice(-3000); });
      own.kids.add(k);
      k.done = new Promise((res, rej) => { k.on('error', rej); k.on('close', (c) => { own.kids.delete(k); c === 0 ? res() : rej(new Error(log.trim().split('\n').slice(-3).join('\n') || `ffmpeg が終了しました (${c})`)); }); });
      k.done.catch(() => {});
      return k;
    };
    // 1. 声を 16kHz のモノラルにまとめる
    const conv = start(['-v', 'error', '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', 'pipe:0', '-ar', String(RATE), '-ac', '1', '-f', 's16le', 'pipe:1'], ['pipe', 'pipe', 'pipe']), bufs = [];
    conv.stdin.on('error', () => {}); conv.stdout.on('data', (b) => bufs.push(b));
    let fed = 0;
    const warped = await warpAll(p, work, (k) => { own.kids.add(k); k.done = new Promise((r) => k.on('close', () => { own.kids.delete(k); r(); })); });
    for (const ch of planChunks(usable(p, 'audio'), total, 24)) {
      if (own.stop) throw new Error('canceled');
      const a = start(audioArgs(p, ch, work, warped), ['ignore', 'pipe', 'pipe']);
      for await (const b of a.stdout) { fed += b.length; if (!await put(conv, b)) { a.kill(); break; } onProgress({ phase: 'listen', ratio: 0.08 * Math.min(1, fed / bytes) }); }
      if (conv.exitCode === null) await a.done;
    }
    conv.stdin.end(); await conv.done;
    const raw = Buffer.concat(bufs), pcm = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + (raw.length & ~1))), todo = plan(pcm);
    if (!todo.wins.length) return [];
    // 2. 詰めた声を聞かせる
    const go = async (gpu) => {
      fs.rmSync(path.join(dir, out), { force: true });
      // パスの記号で困らないように、認識データのフォルダで動かして名前だけを渡す。asetnsamples は 30 秒ちょうどで区切るため
      const w = start(['-v', 'error', '-f', 's16le', '-ar', String(RATE), '-ac', '1', '-i', 'pipe:0', '-af',
        `asetnsamples=n=1600,whisper=model=${m.name}:language=${lang}:queue=${WIN}:use_gpu=${gpu ? 1 : 0}:format=json:destination=${out}`, '-f', 'null', '-'], ['pipe', 'ignore', 'pipe'], dir);
      w.stdin.on('error', () => {});
      for (const [i, win] of todo.wins.entries()) {
        const buf = new Int16Array(WIN * RATE);
        for (const q of win.parts) buf.set(pcm.subarray(q.a * STEP, q.b * STEP), q.at * STEP);
        if (!await put(w, Buffer.from(buf.buffer))) break;
        onProgress({ phase: 'listen', ratio: 0.08 + 0.92 * (i / todo.wins.length) });
      }
      w.stdin.end();
      await w.done;
      return parse(fs.existsSync(path.join(dir, out)) ? fs.readFileSync(path.join(dir, out), 'utf8') : '', todo);
    };
    let got;
    try { got = await go(true); } catch (e) { if (own.stop) throw e; got = await go(false); } // GPU で動かないときは CPU で
    const at = from / project.fps, end = at + total / project.fps;
    return got.map((k) => ({ ...k, start: Math.min(end, k.start + at), end: Math.min(end, k.end + at) })).filter((k) => k.end > k.start);
  } catch (e) { throw own.stop ? new Error('canceled') : e; } finally {
    proc = null;
    fs.rmSync(path.join(dir, out), { force: true, maxRetries: 3 });
    fs.rmSync(work, { recursive: true, force: true });
  }
}
function cancel() { abort?.abort(); if (proc) { proc.stop = true; for (const k of proc.kids) k.kill(); } }
module.exports = { init, models, download, transcribe, cancel, parse, plan, splitLong };
