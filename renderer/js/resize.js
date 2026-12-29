// リサイズ（横と縦を別々に変える）。clip.rsX / rsY は、拡大率に重ねて掛ける横と縦の倍率（%）
// 描くときは nudge の sx・sy に入るので、枠・髪揺れ・親子付けにも同じように効く。アンカーポイントが中心になる
import { valueAt, setValue } from './anim.js';
import { hasAnchor } from './anchor.js';
import { sizeOf, centerOf } from './compositor.js';
import { mediaOf, kindOf } from './model.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const r2 = (v) => Math.round(v * 100) / 100;
// 横（0）か縦（1）を変えるときに使う項目。図形などは幅と高さを変える（縁の太さや角の形がゆがまない）
export const sideId = (c, i) => (['shape', 'particle', 'wave', 'deco'].includes(c.type) && !hasAnchor(c) ? ['w', 'h'] : ['rsX', 'rsY'])[i];
export const sideMax = (id) => (id === 'w' || id === 'h' ? 8000 : 1000);
const put = (c, id, t, v) => setValue(c, id, t, r2(Math.min(id === 'scale' ? 1000 : sideMax(id), Math.max(1, v))));
// いま見えている幅と高さ（px。回転・アニメ・グループの分は入れない）
export function shownSize(p, c, t) { const s = sizeOf(p, c, t), k = valueAt(c, 'scale', t) / 100; return [(s.w * k * valueAt(c, 'rsX', t)) / 100, (s.h * k * valueAt(c, 'rsY', t)) / 100]; }
// 幅か高さを px で決める。keep なら、もう片方も同じ割合で変える
export function setSide(p, c, t, i, px, keep) {
  const now = shownSize(p, c, t)[i]; if (!(now > 0) || !(px > 0)) return;
  const id = keep ? 'scale' : sideId(c, i); put(c, id, t, (valueAt(c, id, t) * px) / now);
}

export const FITS = {
  whole: ['全体を入れる', '切れないように、画面に合わせる'], cover: ['画面をうめる', 'すき間ができないように、画面に合わせる（はみ出したところは切れる）'], stretch: ['引き伸ばす', '縦と横を別々に変えて、画面ぴったりにする'],
  real: ['原寸', '素材の 1px を、画面の 1px にする'], even: ['比率を戻す', '横と縦の倍率を 100% に戻す'],
};
export function fit(p, c, t, how) {
  if (how === 'even') { for (const id of ['rsX', 'rsY']) { if (c.keys?.[id]) { c.keys = { ...c.keys }; delete c.keys[id]; } c[id] = 100; } return true; }
  if (how === 'real') {
    const m = mediaOf(p, c); if (!m?.width || !['video', 'image'].includes(kindOf(p, c))) return false; const s = sizeOf(p, c, t);
    put(c, 'rsX', t, 100); put(c, 'rsY', t, 100); put(c, 'scale', t, (m.width / s.w) * 100); return true;
  }
  const side = Math.round(valueAt(c, 'rotation', t) / 90) % 2, W = side ? p.height : p.width, H = side ? p.width : p.height, first = sizeOf(p, c, t); // 横倒しなら、縦横を入れ替えて合わせる
  if (!(first.w > 0 && first.h > 0)) return false;
  if (how !== 'stretch') { put(c, 'rsX', t, 100); put(c, 'rsY', t, 100); put(c, 'scale', t, Math[how === 'cover' ? 'max' : 'min'](W / first.w, H / first.h) * 100); }
  else { const [w, h] = shownSize(p, c, t); for (const [i, k] of [[0, W / w], [1, H / h]]) { const id = sideId(c, i); put(c, id, t, valueAt(c, id, t) * k); } }
  const [x, y] = centerOf(p, c, t); setValue(c, 'x', t, r2(valueAt(c, 'x', t) - x)); setValue(c, 'y', t, r2(valueAt(c, 'y', t) - y)); // 画面の真ん中へ
  return true;
}

// 設定欄の行（px での大きさと、画面に合わせるボタン）
export function resizeRow(props) {
  const { app } = props, r = el('div', 'prop other resize'), size = el('span', 'opt'), box = el('span', 'opt fits'), lock = el('label'), chk = el('input'); chk.type = 'checkbox'; chk.dataset.opt = 'rsKeep';
  chk.checked = localStorage.getItem('rsKeep') !== '0'; chk.onchange = () => localStorage.setItem('rsKeep', chk.checked ? '1' : '0'); lock.append(chk, '比率を保つ'); lock.title = '入れると、幅と高さが一緒に変わる';
  const at = ['幅', '高さ'].map((name, i) => {
    const n = el('input'); Object.assign(n, { type: 'number', min: 1, max: 20000, step: 1, title: `${name}（px）` }); n.setAttribute('aria-label', `${name}（px）`); n.dataset.opt = i ? 'rsH' : 'rsW';
    n.onchange = () => { const v = Number(n.value); if (v > 0) props.change((c) => setSide(app.project, c, props.time(c), i, v, chk.checked), true); else props.update(); }; return n;
  });
  size.append(at[0], '×', at[1], lock);
  for (const [id, [name, tip]] of Object.entries(FITS)) { const b = el('button', '', name); b.type = 'button'; b.title = tip; b.dataset.fit = id; b.onclick = () => { b.blur(); let n = 0; props.change((c) => { if (fit(app.project, c, props.time(c), id)) n++; }, true); if (!n) app.say('原寸にできるのは、動画と画像だけです', true); }; box.append(b); }
  r.append(el('span', '', '大きさ (px)'), size, box);
  return { el: r, draw: (c) => { const s = shownSize(app.project, c, props.time(c)); at.forEach((n, i) => { if (document.activeElement !== n) n.value = Math.round(s[i]); }); } };
}
