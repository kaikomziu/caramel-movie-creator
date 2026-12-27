// ゆっくりの声。本人が入れた公式アプリ「AquesTalkPlayer」を、画面を出さずに呼び出す（引数は公式のマニュアルのとおり）
// 声の本体は再配布が禁止されているので、CMC には入れない。ほかのソフトに付いている DLL も使わない（使う許しは、ソフトごとに要る）
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { run } = require('./media');

const EXE = 'AquesTalkPlayer.exe', ID = 'aquestalk', NAME = 'AquesTalkPlayer';
let chosen = null; // 本人が選んだ場所
const setExe = (f) => { chosen = f || null; };

// よく置かれる所だけを見る: ○○/aquestalkplayer*/（aquestalkplayer/）AquesTalkPlayer.exe
function places() {
  const home = os.homedir(), l = ['Desktop', 'Downloads', 'Documents'].map((d) => path.join(home, d));
  for (const k of ['LOCALAPPDATA', 'ProgramFiles', 'ProgramFiles(x86)']) if (process.env[k]) l.push(k === 'LOCALAPPDATA' ? path.join(process.env[k], 'Programs') : process.env[k]);
  return l;
}
function find(dirs = places()) {
  if (chosen) return fs.existsSync(chosen) ? chosen : null;
  for (const dir of dirs) {
    let l; try { l = fs.readdirSync(dir).filter((n) => /^aquestalkplayer/i.test(n)); } catch { continue; }
    for (const n of l) for (const f of [path.join(dir, n, EXE), path.join(dir, n, 'aquestalkplayer', EXE)]) if (fs.existsSync(f)) return f;
  }
  return null;
}

// プリセット（Shift_JIS の CSV）: 名前, 棒読み, エンジン, 声種, …, メモ
function parsePresets(buf) {
  return new TextDecoder('shift_jis').decode(buf).split(/\r?\n/).slice(1).map((l) => [...l.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] ?? m[2] ?? '').replace(/""/g, '"')))
    .filter((r) => r[0] && r.length >= 4).map((r) => ({ name: r[0], styles: [{ id: r[0], name: r[10] || r[2] }] }));
}
function voices() {
  const exe = find(); if (!exe) return null;
  try { return parsePresets(fs.readFileSync(path.join(path.dirname(exe), 'AquesTalkPlayer.preset'))); } catch { return []; }
}

// 絵文字と " があると、そこで読むのをやめてしまうので取りのぞく
const clean = (t) => t.replace(/[\u{10000}-\u{10ffff}\ufe0f\u200d]/gu, '').replace(/["\u0000-\u001f]/g, ' ').trim();
const WHY = { 2021: 'この名前の声が見つかりません。AquesTalkPlayer のプリセットを確かめてください' };

// 速さと高さは、できた音を ffmpeg で変える（プリセットは本人のものなので書き換えない）
function filterOf(speed, pitch, rate) {
  const k = 1 + pitch * 3, t = speed / k, l = [];
  if (Math.abs(k - 1) > 1e-6) l.push(`asetrate=${Math.round(rate * k)}`);
  l.push('aresample=44100');
  if (Math.abs(t - 1) > 1e-6) l.push(...(t < 0.5 ? [Math.sqrt(t), Math.sqrt(t)] : [t]).map((v) => `atempo=${v.toFixed(6)}`));
  return l.join(',');
}
async function synth(q, out) {
  const exe = find(), text = clean(q.text);
  if (!exe) throw new Error('AquesTalkPlayer が見つかりません（「連携 → ゆっくりの声を使う」で場所を選べます）');
  if (!text) throw new Error('読み上げる文字がありません');
  const raw = `${out}.wav`;
  try {
    await new Promise((ok, no) => execFile(exe, ['/P', q.voice, '/T', text, '/W', raw], { cwd: path.dirname(exe), windowsHide: true, timeout: 60000 }, (e) => (e ? no(new Error(WHY[e.code] || `AquesTalkPlayer で声を作れませんでした（${e.killed ? '時間切れ' : e.code}）`)) : ok())));
    if (!fs.existsSync(raw) || fs.statSync(raw).size < 1000) throw new Error('この文字は、ゆっくりの声では読めません');
    if (q.speed === 1 && !q.pitch) { fs.renameSync(raw, out); return; }
    const rate = fs.readFileSync(raw).readUInt32LE(24);
    await run('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-af', filterOf(q.speed, q.pitch, rate), '-c:a', 'pcm_s16le', '-f', 'wav', out]);
  } finally { fs.rmSync(raw, { force: true }); }
}
module.exports = { ID, NAME, find, setExe, voices, synth, parsePresets, clean, filterOf };
