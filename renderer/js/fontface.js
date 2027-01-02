// CMC に入れたフォントを画面で使えるようにする（編集画面と書き出し用の画面で共用）
import { resetText, isText } from './compositor.js';
import { fontsOf } from './ruby.js';
let faces = [];
export async function registerFonts() {
  const list = await (await fetch('/fonts/list')).json();
  for (const f of faces) document.fonts.delete(f);
  faces = list.map((f) => { const face = new FontFace(f.family, `url(/fonts/${f.file})`, { weight: f.weight, style: f.italic ? 'italic' : 'normal' }); document.fonts.add(face); return face; });
  resetText();
  return [...new Set(list.map((f) => f.family))];
}
// 使っているフォントだけを読み込む。読み込んだら true（描き直しが必要）
const loaded = new WeakSet();
export async function loadUsed(p) {
  const use = new Set(p.clips.filter(isText).flatMap((c) => [c.font, ...fontsOf(c.text)].map((f) => `${c.italic ? 'italic ' : ''}${c.bold ? 'bold ' : ''}20px "${String(f).replace(/["\\]/g, '')}"`)));
  let fresh = false;
  for (const f of use) for (const face of await document.fonts.load(f, 'あA').catch(() => [])) if (!loaded.has(face)) { loaded.add(face); fresh = true; }
  if (fresh) resetText();
  return fresh;
}
