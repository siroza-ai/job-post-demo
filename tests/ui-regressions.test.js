import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('画面の崩れを防ぐ CSS とセキュリティ見出しがある', async () => {
  const css = await read('../public/style.css');
  assert.match(css, /\[hidden\]\s*\{[^}]*display:\s*none\s*!important/s);
  assert.match(css, /gap\s*:/);
  assert.match(css, /@media[^{}]*max-width/);
  assert.match(css, /body\s*\{[^}]*overflow-wrap:\s*anywhere/s);
  assert.match(css, /\.steps\s*\{[^}]*grid-template-columns:\s*repeat\(3/s);
  assert.match(css, /\.draft-editor-column\s*\{[^}]*grid-row:\s*2/s);
  assert.match(css, /\.review-column\s*\{[^}]*grid-row:\s*1/s);
  assert.doesNotMatch(css, /#24584a|#174338|#72a791|#a8beb5|#d2ddcc/i);
  assert.match(css, /--navy:\s*#1F3A5F/i);
  assert.doesNotMatch(css, /system-ui/i);

  const page = await read('../public/index.html');
  assert.ok(page.indexOf('/fonts/fonts.css') < page.indexOf('/style.css'));
  assert.match(page, /メモを、求人原稿に。/);
  assert.match(page, /<span class="step-short">原稿<\/span>/);
  assert.match(page, /<span class="step-short">足りない所<\/span>/);
  assert.doesNotMatch(page, /<(?:script|link)[^>]+(?:src|href)="https?:\/\//);

  const app = await read('../public/app.js');
  assert.doesNotMatch(app, /まちがい/);
  const server = await read('../server.js');
  assert.match(server, /'\.woff2':\s*'font\/woff2'/);
  assert.match(server, /'\.txt':\s*'text\/plain; charset=utf-8'/);
  const headers = await read('../public/_headers');
  assert.match(headers, /X-Robots-Tag:\s*noindex/);
  assert.match(headers, /default-src 'self'/);
});
