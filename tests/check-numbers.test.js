import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { numberChecks, checkAriaLabel } from '../public/check-numbers.js';

test('確認ポイントの一覧と原稿札は同じ番号・同じ順序を使う', () => {
  const checks = [
    { id: 'age', level: 'warn', section: '職場のようす', phrase: '20代' },
    { id: 'required', level: 'error', section: '応募資格', phrase: '' },
    { id: 'gender', level: 'warn', section: '給与', phrase: '主婦' },
  ];
  const numbered = numberChecks(checks);
  assert.deepEqual(numbered.map(({ number, check }) => [number, check.id]), [
    [1, 'required'], [2, 'age'], [3, 'gender'],
  ]);
  assert.equal(numbered[1].number, numberChecks(checks)[1].number);
});

test('確認札の読み上げ名は指定の形式になる', () => {
  assert.equal(checkAriaLabel(2, '職場のようす', '20代'), '確認ポイント2：職場のようすの「20代」');
});

test('指定のデザイン構造と配信設定がある', async () => {
  const css = await readFile(new URL('../public/style.css', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  const server = await readFile(new URL('../server.js', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /#24584a|#174338|#72a791|#a8beb5|#d2ddcc/i);
  assert.match(css, /--navy:\s*#1F3A5F/i);
  assert.doesNotMatch(css, /font-family:[^;]*system-ui/i);
  assert.ok(html.indexOf('/fonts/fonts.css') < html.indexOf('/style.css'));
  assert.match(html, /メモを、求人原稿に。/);
  assert.doesNotMatch(html, /<(?:script|link)[^>]+(?:src|href)="https?:\/\//);
  assert.match(app, /class="draft-marks" aria-hidden="true"/);
  assert.match(app, /checkAriaLabel\(number, section\.heading, check\.phrase\)/);
  assert.doesNotMatch(app, /まちがい/);
  assert.match(server, /'\.woff2':\s*'font\/woff2'/);
});
