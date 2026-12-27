// ホームページ（docs/index.html）に載せる動画と画面の画像を、CMC を自動操作して作る。引数: hero / hair / boil / arm / shot
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { exportAndCompare, ff } from '../test/compare.mjs';
const require = createRequire(import.meta.url), root = path.resolve(import.meta.dirname, '..'), only = process.argv[2] || 'hero', work = path.join(root, 'test/out', `site-${only}`), user = path.join(work, 'user'), media = path.join(root, 'docs/media');
fs.rmSync(work, { recursive: true, force: true }); for (const d of [user, media]) fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ lastDir: work }));
const e = await _electron.launch({ executablePath: require('electron'), args: [root, '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
try {
  const w = await e.firstWindow(); await w.waitForSelector('#files > *'); const ev = (f, a) => w.evaluate(f, a);
  // 絵を描いて PNG にし、タイムラインに置く。code は g（1280x720 の 2D）と P（線画）を使う
  const pic = async (name, code) => {
    const b = await ev(async (code) => { const c = new OffscreenCanvas(1280, 720), g = c.getContext('2d'); g.lineWidth = 7; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#3a2016'; const P = (d, fill, line = true) => { const p = new Path2D(d); if (fill) { g.fillStyle = fill; g.fill(p); } if (line) g.stroke(p); }; new Function('g', 'P', code)(g, P); const a = new Uint8Array(await (await c.convertToBlob()).arrayBuffer()); let t = ''; for (const x of a) t += String.fromCharCode(x); return btoa(t); }, code);
    const f = path.join(work, `${name}.png`); fs.writeFileSync(f, Buffer.from(b, 'base64')); return f;
  };
  await ev(() => { Object.assign(__cmc.app.project, { width: 1280, height: 720, fps: 30 }); __cmc.app.commit(); });
  const put = async (files, dur) => { for (const [i, f] of files.entries()) await ev(([f, i]) => __cmc.placeFiles([f], 0, i), [f, i + 1]); await ev((d) => { for (const c of __cmc.app.project.clips) c.dur = d; __cmc.app.commit(); }, dur); };
  const back = (kind, fill, fill2, dur) => ev(([k, a, b, d]) => __cmc.app.edit(() => { const { M, app } = __cmc, c = M.addDeco(app.project, k, 0, 0); Object.assign(c, { layer: 0, start: 0, dur: d, fill: a, fill2: b, seed: 7 }); }), [kind, fill, fill2, dur]);

  if (only === 'hero' || only === 'shot') await ev((shot) => __cmc.app.edit(() => {
    const { M, A, app } = __cmc, p = app.project; let l;
    const bg = (k, at, dur, o) => Object.assign(M.addDeco(p, k, at, 0), { layer: 0, start: at, dur, seed: 7, ...o });
    const tx = (text, at, dur, y, size, o) => Object.assign(M.addText(p, at, l), { layer: l++, start: at, dur, text, y, size, font: 'Dela Gothic One', bold: false, color: '#ffffff', stroke: '#4a2512', strokeW: 16, ...o });
    const an = (type, dur, gap, order = 'fwd') => ({ type, dur, gap, order, unit: 'char' });
    bg('rays', 0, 60, { fill: '#e8963f', fill2: '#d68534' }); l = 2; tx('切って', 2, 58, -20, 250, { ain: an('drop', 14, 4) }); Object.assign(M.addDeco(p, 'ring', 6, 1), { layer: 1, start: 6, dur: 54, fill: '#ffe3bf', fill2: null, dcBeat: false });
    bg('dot', 60, 60, { fill: '#f7a8b8', fill2: '#ef7f97' }); l = 2; tx('動かして', 60, 60, -20, 220, { ain: an('scatter', 16, 2, 'random'), aloop: { type: 'wave', amp: 130, hz: 1, unit: 'char' }, stroke: '#7a2540' });
    bg('check', 120, 75, { fill: '#8fd0c4', fill2: '#7cc3b6' }); l = 2; tx('動画に。', 120, 75, -20, 230, { ain: an('pop', 14, 4, 'center'), aloop: { type: 'jump', amp: 60, hz: 1, unit: 'char' }, stroke: '#1f4a45' });
    Object.assign(M.addParticle(p, 'confetti', 120, 3), { layer: 3, start: 120, dur: 75, seed: 5 });
    for (const [at, y] of [[0, 1], [60, 1], [120, 1]]) { const s = Object.assign(M.addShape(p, 'star', at, 4), { layer: 4, start: at, dur: at === 120 ? 75 : 60, w: 150, h: 150, fill: '#fff3da', stroke: '#4a2512', strokeW: 8, x: at === 60 ? 460 : -450, y: at === 120 ? 220 : -230 }); A.setKey(s, 'rotation', 0, -40); A.setKey(s, 'rotation', s.dur - 1, 60); s.cin = { type: 'pop', dur: 12, amp: 100 }; }
    if (shot) { p.name = ''; app.select([p.clips.find((c) => c.text === '動かして').id]); }
  }), only === 'shot');
  if (only === 'hair') {
    // 後ろ髪・顔・前髪の 3 枚を重ねて、髪だけに揺らす線を引く
    const tail = await pic('後ろ髪', `P('M560 170 C430 150 330 230 318 360 C308 470 250 540 205 600 C300 612 372 560 398 480 C400 560 380 610 350 660 C450 640 520 540 520 420 C530 330 560 260 620 230 Z','#c8712c'); P('M420 260 C370 340 380 430 330 540',null); P('M480 300 C440 390 465 470 425 580',null);`);
    const face = await pic('顔', `P('M520 720 C530 640 590 610 660 610 C740 610 800 640 815 720 Z','#fffaf2'); P('M625 540 L625 625 Q665 660 710 625 L710 540 Z','#ffd9bd'); P('M500 330 C495 470 560 580 665 580 C775 580 840 470 832 330 C826 200 750 140 665 140 C575 140 505 200 500 330 Z','#ffe3cd'); g.fillStyle='#ff9f9a'; g.globalAlpha=.55; g.beginPath(); g.ellipse(560,455,34,18,0,0,7); g.ellipse(772,455,34,18,0,0,7); g.fill(); g.globalAlpha=1; for (const x of [595,738]) { g.fillStyle='#3a2016'; g.beginPath(); g.ellipse(x,400,19,31,0,0,7); g.fill(); g.fillStyle='#fff'; g.beginPath(); g.arc(x+6,388,8,0,7); g.fill(); } P('M640 490 Q667 516 694 490',null);`);
    const bangs = await pic('前髪', `P('M484 350 C466 190 560 96 668 98 C786 96 868 190 848 350 C846 420 850 470 836 520 C806 470 806 380 790 312 C760 330 730 320 712 290 C700 330 640 345 610 300 C590 340 560 350 536 326 C528 400 524 470 500 520 C480 470 486 410 484 350 Z','#d9833a'); P('M668 98 C650 160 640 220 610 300',null); P('M700 104 C716 170 722 230 712 290',null); P('M556 178 C486 120 446 150 452 196 C458 240 520 236 556 200 Z','#f27f98'); P('M556 178 C590 110 640 112 634 158 C628 196 586 206 556 200 Z','#f27f98'); g.fillStyle='#f27f98'; g.beginPath(); g.arc(556,189,17,0,7); g.fill(); g.stroke();`);
    await back('dot', '#ffe9c9', '#ffdca8', 120); await put([tail, face, bangs], 120);
    await ev(async () => { const { newSway } = await import('/js/sway.js'); __cmc.app.edit(() => { const [a, , c] = __cmc.app.project.clips.filter((k) => k.mediaId).sort((x, y) => x.layer - y.layer), n = (q) => q.map(([x, y]) => [x / 1280, y / 720]); a.sway = [{ ...newSway(n([[560, 210], [470, 270], [420, 370], [370, 490], [280, 620]])), w: 26, amp: 17, hz: 0.5 }]; c.sway = [{ ...newSway(n([[510, 330], [506, 420], [500, 520]]), 'bangs'), hz: 0.5 }, { ...newSway(n([[825, 330], [832, 420], [836, 520]]), 'bangs'), hz: 0.5 }]; }); });
  }
  if (only === 'boil') {
    const cat = await pic('ねこ', `g.fillStyle='#fdf3e2'; g.fillRect(0,0,1280,720); P('M0 610 Q320 560 640 605 T1280 590',null); P('M810 560 C930 560 960 470 920 400 C900 366 930 330 962 352 C1030 410 1010 600 850 622 Z','#f0a860'); P('M455 640 C420 480 500 400 640 400 C780 400 860 480 825 640 Q640 670 455 640 Z','#f0a860'); P('M440 300 L462 122 L558 200 Q640 178 722 200 L818 122 L840 300 C856 420 770 474 640 474 C510 474 424 420 440 300 Z','#f0a860'); P('M600 194 L608 250 M640 188 L640 256 M680 194 L672 250',null); for (const x of [545,735]) { g.fillStyle='#3a2016'; g.beginPath(); g.ellipse(x,318,15,22,0,0,7); g.fill(); } P('M622 356 L658 356 L640 376 Z','#f27f98'); P('M640 376 Q622 404 598 390 M640 376 Q658 404 682 390',null); P('M490 350 L390 336 M490 374 L396 392 M790 350 L890 336 M790 374 L884 392',null); P('M560 640 L560 560 M720 640 L720 560',null); P('M180 210 Q190 140 260 150 Q310 90 372 146 Q440 150 420 210 Z','#cfe8f5'); P('M1080 190 L1096 150 L1112 190 L1152 196 L1120 222 L1130 262 L1096 240 L1062 262 L1072 222 L1040 196 Z','#ffe08a');`);
    await put([cat], 48); await ev(() => __cmc.app.edit(() => { const c = __cmc.app.project.clips[0]; Object.assign(c, { boil: true, blA: 32 }); }));
  }
  if (only === 'arm') {
    // 腕の絵だけを、肩に置いたアンカーで回す
    const body = await pic('からだ', `P('M520 520 C450 530 400 590 392 660 C390 710 450 718 470 676 C486 640 510 620 540 610 Z','#7cc3b6'); P('M470 720 C450 560 520 470 640 470 C760 470 830 560 810 720 Z','#8fd0c4'); g.fillStyle='#fffaf2'; g.beginPath(); g.ellipse(640,650,95,90,0,0,7); g.fill(); g.stroke(); for (const x of [508,772]) { g.fillStyle='#8fd0c4'; g.beginPath(); g.arc(x,176,52,0,7); g.fill(); g.stroke(); } P('M450 320 C450 200 530 142 640 142 C750 142 830 200 830 320 C830 430 750 496 640 496 C530 496 450 430 450 320 Z','#8fd0c4'); g.fillStyle='#fffaf2'; g.beginPath(); g.ellipse(640,376,78,58,0,0,7); g.fill(); g.stroke(); g.fillStyle='#3a2016'; for (const x of [556,724]) { g.beginPath(); g.ellipse(x,306,14,20,0,0,7); g.fill(); } g.beginPath(); g.ellipse(640,350,22,15,0,0,7); g.fill(); P('M640 366 L640 388 M612 388 Q640 416 668 388',null);`);
    const arm = await pic('うで', `P('M752 540 C800 480 860 400 905 330 C930 290 1000 316 984 366 C950 450 880 550 826 610 C790 646 720 600 752 540 Z','#7cc3b6');`);
    await back('stripe', '#ffd9de', '#fbc6cf', 60); await put([body, arm], 60);
    await ev(async () => { const { setAnchor } = await import('/js/anchor.js'), { centerOf } = await import('/js/compositor.js'); __cmc.app.edit(() => { const { A, app } = __cmc, p = app.project, c = p.clips.filter((k) => k.mediaId).sort((x, y) => y.layer - x.layer)[0]; setAnchor(c, 0, { anX: (790 / 1280 - 0.5) * 100, anY: (575 / 720 - 0.5) * 100 }, (k, t) => centerOf(p, k, t)); for (const [t, r] of [[0, -22], [15, 16], [30, -22], [45, 16], [59, -20]]) A.setKey(c, 'rotation', t, r, A.EASES.smooth?.[1]); }); });
  }
  if (only === 'shot') {
    await e.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 810)); await w.waitForTimeout(400); await ev(() => __cmc.act('motion')).catch(() => {}); await w.locator('nav button, .rail button, [data-panel]').filter({ hasText: '動き' }).first().click();
    await ev(() => { __cmc.player.pause(); __cmc.player.drawnFrame = -1; __cmc.app.seek(92); }); await w.waitForFunction(() => __cmc.player.drawnFrame === 92, null, { polling: 10 }); await w.waitForTimeout(400);
    const f = path.join(work, 'shot.png'); await w.screenshot({ path: f }); fs.copyFileSync(f, path.join(root, 'docs/screenshot.png')); ff('-i', f, '-vf', 'scale=1600:-2:flags=lanczos', '-q:v', '3', path.join(media, 'app.jpg'));
  } else {
    const raw = path.join(work, 'raw.mp4'); await exportAndCompare(e, w, raw, 30, 255);
    ff('-i', raw, '-an', '-vf', `scale=${only === 'hero' ? 1120 : 800}:-2:flags=lanczos:in_color_matrix=bt709:out_color_matrix=bt709,format=yuv420p`, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '25', '-movflags', '+faststart', path.join(media, `${only}.mp4`));
    ff('-ss', only === 'hero' ? '3.2' : '0.3', '-i', raw, '-frames:v', '1', '-vf', `scale=${only === 'hero' ? 1120 : 800}:-2:flags=lanczos:in_color_matrix=bt709`, '-q:v', '4', path.join(media, `${only}.jpg`));
  }
  console.log('OK', only);
} catch (x) { console.error('NG', only, x.stack.slice(0, 700)); process.exitCode = 1; } finally { await e.evaluate(({ app }) => app.exit(0)).catch(() => {}); await e.close().catch(() => {}); }
