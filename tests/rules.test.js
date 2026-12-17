import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  FIELDS, findMissing, validateQuotes, checkDraft, normalizeNumbers,
} from '../public/rules.js';

const full = Object.fromEntries(FIELDS.map((field) => [field.id, {
  value: 'あり', quote: null, unclear: false,
}]));
const section = (body) => [{ id: 'job_title', heading: '職種名', body }];

test('条件付き必須は flags に従う', () => {
  assert.ok(!findMissing({ ...full, renewal_rule: { value: null } }, { fixed_term: false })
    .some((field) => field.id === 'renewal_rule'));
  assert.ok(findMissing({ ...full, renewal_rule: { value: null } }, { fixed_term: true })
    .some((field) => field.id === 'renewal_rule'));
  assert.ok(!findMissing({ ...full, fixed_overtime: { value: null } }, { has_fixed_overtime: false })
    .some((field) => field.id === 'fixed_overtime'));
  assert.ok(findMissing({ ...full, fixed_overtime: { value: null } }, { has_fixed_overtime: true })
    .some((field) => field.id === 'fixed_overtime'));
});

test('必須の空欄を error にする', () => {
  const errors = checkDraft([], {}, {}, '').filter((item) => item.level === 'error');
  assert.equal(errors.length, FIELDS.filter((field) => field.required).length);
});

test('引用文を空白差を無視して検証する', () => {
  assert.equal(validateQuotes({
    job_title: { value: '看護師募集', quote: '看護師  募集' },
  }, '看護師\n募集').length, 0);
  assert.equal(validateQuotes({
    job_title: { value: '看護師', quote: '別の文' },
  }, '看護師募集')[0].unclear, true);
});

test('年齢・性別・強い表現を警告する', () => {
  const results = checkDraft(section('20代の女性歓迎。業界トップで必ず稼げます。'), full, {}, '');
  assert.ok(results.some((item) => item.id === 'age'));
  assert.ok(results.some((item) => item.id === 'gender'));
  assert.ok(results.some((item) => item.id === 'strong-claim'));
});

test('固定残業代の不足と入力にない待遇を検出する', () => {
  const results = checkDraft(section('みなし残業込み。昇給あり。'), full, {}, '');
  assert.ok(results.some((item) => item.id === 'fixed-overtime'));
  assert.ok(results.some((item) => item.id === 'benefit'));
});

test('原稿の数字を全角・金額・時刻をそろえて比較する', () => {
  assert.equal(normalizeNumbers('２３万円 9:00'), normalizeNumbers('230,000円 9時'));
  const results = checkDraft(section('月給 250,000円'), full, {}, '月給 230,000円');
  assert.ok(results.some((item) => item.id === 'number'));
});

test('未入力必須と unclear を示す', () => {
  const fields = {
    ...full,
    company_name: { value: '', quote: null, unclear: false },
    job_title: { value: '介護職', quote: null, unclear: true },
  };
  const results = checkDraft(section('介護職'), fields, {}, '');
  assert.ok(results.some((item) => item.level === 'error' && item.id === 'missing'));
  assert.ok(results.some((item) => item.id === 'unclear'));
});

test('サンプル1〜3の期待結果', async () => {
  const samples = JSON.parse(await readFile(
    new URL('../public/samples/samples.json', import.meta.url),
    'utf8',
  ));
  const first = checkDraft(samples[0].draft.sections, samples[0].extract.fields, samples[0].answers, samples[0].memo);
  assert.equal(first.filter((item) => item.level === 'error' || item.level === 'warn').length, 0);

  const second = checkDraft(samples[1].draft.sections, samples[1].extract.fields, samples[1].answers, samples[1].memo);
  for (const id of ['age', 'gender', 'fixed-overtime', 'strong-claim']) {
    assert.ok(second.some((item) => item.id === id));
  }

  const thirdBeforeAnswers = checkDraft(samples[2].draft.sections, samples[2].extract.fields, {}, samples[2].memo);
  assert.ok(thirdBeforeAnswers.some((item) => item.level === 'error' && item.id === 'missing'));
  const third = checkDraft(samples[2].draft.sections, samples[2].extract.fields, samples[2].answers, samples[2].memo);
  assert.equal(third.filter((item) => item.level === 'error').length, 0);
  assert.ok(third.some((item) => item.id === 'number'));
  assert.ok(third.some((item) => item.id === 'benefit'));
});

test('固定残業代の表示がそろえば警告しない', () => {
  const result = checkDraft(section('基本給 250,000円。固定残業代として20時間分、30,000円を支給。超えた分は追加で支払います。'), full, {}, 'みなし残業込み');
  assert.equal(result.filter((item) => item.id === 'fixed-overtime').length, 0);
});

test('正しい数字・待遇・表現に対応する入力があれば警告しない', () => {
  const fields = {
    ...full,
    wage: { value: '月給230,000円' },
    working_hours: { value: '9:00から18:00' },
    benefits: { value: '昇給あり' },
  };
  const result = checkDraft(section('月給23万円、勤務9時から18時。昇給あり。'), fields, {}, '');
  assert.equal(result.filter((item) => ['number', 'benefit'].includes(item.id)).length, 0);
});

test('サンプルすべての引用がメモに存在し、サンプル2の不足は2件', async () => {
  const samples = JSON.parse(await readFile(
    new URL('../public/samples/samples.json', import.meta.url),
    'utf8',
  ));
  for (const sample of samples) assert.deepEqual(validateQuotes(sample.extract.fields, sample.memo), []);
  const missing = checkDraft(samples[1].draft.sections, samples[1].extract.fields, {}, samples[1].memo)
    .filter((item) => item.level === 'error');
  assert.equal(missing.length, 2);
});

test('値があるのに元の文が空なら引用を要確認にする', () => {
  const result = validateQuotes({ job_title: { value: '介護職', quote: null } }, '介護職を募集');
  assert.equal(result[0].message, 'メモの中に元の文が見つかりません');
});

test('年齢・性別・強い表現がない原稿では該当警告を出さない', () => {
  const results = checkDraft(section('経験を問わず応募できます。'), full, {}, '');
  assert.equal(results.filter((item) => ['age', 'gender', 'strong-claim'].includes(item.id)).length, 0);
});

test('期間の定めありを6か月だけで表した場合も更新基準を求める', () => {
  const fields = { ...full, contract_period: { value: '6か月' }, renewal_rule: { value: null } };
  const results = checkDraft(section('ホールスタッフ'), fields, {}, '');
  assert.ok(results.some((item) => item.id === 'missing' && item.fieldId === 'renewal_rule'));
});

test('サンプル3はサンプル回答後に必須エラーがなく、数字と待遇だけ警告', async () => {
  const samples = JSON.parse(await readFile(
    new URL('../public/samples/samples.json', import.meta.url),
    'utf8',
  ));
  const sample = samples[2];
  const result = checkDraft(sample.draft.sections, sample.extract.fields, sample.answers, sample.memo);
  assert.equal(result.filter((item) => item.level === 'error').length, 0);
  assert.deepEqual(
    [...new Set(result.filter((item) => item.level === 'warn').map((item) => item.id))].sort(),
    ['benefit', 'number'],
  );
});
