// タイムラインの受け渡し（FCPXML）の読み書き。DaVinci Resolve などが読める（画面には触らない）
import { plainOf } from './ruby.js';
import { mediaOf, kindOf, endOf, totalFrames } from './model.js';
import { valueAt, srcTime, EASES } from './anim.js';
import { baked } from './anchor.js';
import { pointsOf, plainSize, straight, lost, noteLost, noteSound } from './items.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
const urlOf = (f) => `file:///${f.replace(/\\/g, '/').split('/').map((s, i) => (i === 0 && /^[a-z]:$/i.test(s) ? s : encodeURIComponent(s))).join('/')}`;
const rgba = (c) => `${[1, 3, 5].map((i) => +(parseInt(String(c || '#ffffff').slice(i, i + 2), 16) / 255).toFixed(4)).join(' ')} 1`;
const db = (v) => (v <= 0 ? '-96dB' : `${+(20 * Math.log10(v / 100)).toFixed(2)}dB`);
const TITLE = '.../Titles.localized/Bumper:Opener.localized/Basic Title.localized/Basic Title.moti';

export function toFcpxml(p, name = 'CMC', sizeOf = plainSize(p)) {
  const L = lost(), fps = p.fps, T = (n) => (n ? `${Math.round(n)}/${fps}s` : '0s'), total = totalFrames(p), res = [], assets = new Map();
  const format = (id, w, h, rate) => `<format id="${id}"${rate ? ` frameDuration="${rate}"` : ''} width="${w}" height="${h}" colorSpace="1-1-1 (Rec. 709)"/>`;
  res.push(format('r1', p.width, p.height, `1/${fps}s`)); let title = false;
  const rateOf = (f) => { const n = Math.round(f || fps); return Math.abs(f - (n * 1000) / 1001) < 0.005 ? `1001/${n * 1000}s` : `100/${Math.round((f || fps) * 100)}s`; };
  const asset = (m) => {
    if (assets.has(m.id)) return assets.get(m.id);
    const id = `a${assets.size + 1}`, still = m.kind === 'image'; assets.set(m.id, id);
    if (m.width) res.push(format(`f${id}`, m.width, m.height, still ? '' : rateOf(m.fps)));
    res.push(`<asset id="${id}" name="${esc(m.name)}" start="0s" duration="${still ? '0s' : T(m.duration * fps)}"${m.width ? ` hasVideo="1" format="f${id}"` : ''}${m.hasAudio ? ' hasAudio="1" audioSources="1" audioChannels="2" audioRate="48000"' : ''}><media-rep kind="original-media" src="${esc(urlOf(m.path))}"/></asset>`);
    return id;
  };
  const parts = [];
  for (const c of p.clips.filter((k) => !p.hidden.includes(k.layer)).sort((a, b) => a.start - b.start)) {
    const kind = kindOf(p, c), m = mediaOf(p, c);
    if (['camera', 'adjust', 'group', 'particle', 'wave', 'shape', 'deco', 'flip', 'draw', 'missing'].includes(kind)) { L.add({ camera: 'カメラ', adjust: '調整レイヤー', group: 'グループの動き', particle: '粒', wave: '音の波形', deco: '背景・飾り', flip: '絵の切り替え', draw: 'コマ描き', shape: '図形', missing: '見つからない素材' }[kind]); continue; }
    if (m?.psd) { L.add('PSD 立ち絵'); continue; }
    if (kind === 'audio') noteSound(L, c); if (kind !== 'audio') { noteLost(L, c); if (kind !== 'video' && kind !== 'image' && (c.bg || valueAt(c, 'strokeW', 0))) L.add('文字の縁・背景'); }
    if (kind === 'voice' || kind === 'audio') parts.push({ c, m, kind: 'audio', layer: c.layer });
    if (kind !== 'audio' && !(kind === 'voice' && c.sub === false)) parts.push({ c, m, kind: kind === 'voice' ? 'text' : kind, layer: c.layer });
  }
  // いちばん下の映像のレイヤーを本線に、ほかは上（音は下）につなぐ
  const seen = [...new Set(parts.filter((o) => o.kind !== 'audio').map((o) => o.layer))].sort((a, b) => a - b), heard = [...new Set(parts.filter((o) => o.kind === 'audio').map((o) => o.layer))].sort((a, b) => a - b), base = seen[0];
  // 部品の中での時刻の始まり。速さを変えたものは、変えたあとの時間で数える
  const inside = (o) => (o.kind === 'video' || o.kind === 'audio' ? Math.round((o.c.in / mean(o.c)) * fps) : 0);
  const mean = (c) => (c.curve ? Math.max(1e-3, ((srcTime(p, c, c.dur) - c.in) * fps) / c.dur) : c.speed || 1);
  const adjust = (o) => {
    const { c } = o, from = inside(o); let s = '';
    if ((o.kind === 'video' || o.kind === 'audio') && Math.abs(mean(c) - 1) > 1e-6) { const n = Math.round((o.m.duration * fps) / mean(c)); s += `<timeMap><timept time="0s" value="0s" interp="linear"/><timept time="${T(n)}" value="${T(o.m.duration * fps)}" interp="linear"/></timeMap>`; }
    if (o.kind !== 'audio') {
      const [read, fine] = baked(c, sizeOf), pts = pointsOf(c, ['x', 'y', 'scale', 'rsX', 'rsY', 'rotation', 'opacity'], read, straight, fine);
      const val = { position: (q) => `${+((q.x * 100) / p.height).toFixed(4)} ${+((-q.y * 100) / p.height).toFixed(4)}`, scale: (q) => `${+((q.scale * q.rsX) / 1e4).toFixed(5)} ${+((q.scale * q.rsY) / 1e4).toFixed(5)}`, rotation: (q) => String(+(-q.rotation).toFixed(3)) || '0', amount: (q) => String(+(q.opacity / 100).toFixed(4)) };
      const anim = (id) => (new Set(pts.map(([, q]) => val[id](q))).size > 1 ? `<param name="${id}"><keyframeAnimation>${pts.map(([t, q]) => `<keyframe time="${T(from + t)}" value="${val[id](q)}"/>`).join('')}</keyframeAnimation></param>` : '');
      const at = pts[0][1], tr = ['position', 'scale', 'rotation'], moved = at.x || at.y || at.scale !== 100 || at.rsX !== 100 || at.rsY !== 100 || at.rotation || tr.some(anim);
      if (o.kind !== 'text') s += '<adjust-conform type="fit"/>';
      if (moved) s += `<adjust-transform position="${val.position(at)}" scale="${val.scale(at)}" rotation="${val.rotation(at)}" anchor="0 0">${tr.map(anim).join('')}</adjust-transform>`;
      if (at.opacity !== 100 || anim('amount')) s += `<adjust-blend amount="${val.amount(at)}">${anim('amount')}</adjust-blend>`;
    }
    if (o.m?.hasAudio && o.kind !== 'text' && o.kind !== 'image') { const v = valueAt(c, 'volume', 0); if (c.keys?.volume?.length > 1) L.add('音量の動き'); if (v !== 100) s += `<adjust-volume amount="${db(v)}"/>`; }
    return s;
  };
  let style = 0;
  const xml = (o, offset, lane, kids = '') => {
    const { c, m } = o, at = `${lane ? ` lane="${lane}"` : ''} offset="${T(offset)}" duration="${T(c.dur)}" start="${T(inside(o))}"`;
    if (o.kind === 'text') {
      title = true; const id = `ts${++style}`, first = plainOf(c.text).split('\n')[0].slice(0, 40) || 'テキスト';
      return `<title name="${esc(first)}" ref="rt"${at}><text><text-style ref="${id}">${esc(plainOf(c.text))}</text-style></text><text-style-def id="${id}"><text-style font="${esc(c.font || 'Yu Gothic UI')}" fontSize="${+((valueAt(c, 'size', 0) * 1080) / p.height).toFixed(1)}" fontColor="${rgba(c.color)}" bold="${c.bold ? 1 : 0}" italic="${c.italic ? 1 : 0}" alignment="${c.align || 'center'}"/></text-style-def>${adjust(o)}${kids}</title>`;
    }
    const tag = o.kind === 'image' ? 'video' : 'asset-clip';
    return `<${tag} name="${esc(m.name)}" ref="${asset(m)}"${at}${o.kind === 'image' ? '' : ` format="${m.width ? `f${asset(m)}` : 'r1'}" tcFormat="NDF"`}${o.kind === 'audio' ? ' audioRole="dialogue"' : ''}>${adjust(o)}${kids}</${tag}>`;
  };
  const main = parts.filter((o) => o.kind !== 'audio' && o.layer === base), rest = parts.filter((o) => !main.includes(o)), line = []; let at = 0;
  const gap = (to) => { if (to > at) line.push({ start: at, dur: to - at }); };
  for (const o of main) { gap(o.c.start); line.push({ start: o.c.start, dur: o.c.dur, o }); at = endOf(o.c); }
  gap(total);
  const spine = line.map((k) => {
    const from = k.o ? inside(k.o) : 0;
    const kids = rest.filter((o) => o.c.start >= k.start && o.c.start < k.start + k.dur).map((o) => xml(o, from + o.c.start - k.start, o.kind === 'audio' ? -1 - heard.indexOf(o.layer) : seen.indexOf(o.layer))).join('');
    return k.o ? xml(k.o, k.start, 0, kids) : `<gap name="Gap" offset="${T(k.start)}" duration="${T(k.dur)}" start="0s">${kids}</gap>`;
  }).join('\n');
  if (title) res.push(`<effect id="rt" name="Basic Title" uid="${TITLE}"/>`);
  return { text: `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE fcpxml>\n<fcpxml version="1.9">\n<resources>\n${res.join('\n')}\n</resources>\n<library><event name="${esc(name)}"><project name="${esc(name)}"><sequence format="r1" duration="${T(total)}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k"><spine>\n${spine}\n</spine></sequence></project></event></library>\n</fcpxml>\n`, lost: L.list(), count: parts.length };
}

// ---- 読み込み
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unesc = (s) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (a, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(Number(d)) : ENT[n] ?? a));
// 小さな XML 読み取り。{ tag, at: 属性, kids, text }
export function parseXml(src) {
  const root = { tag: '', at: {}, kids: [], text: '' }, stack = [root];
  for (const m of src.matchAll(/<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^[>]|\[[\s\S]*?\])*>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g)) {
    const cur = stack.at(-1);
    if (m[1] !== undefined) cur.text += m[1];
    else if (m[2]) { if (stack.length < 2 || cur.tag !== m[2]) throw new Error('XML が壊れています'); stack.pop(); }
    else if (m[3]) { const e = { tag: m[3], at: {}, kids: [], text: '' }; for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) e.at[a[1]] = unesc(a[2] ?? a[3]); cur.kids.push(e); if (!m[5]) stack.push(e); }
    else if (m[6]) cur.text += unesc(m[6]);
  }
  if (stack.length !== 1) throw new Error('XML が途中で終わっています');
  return root;
}
const find = (e, tag) => { for (const k of e.kids) { if (k.tag === tag) return k; const f = find(k, tag); if (f) return f; } return null; };
const secs = (s) => { const m = /^(-?[\d.]+)(?:\/([\d.]+))?s?$/.exec(String(s ?? '0')); return m ? Number(m[1]) / Number(m[2] || 1) : 0; };
function fileOf(u) {
  let f = String(u || '').replace(/^file:\/\/(localhost)?/i, ''); try { f = decodeURIComponent(f); } catch { /* 記号がそのまま入っている */ }
  return /^\/[a-z]:/i.test(f) ? f.slice(1).replace(/\//g, '\\') : f;
}
const IMAGE = /\.(png|jpe?g|webp|bmp|gif|psd)$/i;
export function fromFcpxml(text) {
  const L = lost(), root = parseXml(text.replace(/^\ufeff/, '')), seq = find(root, 'sequence'), res = find(root, 'resources');
  if (!find(root, 'fcpxml') || !seq) throw new Error('FCPXML のタイムラインが見つかりません');
  const by = new Map((res?.kids || []).map((k) => [k.at.id, k])), fm = by.get(seq.at.format)?.at || {}, fps = 1 / (secs(fm.frameDuration) || 1 / 30), size = { width: Number(fm.width) || 1920, height: Number(fm.height) || 1080, fps };
  const items = [], H = size.height, fr = (s) => Math.round(s * fps);
  const CLIPS = ['asset-clip', 'clip', 'video', 'audio', 'title', 'ref-clip', 'sync-clip', 'mc-clip', 'gap'];
  // e を置く。tl はタイムラインでの始まり（秒）、lane は上下
  function put(e, tl, lane, only) {
    const local = secs(e.at.start), dur = secs(e.at.duration);
    if (e.tag !== 'gap') {
      let ref = e.at.ref && by.get(e.at.ref), src = local, body = null;
      if (e.tag === 'clip') { // 中身の video / audio が素材を指す
        const dig = (k) => k.kids.find((q) => ['video', 'audio'].includes(q.tag) && !q.at.lane);
        body = dig(e); ref = body && by.get(body.at.ref); src = body ? local - secs(body.at.offset) + secs(body.at.start) : local;
      }
      if (e.tag === 'title') items.push(style(e, { kind: 'text', start: fr(tl), dur: Math.max(1, fr(tl + dur) - fr(tl)), lane, set: titleOf(e), keys: {} }, local));
      else if (ref?.tag === 'asset') {
        const file = fileOf(ref.at.src || find(ref, 'media-rep')?.at.src), kind = ref.at.hasVideo !== '1' || e.tag === 'audio' || only === 'audio' ? 'audio' : IMAGE.test(file) ? 'image' : 'video', map = e.kids.find((k) => k.tag === 'timeMap')?.kids.filter((k) => k.tag === 'timept') || [];
        let speed = 1; const base = secs(ref.at.start);
        if (map.length > 1) {
          const a = map[0], b = map.at(-1); speed = (secs(b.at.value) - secs(a.at.value)) / (secs(b.at.time) - secs(a.at.time)); if (map.length > 2) L.add('途中で変わる速さ');
          if (!(speed > 0)) { L.add('逆再生・停止'); speed = 1; } else src = secs(a.at.value) + (local - secs(a.at.time)) * speed;
        }
        items.push(style(e, { kind, file, start: fr(tl), dur: Math.max(1, fr(tl + dur) - fr(tl)), lane, in: kind === 'image' ? 0 : Math.max(0, src - base), speed, set: {}, keys: {} }, local));
      } else L.add({ 'ref-clip': '複合クリップ', 'sync-clip': '同期クリップ', 'mc-clip': 'マルチカム' }[e.tag] || '素材のわからないクリップ');
    }
    for (const k of e.kids) if (k.at.lane || k.tag === 'spine') {
      const to = tl + secs(k.at.offset) - local, ln = lane + Number(k.at.lane || 0);
      if (k.tag === 'spine') chain(k, to, ln); else if (CLIPS.includes(k.tag)) put(k, to, ln);
    }
  }
  function chain(sp, tl, lane) { let at = 0; for (const k of sp.kids) { if (k.tag === 'transition') { L.add('切り替え'); continue; } if (!CLIPS.includes(k.tag)) continue; const o = k.at.offset === undefined ? at : secs(k.at.offset); put(k, tl + o, lane); at = o + secs(k.at.duration); } }
  function style(e, o, local) {
    const keys = (el, id, props) => {
      const an = el.kids.find((k) => k.tag === 'param' && k.at.name === id), l = an && find(an, 'keyframeAnimation')?.kids.filter((k) => k.tag === 'keyframe'); if (!l?.length) return;
      for (const [prop, get] of props) { const q = l.map((k) => ({ t: fr(secs(k.at.time) - local), v: get(k.at.value.split(/\s+/).map(Number)), e: /ease/i.test(k.at.interp || '') ? EASES.smooth[1] : EASES.linear[1] })); if (q.length > 1) o.keys[prop] = q; o.set[prop] = q[0].v; }
    };
    if (o.kind !== 'audio') for (const a of e.kids) {
      if (a.tag === 'adjust-transform') {
        const [x, y] = (a.at.position || '0 0').split(/\s+/).map(Number), [sx, sy] = (a.at.scale || '1 1').split(/\s+/).map(Number); const tall = ([u, v]) => (u && v !== undefined ? Math.min(1000, Math.max(1, Math.abs(v / u) * 100)) : 100); // 縦横で違う拡大率は、縦の倍率にする
        Object.assign(o.set, { x: (x * H) / 100, y: (-y * H) / 100, scale: sx * 100, rotation: -Number(a.at.rotation || 0) });
        keys(a, 'position', [['x', ([v]) => (v * H) / 100], ['y', ([, v]) => (-v * H) / 100]]); if (Math.abs(sx - (sy ?? sx)) > 1e-3) o.set.rsY = tall([sx, sy]); keys(a, 'scale', [['scale', ([v]) => v * 100], ['rsY', tall]]); if (o.keys.rsY?.every((q) => Math.abs(q.v - 100) < 0.1)) { delete o.keys.rsY; delete o.set.rsY; } keys(a, 'rotation', [['rotation', ([v]) => -v]]);
      } else if (a.tag === 'adjust-blend') { o.set.opacity = Number(a.at.amount ?? 1) * 100; keys(a, 'amount', [['opacity', ([v]) => v * 100]]); }
      else if (a.tag === 'adjust-crop') L.add('切り抜き');
      else if (/^filter-/.test(a.tag)) L.add(a.at.name || '効果');
    }
    const v = e.kids.find((k) => k.tag === 'adjust-volume'); if (v && o.kind !== 'text') { const d = parseFloat(v.at.amount); o.set.volume = Number.isFinite(d) ? Math.min(200, d <= -96 ? 0 : 100 * 10 ** (d / 20)) : 100; }
    if (e.at.enabled === '0') { L.add('無効にしたクリップ'); o.off = true; }
    return o;
  }
  function titleOf(e) {
    const text = e.kids.filter((k) => k.tag === 'text').map((t) => (t.kids.length ? t.kids.map((k) => k.text).join('') : t.text)).join('\n').trim(), s = find(e, 'text-style-def')?.kids.find((k) => k.tag === 'text-style')?.at || {};
    const col = (v) => `#${String(v).split(/\s+/).slice(0, 3).map((n) => Math.round(Math.min(1, Math.max(0, Number(n) || 0)) * 255).toString(16).padStart(2, '0')).join('')}`;
    return { text: text || e.at.name || 'テキスト', size: ((Number(s.fontSize) || 60) * H) / 1080, font: s.font || 'Yu Gothic UI', color: s.fontColor ? col(s.fontColor) : '#ffffff', bold: s.bold === '1' || /bold/i.test(s.fontFace || ''), italic: s.italic === '1', align: ['left', 'right'].includes(s.alignment) ? s.alignment : 'center' };
  }
  const spine = seq.kids.find((k) => k.tag === 'spine'); if (!spine) throw new Error('FCPXML のタイムラインが空です');
  chain(spine, 0, 0);
  // 映像は下の段から順に、音はその上のレイヤーへ
  const live = items.filter((o) => !o.off), vis = [...new Set(live.filter((o) => o.kind !== 'audio').map((o) => o.lane))].sort((a, b) => a - b), aud = [...new Set(live.filter((o) => o.kind === 'audio').map((o) => o.lane))].sort((a, b) => b - a);
  for (const o of live) o.layer = o.kind === 'audio' ? vis.length + aud.indexOf(o.lane) : vis.indexOf(o.lane);
  return { size, items: live, lost: L.list() };
}
