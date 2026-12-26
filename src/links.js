// ほかのソフトとのつながり: 外部ソフトで開く・ファイルの変化を見つける・フォルダーの見張り
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { kindOf } = require('./media');

// 外部ソフトは、ここに 1 行足せば増やせる: [id, 名前, 開ける種類, 探す場所（* は 1 つのフォルダー名の一部）]
const APPS = [
  ['krita', 'Krita', ['image'], ['ProgramFiles/Krita (x64)/bin/krita.exe']],
  ['csp', 'CLIP STUDIO PAINT', ['image'], ['ProgramFiles/CELSYS/CLIP STUDIO */CLIP STUDIO PAINT/CLIPStudioPaint.exe']],
  ['photoshop', 'Photoshop', ['image'], ['ProgramFiles/Adobe/Adobe Photoshop */Photoshop.exe']],
  ['gimp', 'GIMP', ['image'], ['ProgramFiles/GIMP 3/bin/gimp-3.exe', 'ProgramFiles/GIMP 2/bin/gimp-2.10.exe']],
  ['paintnet', 'Paint.NET', ['image'], ['ProgramFiles/paint.net/paintdotnet.exe']],
  ['audacity', 'Audacity', ['audio'], ['ProgramFiles/Audacity/Audacity.exe']],
  ['reaper', 'REAPER', ['audio', 'video'], ['ProgramFiles/REAPER (x64)/reaper.exe', 'ProgramFiles/REAPER/reaper.exe']],
];
function findExe(rel) {
  const [env, ...parts] = rel.split('/');
  if (!process.env[env]) return null;
  let dirs = [process.env[env]];
  for (const q of parts) {
    if (!q.includes('*')) { dirs = dirs.map((d) => path.join(d, q)); continue; }
    const [a, b] = q.split('*');
    dirs = dirs.flatMap((d) => { try { return fs.readdirSync(d).filter((n) => n.startsWith(a) && n.endsWith(b)).sort().reverse().map((n) => path.join(d, n)); } catch { return []; } });
  }
  return dirs.find((f) => fs.existsSync(f)) || null;
}
let found;
// own は本人が足したもの: [{ name, exe }]
function apps(own = []) {
  found ||= APPS.map(([id, name, kinds, at]) => ({ id, name, kinds, exe: at.map(findExe).find(Boolean) })).filter((a) => a.exe);
  return [...found, ...own.map((o) => ({ id: `own:${o.exe}`, name: o.name, exe: o.exe, kinds: ['image', 'audio', 'video'], own: true }))];
}
function openIn(app, file) {
  return new Promise((res, rej) => {
    const p = spawn(app.exe, [file], { cwd: path.dirname(app.exe), detached: true, stdio: 'ignore' });
    p.once('error', () => rej(new Error(`${app.name} を起動できません`)));
    p.once('spawn', () => { p.unref(); res(); });
  });
}

// ---- 素材のファイルが書き換わったら知らせる。書いている途中を読まないように、2 回続けて同じ大きさ・時刻になるまで待つ
class Changes {
  constructor(tell) { this.tell = tell; this.known = new Map(); this.opened = new Set(); this.wait = new Map(); }
  note(id, file) { try { const s = fs.statSync(file); this.known.set(id, { file, sig: `${s.mtimeMs}|${s.size}` }); } catch { this.known.delete(id); } }
  opens(id) { this.opened.add(id); this.timer ||= setInterval(() => this.check([...this.opened, ...this.wait.keys()]), 1000); this.timer.unref?.(); }
  async check(ids = [...this.known.keys()]) {
    for (const id of new Set(ids)) {
      const k = this.known.get(id); if (!k) continue;
      let s; try { s = await fs.promises.stat(k.file); } catch { this.wait.delete(id); continue; } // 保存の途中で一瞬なくなることがある
      const sig = `${s.mtimeMs}|${s.size}`;
      if (sig === k.sig || !s.size) { this.wait.delete(id); continue; }
      if (this.wait.get(id) !== sig) { this.wait.set(id, sig); setTimeout(() => this.check([id]), 800).unref?.(); continue; }
      this.wait.delete(id); k.sig = sig; this.tell(id, k.file);
    }
  }
  stop() { clearInterval(this.timer); this.timer = null; }
}

// ---- フォルダーに増えたファイルを知らせる。録画中のように、まだ書いているものは終わるまで待つ
class Folder {
  constructor(tell, every = 2000) { this.tell = tell; this.every = every; }
  set(dir) {
    clearInterval(this.timer); this.dir = dir || null; this.seen = null; this.grow = new Map();
    if (!dir) return;
    this.seen = new Set(this.names()); // はじめからあるものは入れない
    this.timer = setInterval(() => this.look(), this.every); this.timer.unref?.();
  }
  names() { return fs.readdirSync(this.dir).filter((n) => kindOf(n) && !n.startsWith('.')); }
  look() {
    let list; try { list = this.names(); } catch { return; } // 外付けのディスクを外したなど。戻ればまた見る
    const got = [], now = new Set(list);
    for (const n of this.seen) if (!now.has(n)) this.seen.delete(n); // 消してから同じ名前で作り直したものも拾う
    for (const n of list) {
      if (this.seen.has(n)) continue;
      const f = path.join(this.dir, n);
      try {
        const s = fs.statSync(f), sig = `${s.mtimeMs}|${s.size}`;
        if (!s.isFile()) { this.seen.add(n); continue; }
        if (!s.size || this.grow.get(n) !== sig) { this.grow.set(n, sig); continue; }
        fs.closeSync(fs.openSync(f, 'r+')); // ほかのソフトがまだ書いていると、ここで断られる
      } catch { continue; }
      this.seen.add(n); this.grow.delete(n); got.push(f);
    }
    if (got.length) this.tell(got);
  }
}

// ---- 受け渡しのファイル（字幕・AviUtl2・FCPXML）
const LINK = ['srt', 'vtt', 'aup2', 'object', 'fcpxml', 'fcpxmld'];
const isLink = (f) => LINK.includes(path.extname(f).slice(1).toLowerCase());
function decode(b) {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('shift_jis').decode(b); }
}
async function readLink(file) {
  if (!isLink(file) && !/\.xml$/i.test(file)) throw new Error('対応していない形式です');
  const s = await fs.promises.stat(file).catch(() => { throw new Error('ファイルを開けません'); }), f = s.isDirectory() ? path.join(file, 'Info.fcpxml') : file; // .fcpxmld はフォルダー
  if (s.size > 2 ** 28) throw new Error('ファイルが大きすぎます');
  return { path: file, text: decode(await fs.promises.readFile(f).catch(() => { throw new Error('ファイルを開けません'); })) };
}
const engineId = (url) => `own-${crypto.createHash('sha1').update(url).digest('hex').slice(0, 10)}`;
module.exports = { apps, openIn, Changes, Folder, isLink, readLink, decode, engineId };
