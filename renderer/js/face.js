// 設定欄の「立ち絵」。PSD のレイヤーを切り替え、口パクとまばたきに使う絵を選ぶ
import * as M from './model.js';
import { psdOf } from './puppet.js';
import { shown, toggle, guess } from './psd.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const clean = (n) => n.replace(/^[*!]/, '');

export class FaceBox {
  constructor(app, list) { this.app = app; this.list = list; this.el = el('div', 'face'); this.open = new Set(); }
  change(fn) { const { app } = this; app.edit(() => { for (const c of this.list()) if (M.mediaOf(app.project, c)?.psd) fn(c); }); }
  draw(c) {
    const { app } = this, p = app.project, m = M.mediaOf(p, c), psd = psdOf(m);
    const who = [...new Set(p.clips.filter((k) => k.type === 'voice').map((k) => k.who))], layers = [...new Set(p.clips.filter((k) => k.type !== 'voice' && M.mediaOf(p, k)?.hasAudio).map((k) => k.layer))].sort((a, b) => a - b);
    const sig = JSON.stringify([m?.id, m?.src, !!psd, c.id, c.psdOn, c.mouth, c.eyes, c.talk, c.blink, who, layers]); if (sig === this.sig) return; this.sig = sig;
    if (!psd) { this.el.replaceChildren(el('div', 'note', m?.missing ? 'PSD のファイルが見つかりません' : 'PSD を読んでいます')); return; }
    const top = this.el.querySelector('.layers')?.scrollTop || 0, tree = el('div', 'layers');
    const walk = (g, box) => { for (const l of [...g.kids].reverse()) { // 手前のものを上に出す
      const row = el('div', 'lay'), one = l.name[0] === '*', i = el('input'), name = el('label'); i.type = one ? 'radio' : 'checkbox'; i.checked = shown(l, c.psdOn); i.disabled = l.name[0] === '!'; i.dataset.layer = l.key;
      i.onclick = () => { if (one && shown(l, c.psdOn)) return; const yes = one || i.checked; this.change((k) => { k.psdOn = toggle(psd, k.psdOn, l.key, yes); }); };
      name.append(i, clean(l.name) || '（名前なし）');
      if (l.kids) { const b = el('button', 'fold', this.open.has(l.key) ? '▾' : '▸'); b.type = 'button'; b.setAttribute('aria-label', `${clean(l.name)} を開く`); b.onclick = () => { if (!this.open.delete(l.key)) this.open.add(l.key); this.sig = null; this.draw(this.list()[0]); }; row.append(b); } else row.append(el('span', 'fold'));
      row.append(name); box.append(row);
      if (l.kids && this.open.has(l.key)) { const d = el('div', 'kids'); walk(l, d); box.append(d); }
    } };
    walk(psd.root, tree);
    const pick = (label, id, now, opts, put) => { const r = el('label', 'prop other'), s = el('select'); s.dataset.opt = id; s.append(...opts.map(([v, t]) => new Option(t, v))); if (now && !opts.some(([v]) => v === now)) s.append(new Option(now, now)); s.value = now || ''; s.onchange = () => { const v = s.value; s.blur(); this.change((k) => put(k, v)); }; r.append(el('span', '', label), s); return r; };
    const all = [['', 'なし'], ...[...psd.all.values()].filter((l) => l.up !== psd.root || !l.kids).map((l) => [l.key, l.key.split('/').slice(-2).map(clean).join(' / ')])];
    const slot = (key, i, n) => (k, v) => { const a = [...(k[key] || Array(n).fill(null))]; a[i] = v || null; k[key] = a.some(Boolean) ? a : null; };
    const auto = el('button', 'wide', '口と目を名前から選び直す'); auto.type = 'button'; auto.dataset.run = 'guess'; auto.onclick = () => { const g = guess(psd, c.psdOn); this.change((k) => { k.mouth = g.mouth || null; k.eyes = g.eyes || null; }); app.say(g.mouth || g.eyes ? '口と目を選びました' : '口と目のレイヤーが見つかりません。下で選んでください', !g.mouth && !g.eyes); };
    const blink = el('label', 'prop other'), n = el('input'); Object.assign(n, { type: 'number', min: 0, max: 60, step: 0.5, value: c.blink ?? 4, title: '0 でまばたきしない' }); n.dataset.opt = 'blink'; n.onchange = () => { const v = Math.min(60, Math.max(0, Number(n.value) || 0)); n.blur(); this.change((k) => { k.blink = v; }); }; blink.append(el('span', '', 'まばたきの間 (秒)'), n);
    this.el.replaceChildren(tree, pick('合わせる声', 'talk', c.talk, [['', 'セリフ全部'], ...who.map((w) => [`who:${w}`, w]), ...layers.map((l) => [`layer:${l}`, `Layer${l + 1} の音`])], (k, v) => { k.talk = v; }),
      ...[['閉じた口', 0], ['半開きの口', 1], ['開いた口', 2]].map(([t, i]) => pick(t, `mouth${i}`, c.mouth?.[i], all, slot('mouth', i, 3))), ...[['開いた目', 0], ['閉じた目', 1]].map(([t, i]) => pick(t, `eyes${i}`, c.eyes?.[i], all, slot('eyes', i, 2))), blink, auto);
    tree.scrollTop = top;
  }
}
