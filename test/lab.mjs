// 画面の検査の共通部分。専用のフォルダーで CMC を起動し、よく使う操作を渡す
import { _electron } from 'playwright-core';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { exportAndCompare } from './compare.mjs';
const require = createRequire(import.meta.url);
export const out = path.resolve(import.meta.dirname, 'out');
export async function lab(name, run) {
  const user = path.join(out, `user-${name}`), lib = path.join(out, `lib-${name}`); for (const d of [user, lib]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); } fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ lastDir: lib }));
  const exe = process.env.CMC_EXE, errors = []; let failed = true;
  const e = await _electron.launch({ executablePath: exe || require('electron'), args: [...(exe ? [] : [path.resolve(import.meta.dirname, '..')]), '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'], env: { ...process.env, CMC_USER_DATA: user } });
  try {
    const w = await e.firstWindow(); w.on('pageerror', (x) => errors.push(x.stack)); w.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); await w.waitForSelector('#files > *', { state: 'attached' });
    const ev = (f, a) => w.evaluate(f, a);
    const t = {
      e, w, ev, lib, user, errors, assert, fs, path, ok: (m) => console.log('OK', m), shot: (n) => w.screenshot({ path: path.join(out, `${name}-${n}.png`) }),
      act: (id) => ev((i) => __cmc.act(i), id), clip: (id) => ev((i) => structuredClone(__cmc.app.project.clips.find((c) => c.id === i)), id), project: () => ev(() => structuredClone(__cmc.app.project)),
      settle: async (f) => { await ev((n) => { __cmc.player.pause(); __cmc.player.drawnFrame = -1; __cmc.app.seek(n); }, f); await w.waitForFunction((n) => __cmc.player.drawnFrame === n, f, { polling: 10 }); },
      edit: (f, a) => ev(`(async () => { const { A, M, app } = __cmc, p = app.project, a = ${JSON.stringify(a ?? null)}; return app.edit(() => (${f})(p, A, M, app, a)); })()`),
      select: (...ids) => ev((l) => __cmc.app.select(l), ids),
      // プロジェクトの px → 画面
      to: (q) => ev(([x, y]) => { const r = document.getElementById('screen').getBoundingClientRect(), k = r.width / __cmc.app.project.width; return [r.left + x * k, r.top + y * k]; }, q),
      up: async () => { await ev(() => { window.__up = false; window.addEventListener('pointerup', () => { window.__up = true; }, { once: true, capture: true }); }); await w.mouse.up(); await w.waitForFunction(() => window.__up, null, { timeout: 5000 }); await w.waitForTimeout(80); }, // 離した操作が画面に届くまで待つ（混んでいると 80ms では足りない）
      click: async (q, o) => { const [x, y] = await t.to(q); await w.mouse.click(x, y, o); },
      drag: async (a, b, key) => { a = await t.to(a); b = await t.to(b); if (key) await w.keyboard.down(key); await w.mouse.move(...a); await w.mouse.down(); await w.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await w.mouse.move(...b, { steps: 4 }); await t.up(); if (key) await w.keyboard.up(key); },
      // その色に近いところの [真ん中 x, y, 幅, 高さ]。色は [r, g, b]
      find: (rgb, tol = 40) => ev(([rgb, tol]) => { const s = document.getElementById('screen'), k = __cmc.app.project.width / s.width, d = s.getContext('2d').getImageData(0, 0, s.width, s.height).data; let n = 0, X = 0, Y = 0, a = 1e9, b = 1e9, c = -1, e = -1; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - rgb[0]) < tol && Math.abs(d[i + 1] - rgb[1]) < tol && Math.abs(d[i + 2] - rgb[2]) < tol) { const x = (i / 4) % s.width, y = Math.floor(i / 4 / s.width); n++; X += x; Y += y; a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); e = Math.max(e, y); } return n ? [((X / n) + 0.5) * k, ((Y / n) + 0.5) * k, (c - a + 1) * k, (e - b + 1) * k, n] : null; }, [rgb, tol]),
      pixel: ([x, y]) => ev(([x, y]) => { const s = document.getElementById('screen'), k = s.width / __cmc.app.project.width; return [...s.getContext('2d').getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3); }, [x, y]),
      near: (a, b, n = 1, m = '') => assert.ok(a && b && Math.hypot(...b.map((v, i) => a[i] - v)) < n, `${m} ${a} ≠ ${b}`),
      group: async (tab, sec) => { await w.click(`[data-group=${tab}]`); const box = w.locator(`details[data-name="${sec}"]`); if (!await box.evaluate((d) => d.open)) await box.locator('summary').click(); return box; },
      same: (n, step = 4, limit = 6) => exportAndCompare(e, w, path.join(out, `${name}-${n}.mp4`), step, limit),
    };
    await run(t); assert.deepEqual(errors, []); failed = false; console.log('全部通りました');
  } catch (x) { console.error('NG', x.stack.slice(0, 1200), errors.slice(0, 4)); try { await (await e.firstWindow()).screenshot({ path: path.join(out, `${name}-ng.png`) }); } catch { /* 閉じている */ } }
  finally { await e.evaluate(({ app }) => app.exit(0)).catch(() => {}); await e.close().catch(() => {}); process.exit(failed ? 1 : 0); }
}
