// 設定欄の「髪揺れ・なびき」。引いた線ごとの種類・大きさ・速さなど
import * as M from './model.js';
import { SWAYS, SWAY_BY } from './sway.js';
import { psdOf } from './puppet.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
export const SWAY_KINDS = ['video', 'image', 'flip', 'draw', 'shape'];
const NUMS = [['w', '曲げる幅', 1, 200, 1], ['amp', '揺れの大きさ (度)', 0, 120, 1], ['hz', '速さ (/秒)', 0.05, 10, 0.05], ['lag', '毛先の遅れ', 0, 1.5, 0.05], ['fol', '動きについてくる (%)', 0, 400, 10]];

export class SwayBox {
  constructor(app, list) { this.app = app; this.list = list; this.el = el('div', 'sways'); }
  draw(c) {
    const { app } = this, psd = psdOf(M.mediaOf(app.project, c)), l = c.sway || [], now = Math.min(app.swayAt || 0, l.length - 1);
    const sig = JSON.stringify([c.id, now, l.length, !!psd, l.map((o) => o.on)]); this.now = c;
    if (sig !== this.sig) { this.sig = sig; this.build(c, l, now, psd); }
    for (const f of this.fill) f(this.now.sway || []);
  }
  put(i, set, done) { const { app } = this, id = this.now.id; app.begin(); const c = app.project.clips.find((k) => k.id === id); c.sway = c.sway.map((o, j) => (j === i ? { ...o, ...set } : o)); if (done) app.commit(); else app.live(); }
  build(c, l, now, psd) {
    const { app } = this; this.fill = [];
    const btn = (t, title, fn, id) => { const b = el('button', '', t); b.type = 'button'; b.title = title; if (id) b.dataset.run = id; b.onclick = () => { b.blur(); fn(); }; return b; };
    const pick = (id, label, opts, get, set) => { const r = el('label', 'prop other'), s = el('select'); s.dataset.opt = id; s.append(...opts.map(([v, t]) => new Option(t, v))); s.onchange = () => { const v = s.value; s.blur(); set(v); }; r.append(el('span', '', label), s); this.fill.push((a) => { if (a[now]) s.value = get(a[now]); }); return r; };
    const tabs = el('div', 'swaytabs'); l.forEach((o, i) => { const b = btn(`${i + 1}`, `${i + 1} 本目の線（${SWAYS[o.kind]?.[0] || ''}）`, () => { app.swayAt = i; app.refresh(); }); b.classList.toggle('on', i === now); b.dataset.sway = i; tabs.append(b); });
    const out = [];
    if (l.length) {
      tabs.append(el('span', 'grow'), btn('▶', 'ここだけ再生して見る', () => app.run('swayPeek')), btn('引き直す', 'この線を引き直す', () => app.run('swayRedo')), btn('消す', 'この線を消す', () => app.edit(() => { const k = app.project.clips.find((q) => q.id === c.id); k.sway = k.sway.filter((_, j) => j !== now); if (!k.sway.length) delete k.sway; }), 'swayDel'));
      out.push(tabs, pick('swKind', '種類', Object.entries(SWAYS).map(([k, v]) => [k, v[0]]), (o) => o.kind, (v) => this.put(now, { kind: v, ...SWAYS[v][1] }, true)));
      if (psd) out.push(pick('swOn', '揺らすレイヤー', [['', '絵の全体'], ...[...psd.all.values()].map((q) => [q.key, q.key.split('/').map((n) => n.replace(/^[*!]/, '')).join(' / ')])], (o) => (psd.all.has(o.on) ? o.on : ''), (v) => this.put(now, { on: v }, true)));
      out.push(pick('swBy', '拍に合わせる', Object.entries(SWAY_BY), (o) => o.by || '', (v) => { if (v && !app.project.beat) app.say('拍（BPM）がまだ決まっていません。B で決めると、曲に合います'); this.put(now, { by: v }, true); }));
      for (const [k, label, min, max, step] of NUMS) {
        const r = el('div', 'prop'), a = el('input'), n = el('input'); a.type = 'range'; n.type = 'number';
        for (const i of [a, n]) { Object.assign(i, { min, max: i === a && k === 'w' ? 60 : i === a && k === 'hz' ? 3 : max, step }); i.setAttribute('aria-label', label); i.oninput = () => { if (i.value === '') return; const v = Math.min(max, Math.max(min, Number(i.value))); (i === a ? n : a).value = v; this.put(now, { [k]: v }); }; i.onchange = () => app.commit(); }
        n.dataset.opt = `sw-${k}`; r.append(el('span', 'pname', label), a, n, el('span', 'keys')); out.push(r);
        this.fill.push((q) => { const o = q[now]; if (!o) return; if (k === 'hz') r.hidden = !!o.by; for (const i of [a, n]) if (document.activeElement !== i || i === a) i.value = o[k]; });
      }
    }
    const add = el('div', 'swayadd'); add.append(btn('＋ 揺らす線を引く', 'プレビューの上を、根元から毛先へドラッグする', () => app.run('swayLine'), 'swayLine'), btn('＋ 全体を揺らす', '絵の上のはしを根元にして、全体を揺らす。髪だけの絵に', () => app.run('swayAll'), 'swayAll'));
    out.push(add); this.el.replaceChildren(...out);
  }
}
