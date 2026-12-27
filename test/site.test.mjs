// ホームページの版とリンクが、アプリの版とそろっているか
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), html = read('docs/index.html'), { version } = JSON.parse(read('package.json'));
test('ホームページの版が package.json と同じ', () => {
  assert.equal(JSON.parse(html.match(/ld\+json">([\s\S]*?)<\/script>/)[1]).softwareVersion, version); assert.ok(html.includes(`バージョン ${version}・`));
  const zips = html.match(/releases\/download\/[^"]+/g); assert.equal(zips.length, 2); for (const z of zips) assert.equal(z, `releases/download/v${version}/CaramelMovieCreator-v${version}-win-x64.zip`);
});
test('ページが使う画像と動画がある', () => { for (const [, f] of html.matchAll(/(?:src|poster|href)="(media\/[^"]+)"/g)) assert.ok(fs.existsSync(new URL(`../docs/${f}`, import.meta.url)), f); });
