import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest } from '../functions/api/extract.js';

const request = (method = 'POST') => new Request('https://demo.test/api/extract', {
  method,
  headers: method === 'POST' ? { 'content-type': 'application/json' } : {},
  ...(method === 'POST' ? { body: JSON.stringify({ memo: '架空のメモ' }) } : {}),
});

test('Cloudflare Pages endpoint forwards POST and rejects GET', async () => {
  const post = await onRequest({ request: request(), env: {}, fetch });
  assert.equal(post.status, 503);

  const get = await onRequest({ request: request('GET'), env: {}, fetch });
  assert.equal(get.status, 405);
});

test('Cloudflare Pages endpoint answers permitted preflight', async () => {
  const response = await onRequest({
    request: new Request('https://demo.test/api/extract', {
      method: 'OPTIONS',
      headers: { origin: 'https://allowed.test' },
    }),
    env: { ALLOWED_ORIGIN: 'https://allowed.test' },
    fetch,
  });

  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://allowed.test');
});
