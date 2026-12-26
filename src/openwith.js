// Windows の「プログラムから開く」。渡されたファイルの受け取りと、一覧への登録
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EXTS } = require('./media');

const APP = 'CaramelMovieCreator.exe', MEDIA = 'CaramelMovieCreator.Media', PROJECT = 'CaramelMovieCreator.Project';
const ROOT = 'HKEY_CURRENT_USER\\Software\\Classes';

// 起動の引数からファイルだけを取り出す（Chromium の引数やフォルダは除く）
function filesIn(args, cwd) {
  return args.filter((a) => a && !a.startsWith('-')).map((a) => path.resolve(cwd, a)).filter((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } });
}

// 登録の内容（.reg ファイル）。このユーザーの分だけで、既定のアプリは変えない。exe が null なら素材の一覧から外す（プロジェクトの関連付けは残す）
function regText(exe, hasProjectDefault) {
  const q = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"'), out = ['Windows Registry Editor Version 5.00', ''];
  const key = (k, ...v) => out.push(`[${ROOT}\\${k}]`, ...v, '');
  if (!exe) {
    for (const k of [`Applications\\${APP}\\SupportedTypes`, MEDIA]) out.push(`[-${ROOT}\\${k}]`, '');
    for (const x of EXTS) key(`.${x}\\OpenWithProgids`, `"${MEDIA}"=-`);
    return out.join('\r\n');
  }
  const run = `@="${q(`"${exe}" "%1"`)}"`, icon = `@="${q(`"${exe}",0`)}"`;
  key(`Applications\\${APP}`, '"FriendlyAppName"="CaramelMovieCreator"');
  key(`Applications\\${APP}\\SupportedTypes`, ...[...EXTS, 'cmcproj'].map((x) => `".${x}"=""`));
  for (const [id, name] of [[`Applications\\${APP}`], [MEDIA, 'CaramelMovieCreator'], [PROJECT, 'CMC プロジェクト']]) {
    if (name) key(id, `@="${name}"`);
    key(`${id}\\DefaultIcon`, icon);
    key(`${id}\\shell\\open`, '"FriendlyAppName"="CaramelMovieCreator"');
    key(`${id}\\shell\\open\\command`, run);
  }
  for (const x of EXTS) key(`.${x}\\OpenWithProgids`, `"${MEDIA}"=hex(0):`);
  key('.cmcproj\\OpenWithProgids', `"${PROJECT}"=hex(0):`);
  if (!hasProjectDefault) key('.cmcproj', `@="${PROJECT}"`); // すでに選ばれているものは変えない
  return out.join('\r\n');
}

const reg = (...a) => new Promise((res, rej) => execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'), a, { windowsHide: true }, (e, out) => (e ? rej(e) : res(out))));
async function register(exe) {
  const has = await reg('query', `${ROOT}\\.cmcproj`, '/ve').then((o) => /REG_SZ\s+\S/.test(o), () => false);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cmc-reg-')), file = path.join(dir, 'open.reg');
  try { fs.writeFileSync(file, `\ufeff${regText(exe, has)}\r\n`, 'utf16le'); await reg('import', file); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

module.exports = { filesIn, regText, register };
