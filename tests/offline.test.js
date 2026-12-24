import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

test('service worker menyimpan semua file aplikasi', () => {
  const listed = read('sw.js').match(/ASSETS = \[([^\]]*)\]/)[1]
    .match(/'[^']+'/g).map((s) => s.slice(1, -1)).sort();
  const actual = ['index.html', 'manifest.webmanifest',
    ...['css', 'js', 'icons'].flatMap((dir) =>
      readdirSync(new URL(`${dir}/`, root)).map((file) => `${dir}/${file}`))].sort();
  assert.deepEqual(listed, actual);
});

test('semua alamat relatif dan tidak ada domain lain', () => {
  const urls = [...read('index.html').matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  const manifest = JSON.parse(read('manifest.webmanifest'));
  urls.push(manifest.start_url, manifest.scope, ...manifest.icons.map((i) => i.src));
  for (const url of urls) assert.doesNotMatch(url, /^(\/|[a-z]+:)/i);
});
