import { FIELDS, HEADINGS, findMissing, validateQuotes, checkDraft } from './rules.js';
import { buildTemplateDraft, formatDraftForCopy } from './draft-template.js';
import { transitionStage } from './stage.js';
import { resolveChoice, readChoiceValue, isCustomOption } from './form-values.js';
import { numberChecks, checkAriaLabel } from './check-numbers.js';

const $ = (selector) => document.querySelector(selector);
const state = {
  memo: '', extract: null, answers: {}, sample: null, sections: null,
  checks: [], acknowledged: new Set(), manual: false, source: 'ai',
  stage: 1, maxStage: 1, edited: false, draftDirty: false,
};
const samplesPromise = fetch('/samples/samples.json').then((response) => response.json());

// HTML に値を表示するときに特殊文字を無害化する。
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

// 配列を含む項目値を、画面へ表示する文字列にする。
function fieldValue(field) {
  const value = field?.value;
  return Array.isArray(value) ? value.join('・') : String(value ?? '');
}

// 抽出結果に利用者の回答を重ねた項目を返す。
function fullFields() {
  const fields = structuredClone(state.extract?.fields || {});
  for (const [id, value] of Object.entries(state.answers)) {
    if (value !== '' && value != null) {
      fields[id] = { ...(fields[id] || {}), value, quote: fields[id]?.quote || null, unclear: false };
    }
  }
  return fields;
}

// 段を表示し、移動済みの段をボタンから開けるようにする。
function setStage(number) {
  if (!transitionStage(state, number)) return;
  for (let index = 1; index <= 3; index += 1) $(`#step-${index}`).hidden = index !== number;
  document.querySelectorAll('.steps [data-goto]').forEach((button) => {
    const target = Number(button.dataset.goto);
    if (target === number) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
    button.disabled = target > state.maxStage || target === 3 && state.draftDirty;
  });
  if (number === 3) requestAnimationFrame(fitDraftTextareas);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// 待ち時間を、読み上げられる状態表示にする。
function loading(selector, message) {
  $(selector).innerHTML = `<span class="loading"><span class="spinner" aria-hidden="true"></span><span>${escapeHtml(message)}</span></span>`;
}

// 引用文をメモ内で強調して、該当箇所へ移動する。
function focusMemo(quote) {
  if (!quote) return;
  const text = state.memo;
  let start = text.indexOf(quote);
  if (start < 0) {
    const compactQuote = quote.replace(/[\s　]+/g, '');
    start = text.replace(/[\s　]+/g, '').indexOf(compactQuote);
    if (start < 0) return;
    let count = 0;
    for (let index = 0; index < text.length; index += 1) {
      if (!/[\s　]/.test(text[index])) {
        if (count === start) {
          start = index;
          break;
        }
        count += 1;
      }
    }
  }
  const end = start + quote.length;
  const box = $('#memo-highlight');
  box.replaceChildren(document.createTextNode(text.slice(0, start)));
  const mark = document.createElement('mark');
  mark.className = 'memo-highlight';
  mark.textContent = text.slice(start, end);
  box.append(mark, document.createTextNode(text.slice(end)));
  mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// メモ欄の表示を更新する。
function renderMemo() {
  $('#memo-highlight').textContent = state.memo;
}

// 読み取った値が選択肢にないときは自由記入欄に入れる。
function fieldControl(field, value, id) {
  const wrapper = `<span class="field-control" data-control="${escapeHtml(field.id)}">`;
  if (field.input === 'textarea') {
    return `${wrapper}
      <textarea id="${id}" data-field="${field.id}" rows="2"
        placeholder="${escapeHtml(field.placeholder || '')}"
        aria-label="${escapeHtml(field.label)}">${escapeHtml(value)}</textarea>
    </span>`;
  }
  if (field.input === 'select') {
    const choice = resolveChoice(field, value);
    const options = field.options.map((option) => `
      <option value="${escapeHtml(option)}"
        ${choice.selectedOption === option ? 'selected' : ''}
        ${isCustomOption(option) ? 'data-custom="true"' : ''}>${escapeHtml(option)}</option>
    `).join('');
    return `<span class="field-control has-choice" data-control="${escapeHtml(field.id)}">
      <select id="${id}" data-field="${field.id}" aria-label="${escapeHtml(field.label)}">
        <option value="">選んでください</option>${options}
      </select>
      <input class="custom-value" data-custom-value-for="${field.id}" type="text"
        value="${escapeHtml(choice.customValue)}" placeholder="内容を書いてください"
        aria-label="${escapeHtml(field.label)}の内容" ${choice.usesCustomInput ? '' : 'hidden'}>
    </span>`;
  }
  if (field.input === 'checkboxes') {
    const checkedValues = Array.isArray(value) ? value : String(value).split(/[・,、]/);
    const options = field.options.map((option) => `
      <label>
        <input type="checkbox" data-field="${field.id}" value="${escapeHtml(option)}"
          ${checkedValues.includes(option) ? 'checked' : ''}>${escapeHtml(option)}
      </label>
    `).join('');
    return `${wrapper}<span class="option-list" role="group" aria-label="${escapeHtml(field.label)}">
      ${options}
    </span></span>`;
  }
  return `${wrapper}
    <input id="${id}" data-field="${field.id}" type="text"
      value="${escapeHtml(value)}" placeholder="${escapeHtml(field.placeholder || '')}"
      aria-label="${escapeHtml(field.label)}">
  </span>`;
}

// メモと回答から条件付き必須の状態を決める。
function missingFlags() {
  const fields = fullFields();
  const period = fieldValue(fields.contract_period);
  return {
    fixed_term: /期間の定めあり/.test(period) ? true : period ? false : state.extract?.flags?.fixed_term === true,
    has_fixed_overtime: /固定残業|みなし残業|残業代込み/.test(state.memo),
  };
}

// 現時点で足りない必須項目を取得する。
function missingList() {
  return findMissing(fullFields(), missingFlags());
}

// 上部の不足件数を更新する。
function updateMissingCount() {
  $('#missing-title').textContent = `足りない項目（${missingList().length}件）`;
}

// 選択肢が自由記入を求めるときだけ入力欄を見せる。
function updateCustomVisibility(select) {
  const wrapper = select.closest('.field-control');
  const input = wrapper?.querySelector('[data-custom-value-for]');
  if (!input) return;
  const custom = select.selectedOptions[0]?.dataset.custom === 'true';
  input.hidden = !custom;
}

// 入力値を状態へ反映し、原稿が古くなったことを知らせる。
function syncControl(event) {
  const element = event.currentTarget;
  const wrapper = element.closest('.field-control');
  const id = wrapper?.dataset.control || element.dataset.field;
  if (!id) return;
  const select = wrapper?.querySelector('select[data-field]');
  let value;
  if (element.type === 'checkbox') {
    value = [...document.querySelectorAll(`input[type="checkbox"][data-field="${id}"]:checked`)].map((item) => item.value);
  } else if (select) {
    const selected = select.selectedOptions[0];
    const customInput = wrapper.querySelector('[data-custom-value-for]');
    value = readChoiceValue(selected?.dataset.custom === 'true'
      ? { custom: true, value: selected.value }
      : { value: selected?.value }, customInput?.value || '');
    if (element === select) updateCustomVisibility(select);
  } else {
    value = element.value;
  }
  state.answers[id] = value;
  state.edited = true;
  const field = state.extract.fields[id] || {};
  state.extract.fields[id] = { ...field, value, unclear: false };
  markDraftDirty();
  updateMissingCount();
  const activeQuestion = element.closest('#questions .question-card');
  if (activeQuestion) pruneCompletedQuestions(activeQuestion);
  if (!element.closest('#fields-table')) renderFields();
}

// 回答済みの質問をフォーカスが外れた後に一覧から除く。
function pruneCompletedQuestions(activeCard = null) {
  if (state.manual) return;
  const missingIds = new Set(missingList().map((field) => field.id));
  $('#questions').querySelectorAll('.question-card').forEach((card) => {
    const id = card.querySelector('[data-control]')?.dataset.control;
    if (id && !missingIds.has(id) && card !== activeCard) card.remove();
  });
  if (!$('#questions').querySelector('.question-card')) {
    $('#questions').innerHTML = '<p>足りない必須項目はありません。</p>';
  }
}

// 表の入力欄を状態更新処理につなぐ。
function bindControls(root) {
  root.querySelectorAll('[data-field]').forEach((element) => {
    element.addEventListener('input', syncControl);
    element.addEventListener('change', syncControl);
  });
  root.querySelectorAll('[data-custom-value-for]').forEach((element) => {
    element.addEventListener('input', syncControl);
    element.addEventListener('blur', () => window.setTimeout(() => pruneCompletedQuestions(), 0));
  });
  root.querySelectorAll('[data-field]').forEach((element) => {
    element.addEventListener('blur', () => window.setTimeout(() => pruneCompletedQuestions(), 0));
  });
}

// まだの必須項目だけを画面上部の質問にする。
function renderQuestions() {
  const missing = missingList();
  const questions = state.manual ? FIELDS : missing;
  updateMissingCount();
  $('#questions').innerHTML = questions.length
    ? questions.map((field) => `
      <div class="question-card ${missingList().some((item) => item.id === field.id) ? 'required-missing' : ''}">
        <label for="q-${field.id}">
          ${escapeHtml(field.question || field.label)}
          <span>${field.required || missing.includes(field) ? '必須' : '任意'}${missingList().some((item) => item.id === field.id) ? '・未記入' : ''}</span>
        </label>
        ${fieldControl(field, state.answers[field.id] ?? fieldValue(state.extract?.fields?.[field.id]), `q-${field.id}`)}
        ${field.note ? `<p class="hint">${escapeHtml(field.note)}</p>` : ''}
        ${field.placeholder ? `<p class="hint">例：${escapeHtml(field.placeholder)}</p>` : ''}
      </div>
    `).join('')
    : '<p>足りない必須項目はありません。</p>';
  bindControls($('#questions'));
  $('#fill-sample').hidden = !state.sample;
}

// 読み取った値と元の文を、必須・任意に分けて並べる。
function renderFields() {
  const fields = fullFields();
  const missingIds = new Set(missingList().map((field) => field.id));
  // 質問で答えた値はメモから読んだものではないので、元の文を確かめない。
  const answered = new Set(Object.entries(state.answers)
    .filter(([, value]) => (Array.isArray(value) ? value.length : value !== '' && value != null))
    .map(([id]) => id));
  const badQuotes = new Set(validateQuotes(fields, state.memo)
    .filter((item) => !answered.has(item.id)).map((item) => item.id));
  $('#fields-table').innerHTML = FIELDS.filter((field) => field.id !== 'fixed_overtime' || missingFlags().has_fixed_overtime)
    .map((field) => {
    const entry = fields[field.id] || {};
    const value = fieldValue(entry);
    const missing = missingIds.has(field.id);
    const unclear = entry.unclear || badQuotes.has(field.id);
    const noRenewalNeeded = field.id === 'renewal_rule' && missingFlags().fixed_term === false;
    const status = unclear ? '要確認' : noRenewalNeeded || missing || !value && !field.required
      ? '' : value ? (answered.has(field.id) && !entry.quote ? '答えた内容' : '読み取り済み') : '上の質問で答えてください';
    let answerArea;
    if (noRenewalNeeded) answerArea = '<span class="table-instruction">期間の定めがないため不要</span>';
    else if (missing) answerArea = '<span class="table-instruction">上の質問で答えてください</span>';
    else if (!value && !field.required) answerArea = '<span class="state-tag">任意</span>';
    else answerArea = fieldControl(field, value, `field-${field.id}`);
    const quote = entry.quote;
    const note = badQuotes.has(field.id) ? 'メモの中に元の文が見つかりません' : field.note || '';
    return `
      <div class="field-row ${field.required ? 'required-row' : 'optional-row'}">
        <label for="field-${field.id}">${escapeHtml(field.label)}</label>
        <div class="field-value">${answerArea}</div>
        <div class="field-meta">
          ${status ? `<span class="state-tag ${unclear ? 'warn' : value ? 'ok' : ''}">${status}</span>` : ''}
          ${quote
            ? `<button type="button" class="quote-button" data-quote="${escapeHtml(quote)}">元の文：${escapeHtml(quote)}</button>`
            : `<span class="state-tag">${answered.has(field.id) ? '元の文：なし（質問の答え）' : '元の文：なし'}</span>`}
          ${note ? `<span class="state-tag warn">${escapeHtml(note)}</span>` : ''}
        </div>
      </div>
    `;
  }).join('');
  bindControls($('#fields-table'));
  $('#fields-table').querySelectorAll('[data-quote]').forEach((button) => button.addEventListener('click', () => focusMemo(button.dataset.quote)));
  renderMemo();
}

// 任意項目は空欄を任意と表示し、書きたい場合だけ入力できる。
function renderOptionalQuestions() {
  const emptyHint = 'メモに書いていないため空けています（書くと伝わりやすくなります）';
  const optional = FIELDS.filter((field) => !field.required
    && field.id !== 'renewal_rule' && field.id !== 'fixed_overtime')
    .filter((field) => !fieldValue(fullFields()[field.id]).trim());
  $('#optional-questions').innerHTML = optional.length
    ? optional.map((field) => `
      <div class="question-card">
        <label for="optional-${field.id}">${escapeHtml(field.label)}<span>任意</span></label>
        ${fieldControl({ ...field, placeholder: emptyHint }, '', `optional-${field.id}`)}
      </div>
    `).join('')
    : '<p>任意の項目はありません。</p>';
  bindControls($('#optional-questions'));
}

// 入力変更後に古い原稿を再作成対象として印付けする。
function markDraftDirty() {
  if (!state.sections) return;
  state.draftDirty = true;
  $('#draft-status').textContent = '入力内容が変わりました。「原稿を作る」を押して作り直してください。';
  document.querySelectorAll('[data-goto="3"]').forEach((button) => { button.disabled = true; });
  refreshChecks();
}

// 質問、項目表、任意入力をまとめて描画する。
function renderMissing() {
  renderQuestions();
  renderFields();
  renderOptionalQuestions();
}

// 原稿欄を見出しごとに作り、編集時は確認結果を更新する。
function renderDraft() {
  const editor = $('#draft-editor');
  editor.innerHTML = state.sections.map((section, index) => `
    <section class="section-editor" data-editor-section="${index}">
      <h4 class="draft-heading" data-heading="${index}">${escapeHtml(section.heading)}<span class="section-badges"></span></h4>
      <div class="draft-input-wrap">
        <div class="draft-marks" aria-hidden="true"></div>
        <textarea id="draft-${index}" data-section="${index}" rows="1">${escapeHtml(section.body)}</textarea>
      </div>
      <div class="inline-checks"></div>
    </section>`).join('');
  editor.querySelectorAll('textarea').forEach((element) => element.addEventListener('input', () => {
    state.sections[Number(element.dataset.section)].body = element.value;
    fitTextarea(element);
    refreshChecks();
  }));
  refreshChecks();
  fitDraftTextareas();
}

// 編集欄の高さと印の層を同じ内容・寸法に保つ。
function fitTextarea(element) {
  element.style.height = 'auto';
  element.style.height = `${element.scrollHeight + 2}px`;
  syncDraftMarks(element);
}

// 表示中の原稿欄を高さに合わせる。
function fitDraftTextareas() {
  if ($('#step-3').hidden) return;
  document.querySelectorAll('#draft-editor textarea').forEach(fitTextarea);
}

// 警告語を同じ文字位置にある印の層へ写す。
function syncDraftMarks(element = null) {
  document.querySelectorAll('#draft-editor textarea').forEach((textarea) => {
    if (element && element !== textarea) return;
    const section = state.sections[Number(textarea.dataset.section)];
    const phrases = state.checks.filter((item) => item.phrase && checkHeadingList(item).includes(section.heading))
      .map((item) => item.phrase).filter((phrase, index, values) => values.indexOf(phrase) === index && section.body.includes(phrase));
    let cursor = 0;
    const body = section.body;
    let html = '';
    const matches = phrases.flatMap((phrase) => { const found = []; let at = body.indexOf(phrase); while (at >= 0) { found.push({ at, phrase }); at = body.indexOf(phrase, at + phrase.length); } return found; }).sort((a,b) => a.at-b.at || b.phrase.length-a.phrase.length);
    for (const match of matches) {
      if (match.at < cursor) continue;
      html += escapeHtml(body.slice(cursor, match.at)) + `<mark>${escapeHtml(match.phrase)}</mark>`;
      cursor = match.at + match.phrase.length;
    }
    html += escapeHtml(body.slice(cursor));
    textarea.parentElement.querySelector('.draft-marks').innerHTML = html.replace(/\n/g, '<br>') + '\n';
  });
}

// 確認結果に対応する見出し名を返す。
function checkHeadingList(check) { return check.sections?.length ? check.sections : [check.section]; }

// 確認済み状態を警告ごとに識別する。
function checkKey(check) {
  return [check.id, check.sections?.join(','), check.phrase, check.message].join('|');
}

// 確認結果1件を、語句と見出しが分かるカードにする。
function renderCheckCard(entry) {
  const { check, number } = entry;
  const missing = check.level === 'error';
  const acknowledged = state.acknowledged.has(checkKey(check));
  const heading = checkHeadingList(check)[0] || '';
  const label = checkAriaLabel(number, heading, check.phrase);
  return `<article class="check-item ${missing ? 'error' : ''} ${acknowledged ? 'acknowledged' : ''}" id="check-${number}" tabindex="-1">
    <div class="check-top"><span class="check-number ${missing ? 'missing-number' : ''}">${number}${acknowledged ? ' 済' : ''}</span><span class="badge">${missing ? '未記入' : '要確認'}</span><span class="check-location">${escapeHtml(heading)} の「${escapeHtml(check.phrase || '未記入')}」</span></div>
    <p class="check-reason-label">理由</p><p class="check-message">${escapeHtml(check.message)}</p>
    <p class="check-reason-label">次にすること</p><p class="check-suggestion">${['age', 'gender'].includes(check.id) ? '<span>言い換えの例：</span>' : ''}${escapeHtml(check.suggestion || '内容を確かめてください')}</p>
    <div class="check-actions">${missing ? '' : `<label><input type="checkbox" data-ack="${escapeHtml(checkKey(check))}" ${acknowledged ? 'checked' : ''}>確かめた</label>`}<button class="check-jump" type="button" data-check="${number - 1}">原稿で見る</button></div>
  </article>`;
}

// 原稿欄に番号札とスマホ用のカードを表示する。
function renderDraftBadges(entries) {
  document.querySelectorAll('.section-editor').forEach((row) => {
    const section = state.sections[Number(row.dataset.editorSection)];
    const relevant = entries.filter(({ check }) => checkHeadingList(check).includes(section.heading));
    const missing = relevant.some(({ check }) => check.level === 'error');
    row.classList.toggle('missing', missing);
    row.querySelector('.section-badges').innerHTML = relevant.map(({ check, number }) =>
      `<button class="check-number ${check.level === 'error' ? 'missing-number' : ''}" type="button" data-section-check="${number - 1}" aria-label="${escapeHtml(checkAriaLabel(number, section.heading, check.phrase))}" aria-expanded="false">${number}${state.acknowledged.has(checkKey(check)) ? ' 済' : ''}</button>`).join('') + (missing ? '<span class="missing-label">未記入</span>' : '');
    row.querySelector('.inline-checks').innerHTML = relevant.map(({ number }) => `<div class="inline-check" data-inline-check="${number}" hidden></div>`).join('');
  });
}

// 原稿を再確認し、確認カードとコピー状態を更新する。
function refreshChecks() {
  state.checks = checkDraft(state.sections, fullFields(), state.answers, state.memo);
  const entries = numberChecks(state.checks);
  $('#checks').innerHTML = entries.length ? `<div class="check-list">${entries.map(renderCheckCard).join('')}</div>` : '<p>確かめる所はありません。</p>';
  $('#checks').querySelectorAll('[data-ack]').forEach((input) => input.addEventListener('change', () => {
    if (input.checked) state.acknowledged.add(input.dataset.ack);
    else state.acknowledged.delete(input.dataset.ack);
    refreshChecks();
  }));
  $('#checks').querySelectorAll('[data-check]').forEach((button) => button.addEventListener('click', () => focusDraftPhrase(entries[Number(button.dataset.check)]?.check)));
  const acknowledged = state.checks.filter((check) => check.level === 'warn' && state.acknowledged.has(checkKey(check))).length;
  $('#checks-count').textContent = `全部で ${entries.length}件・確かめた ${acknowledged}件`;
  $('#checks-summary').textContent = `確認ポイント ${entries.length}件・確かめた ${acknowledged}件`;
  $('.mobile-check-list').innerHTML = $('#checks').innerHTML;
  $('.mobile-check-list').querySelectorAll('[data-ack]').forEach((input) => input.addEventListener('change', () => {
    if (input.checked) state.acknowledged.add(input.dataset.ack);
    else state.acknowledged.delete(input.dataset.ack);
    refreshChecks();
  }));
  $('.mobile-check-list').querySelectorAll('[data-check]').forEach((button) => button.addEventListener('click', () => focusDraftPhrase(entries[Number(button.dataset.check)]?.check)));
  renderDraftBadges(entries);
  syncDraftMarks();
  document.querySelectorAll('.section-badges [data-section-check]').forEach((button) => button.addEventListener('click', () => {
    const entry = entries[Number(button.dataset.sectionCheck)];
    if (window.matchMedia('(max-width: 720px)').matches) {
      const inline = button.closest('.section-editor').querySelector(`[data-inline-check="${entry.number}"]`);
      const opening = inline.hidden;
      inline.innerHTML = renderCheckCard(entry);
      inline.hidden = !opening;
      button.setAttribute('aria-expanded', String(opening));
      inline.querySelector('[data-check]')?.addEventListener('click', () => focusDraftPhrase(entry.check));
    } else {
      const card = $(`#check-${entry.number}`);
      card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      card?.classList.add('highlighted');
      window.setTimeout(() => card?.classList.remove('highlighted'), 2000);
    }
  }));
  updateCopy();
}

// 指摘された見出しへ移動し、該当語句を選択する。
function focusDraftPhrase(check) {
  if (!check?.phrase) return;
  const headings = checkHeadingList(check);
  const index = state.sections.findIndex((section) => headings.includes(section.heading));
  const editor = $(`#draft-${index}`);
  if (!editor) return;
  editor.focus();
  const offset = editor.value.indexOf(check.phrase);
  if (offset >= 0) editor.setSelectionRange(offset, offset + check.phrase.length);
  editor.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// 残っているエラーと未確認の警告でコピー可否を決める。
function updateCopy() {
  const errors = state.checks.filter((check) => check.level === 'error');
  const unacknowledged = state.checks.filter((check) => check.level === 'warn' && !state.acknowledged.has(checkKey(check)));
  const disabled = errors.length > 0 || unacknowledged.length > 0;
  for (const selector of ['#copy-button', '#copy-button-bottom']) $(selector).disabled = disabled;
  $('#copy-reason').textContent = errors.length
    ? `必須の項目が未記入です（${errors.length}件）。2 の画面に戻って入力してください。`
    : unacknowledged.length ? `確かめていない項目が ${unacknowledged.length} 件あります。確認後にチェックしてください。`
      : 'すべて確認しました。コピーできます。';
}

// 空欄の見出しを除いた原稿をクリップボードへ送る。
function copyDraft() {
  const text = formatDraftForCopy(state.sections);
  navigator.clipboard?.writeText(text)
    .then(() => { $('#copy-status').textContent = 'コピーしました'; })
    .catch(() => { $('#copy-status').textContent = 'コピーできませんでした。ブラウザーの権限を確認してください。'; });
}

// 入力値を使い、サンプル・AI・ひな形の順で原稿を決める。
async function buildDraft() {
  const fields = fullFields();
  const missing = findMissing(fields, missingFlags());
  if (missing.length) {
    $('#draft-status').textContent = `必須項目が ${missing.length} 件あります。入力してから原稿を作ってください。`;
    return;
  }
  $('#make-draft').disabled = true;
  loading('#draft-status', '原稿を作っています…');
  try {
    let draft = null;
    const exactSample = state.sample && !state.edited
      && Object.entries(state.sample.answers || {}).every(([id, value]) => String(state.answers[id] ?? '') === String(value));
    if (exactSample) draft = state.sample.draft;
    else if (state.source === 'ai') {
      try {
        const response = await fetch('/api/draft', {
          method: 'POST', headers: apiHeaders(), body: JSON.stringify({ memo: state.memo, fields, answers: state.answers }),
        });
        const data = await response.json();
        if (response.ok && data.result?.sections) draft = data.result;
      } catch {
        // API が使えないときは、決まったひな形で原稿を作る。
      }
    }
    if (!draft) {
      draft = buildTemplateDraft(fields);
      state.source = 'template';
      $('#draft-status').textContent = 'ひな形で組み立てました。原稿を確認してください。';
    } else {
      $('#draft-status').textContent = state.source === 'sample' ? 'サンプル原稿を表示しています。' : '原稿を作りました。';
    }
    state.sections = HEADINGS.map((heading, index) => {
      const found = draft.sections.find((section) => section.heading === heading);
      return { id: found?.id || `section-${index + 1}`, heading, body: found?.body || '' };
    });
    state.draftDirty = false;
    $('#draft-result-status').textContent = $('#draft-status').textContent;
    state.acknowledged.clear();
    renderDraft();
    setStage(3);
  } finally {
    $('#make-draft').disabled = false;
    if ($('#draft-status').textContent.includes('原稿を作っています')) $('#draft-status').textContent = '';
  }
}

// 合言葉があれば API の認証ヘッダーに加える。
function apiHeaders() {
  const headers = { 'content-type': 'application/json' };
  if ($('#passcode').value) headers['x-demo-passcode'] = $('#passcode').value;
  return headers;
}

// メモを AI に送り、項目と根拠文を表示する。
async function runExtract() {
  state.memo = $('#memo').value;
  if (!state.memo.trim()) {
    $('#extract-status').textContent = 'メモを入力してください。';
    return;
  }
  state.sample = null;
  state.manual = false;
  state.source = 'ai';
  $('#extract-button').disabled = true;
  loading('#extract-status', '読み取り中…');
  try {
    const response = await fetch('/api/extract', {
      method: 'POST', headers: apiHeaders(), body: JSON.stringify({ memo: state.memo }),
    });
    const data = await response.json();
    if (response.status === 401) {
      $('#passcode-wrap').hidden = false;
      throw new Error(data.error);
    }
    if (!response.ok || !data.result) throw new Error(data.message || data.error || '読み取れませんでした。');
    state.extract = data.result;
    state.answers = {};
    $('#review-status').textContent = 'AI が読み取った項目を確認し、必要なら直してください。';
    $('#extract-status').textContent = '読み取りました。';
    renderMissing();
    setStage(2);
  } catch (error) {
    $('#extract-status').textContent = error.message || '読み取れませんでした。';
  } finally {
    $('#extract-button').disabled = false;
  }
}

// 用意した抽出結果を読み込み、サンプルの回答へ進む。
function openSample(sample) {
  state.sample = sample;
  state.memo = sample.memo;
  state.extract = structuredClone(sample.extract);
  state.answers = {};
  state.edited = false;
  state.manual = false;
  state.source = 'sample';
  $('#memo').value = state.memo;
  $('#counter').textContent = `残り ${2000 - [...state.memo].length}字`;
  $('#extract-status').textContent = 'サンプルの読み取り結果を表示しています。';
  $('#review-status').textContent = 'サンプルの読み取り結果です。元の文を押すとメモの該当箇所に色が付きます。';
  renderMissing();
  setStage(2);
}

// サンプルの札には業種だけを出す（「架空」は札の上の文で伝える）。
function sampleTagLabel(name) {
  return name.replace(/^サンプル\d+\s*/, '').replace(/（架空）$/, '');
}

// PC ではメモをいつも開き、スマホではたたんでおく。
function syncMemoDetails() {
  $('.memo-details').open = window.matchMedia('(min-width: 721px)').matches;
}

// ボタン操作を登録し、最初の段を表示する。
async function init() {
  syncMemoDetails();
  window.matchMedia('(min-width: 721px)').addEventListener('change', syncMemoDetails);
  const samples = await samplesPromise;
  $('#sample-buttons').innerHTML = samples.map((sample) => `
    <button type="button" data-sample="${escapeHtml(sample.id)}" aria-label="${escapeHtml(sample.name)}を読み込む">
      ${escapeHtml(sampleTagLabel(sample.name))}
    </button>
  `).join('');
  $('#sample-buttons').querySelectorAll('[data-sample]').forEach((button) => button.addEventListener('click', () => {
    openSample(samples.find((sample) => sample.id === button.dataset.sample));
  }));
  $('#memo').addEventListener('input', () => {
    $('#counter').textContent = `残り ${2000 - [...$('#memo').value].length}字`;
    if (state.sample) state.sample = null;
  });
  $('#extract-button').addEventListener('click', runExtract);
  $('#manual-button').addEventListener('click', () => {
    state.memo = $('#memo').value;
    state.extract = {
      fields: Object.fromEntries(FIELDS.map((field) => [field.id, { value: null, quote: null, unclear: false }])),
      flags: { fixed_term: null, has_fixed_overtime: /固定残業|みなし残業|残業代込み/.test(state.memo) },
    };
    state.answers = {};
    state.sample = null;
    state.manual = true;
    state.source = 'template';
    $('#review-status').textContent = 'AI を使わず、下の質問に答えてください。すべての項目を表示しています。';
    renderMissing();
    setStage(2);
  });
  $('#make-draft').addEventListener('click', buildDraft);
  $('#fill-sample').addEventListener('click', () => {
    if (!state.sample) return;
    state.answers = structuredClone(state.sample.answers || {});
    state.edited = false;
    renderMissing();
    $('#review-status').textContent = 'サンプルの答えを入れました。内容を確認して原稿を作れます。';
  });
  $('#copy-button').addEventListener('click', copyDraft);
  $('#copy-button-bottom').addEventListener('click', copyDraft);
  document.querySelectorAll('[data-goto]').forEach((button) => button.addEventListener('click', () => {
    const number = Number(button.dataset.goto);
    if (number <= state.maxStage) setStage(number);
  }));
  $('#passcode-wrap').hidden = true;
  setStage(1);
}

init().catch(() => {
  $('#extract-status').textContent = 'サンプルを読み込めませんでした。ページを再読み込みしてください。';
});

window.addEventListener('resize', fitDraftTextareas);
