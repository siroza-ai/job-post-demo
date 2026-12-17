import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transitionStage } from '../public/stage.js';
import { checkDraft } from '../public/rules.js';
import { formatDraftForCopy } from '../public/draft-template.js';
import { resolveChoice, readChoiceValue, isCustomOption } from '../public/form-values.js';
import { FIELDS } from '../public/rules.js';

const samples = JSON.parse(await readFile(
  new URL('../public/samples/samples.json', import.meta.url),
  'utf8',
));

test('段の移動関数はボタンの到達上限に関係なくプログラム移動を許す', () => {
  const state = { stage: 1, maxStage: 1, draftDirty: false };

  assert.equal(transitionStage(state, 2), true);
  assert.equal(state.stage, 2);
  assert.equal(state.maxStage, 2);
});

test('サンプルの原稿は自然なひとことと見出し付き条件を持つ', () => {
  for (const sample of samples) {
    const sections = Object.fromEntries(sample.draft.sections.map((section) => [
      section.heading,
      section.body,
    ]));

    assert.ok(sections['ひとこと'].trim(), `${sample.id} のひとこと`);
    assert.match(sections['その他の条件'], /試用期間：|仕事の内容の変更の範囲：|就業場所の変更の範囲：|受動喫煙を防ぐ措置：/);
  }

  assert.match(samples[0].draft.sections.find((section) => section.heading === '待遇・福利厚生').body, /雇用保険・労災保険・健康保険・厚生年金/);
  assert.match(samples[2].draft.sections.find((section) => section.heading === '職場のようす').body, /週4日から相談できます/);
});

test('選択肢と一致しない試用期間は自由記入の値を保つ', async () => {
  const field = FIELDS.find((item) => item.id === 'probation');
  const source = samples[0].extract.fields.probation.value;
  const resolved = resolveChoice(field, source);

  assert.equal(resolved.selectedOption, 'あり（期間と、その間の条件を書く）');
  assert.equal(resolved.customValue, 'あり（3か月、条件変更なし）');
  assert.equal(resolved.usesCustomInput, true);
  assert.equal(readChoiceValue({ custom: true, value: resolved.selectedOption }, resolved.customValue), source);
  assert.equal(isCustomOption(resolved.selectedOption), true);
  for (const selection of FIELDS.filter((item) => item.input === 'select')) {
    const choice = resolveChoice(selection, '読み取った説明文');
    assert.ok(choice.selectedOption, selection.id);
    assert.equal(choice.customValue, '読み取った説明文', selection.id);
    assert.equal(choice.usesCustomInput, true, selection.id);
  }
});

test('同じ確認語句は見出し一覧を持つ1件にまとめる', () => {
  const results = checkDraft([
    { heading: 'ひとこと', body: '20代の女性看護師を募集します。' },
    { heading: '職場のようす', body: '20代の女性看護師が活躍中。' },
  ], {}, {}, '');
  const age = results.filter((item) => item.id === 'age');

  assert.equal(age.length, 1);
  assert.deepEqual(age[0].sections, ['ひとこと', '職場のようす']);
  assert.equal(age[0].phrase, '20代');
});

test('任意項目と空見出しを省き、条件付き状態を説明する', async () => {
  const app = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  const core = await readFile(new URL('../lib/assist-core.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../public/style.css', import.meta.url), 'utf8');

  assert.match(app, /期間の定めがないため不要/);
  assert.match(app, /任意の項目/);
  assert.match(app, /メモに書いていないため空けています（書くと伝わりやすくなります）/);
  assert.match(formatDraftForCopy([
    { heading: '職種名', body: '  ' },
    { heading: '給与', body: '月給20万円' },
  ]), /^【給与】\n月給20万円$/);
  assert.doesNotMatch(html, /RECRUITING COPY \/ DEMO/);
  assert.match(core, /見出し名を付けた行/);
  assert.match(core, /保険名は「雇用保険・労災保険」/);
  assert.match(core, /入力がない見出しは空欄/);
  assert.match(css, /\.memo-preview\s*\{[^}]*position:\s*sticky/s);
  assert.match(css, /\.review-column\s*\{[^}]*position:\s*sticky/s);
  assert.match(css, /\.review-column\s*\{[^}]*grid-row:\s*1/s);
});

test('ひな形は空見出しを空のままにし、保険と条件を整える', async () => {
  const { buildTemplateDraft } = await import('../public/draft-template.js');
  const draft = buildTemplateDraft({
    company_name: { value: '事業所（架空）' },
    job_title: { value: '介護スタッフ' },
    workplace: { value: '東京都世田谷区' },
    working_hours: { value: '9:00から18:00' },
    break_time: { value: '60分' },
    overtime: { value: 'なし' },
    insurance: { value: ['雇用保険', '労災保険'] },
    probation: { value: 'あり（3か月、条件変更なし）' },
  });
  const sections = Object.fromEntries(draft.sections.map((section) => [section.heading, section.body]));

  assert.match(sections['ひとこと'], /東京都世田谷区で、介護スタッフを募集します/);
  assert.match(sections['勤務時間・休憩'], /9:00〜18:00（休憩60分）／残業：なし/);
  assert.match(sections['待遇・福利厚生'], /雇用保険・労災保険/);
  assert.match(sections['その他の条件'], /試用期間：あり（3か月、条件変更なし）/);
  assert.equal(sections['職場のようす'], '');
});

test('三つのサンプルは依頼された確認項目だけを示す', () => {
  const [first, second, third] = samples;
  const firstDraft = Object.fromEntries(first.draft.sections.map((section) => [section.heading, section.body]));
  const secondDraft = Object.fromEntries(second.draft.sections.map((section) => [section.heading, section.body]));
  const thirdDraft = Object.fromEntries(third.draft.sections.map((section) => [section.heading, section.body]));
  const firstResult = checkDraft(first.draft.sections, first.extract.fields, first.answers, first.memo);
  const secondResult = checkDraft(second.draft.sections, second.extract.fields, second.answers, second.memo);
  const thirdResult = checkDraft(third.draft.sections, third.extract.fields, third.answers, third.memo);

  assert.equal(firstResult.filter((item) => item.level === 'error' || item.level === 'warn').length, 0);
  assert.match(firstDraft['その他の条件'], /仕事の内容の変更の範囲：変更なし/);
  assert.match(firstDraft['その他の条件'], /就業場所の変更の範囲：変更なし/);
  assert.match(firstDraft['待遇・福利厚生'], /雇用保険・労災保険・健康保険・厚生年金/);
  assert.match(secondDraft['ひとこと'], /外来の診療を支える看護師/);
  assert.match(secondDraft['職場のようす'], /20代の女性看護師が活躍中。ママさん歓迎です/);
  for (const id of ['age', 'gender', 'fixed-overtime', 'strong-claim']) {
    assert.ok(secondResult.some((item) => item.id === id), `sample-2 ${id}`);
  }
  assert.match(thirdDraft['職場のようす'], /週4日から相談できます/);
  assert.deepEqual([...new Set(thirdResult.filter((item) => item.level === 'warn').map((item) => item.id))].sort(), ['benefit', 'number']);
});
