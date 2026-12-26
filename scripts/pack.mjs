// exe を作る。CMC_OUT で出す場所を変えられる（dist の exe が起動中で上書きできないとき）
import fs from 'node:fs';
import path from 'node:path';
import { packager } from '@electron/packager';
const make = () => packager({ dir: '.', name: 'CaramelMovieCreator', platform: 'win32', arch: 'x64', out: process.env.CMC_OUT || 'dist', overwrite: true, icon: 'build/icon.ico', asar: true, prune: true,
  ignore: [/^\/(dist|test|build|scripts|docs)($|\/)/, /^\/(CLAUDE|README|CHANGELOG)\.md$/, /^\/\.git/],
  win32metadata: { CompanyName: 'かるわか', FileDescription: 'CaramelMovieCreator', ProductName: 'CaramelMovieCreator' } });
// 上書きのときは、古いフォルダが消えきる前に名前を変えようとして、Windows に断られることがある。少し待ってやり直す
let made;
for (let i = 0; !made; i++) try { made = await make(); } catch (e) { if (e.code !== 'EPERM' || i > 3) throw e; await new Promise((r) => setTimeout(r, 1500)); }
const [dir] = made;
// 使わない言語のファイルを外して軽くする（英語は予備として必要）
const loc = path.join(dir, 'locales');
for (const f of fs.readdirSync(loc)) if (!['ja.pak', 'en-US.pak'].includes(f)) fs.rmSync(path.join(loc, f));
console.log(dir);
