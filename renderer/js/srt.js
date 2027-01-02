// 字幕ファイル（SRT・WebVTT）の読み書き（画面には触らない）
import { plainOf } from './ruby.js';
import { endOf } from './model.js';

const stamp = (sec) => { const ms = Math.round(sec * 1000), z = (n, w = 2) => String(n).padStart(w, '0'); return `${z(Math.floor(ms / 3600000))}:${z(Math.floor(ms / 60000) % 60)}:${z(Math.floor(ms / 1000) % 60)},${z(ms % 1000, 3)}`; };

// 書き出す字幕。自動字幕・読み込んだ字幕・セリフの字幕。どれもなければ、ふつうのテキスト全部
// lang があれば、その言葉の翻訳だけ
export const langsOf = (p) => [...new Set(p.clips.filter((c) => c.tr && !p.hidden.includes(c.layer)).map((c) => c.tr))];
export function subsOf(p, lang = '') {
  const see = p.clips.filter((c) => !p.hidden.includes(c.layer) && plainOf(c.text).trim() && (c.tr || '') === lang), own = see.filter((c) => c.cap || (c.type === 'voice' && c.sub !== false));
  return (own.length ? own : see.filter((c) => c.type === 'text')).sort((a, b) => a.start - b.start || a.layer - b.layer);
}
export function toSrt(p, lang) {
  // 空の行は字幕の区切りになるので、文の中からは除く
  return subsOf(p, lang).map((c, i) => `${i + 1}\r\n${stamp(c.start / p.fps)} --> ${stamp(endOf(c) / p.fps)}\r\n${plainOf(c.text).split(/\r?\n/).filter((l) => l.trim()).join('\r\n')}\r\n`).join('\r\n');
}

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})\s*-->\s*(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})/;
const ENT = { amp: '&', lt: '<', gt: '>', nbsp: ' ', quot: '"' };
// 戻り値は [{ start, end（秒）, text }]
export function fromSrt(text) {
  const lines = text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/), out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = TIME.exec(lines[i]);
    if (!m) continue;
    const at = (k) => Number(m[k] || 0) * 3600 + Number(m[k + 1]) * 60 + Number(m[k + 2]) + Number(m[k + 3].padEnd(3, '0')) / 1000, body = [];
    while (i + 1 < lines.length && lines[i + 1].trim() && !TIME.test(lines[i + 1])) body.push(lines[++i]);
    if (i + 1 < lines.length && TIME.test(lines[i + 1]) && /^\d+$/.test(body.at(-1) || '')) body.pop(); // 空の行がないファイルの、次の番号
    const t = body.join('\n').replace(/<\/?[a-z][^>]*>|<[\d:.]+>|\{\\[^}]*\}/gi, '').replace(/&(amp|lt|gt|nbsp|quot);/g, (_a, k) => ENT[k]).trim();
    if (t && at(5) > at(1)) out.push({ start: at(1), end: at(5), text: t });
  }
  return out.sort((a, b) => a.start - b.start);
}
