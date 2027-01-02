// 字幕の表: 字幕・セリフ・テキストを表で並べて、文字と時刻をまとめて直す
import * as M from './model.js';
import { plainOf, fontAt } from './ruby.js';
import { LANGS } from './trans.js';

// ---- 計算（画面には触らない）
export const listOf = (p, all) => p.clips.filter((c) => (c.type === 'voice' && c.sub !== false) || (c.type === 'text' && (all || c.cap))).sort((a, b) => a.start - b.start || a.layer - b.layer);
export const clock = (frame, fps) => { const cs = Math.round((frame / fps) * 100), z = (n) => String(n).padStart(2, '0'), h = Math.floor(cs / 360000); return `${h ? `${h}:${z(Math.floor(cs / 6000) % 60)}` : Math.floor(cs / 6000)}:${z(Math.floor(cs / 100) % 60)}.${z(cs % 100)}`; };
// 「1:23.4」「83.4」「1:02:03」を秒に。読めなければ null
export function parseClock(s) {
  s = s.replace(/[０-９．：]/g, (c) => (c === '：' ? ':' : c === '．' ? '.' : String.fromCharCode(c.charCodeAt(0) - 0xfee0))).trim(); const m = /^(?:(?:(\d+):)?(\d+):)?(\d+(?:\.\d*)?|\.\d+)$/.exec(s);
  return m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3]) : null;
}
// 始まり・終わりを変える。となりにぶつかるときは、手前で止まる。セリフは声の長さが決まっているので、丸ごと動かす
export function setTime(p, c, side, frame) {
  frame = Math.max(0, Math.round(frame));
  if (c.type === 'voice') { const to = side === 'l' ? frame : frame - c.dur; if (to < 0 || !M.isFree(p, c.layer, to, c.dur, [c.id])) return false; c.start = to; return true; }
  const n = M.trimTo(p, c, side, side === 'l' ? Math.min(frame, M.endOf(c) - 1) : Math.max(frame, c.start + 1)), was = c.start + c.dur * 1e6; Object.assign(c, n); return c.start + c.dur * 1e6 !== was;
}
// まとめてずらす。ほかのクリップにぶつかるか、頭より前へ出るなら何もしない
export function shiftAll(p, list, d) {
  const ids = list.map((c) => c.id); if (!d || list.some((c) => c.start + d < 0 || !M.isFree(p, c.layer, c.start + d, c.dur, ids))) return false; for (const c of list) c.start += d; return true;
}
export function countHits(list, word) { return word ? list.reduce((n, c) => n + (c.text || '').split(word).length - 1, 0) : 0; }
export function replaceIn(list, word, to) { const hit = []; if (word) for (const c of list) if ((c.text || '').includes(word)) { c.text = c.text.split(word).join(to); hit.push(c); } return hit; }
// 文字の at 番目で 2 つに分ける。時刻は文字の数で割る
export function splitAt(p, c, at) {
  const a = c.text.slice(0, at).trim(), f = fontAt(c.text, at), b = c.text.slice(at).trim() && (f ? `<font=${f}>` : '') + c.text.slice(at).trim(); if (c.type === 'voice' || !a || !b || c.dur < 2) return null; const n = [...plainOf(a)].length, m = [...plainOf(b)].length, d = Math.min(c.dur - 1, Math.max(1, Math.round((c.dur * n) / (n + m))));
  const old = new Set(p.clips.map((k) => k.id)); M.split(p, c.start + d, [c.id]); const r = p.clips.find((k) => !old.has(k.id) && k.start === c.start + d); if (!r) return null; c.text = a; r.text = b; return r;
}
// 次の字幕とつなぐ
export function joinNext(p, c, next) {
  if (!next || c.type !== 'text' || next.type !== 'text' || c.layer !== next.layer || next.start < M.endOf(c)) return false; if (p.clips.some((k) => k !== c && k !== next && k.layer === c.layer && k.start < M.endOf(next) && M.endOf(k) > c.start)) return false;
  const a = c.text.trimEnd(), b = next.text.trimStart(); c.text = a + (/[!-~]$/.test(a) && /^[!-~]/.test(b) ? ' ' : '') + b; c.tout = next.tout; c.aout = next.aout; c.dur = M.endOf(next) - c.start; p.clips = p.clips.filter((k) => k !== next); return true;
}

// ---- 画面
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
export function initSubs({ app, say, edit, player, box }) {
  const p = () => app.project; let all = false, rows = new Map(), sig = '', last = null, word = '';
  const head = el('div', 'subhead'), body = el('div', 'subrows'); body.setAttribute('role', 'table'); box.append(head, body);
  const btn = (text, title, fn) => { const b = el('button', '', text); b.type = 'button'; b.title = title; b.onclick = () => { b.blur(); fn(); }; return b; }, field = (id, hint, w) => { const i = el('input'); i.type = 'text'; i.id = id; i.placeholder = hint; i.setAttribute('aria-label', hint); i.style.width = w; return i; };
  const find = field('subFind', '検索', '150px'), to = field('subTo', '置き換える文字', '150px'), hits = el('span', 'dim'), by = field('subBy', '秒', '58px'), wide = el('label', 'check'), any = el('input'); any.type = 'checkbox'; any.id = 'subAll'; wide.append(any, 'テキストも全部'); by.value = '0.5';
  const list = () => listOf(p(), all), shown = () => { const l = list(), w = word.toLowerCase(); return w ? l.filter((c) => (c.text || '').toLowerCase().includes(w) || plainOf(c.text).toLowerCase().includes(w)) : l; };
  const picked = () => { const l = list(), s = l.filter((c) => app.selection.includes(c.id)); return s.length > 1 ? s : l; }, remake = (l) => app.remake(l.filter((c) => c.type === 'voice').map((c) => c.id));
  const swap = () => { if (!word) { find.focus(); return say('置き換える前の文字を「検索」に入れてください'); } const n = countHits(list(), word); if (!n) return say(`「${word}」はありません`); let hit; edit(() => { hit = replaceIn(list(), word, to.value); }); remake(hit); say(`${n} か所を置き換えました`); };
  const shift = (k) => { const s = Number(by.value), l = picked(); if (!(s > 0) || !l.length) return say('ずらす秒数を入れてください'); let ok; edit(() => { ok = shiftAll(p(), l, Math.round(s * p().fps) * k); }); say(ok ? `${l.length} 個を ${s} 秒${k > 0 ? '後ろ' : '前'}へずらしました` : 'ほかのクリップにぶつかるので、ずらせません', !ok); };
  const add = () => { const f = player.frame, own = list().filter((c) => c.type === 'text'), near = own.filter((c) => c.start <= f).at(-1) || own[0], at = near && f < M.endOf(near) && f >= near.start ? M.endOf(near) : f; let made; edit(() => { const next = near ? Math.min(Infinity, ...p().clips.filter((c) => c.layer === near.layer && c.start >= at).map((c) => c.start)) : Infinity, sec = Math.min(p().fps * 2, next - at); [made] = M.addCaptions(p(), [{ start: at / p().fps, end: (at + (sec > 0 ? sec : p().fps * 2)) / p().fps, text: '字幕' }], near ? near.layer : Math.max(-1, ...p().clips.map((c) => c.layer)) + 1); if (made && near) for (const k of M.CAPTION_STYLE) { if (near[k] === undefined) delete made[k]; else made[k] = structuredClone(near[k]); } }); if (!made) return; go(made); requestAnimationFrame(() => { const w = rows.get(made.id)?.words; w?.focus(); w?.select(); }); };
  find.oninput = () => { word = find.value; draw(); }; any.onchange = () => { all = any.checked; any.blur(); draw(); };
  const gap = () => el('i'); head.append(el('b', '', '字幕の表'), find, to, btn('全部置き換える', '見つかった所を全部置き換える', swap), hits, gap(), btn('◀ 前へ', '選んだもの（2 つ以上）か、全部を前へずらす', () => shift(-1)), by, btn('後ろへ ▶', '選んだもの（2 つ以上）か、全部を後ろへずらす', () => shift(1)), gap(), btn('全部選ぶ', '全部選ぶ。右の設定で見た目をまとめて変えられる', () => { app.select(shown().map((c) => c.id)); }), btn('字幕を足す', '再生位置に字幕を足す', add), wide, el('u'), btn('閉じる', 'タイムラインに戻る', () => toggle(false)));
  const go = (c) => { player.pause(); app.seek(Math.min(M.endOf(c) - 1, c.start)); app.select([c.id]); };

  function makeRow(id) {
    const c = () => p().clips.find((k) => k.id === id), r = el('div', 'subrow'), no = el('span', 'no'), a = el('input'), b = el('input'), who = el('span', 'who'), words = el('textarea'), tools = el('span', 'subtools'); r.dataset.id = id; r.setAttribute('role', 'row');
    for (const [i, side, name] of [[a, 'l', '始まり'], [b, 'r', '終わり']]) {
      i.type = 'text'; i.className = 'time'; i.setAttribute('aria-label', name); i.dataset.side = side;
      i.onchange = () => { const s = parseClock(i.value), k = c(); if (!k) return; if (s === null) { say('時刻は「1:23.45」か、秒の数で入れてください', true); return fill(); } const goal = Math.round(s * p().fps); edit(() => setTime(p(), k, side, goal)); if ((side === 'l' ? k.start : M.endOf(k)) !== goal) say('となりとぶつかるので、入れられる所までにしました'); fill(); };
    }
    words.rows = 1; words.spellcheck = false; words.setAttribute('aria-label', '文字'); words.oninput = () => { const k = c(); if (!k) return; app.begin(); k.text = words.value; tall(); app.live(); }; words.onchange = () => { const k = c(); app.commit(); if (k) remake([k]); };
    // Enter で次の行へ、Shift+Enter で改行
    words.onkeydown = (e) => { if (e.key !== 'Enter' || e.isComposing || e.shiftKey) { e.stopPropagation(); return; } e.preventDefault(); e.stopPropagation(); words.blur(); const l = shown(), n = l[l.findIndex((k) => k.id === id) + 1]; if (n) { go(n); rows.get(n.id)?.words.focus(); } };
    const tall = () => { words.rows = Math.min(6, words.value.split('\n').length); };
    const cut = btn('分ける', '文字の中のカーソルの所で 2 つに分ける', () => { const k = c(), at = words.selectionStart; let n; edit(() => { n = splitAt(p(), k, at); }); if (!n) say('分けたい所にカーソルを置いてから押してください', true); }), join = btn('次とつなぐ', '次の字幕と 1 つにする', () => { const k = c(), l = list().filter((q) => q.layer === k.layer); let ok; edit(() => { ok = joinNext(p(), k, l[l.indexOf(k) + 1]); }); if (!ok) say('つなげる字幕が、次にありません', true); }), drop = btn('消す', 'この行を消す', () => { edit(() => { p().clips = p().clips.filter((k) => k.id !== id); }); });
    cut.onpointerdown = (e) => e.preventDefault(); tools.append(cut, join, drop); r.append(no, a, b, who, words, tools);
    r.onpointerdown = (e) => {
      if (e.button) return; const k = c(); if (!k || e.target.closest('button')) return; const l = shown().map((q) => q.id);
      if (e.shiftKey && last && l.includes(last)) { e.preventDefault(); const [x, y] = [l.indexOf(last), l.indexOf(id)].sort((m, n) => m - n); return app.select(l.slice(x, y + 1)); } last = id;
      if (e.ctrlKey) { e.preventDefault(); return app.select(app.selection.includes(id) ? app.selection.filter((q) => q !== id) : [...app.selection, id]); } go(k);
    };
    const fill = () => { const k = c(); if (!k) return; const f = p().fps, on = document.activeElement; if (on !== a) a.value = clock(k.start, f); if (on !== b) b.value = clock(M.endOf(k), f); if ((on !== words || !app.pending) && words.value !== k.text) { words.value = k.text || ''; tall(); } who.textContent = k.type === 'voice' ? k.who || 'セリフ' : k.tr ? LANGS[k.tr] || '翻訳' : k.cap ? '' : 'テキスト'; cut.hidden = join.hidden = k.type === 'voice'; };
    return { r, no, words, fill };
  }
  let lit = null;
  const mark = () => { const f = player.frame; let on = null; for (const c of list()) if (c.start <= f && M.endOf(c) > f && rows.has(c.id)) on = c.id; if (on === lit) return; rows.get(lit)?.r.classList.remove('now'); lit = on; const r = rows.get(on)?.r; r?.classList.add('now'); if (r && player.playing) r.scrollIntoView({ block: 'nearest' }); };
  function draw() {
    if (box.hidden) return; const l = shown(), s = l.map((c) => c.id).join();
    if (s !== sig) { sig = s; const old = rows; rows = new Map(l.map((c) => [c.id, old.get(c.id) || makeRow(c.id)])); const want = l.map((c) => rows.get(c.id).r); [...body.children].forEach((e) => { if (!want.includes(e)) e.remove(); }); want.forEach((e, i) => { if (body.children[i] !== e) body.insertBefore(e, body.children[i] || null); }); if (!l.length) body.append(el('p', 'empty', word ? '見つかりません' : '字幕がまだありません。「字幕を足す」か、「声・字幕」の自動字幕で作れます')); }
    l.forEach((c, i) => { const r = rows.get(c.id); r.no.textContent = i + 1; r.fill(); r.r.classList.toggle('on', app.selection.includes(c.id)); }); hits.textContent = word ? `${countHits(list(), word)} か所` : `${l.length} 行`; mark();
  }
  function toggle(on = box.hidden) { box.hidden = !on; if (on) { sig = ''; draw(); const r = rows.get(app.selection[0])?.r || rows.get(lit)?.r; r?.scrollIntoView({ block: 'center' }); } }
  return { draw, mark: () => { if (!box.hidden) mark(); }, toggle };
}
