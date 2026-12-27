// 設定欄のフォント選び。名前で探せて、その文字のまま見本が出る
import { plainOf } from './ruby.js';
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

// 英語の名前で登録されているフォントを、日本語でも探せるようにする: [名前に含まれる文字, 探せる言葉]
const WORDS = [
  ['Yu Gothic', '游ゴシック ゆうごしっく'], ['Yu Mincho', '游明朝 ゆうみんちょう'], ['Meiryo', 'メイリオ'], ['MS Gothic', 'MSゴシック'], ['MS PGothic', 'MSPゴシック'], ['MS Mincho', 'MS明朝'], ['MS PMincho', 'MSP明朝'], ['BIZ UD', 'ユニバーサルデザイン'],
  ['HGP', '創英'], ['Kakugothic', '角ゴシック'], ['Kakupoptai', '創英角ポップ体'], ['Seikaisho', '正楷書体'], ['Gyosho', '行書体'], ['Kyokasho', '教科書体'], ['UD Digi', '教科書体'],
  ['Gothic', 'ゴシック'], ['Mincho', '明朝'], ['Maru', '丸ゴシック まる'], ['Rounded', '丸ゴシック まる'], ['Noto Sans', '源ノ角ゴシック ゴシック'], ['Noto Serif', '源ノ明朝 明朝'], ['Antique', 'アンチック'], ['Kaisei', '解星 明朝'], ['Shippori', 'しっぽり 明朝'],
  ['Kiwi Maru', 'キウイ丸'], ['Hachi Maru', 'はちまるポップ 手書き'], ['Dela Gothic', 'デラゴシック 極太'], ['Reggae', 'レゲエ'], ['RocknRoll', 'ロックンロール'], ['Yusei Magic', '油性マジック 手書き'], ['Potta', 'ポッタ 筆'], ['Yuji', '佑字 筆 手書き'], ['Klee', 'クレー 手書き 教科書'], ['Zen Kurenaido', '紅道 手書き'], ['Yomogi', 'よもぎ 手書き'], ['Rampart', 'ランパート 立体'], ['Train One', 'トレイン 線路'], ['Stick', 'ステッキ'], ['DotGothic', 'ドット ピクセル'], ['Mochiy', 'モッチーポップ'], ['Cherry Bomb', 'チェリーボム'], ['Monomaniac', 'モノマニアック'], ['Slackside', 'スラックサイド 手書き'], ['Darumadrop', 'だるまどろっぷ'], ['Tsukimi', '月見 丸'], ['Chokokutai', '彫刻体'], ['Hina Mincho', 'ひな明朝'], ['New Tegomin', 'ニューテゴミン 手書き'], ['Kosugi', '小杉'], ['Sawarabi', 'さわらび'], ['LINE Seed', 'ラインシード'], ['Murecho', 'ムレチョ'],
];
// 全角と半角、大文字と小文字、ひらがなとカタカナ、空白の違いを気にせず探す
export const plain = (s) => s.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[\s\-_・]/g, '');
const keys = new Map();
export function fontHit(family, query, more = '') {
  const id = `${family}|${more}`;
  if (!keys.has(id)) keys.set(id, plain([family, more, ...WORDS.filter(([k]) => family.toLowerCase().includes(k.toLowerCase())).map((w) => w[1])].join('|')));
  return query.split(/\s+/).filter(Boolean).every((w) => keys.get(id).includes(plain(w))); // 空白で区切ると、全部を含むもの
}

let close = () => {};
// o: { current, own(): CMC に入れたフォント, fonts(): PC のフォント, names(): 別名の Map, ready: PC のフォントを読み終えると解決する約束, text: 見本の文字, pick(名前), more(探した言葉) }
export function openFontPick(anchor, o) {
  close();
  let all, own;
  const load = () => { own = new Set(o.own()); all = [...new Set([...own, ...o.fonts(), o.current])].filter(Boolean); };
  load();
  let star = new Set(read('fontStar')), kind = 'all', rows = [], at = -1;
  const box = el('div'), q = el('input'), tabs = el('div', 'fptabs'), list = el('div', 'fplist'), foot = el('button', 'wide', 'Google Fonts や BOOTH で探す...');
  box.id = 'fontPick'; q.type = 'text'; q.placeholder = 'フォントを探す'; q.setAttribute('aria-label', 'フォントを探す');
  const sample = plainOf(o.text).replace(/\s+/g, ' ').trim().slice(0, 14) || 'あア永遠 ABC';
  const point = (i) => { rows[at]?.classList.remove('at'); at = Math.max(0, Math.min(rows.length - 1, i)); rows[at]?.classList.add('at'); rows[at]?.scrollIntoView({ block: 'nearest' }); };
  const pick = (f) => { write('fontRecent', [f, ...read('fontRecent').filter((k) => k !== f)].slice(0, 12)); shut(); o.pick(f); };
  const draw = () => {
    const recent = read('fontRecent'), src = { all, star: all.filter((f) => star.has(f)), recent: recent.filter((f) => all.includes(f)), own: all.filter((f) => own.has(f)) }[kind];
    const hit = src.filter((f) => fontHit(f, q.value, o.names()?.get(f)));
    rows = hit.map((f, i) => {
      const r = el('div', `fprow${f === o.current ? ' on' : ''}`), s = el('button', star.has(f) ? 'star on' : 'star', star.has(f) ? '★' : '☆'), v = el('span', 'fpv', sample);
      r.dataset.family = f; s.title = 'お気に入り'; s.tabIndex = -1; v.style.fontFamily = `"${f.replace(/["\\]/g, '')}"`;
      s.onclick = (e) => { e.stopPropagation(); if (star.has(f)) star.delete(f); else star.add(f); write('fontStar', [...star]); s.classList.toggle('on', star.has(f)); s.textContent = star.has(f) ? '★' : '☆'; };
      r.onclick = () => pick(f); r.onpointermove = () => { if (at !== i) { rows[at]?.classList.remove('at'); at = i; r.classList.add('at'); } };
      r.append(s, el('span', 'fpn', f), v); return r;
    });
    list.replaceChildren(...rows);
    if (!rows.length) list.append(el('div', 'empty', q.value ? '見つかりません。下のボタンから、ネットのフォントも探せます。' : 'まだありません。'));
    at = -1; const i = q.value ? 0 : hit.indexOf(o.current); if (rows.length) point(Math.max(0, i));
  };
  for (const [k, t] of [['all', 'すべて'], ['recent', '最近'], ['star', 'お気に入り'], ['own', '入れたもの']]) { const b = el('button', k === kind ? 'on' : '', t); b.dataset.k = k; b.onclick = () => { kind = k; for (const x of tabs.children) x.classList.toggle('on', x === b); draw(); q.focus(); }; tabs.append(b); }
  q.oninput = draw;
  box.onkeydown = (e) => {
    e.stopPropagation();
    if (e.isComposing) return;
    const n = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
    if (n) { e.preventDefault(); point(at + n); } else if (e.key === 'Enter' && e.target === q && rows[at]) { e.preventDefault(); pick(rows[at].dataset.family); } else if (e.key === 'Escape') { e.preventDefault(); shut(); }
  };
  foot.onclick = () => { const w = q.value; shut(); o.more(w); };
  const out = (e) => { if (!box.contains(e.target) && !anchor.contains(e.target)) shut(); };
  const shut = close = () => { box.remove(); document.removeEventListener('pointerdown', out, true); close = () => {}; };
  box.append(q, tabs, list, foot); document.body.append(box);
  const a = anchor.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
  box.style.left = `${Math.max(8, Math.min(a.right - w, innerWidth - w - 8))}px`; box.style.top = `${Math.max(8, Math.min(a.bottom + 2, innerHeight - h - 8))}px`;
  document.addEventListener('pointerdown', out, true);
  draw(); q.focus();
  o.ready?.then(() => { if (box.isConnected && o.fonts().some((f) => !all.includes(f))) { load(); draw(); } }); // 起動直後は、あとから届く
}
