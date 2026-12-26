// 速さが途中で変わる音を作る（速度カーブ）。声の高さは変えず、出力の時刻 → 素材の時刻の対応にぴったり合わせる
// 短い区切りを重ねてつなぐ（WSOLA）。つなぐ場所は、前の区切りの続きといちばん波の形が合うところを選ぶ
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const { findTool } = require('./media');
const RATE = 48000, N = 2048, H = N / 2, S = 480, SKIP = 4;
const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));

function stretch(x, frames, at) { // x: 左右交互の音、frames: 出力の長さ、at(出力の番号) → 素材の番号
  const len = x.length / 2, out = new Float32Array(frames * 2), mono = new Float32Array(len); let prev = null;
  for (let i = 0; i < len; i++) mono[i] = x[i * 2] + x[i * 2 + 1];
  for (let j = 0; j * H - H < frames; j++) {
    const goal = Math.round(at(j * H)) - H, next = prev === null ? goal : prev + H; let best = goal;
    if (Math.abs(next - goal) <= 2) best = next;
    else if (prev !== null) {
      let top = -Infinity;
      for (let d = -S; d <= S; d += SKIP) {
        let dot = 0, e = 1e-9; const a = goal + d;
        for (let i = 0; i < H; i += SKIP) { const p = mono[a + i] || 0; dot += p * (mono[next + i] || 0); e += p * p; }
        const s = dot / Math.sqrt(e); if (s > top + 1e-9) { top = s; best = a; }
      }
    }
    const o = j * H - H;
    for (let i = Math.max(0, -o); i < N && o + i < frames; i++) { const k = best + i; if (k < 0 || k >= len) continue; out[(o + i) * 2] += x[k * 2] * win[i]; out[(o + i) * 2 + 1] += x[k * 2 + 1] * win[i]; }
    prev = best;
  }
  return out;
}
// file の from 秒から secs 秒を読み、frames 個の音にして out へ書く。at(秒) → 素材の秒
async function warpAudio(file, from, secs, frames, at, out, track) {
  const p = spawn(findTool('ffmpeg'), ['-v', 'error', '-nostdin', '-ss', String(from), '-t', String(secs), '-i', file, '-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0', '-ac', '2', '-ar', String(RATE), '-f', 'f32le', 'pipe:1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  track?.(p); let log = ''; p.stderr.on('data', (d) => { log = (log + d).slice(-2000); });
  const code = new Promise((res, rej) => { p.on('error', rej); p.on('close', res); }), bufs = [];
  for await (const b of p.stdout) bufs.push(b);
  if (await code) throw new Error(log.trim() || '音を読み込めません');
  const all = Buffer.concat(bufs), x = new Float32Array(all.buffer.slice(all.byteOffset, all.byteOffset + (all.length - (all.length % 8))));
  const y = stretch(x, frames, (i) => (at(i / RATE) - from) * RATE);
  fs.writeFileSync(out, Buffer.from(y.buffer));
}
module.exports = { stretch, warpAudio };
