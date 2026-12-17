import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTemplateDraft } from '../public/draft-template.js';
import { HEADINGS } from '../public/rules.js';

test('ひな形は全見出しを保ち、入力値だけを使う', () => {
  const draft = buildTemplateDraft({
    job_title: { value: '介護スタッフ' },
    wage: { value: '月給20万円' },
  });

  assert.deepEqual(draft.sections.map((section) => section.heading), HEADINGS);
  assert.match(draft.sections[0].body, /介護スタッフ/);
  assert.doesNotMatch(JSON.stringify(draft), /賞与あり|交通費支給/);
});
