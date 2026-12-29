// 書き出し用の隠れた画面。ffmpeg で素材をコマに分け、プレビューと同じ合成処理で描いてエンコーダーへ渡す
import { renderFrame } from './compositor.js';
import { bosses, grow } from './rig.js';
import { valueAt, itemsAt, flat, extOf } from './anim.js';
import { YuvReader } from './yuv.js';
import { spectra, needsSound, heard } from './sound.js';
import { loadPsd } from './puppet.js';
import { picsOf, picOf } from './flip.js';
import { listen } from './duck.js';
import { registerFonts, loadUsed } from './fontface.js';

const { ipcRenderer } = window.require('electron');
const path = window.require('node:path');

// ffmpeg の出力を 1 コマずつ読む。素材が足りないときは最後のコマを使い続ける
class Frames {
  constructor(proc, w, h) {
    this.proc = proc; this.w = w; this.h = h; this.size = w * h * 1.5; this.n = -1; this.buf = Buffer.allocUnsafe(this.size); this.it = proc.stdout[Symbol.asyncIterator](); this.rest = null;
  }
  async read() {
    let at = 0;
    while (at < this.size) {
      let b = this.rest; this.rest = null;
      if (!b) { const r = await this.it.next(); if (r.done) return false; b = r.value; }
      const k = Math.min(b.length, this.size - at);
      b.copy(this.buf, at, 0, k);
      at += k;
      if (k < b.length) this.rest = b.subarray(k);
    }
    return true;
  }
  async to(n) { // n 番目のコマまで進める
    while (this.n < n && !this.over) {
      if (!await this.read()) { this.over = true; await this.proc.done; break; }
      this.n++;
      this.image?.close();
      this.image = new VideoFrame(this.buf, { format: 'I420', codedWidth: this.w, codedHeight: this.h, timestamp: 0, colorSpace: { matrix: 'bt709', primaries: 'bt709', transfer: 'bt709', fullRange: false } });
    }
  }
  close() { this.image?.close(); this.proc.stdout.destroy(); this.proc.kill(); }
}

const images = new Map();
async function loadImage(m) {
  if (m.psd) { await loadPsd(m, `/media/${m.id}`); return; }
  if (!images.has(m.id)) { const im = new Image(); im.src = `/media/${m.id}`; await im.decode(); images.set(m.id, im); }
}

let cv, reader;
async function compose({ project: p, chunk, stdin, start, part, frameArgs, stopIfCanceled, yuv, alpha, count }) {
  cv ||= new OffscreenCanvas(p.width, p.height);
  const g = cv.getContext('2d', { alpha: !!alpha, willReadFrequently: !yuv }); g.bare = !!alpha; // bare: 背景を黒で塗らない
  if (yuv) reader ||= new YuvReader(p.width, p.height);
  const write = async (b) => {
    if (stdin.destroyed) return;
    count?.(b.length);
    if (!stdin.write(b)) await new Promise((r) => { const done = () => { stdin.off('drain', done); stdin.off('close', done); r(); }; stdin.on('drain', done); stdin.on('close', done); });
  };
  const readers = new Map();
  const wait = chunk.clips.filter((c) => !c.type && c.media.kind === 'video').sort((a, b) => a.start - b.start);
  const most = (c, id) => Math.max(valueAt(c, id, 0), ...(c.keys?.[id] || []).map((q) => q.v), c.rep?.[id] ? valueAt(c, id, c.dur + extOf(p, c)) : 0);
  const peak = (c) => (most(c, 'scale') / 100) * Math.max(1, most(c, 'rsX') / 100, most(c, 'rsY') / 100) * (c.keys?.scale ? 1.1 : 1) * (1 + most(c, 'ws') / 100) * (1 + Math.max(0, most(c, 'auS')) / 100);
  // グループで大きくされるぶんも見込んで、読み込む細かさを決める
  const zoom = (c) => { let k = 1; for (let id = c.parent; id;) { const gs = p.clips.filter((q) => q.gid === id); k *= Math.max(1, ...gs.map(peak)); id = gs[0]?.parent; } return k * near(c) * ride(c); };
  const ride = (c) => { let k = 1, m = c; for (const b of bosses(p, c)) { k *= grow(m.rig.m) * peak(b); m = b; } return Math.max(1, k); }; // 親が大きくなるぶん
  // カメラで寄るぶん
  const cams = Math.max(1, ...p.clips.filter((c) => c.type === 'camera').map((c) => peak(c)));
  const near = (c) => { let o = c; for (let g; (g = p.clips.find((q) => q.type === 'group' && q.gid === o.parent));) o = g; return cams ** (Math.max(valueAt(o, 'cam', 0), ...(o.keys?.cam || []).map((q) => q.v)) / 100); };
  const open = (c) => {
    const q = part(c, chunk, p.fps), m = c.media;
    const k = Math.min(1, Math.min(p.width / m.width, p.height / m.height) * Math.max(0.05, peak(c) * zoom(c)));
    const w = Math.max(2, Math.round((m.width * k) / 2) * 2), h = Math.max(2, Math.round((m.height * k) / 2) * 2);
    readers.set(c.id, { r: new Frames(start(frameArgs(c, q, p.fps, w, h), ['ignore', 'pipe', 'pipe']), w, h), t: q.t, pick: q.pick, end: c.start + q.t + q.n });
  };
  try {
    for (const c of chunk.clips) if (!c.type && c.media.kind === 'image') await loadImage(c.media); else if (c.type === 'flip') for (const m of picsOf(p, c)) await loadImage(m);
    const image = (c, t) => c.type === 'flip' ? images.get(picOf(p, c, t)?.id) : readers.get(c.id)?.r.image ?? images.get(c.mediaId);
    for (let f = chunk.a; f < chunk.b; f++) {
      stopIfCanceled();
      // 素材は使う少し前に開き、終わったら閉じる
      while (wait.length && (wait[0].start <= f || (wait[0].start - f < p.fps && readers.size < 5))) open(wait.shift());
      for (const [id, r] of readers) if (r.end <= f) { r.r.close(); readers.delete(id); }
      await Promise.all(flat(itemsAt(p, f)).map(({ c, t }) => { const r = readers.get(c.id); return r?.r.to(r.pick ? r.pick(t) : t - r.t); }));
      renderFrame(g, p, f, 1, image);
      if (yuv) { reader.push(cv); if (reader.full) await write(await reader.pull()); } else await write(Buffer.from(g.getImageData(0, 0, p.width, p.height).data.buffer));
      if (stdin.destroyed) return;
    }
    while (yuv && reader.queue.length) await write(await reader.pull());
  } finally { for (const { r } of readers.values()) r.close(); }
}

let job;
ipcRenderer.on('job:start', async (_e, { project, out, opt, app }) => {
  try {
    await registerFonts(); await loadUsed(project);
    if (needsSound(project)) { // 音に合わせて動くものがあれば、先に音を調べる
      const { spectrum } = window.require(path.join(app, 'src', 'spectrum.js'));
      for (const m of heard(project)) spectra.set(m.id, await spectrum(m.path));
    }
    const { peaks } = window.require(path.join(app, 'src', 'media.js')); await listen(project, (m) => peaks(m.path));
    const { startExport } = window.require(path.join(app, 'src', 'exporter.js'));
    let last = 0;
    job = startExport(project, out, opt, (s) => { const n = Date.now(); if (n - last > 100) { last = n; ipcRenderer.send('job:progress', s); } }, compose);
    ipcRenderer.send('job:done', { value: await job.promise });
  } catch (e) { ipcRenderer.send('job:done', { error: e.message }); }
});
ipcRenderer.on('job:cancel', () => job?.cancel());
ipcRenderer.send('job:ready');
