// 「動き」「切り替え」の見本。小さなプロジェクトを作り、本番と同じ合成（renderFrame）で動かす
import * as M from './model.js';
import * as A from './anim.js';
import { renderFrame } from './compositor.js';

const W = 480, H = 270, FPS = 30;
const blank = () => ({ ...M.newProject(), width: W, height: H, fps: FPS });
const deco = (p, kind, start, dur, a, b) => Object.assign(M.addDeco(p, kind, start, 0), { start, dur, layer: 0, fill: a, fill2: b });
const shape = (p, kind, layer, set) => Object.assign(M.addShape(p, kind, 0, layer), { start: 0, layer, ...set });

export function motionScene(id) {
  const p = blank(), kind = A.MOTIONS[id][2], dur = 66; let c;
  if (kind === 'camera') {
    Object.assign(deco(p, 'check', 0, dur, '#3a2c20', '#2a211a'), { w: W * 2, h: H * 2 });
    shape(p, 'star', 1, { dur, x: -110, y: 20 }); shape(p, 'ellipse', 2, { dur, x: 100, y: -30, fill: '#6b93bd', w: 70, h: 70 }); shape(p, 'rect', 3, { dur, x: 40, y: 70, fill: '#c86f8f', w: 90, h: 36 });
    c = Object.assign(M.addCamera(p, 0, 4), { start: 0, dur });
  } else if (kind === 'text') c = Object.assign(M.addText(p, 0, 0), { text: 'キャラメル', size: 62, dur });
  else c = shape(p, 'star', 0, { dur, w: 120, h: 120, ...(kind === 'shape' && { fill: null, stroke: '#ffb765', strokeW: 6 }) });
  A.applyMotion(p, c, id, 12);
  return { p, dur };
}
// 登場・退場・ずっと動くアニメの見本。id: cin / cout / cloop（全体）、ain / aout / aloop（1 文字ずつ）
export function showScene(id, value) {
  const p = blank(), whole = id[0] === 'c', dur = 72, pad = 8;
  const c = whole ? shape(p, 'star', 0, { w: 120, h: 120 }) : Object.assign(M.addText(p, 0, 0), { text: 'キャラメル', size: 62 });
  Object.assign(c, { start: /in$/.test(id) ? pad : 0, dur: /loop$/.test(id) ? dur : dur - pad, [id]: value });
  return { p, dur };
}
export function transScene(type, side) {
  const p = blank(), t = { type, dur: 22 }, a = deco(p, 'stripe', 0, 32, '#d68534', '#f3dcc0');
  if (side === 'tout') { a.dur = 46; a.tout = t; return { p, dur: 56 }; }
  deco(p, 'dot', 32, 34, '#ffffff', '#4f7fa8').tin = t;
  return { p, dur: 66 };
}

export class Demo {
  constructor(canvas) { this.cv = canvas; this.g = canvas.getContext('2d'); canvas.width = W; canvas.height = H; this.rest('マウスを乗せると、ここで動きます'); }
  rest(text) {
    const { g } = this; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none';
    g.fillStyle = '#100e0d'; g.fillRect(0, 0, W, H); g.fillStyle = '#a69c91'; g.font = '19px "Yu Gothic UI"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H / 2); g.textAlign = 'left';
  }
  play(scene) {
    this.stop(); const t0 = performance.now(); let last = -1;
    const step = () => {
      const f = Math.floor(((performance.now() - t0) / 1000) * FPS) % scene.dur;
      if (f !== last) { last = this.frame = f; renderFrame(this.g, scene.p, f, 1, () => null, true); }
      this.raf = requestAnimationFrame(step);
    };
    step();
  }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  // ボタンに乗っている間だけ動かす。離れたら最後の絵で止める
  bind(button, make) { button.addEventListener('pointerenter', () => this.play(make())); button.addEventListener('pointerleave', () => this.stop()); }
}
