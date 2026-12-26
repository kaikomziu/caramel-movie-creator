// CMC の中だけで使うフォント（Windows には入れない）。Google Fonts・BOOTH・手元のファイルから入れる
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const MAX = 120 << 20;
let dir;
const file = (n) => path.join(dir, n);
const init = (d) => { dir = d; };
function list() { try { return JSON.parse(fs.readFileSync(file('index.json'), 'utf8')); } catch { return []; } }
function saveList(l) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(`${file('index.json')}.tmp`, JSON.stringify(l, null, 1)); fs.renameSync(`${file('index.json')}.tmp`, file('index.json')); }

// ---- フォントファイルの中身
function tables(b, at = 0) {
  const t = {};
  for (let i = 0, n = b.readUInt16BE(at + 4); i < n; i++) { const p = at + 12 + i * 16; t[b.toString('latin1', p, p + 4)] = [b.readUInt32BE(p + 8), b.readUInt32BE(p + 12), b.readUInt32BE(p + 4)]; }
  return t;
}
// ttc（複数のフォントが入ったファイル）は、1 つずつの ttf に分ける
function faces(b) {
  if (b.toString('latin1', 0, 4) !== 'ttcf') return [b];
  return Array.from({ length: Math.min(32, b.readUInt32BE(8)) }, (_, i) => {
    const at = b.readUInt32BE(12 + i * 4), t = Object.entries(tables(b, at)), head = Buffer.alloc(12 + t.length * 16), parts = [head];
    b.copy(head, 0, at, at + 12);
    let pos = head.length;
    t.forEach(([tag, [off, len, sum]], k) => {
      const p = 12 + k * 16, pad = (4 - (len % 4)) % 4;
      head.write(tag, p, 'latin1'); head.writeUInt32BE(sum, p + 4); head.writeUInt32BE(pos, p + 8); head.writeUInt32BE(len, p + 12);
      parts.push(b.subarray(off, off + len), Buffer.alloc(pad)); pos += len + pad;
    });
    return Buffer.concat(parts);
  });
}
function info(b) {
  const sig = b.toString('latin1', 0, 4);
  if (sig !== 'OTTO' && sig !== 'true' && b.readUInt32BE(0) !== 0x10000) throw new Error('フォントとして読めません');
  const t = tables(b);
  if (!t.name) throw new Error('フォントの名前がわかりません');
  const [n] = t.name, count = b.readUInt16BE(n + 2), str = n + b.readUInt16BE(n + 4), names = [];
  for (let i = 0; i < count; i++) {
    const p = n + 6 + i * 12, [plat, , lang, id, len, off] = [0, 2, 4, 6, 8, 10].map((k) => b.readUInt16BE(p + k));
    if (plat !== 3 || (id !== 1 && id !== 16)) continue;
    const s = Buffer.from(b.subarray(str + off, str + off + (len & ~1))).swap16().toString('utf16le').replace(/["\\\0]/g, '').trim();
    if (s) names.push([(id === 16 ? 0 : 1) + (lang === 0x411 ? 0 : lang === 0x409 ? 2 : 4), s]);
  }
  if (!names.length) throw new Error('フォントの名前がわかりません');
  const os2 = t['OS/2']?.[0];
  return { family: names.sort((a, c) => a[0] - c[0])[0][1], weight: t.fvar ? '100 900' : String(Math.min(900, Math.max(100, (os2 && b.readUInt16BE(os2 + 4)) || 400))), italic: !!(os2 && b.readUInt16BE(os2 + 62) & 1) };
}

// ---- zip からフォントだけを取り出す（ファイル名は使わず、中身から決めた名前で保存する）
function unzip(b) {
  let e = b.length - 22;
  while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip が壊れています');
  const out = [];
  let p = b.readUInt32LE(e + 16), total = 0;
  for (let i = 0, n = b.readUInt16LE(e + 10); i < n && b.readUInt32LE(p) === 0x02014b50; i++) {
    const flag = b.readUInt16LE(p + 8), method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42);
    const name = b.toString('latin1', p + 46, p + 46 + nl);
    p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
    if (!/\.(ttf|otf|ttc|zip)$/i.test(name) || /(^|\/)(__MACOSX\/|\._)/.test(name)) continue;
    if (flag & 1) throw new Error('パスワード付きの zip です。展開してからフォントを選んでください');
    const s = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(s, s + size);
    const d = method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: MAX }) : method === 0 ? raw : null;
    if (d && (total += d.length) > MAX * 4) throw new Error('zip の中身が大きすぎます');
    if (d) out.push([name, d]);
  }
  return out;
}

function add(b, source, as = {}) {
  const got = [];
  for (const f of faces(b)) {
    const m = { ...info(f), ...as }, name = `${crypto.createHash('sha1').update(f).digest('hex').slice(0, 20)}.${f.toString('latin1', 0, 4) === 'OTTO' ? 'otf' : 'ttf'}`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file(name), f);
    const same = (k) => k.family === m.family && k.weight === m.weight && k.italic === m.italic;
    saveList([...list().filter((k) => !same(k)), { ...m, file: name, source }]);
    got.push(m.family);
  }
  return got;
}
// フォントか zip のファイルから入れる。戻り値は入れたフォントの名前
function install(src, source = 'ファイル', depth = 0, data = null) {
  if (!data && fs.statSync(src).size > MAX * 4) throw new Error('ファイルが大きすぎます');
  const b = data || fs.readFileSync(src), got = new Set();
  if (b.length > 22 && b.toString('latin1', 0, 2) === 'PK') {
    let err;
    if (depth < 2) for (const [name, d] of unzip(b)) try { for (const f of install(name, source, depth + 1, d)) got.add(f); } catch (e) { err = e; }
    if (!got.size) throw err || new Error('zip の中にフォント (ttf / otf) がありません');
  } else {
    if (!/\.(ttf|otf|ttc)$/i.test(src)) throw new Error('フォント (ttf / otf / ttc) か zip を選んでください');
    for (const f of add(b, source)) got.add(f);
  }
  return [...got];
}
function remove(family) {
  const l = list(), rest = l.filter((k) => k.family !== family);
  saveList(rest);
  for (const k of l) if (k.family === family && !rest.some((r) => r.file === k.file)) fs.rmSync(file(k.file), { force: true });
}

// ---- Google Fonts
async function get(url) {
  let r;
  try { r = await fetch(url, { signal: AbortSignal.timeout(60000) }); } catch { throw new Error('Google Fonts につながりません。ネットの接続を確かめてください'); }
  if (!r.ok) throw new Error(`Google Fonts から取得できません (${r.status})`);
  return r;
}
let google;
async function googleList() {
  if (google) return google;
  const cache = file('google.json');
  try { if (Date.now() - fs.statSync(cache).mtimeMs < 7 * 864e5) return (google = JSON.parse(fs.readFileSync(cache, 'utf8'))); } catch { /* 取り直す */ }
  const j = JSON.parse((await (await get('https://fonts.google.com/metadata/fonts')).text()).replace(/^\)\]\}'/, ''));
  google = j.familyMetadataList.filter((f) => f.isOpenSource !== false && !/Barcode|Emoji/.test(f.family)).sort((a, b) => a.popularity - b.popularity)
    .map((f) => ({ family: f.family, ja: f.subsets.includes('japanese'), cat: f.category, w: Object.keys(f.fonts).filter((k) => /^\d+$/.test(k)).map(Number) }));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(cache, JSON.stringify(google));
  return google;
}
async function css(family, extra) {
  const t = await (await get(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}${extra}`)).text();
  return [...t.matchAll(/font-weight:\s*(\d+)[^}]*?url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map(([, w, u]) => [w, u]);
}
const bytes = async (u) => Buffer.from(await (await get(u)).arrayBuffer());
const find = async (family) => { const f = (await googleList()).find((k) => k.family === family); if (!f) throw new Error('Google Fonts にないフォントです'); return f; };
const SAMPLE = 'あア永遠の夢 ABC123';
async function preview(family) { // 見本に使う文字だけの小さなフォント
  const f = await find(family), w = f.w.includes(400) ? 400 : f.w[0] || 400;
  const [u] = await css(family, `:wght@${w}&text=${encodeURIComponent(SAMPLE)}`);
  return u ? bytes(u[1]) : null;
}
async function download(family) {
  const f = await find(family), w = f.w.includes(400) ? 400 : f.w[0] || 400, ws = [...new Set([w, f.w.includes(700) ? 700 : w])].sort();
  const urls = await css(family, `:wght@${ws.join(';')}`);
  if (!urls.length) throw new Error('フォントの場所がわかりません');
  for (const [weight, u] of urls) add(await bytes(u), 'Google Fonts', { family, weight, italic: false });
  return [family];
}
module.exports = { init, list, file, install, remove, googleList, preview, download, SAMPLE, info };
