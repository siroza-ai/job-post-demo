import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAssistRequest } from '../lib/assist-core.js';

const request = (path, data, headers = {}) => new Request(`https://demo.test/api/${path}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify(data),
});

test('抽出は Gemini schema を使って JSON を返す', async () => {
  let called;
  const aiResult = { fields: {}, flags: { fixed_term: false, has_fixed_overtime: false } };
  const fetchImpl = async (url, options) => {
    called = JSON.parse(options.body);
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(aiResult) }] } }],
    }));
  };
  const response = await handleAssistRequest(request('extract', { memo: '介護スタッフ' }), { GOOGLE_API_KEY: 'x' }, { fetchImpl });

  assert.equal(response.status, 200);
  assert.equal(called.generationConfig.responseMimeType, 'application/json');
  assert.ok(called.generationConfig.responseSchema);
});

test('AI unavailable fallback is Japanese sample-mode response', async () => {
  const response = await handleAssistRequest(request('extract', { memo: 'メモ' }), {});

  assert.equal(response.status, 503);
  assert.match((await response.json()).message, /いまは AI につながりませんでした/);
});

test('memo max, full body max, passcode, rate, origin, and method are enforced', async () => {
  assert.equal((await handleAssistRequest(request('extract', { memo: 'あ'.repeat(2001) }), {})).status, 413);
  assert.equal((await handleAssistRequest(request('draft', { memo: 'x', answers: 'あ'.repeat(17000) }), {})).status, 413);
  assert.equal((await handleAssistRequest(request('extract', { memo: 'x' }), { DEMO_PASSCODE: 'yes' })).status, 401);
  assert.equal((await handleAssistRequest(request('extract', { memo: 'x' }, { origin: 'https://bad.test' }), { ALLOWED_ORIGIN: 'https://good.test' })).status, 403);
  assert.equal((await handleAssistRequest(new Request('https://demo.test/api/extract'), {})).status, 405);

  const env = { RATE_LIMIT_PER_MINUTE: '1', DAILY_LIMIT: '100' };
  const options = { clientIp: 'test-rate', now: () => Date.now() };
  assert.notEqual((await handleAssistRequest(request('extract', { memo: 'x' }), env, options)).status, 429);
  assert.equal((await handleAssistRequest(request('extract', { memo: 'y' }), env, options)).status, 429);
});

test('Gemini error uses the Japanese unavailable response; daily cap is enforced', async () => {
  const failed = await handleAssistRequest(request('extract', { memo: '失敗を試す' }), { GOOGLE_API_KEY: 'x' }, {
    fetchImpl: async () => new Response('failure', { status: 500 }), retryDelayMs: 0,
  });
  assert.equal(failed.status, 503);
  assert.match((await failed.json()).message, /サンプル1〜3/);

  const env = { DAILY_LIMIT: '1', RATE_LIMIT_PER_MINUTE: '99' };
  const options = { clientIp: 'daily-cap-unique', now: () => Date.now() };
  assert.notEqual((await handleAssistRequest(request('extract', { memo: 'first' }), env, options)).status, 429);
  assert.equal((await handleAssistRequest(request('extract', { memo: 'second' }), env, options)).status, 429);
});

test('OPTIONS preflight allows only configured origin', async () => {
  const allowed = await handleAssistRequest(new Request('https://demo.test/api/extract', {
    method: 'OPTIONS', headers: { origin: 'https://good.test' },
  }), { ALLOWED_ORIGIN: 'https://good.test' });
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://good.test');

  const rejected = await handleAssistRequest(new Request('https://demo.test/api/extract', {
    method: 'OPTIONS', headers: { origin: 'https://bad.test' },
  }), { ALLOWED_ORIGIN: 'https://good.test' });
  assert.equal(rejected.status, 403);
});

test('Gemini が混み合っている（503）ときは2回まで送り直し、使い切り（429）は送り直さない', async () => {
  const ok = () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ fields: {}, flags: {} }) }] } }],
  }));
  let calls = 0;
  const recovered = await handleAssistRequest(request('extract', { memo: '混雑のあと成功' }), { GOOGLE_API_KEY: 'x' }, {
    clientIp: 'retry-recover', retryDelayMs: 0,
    fetchImpl: async () => (++calls < 3 ? new Response('busy', { status: 503 }) : ok()),
  });
  assert.equal(recovered.status, 200);
  assert.equal(calls, 3);

  calls = 0;
  const busy = await handleAssistRequest(request('extract', { memo: 'ずっと混雑' }), { GOOGLE_API_KEY: 'x' }, {
    clientIp: 'retry-busy', retryDelayMs: 0,
    fetchImpl: async () => { calls += 1; return new Response('busy', { status: 503 }); },
  });
  assert.equal(busy.status, 503);
  assert.equal(calls, 3);

  calls = 0;
  const quota = await handleAssistRequest(request('extract', { memo: '使い切り' }), { GOOGLE_API_KEY: 'x' }, {
    clientIp: 'retry-quota', retryDelayMs: 0,
    fetchImpl: async () => { calls += 1; return new Response('quota', { status: 429 }); },
  });
  assert.equal(quota.status, 503);
  assert.equal(calls, 1);
});
