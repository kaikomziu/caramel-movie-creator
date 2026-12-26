// フォントのダイアログ（Google Fonts・BOOTH・入っているフォント）
import { registerFonts } from './fontface.js';
import { fontHit } from './fontpick.js';
const dlg = document.getElementById('dlg');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
let onChange = () => {}, use = () => {}, mine = [], all = null, msg = () => {}, redraw = () => {};
export async function initFonts(change, pick) {
  onChange = change; use = pick;
  cmc.onFonts(async (v) => {
    if (v.added) await added(v.added);
    msg(v.busy || v.error || `${v.added.join('、')} を追加しました`, !!v.error);
  });
  await refresh();
}
async function refresh() { mine = await registerFonts(); onChange(mine); redraw(); }
async function added(names) { await refresh(); if (names.length) use(names[0]); }
export async function installFiles(files) {
  const got = [];
  for (const f of files) got.push(...await cmc.call('fonts:install', f));
  await added(got);
  return got;
}

const shown = new Map(); // 見本用の小さなフォント
function sample(node, family) {
  if (!shown.has(family)) shown.set(family, cmc.call('fonts:preview', family).then(async (b) => { if (!b) throw new Error(); const f = new FontFace(`見本 ${family}`, b); await f.load(); document.fonts.add(f); }));
  shown.get(family).then(() => { node.style.fontFamily = `"見本 ${family}"`; node.classList.add('ready'); }, () => { shown.delete(family); node.textContent = '見本を出せません'; });
}

const CATS = { 'Sans Serif': 'ゴシック', Serif: '明朝・セリフ', Display: '飾り文字', Handwriting: '手書き', Monospace: '等幅' };
export function fontsDialog(say, word = '') {
  dlg.innerHTML = `<h2>フォント</h2><div class="tabs" id="ft"><button data-f="google" class="on">Google Fonts</button><button data-f="booth">BOOTH</button><button data-f="mine">入れたフォント</button></div>
    <div class="fontbody"><div data-fp="google"><div class="inline"><input id="fq" type="text" placeholder="名前や雰囲気で探す（例: 丸ゴシック、手書き、筆）" aria-label="フォントを探す"><select id="fj" aria-label="言語"><option value="ja">日本語</option><option value="">すべての言語</option></select><select id="fc" aria-label="種類"><option value="">すべての種類</option>${Object.entries(CATS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></div><div id="fn" class="note"></div><div id="fl" class="fonts list"></div></div>
    <div data-fp="booth" hidden><p>BOOTH の画面を開きます。ログインや購入はその画面で行ってください。<br>ダウンロードしたフォント（zip / ttf / otf）は、そのまま CMC に入ります。</p><div class="inline"><input id="bq" type="text" value="フォント" aria-label="BOOTH で探す言葉"><label class="inline"><input id="bz" type="checkbox" checked>無料だけ</label><button class="primary" id="fb">BOOTH で探す</button></div><p class="note">使ってよい範囲（動画での利用・商用・クレジットなど）は、フォントごとに配布ページで確かめてください。</p></div>
    <div data-fp="mine" hidden><button id="fa">ファイルから追加...</button><div id="fm" class="fonts list"></div></div></div>
    <div class="btns"><span id="fs" role="status"></span><button id="fx">閉じる</button></div>`;
  dlg.classList.add('wide');
  const $ = (id) => dlg.querySelector(`#${id}`);
  msg = (t, err) => { if (!dlg.open || !$('fs')) return say(t, err); $('fs').textContent = t; $('fs').className = err ? 'err' : ''; };
  const seen = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { seen.unobserve(e.target); sample(e.target, e.target.dataset.family); } }, { root: $('fl'), rootMargin: '150px' });
  dlg.addEventListener('close', () => { dlg.classList.remove('wide'); seen.disconnect(); msg = say; redraw = () => {}; }, { once: true });
  for (const b of dlg.querySelectorAll('[data-f]')) b.onclick = () => { for (const k of dlg.querySelectorAll('[data-f]')) k.classList.toggle('on', k === b); for (const p of dlg.querySelectorAll('[data-fp]')) p.hidden = p.dataset.fp !== b.dataset.f; };
  $('fx').onclick = () => dlg.close();
  $('fb').onclick = () => cmc.call('fonts:booth', $('bq').value, $('bz').checked).catch((e) => msg(e.message, true));
  $('fa').onclick = async () => { try { const f = await cmc.call('fonts:pick'); if (f.length) msg(`${(await installFiles(f)).join('、')} を追加しました`); } catch (e) { msg(e.message, true); } };

  const box = $('fl');
  let hits = [], n = 0;
  const more = () => {
    for (const f of hits.slice(n, n += 40)) {
      const row = el('div', 'font'), s = el('div', 'fsample', f.ja ? 'あア永遠の夢 ABC123' : 'ABC123'), b = el('button', '', '');
      s.dataset.family = f.family;
      const state = () => { const has = mine.includes(f.family); b.textContent = has ? '使う' : 'ダウンロード'; return has; };
      state(); row.state = state;
      b.onclick = async () => {
        if (state()) { use(f.family); msg(`${f.family} にしました`); return; }
        b.disabled = true; b.textContent = '取得中'; msg(`${f.family} をダウンロードしています`);
        try { await added(await cmc.call('fonts:download', f.family)); msg(`${f.family} を追加しました`); } catch (e) { msg(e.message, true); }
        b.disabled = false; state();
      };
      row.append(el('div', 'fname', f.family), s, b); box.append(row); seen.observe(s);
    }
  };
  const search = () => {
    if (!all) return;
    const q = $('fq').value.trim(), c = $('fc').value, ja = $('fj').value;
    hits = all.filter((f) => (!ja || f.ja) && (!c || f.cat === c) && (!q || fontHit(f.family, q, CATS[f.cat])));
    $('fn').textContent = `${hits.length} 書体`;
    n = 0; box.replaceChildren(); box.scrollTop = 0; more();
    if (!hits.length) box.append(el('div', 'empty', '見つかりません。'));
  };
  $('fq').value = word; if (word) $('bq').value = `フォント ${word}`;
  $('bq').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) $('fb').click(); };
  $('fq').oninput = search; $('fc').onchange = search; $('fj').onchange = search;
  box.onscroll = () => { if (n < hits.length && box.scrollTop + box.clientHeight > box.scrollHeight - 300) more(); };
  redraw = () => {
    for (const r of box.children) r.state?.();
    $('fm').replaceChildren(...mine.map((f) => {
      const row = el('div', 'font'), s = el('div', 'fsample ready', 'あア永遠の夢 ABC123'), k = el('div', 'fbtn'), b = el('button', '', '使う'), d = el('button', '', '消す');
      s.style.fontFamily = `"${f}"`;
      b.onclick = () => { use(f); msg(`${f} にしました`); };
      d.onclick = async () => { await cmc.call('fonts:remove', f); await refresh(); msg(`${f} を CMC から消しました`); };
      k.append(b, d); row.append(el('div', 'fname', f), s, k); return row;
    }));
    if (!mine.length) $('fm').append(el('div', 'empty', 'まだありません。'));
  };
  redraw();
  if (!dlg.open) dlg.showModal();
  if (all) search();
  else { box.append(el('div', 'empty', '一覧を読み込んでいます')); cmc.call('fonts:google').then((l) => { all = l; if (dlg.contains(box)) search(); }, (e) => { box.replaceChildren(el('div', 'empty', e.message)); }); }
}
