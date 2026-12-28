// どこまでも続く背景。カメラを動かしても引いても、端が出ない。clip.endless = 'tile'（続ける） / 'mirror'（絵を裏返しながら並べる）
import { DECOS } from './deco.js';
import { kindOf } from './model.js';

export const ENDLESS = { '': 'しない', tile: '並べて続ける', mirror: '裏返しながら並べる' };
export const isEndless = (p, c) => !!c.endless && (c.type === 'deco' ? !!DECOS[c.dcKind]?.back : ['image', 'video', 'flip'].includes(kindOf(p, c)));
// 切り替えか、登場・退場の途中か
export const isActing = ({ c, t, trans }) => !!(trans.length || (c.cin && t + 0.5 < c.cin.dur) || (c.cout && t + 0.5 > c.dur - c.cout.dur));
// 切り替えと登場・退場を外した写し
export const bareOf = (c) => ({ ...c, tin: null, tout: null, cin: null, cout: null });

let sheet;
// 絵を並べて box をうめる。o の座標はクリップの真ん中が原点。1 枚ずつ置くと継ぎ目に線が出るので、くり返しの塗りを使う
export function tile(o, img, how, { w, h, fw, fh, pad, crop, box, res }) {
  const x = -w / 2 + crop[0] * w, y = -h / 2 + crop[1] * h, cw = w * (1 - crop[0] - crop[2]), ch = h * (1 - crop[1] - crop[3]), n = how === 'mirror' ? 2 : 1; if (cw < 1 || ch < 1) return;
  const m = Math.min(res, 4096 / n / cw, 4096 / n / ch), W = Math.max(2, Math.round(cw * m)), H = Math.max(2, Math.round(ch * m));
  sheet ||= new OffscreenCanvas(1, 1); sheet.width = W * n; sheet.height = H * n; const g = sheet.getContext('2d'); g.imageSmoothingQuality = 'high';
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    g.save(); g.translate(i ? W * 2 : 0, j ? H * 2 : 0); g.scale(i ? -1 : 1, j ? -1 : 1); g.beginPath(); g.rect(0, 0, W, H); g.clip(); g.scale(W / cw, H / ch); g.drawImage(img, -w / 2 - pad - x, -h / 2 - pad - y, fw, fh); g.restore();
  }
  const s = o.createPattern(sheet, 'repeat'); s.setTransform(new DOMMatrix([cw / W, 0, 0, ch / H, x, y])); o.imageSmoothingQuality = 'high'; o.fillStyle = s; o.fillRect(box[0], box[1], box[2] - box[0], box[3] - box[1]);
}
