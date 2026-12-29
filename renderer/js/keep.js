// プロジェクトをまたいで使う設定（話し手ごとの声と字幕の見た目・自動字幕の見た目・曲を下げる量）
// 最後に変えたものをアプリ側（localStorage の keep）に覚え、そのプロジェクトにお手本がないときだけ使う
// 前に作ったプロジェクトの中身は書き換えない。px の項目は画面の大きさに、アニメの長さはフレームレートに合わせて直す
import * as M from './model.js';
import { PARAMS } from './voice.js';
import { fitPx } from './looks.js';
import { scaleText } from './textanim.js';
import { scaleClip } from './clipanim.js';

const KEY = 'keep', DUCK = 12;
const read = () => { try { const o = JSON.parse(localStorage.getItem(KEY)); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
const pickOf = (c, ids) => Object.fromEntries(ids.filter((id) => c[id] !== undefined).map((id) => [id, c[id]]));
// プロジェクトの中のお手本。addVoice・addCaptions が引き継ぐものと同じ選び方にする
function samples(p) {
  const out = new Map(), last = new Map();
  for (const c of p.clips) if (c.type === 'voice' && c.who && !(last.get(c.who)?.start > c.start)) last.set(c.who, c);
  for (const [who, c] of last) out.set(`v:${who}`, { style: pickOf(c, M.VOICE_STYLE), voice: Object.fromEntries(Object.entries(PARAMS).map(([k, d]) => [k, c.voice?.[k] ?? d])) });
  const cap = p.clips.find((c) => c.cap); if (cap) out.set('cap', { style: pickOf(cap, M.CAPTION_STYLE) });
  const d = p.clips.find((c) => c.duck > 0); if (d) out.set('duck', { db: d.duck });
  return out;
}
let seen = new Map();
const sigs = (l) => new Map([...l].map(([k, v]) => [k, JSON.stringify(v)]));
function save(p, l) {
  if (!l.length) return; const all = read();
  for (const [k, v] of l) { delete all[k]; all[k] = v.style ? { ...v, w: p.width, h: p.height, fps: p.fps } : v; } // 新しいものを後ろへ
  const names = Object.keys(all); for (const k of names.slice(0, Math.max(0, names.length - 200))) delete all[k];
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* いっぱいで書けなくても、編集は続けられる */ }
}
// プロジェクトを開いたとき。まだ覚えていないものだけ覚える（古いプロジェクトを開いても、いまの設定は変わらない）
export function opened(p) { const l = samples(p), all = read(); seen = sigs(l); save(p, [...l].filter(([k]) => !all[k])); }
// 編集のたびに呼ぶ。お手本が変わったものだけ覚える
export function changed(p) { const l = samples(p), now = sigs(l); save(p, [...l].filter(([k]) => now.get(k) !== seen.get(k))); seen = now; }

export const keptVoice = (who) => read()[`v:${who}`]?.voice || null;
export const keptDuck = () => read().duck?.db || DUCK;
M.giveKept((p, key) => {
  const o = read()[key]; if (!o?.style || !(o.w > 0 && o.h > 0 && o.fps > 0)) return null;
  const s = Object.fromEntries(Object.entries(o.style).map(([id, v]) => [id, fitPx(id, v, p.width / o.w, p.height / o.h)]));
  scaleText(s, p.fps / o.fps); scaleClip(s, p.fps / o.fps); return s;
});
