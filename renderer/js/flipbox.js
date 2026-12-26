// 設定欄の「絵の切り替え」。使う絵の並べ替えと、切り替え方で変わる欄の出し入れ
import { FLIP_BY, FLIP_ORDER, STEPS } from './flip.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
export const FLIP_ROWS = [['pics'], ['select', 'flBy', '切り替え方', FLIP_BY], ['select', 'flBeat', '間隔', STEPS], ['plain', 'flN', 'コマ数', [1, 240, 1, 5]], ['plain', 'flSec', '間隔 (秒)', [0.6, 15, 0.1, 3]], ['select', 'flOrder', '順番', FLIP_ORDER], ['aulayer', 'auLayer', '聞くレイヤー']];
const USED = { beat: ['flBeat', 'flOrder'], frames: ['flN', 'flOrder'], blink: ['flSec'], talk: ['auLayer'] };

export class FlipBox {
  constructor(app, list) { this.app = app; this.list = list; this.el = el('div', 'pics'); }
  draw(c) {
    const { app } = this, l = c.pics.map((id) => app.project.media.find((m) => m.id === id)), by = c.flBy || 'beat';
    const d = this.el.closest('details'); if (d) for (const i of d.querySelectorAll('[data-opt]')) { const row = i.closest('.prop'); if (row) row.hidden = i.dataset.opt !== 'flBy' && !USED[by].includes(i.dataset.opt); }
    const sig = JSON.stringify([c.id, l.map((m) => [m?.id, m?.src, m?.missing])]); if (sig === this.sig) return; this.sig = sig;
    const put = (fn) => app.edit(() => { const k = app.project.clips.find((q) => q.id === c.id); k.pics = fn([...k.pics]); });
    const btn = (t, title, fn) => { const b = el('button', '', t); b.type = 'button'; b.title = title; b.onclick = fn; return b; };
    this.el.replaceChildren(...l.map((m, i) => {
      const r = el('div', 'pic'), im = el('img'); if (m && !m.missing) im.src = m.src; im.alt = ''; r.append(el('b', '', i + 1), im, el('span', 'grow', m ? `${m.missing ? '見つかりません: ' : ''}${m.name}` : '見つかりません'));
      const up = btn('↑', '前へ', () => put((a) => { [a[i - 1], a[i]] = [a[i], a[i - 1]]; return a; })), down = btn('↓', '後ろへ', () => put((a) => { [a[i + 1], a[i]] = [a[i], a[i + 1]]; return a; })); up.disabled = !i; down.disabled = i === l.length - 1;
      const del = btn('×', '外す', () => put((a) => a.filter((_, j) => j !== i))); del.disabled = l.length < 2; r.append(up, down, btn('⧉', '同じ絵をもう 1 回使う', () => put((a) => a.toSpliced(i, 0, a[i]))), del); return r;
    }), btn('＋ 絵を足す...', '画像を選んで足す', () => app.run('flipMore')));
  }
}
