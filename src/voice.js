// 読み上げ。VOICEVOX と、同じ作りの API を持つエンジン、Windows に入っている声を使う
const { spawn, execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const aques = require('./aques');

// VOICEVOX 互換のエンジンは、ここに 1 行足せば増やせる: [id, 名前, ポート, 探す場所]
const ENGINES = [
  ['voicevox', 'VOICEVOX', 50021, [['LOCALAPPDATA', 'Programs/VOICEVOX/vv-engine'], ['APPDATA', 'voicevox/vvpp-engines/*']]],
  ['aivis', 'AivisSpeech', 10101, [['LOCALAPPDATA', 'Programs/AivisSpeech/AivisSpeech-Engine'], ['ProgramFiles', 'AivisSpeech/AivisSpeech-Engine']]],
  ['coeiroink', 'COEIROINK (v1)', 50031, []],
  ['sharevox', 'SHAREVOX', 50025, [['LOCALAPPDATA', 'Programs/sharevox/sharevox_engine']]],
  ['lmroid', 'LMROID', 49973, []],
  ['itvoice', 'ITVOICE', 49540, []],
].map(([id, name, port, dirs]) => ({ id, name, port, dirs, url: `http://127.0.0.1:${port}` }));
// 本人が足したエンジン。[{ id, name, url, exe }]
let own = [];
const setOwn = (l) => { own = l.map((e) => ({ dirs: [], ...e, port: new URL(e.url).port || 80 })); };
const engines = () => [...ENGINES, ...own];
const started = new Map(); // このアプリが起動したエンジン

function exeOf(e) {
  if (e.exe) return fs.existsSync(e.exe) ? e.exe : null;
  for (const [env, rel] of e.dirs) {
    if (!process.env[env]) continue;
    let dir = path.join(process.env[env], rel.replace(/\/\*$/, '')), list = [dir];
    if (rel.endsWith('*')) try { list = fs.readdirSync(dir).filter((n) => n.startsWith('VOICEVOX_Engine')).sort().reverse().map((n) => path.join(dir, n)); } catch { list = []; }
    for (const d of list) if (fs.existsSync(path.join(d, 'run.exe'))) return path.join(d, 'run.exe');
  }
  return null;
}
async function get(url, ms, opt) {
  const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`音声エンジンがエラーを返しました (${r.status}) ${(await r.text()).slice(0, 200)}`);
  return r;
}

// PowerShell に渡す値は base64 の JSON で標準入力から（文字がコマンドとして解釈されない）
function powershell(script, input) {
  return new Promise((resolve, reject) => {
    const src = `$ErrorActionPreference='Stop';[Console]::OutputEncoding=[Text.Encoding]::UTF8;$j=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd()))|ConvertFrom-Json;Add-Type -AssemblyName System.Speech;$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;${script}`;
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(src, 'utf16le').toString('base64')], { windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { err += d; });
    p.on('error', reject);
    p.on('close', (c) => (c ? reject(new Error(`Windows の声を使えません: ${err.slice(0, 200)}`)) : resolve(out)));
    p.stdin.end(Buffer.from(JSON.stringify(input)).toString('base64'));
  });
}
let winVoices;
const windowsVoices = () => (winVoices ||= powershell('$s.GetInstalledVoices()|?{$_.Enabled}|%{$_.VoiceInfo.Name+"|"+$_.VoiceInfo.Culture.Name}', {})
  .then((t) => t.split(/\r?\n/).filter(Boolean).map((l) => l.split('|')).sort((a, b) => b[1].startsWith('ja') - a[1].startsWith('ja')).map(([id, lang]) => ({ name: id.replace(/^Microsoft | Desktop$/g, ''), styles: [{ id, name: lang }] })))
  .catch(() => { winVoices = null; return []; }));

async function list() {
  const all = await Promise.all(engines().map(async (e) => {
    try {
      const sp = await (await get(`${e.url}/speakers`, 1500)).json();
      return { id: e.id, name: e.name, running: true, voices: sp.map((s) => ({ name: s.name, styles: s.styles.filter((t) => !/sing|frame_decode/.test(t.type || '')).map((t) => ({ id: String(t.id), name: t.name })) })).filter((s) => s.styles.length) };
    } catch { return { id: e.id, name: e.name, running: false, canStart: !!exeOf(e), voices: [] }; }
  }));
  const yukkuri = aques.voices(); if (yukkuri?.length) all.push({ id: aques.ID, name: aques.NAME, label: 'ゆっくり（AquesTalkPlayer）', running: true, voices: yukkuri });
  const win = await windowsVoices();
  if (win.length) all.push({ id: 'windows', name: 'Windows の声', running: true, voices: win });
  return all.filter((e) => e.running || e.canStart);
}

async function start(id) {
  const e = engines().find((k) => k.id === id), exe = e && exeOf(e);
  if (!exe) throw new Error('音声エンジンが見つかりません');
  if (!started.has(id)) {
    const p = spawn(exe, ['--host', '127.0.0.1', '--port', String(e.port)], { cwd: path.dirname(exe), windowsHide: true, stdio: 'ignore' });
    started.set(id, p);
    p.on('error', () => started.delete(id)); p.on('exit', () => started.delete(id));
  }
  for (const until = Date.now() + 90000; Date.now() < until;) {
    try { await get(`${e.url}/version`, 1000); return; } catch { /* 起動するまで待つ */ }
    if (!started.has(id)) throw new Error(`${e.name} を起動できませんでした`);
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`${e.name} の起動に時間がかかりすぎています`);
}
// このアプリが起動したエンジンだけを止める
function stop() { for (const p of started.values()) try { execFileSync('taskkill', ['/pid', String(p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch { /* もう止まっている */ } started.clear(); }

const clamp = (v, a, b, d) => (Number.isFinite(Number(v)) ? Math.min(b, Math.max(a, Number(v))) : d);
// 同じ内容なら前に作った音声を使う。戻り値は wav の場所
async function synth(o, dir) {
  const q = { engine: String(o.engine), voice: String(o.voice), speed: clamp(o.speed ?? 1, 0.5, 2, 1), pitch: clamp(o.pitch ?? 0, -0.15, 0.15, 0), inton: clamp(o.inton ?? 1, 0, 2, 1),
    // 字幕の改行では区切らずに読む
    text: String(o.text || '').replace(/([\x21-\x7e])\s*\n\s*(?=[\x21-\x7e])/g, '$1 ').replace(/\s*\n\s*/g, '').trim().slice(0, 2000) };
  if (!q.text) throw new Error('読み上げる文字がありません');
  const out = path.join(dir, `${crypto.createHash('sha1').update(JSON.stringify(q)).digest('hex').slice(0, 20)}.wav`);
  if (fs.existsSync(out)) return out;
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${out}.${crypto.randomUUID()}.part`;
  if (q.engine === aques.ID) await aques.synth(q, tmp);
  else if (q.engine === 'windows') {
    const esc = q.text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`), pct = Math.round(q.pitch * 300);
    await powershell('$s.SelectVoice($j.voice);$s.Rate=[int]$j.rate;$s.SetOutputToWaveFile($j.out);$s.SpeakSsml("<speak version=\'1.0\' xmlns=\'http://www.w3.org/2001/10/synthesis\' xml:lang=\'"+$s.Voice.Culture.Name+"\'>"+$j.ssml+"</speak>");$s.Dispose()',
      { voice: q.voice, rate: Math.round(10 * Math.log(q.speed) / Math.log(3)), out: tmp, ssml: pct ? `<prosody pitch="${pct > 0 ? '+' : ''}${pct}%">${esc}</prosody>` : esc });
  } else {
    const e = engines().find((k) => k.id === q.engine);
    if (!e) throw new Error('この声の音声エンジンが登録されていません（「連携 → 読み上げソフトを足す」で足せます）');
    try {
      const s = `speaker=${encodeURIComponent(q.voice)}`;
      const query = await (await get(`${e.url}/audio_query?text=${encodeURIComponent(q.text)}&${s}`, 60000, { method: 'POST' })).json();
      Object.assign(query, { speedScale: q.speed, pitchScale: q.pitch, intonationScale: q.inton });
      const r = await get(`${e.url}/synthesis?${s}`, 300000, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(query) });
      fs.writeFileSync(tmp, Buffer.from(await r.arrayBuffer()));
    } catch (x) { throw x.cause ? new Error(`${e.name} につながりません。起動してから試してください`) : x; }
  }
  fs.renameSync(tmp, out);
  return out;
}
// 足す前に、つながるか・同じ方式かを確かめる。戻り値は話し手の数
async function test(url) {
  let l; try { l = await (await get(`${url}/speakers`, 4000)).json(); } catch { throw new Error('つながりません。ソフトを起動して、場所とポートを確かめてください'); }
  if (!Array.isArray(l) || !l[0]?.styles) throw new Error('VOICEVOX と同じ方式のソフトではないようです');
  return l.length;
}
module.exports = { list, start, stop, synth, setOwn, test };
