// 自動保存。まだ保存していない編集を userData の autosave に置く（1 回の編集 = 1 ファイル。新しい 10 個まで）
const fs = require('node:fs');
const path = require('node:path');
const KEEP = 10;
let dir;
const init = (d) => { dir = d; };
const file = (id) => { if (!/^[a-z0-9]{4,20}$/.test(id)) throw new Error('自動保存の名前が正しくありません'); return path.join(dir, `${id}.json`); };
const files = () => { try { return fs.readdirSync(dir).filter((n) => n.endsWith('.json')).map((n) => ({ id: n.slice(0, -5), at: fs.statSync(path.join(dir, n)).mtimeMs })).sort((a, b) => b.at - a.at); } catch { return []; } };
// 途中で落ちても前のぶんが壊れないように、書き終えてから名前を変える
async function writeSafe(f, text) { await fs.promises.mkdir(path.dirname(f), { recursive: true }); await fs.promises.writeFile(`${f}.tmp`, text); await fs.promises.rename(`${f}.tmp`, f); }
async function save(id, from, project) {
  await writeSafe(file(id), JSON.stringify({ file: from, project }));
  for (const k of files().slice(KEEP)) fs.rmSync(file(k.id), { force: true });
}
const drop = (id) => fs.rmSync(file(id), { force: true });
const load = (id) => { try { return JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch { throw new Error('自動保存を読み込めません'); } };
function list() {
  return files().flatMap(({ id, at }) => {
    try { const { file: f, project: p } = load(id); return [{ id, at, file: f, clips: p.clips.length, secs: Math.max(0, ...p.clips.filter((c) => c.type !== 'camera' && c.type !== 'adjust').map((c) => c.start + c.dur)) / p.fps }]; } catch { return []; } // 壊れたものは出さない
  });
}
module.exports = { init, save, drop, load, list, writeSafe };
