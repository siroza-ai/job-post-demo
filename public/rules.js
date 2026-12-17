// 求人募集で確認する項目と入力方法を定義する。
export const FIELDS = [
  {
    id: 'company_name', label: '募集する事業所の名前', required: true,
    question: '募集する事業所の名前を入力してください。', input: 'text',
  },
  {
    id: 'job_title', label: '職種名', required: true,
    question: '職種名を入力してください。', input: 'text', placeholder: '訪問介護スタッフ',
  },
  {
    id: 'job_description', label: '仕事の内容', required: true,
    question: 'どんな仕事をしますか？', input: 'textarea',
  },
  {
    id: 'job_change_scope', label: '仕事の内容の変更の範囲', required: true,
    question: '仕事の内容の変更の範囲を選んでください。', input: 'select',
    options: ['変更なし', '会社の定める業務', 'その他（書く）'],
    note: '2024年4月から書く項目になりました',
  },
  {
    id: 'employment_type', label: '雇用の形', required: true,
    question: '雇用の形を選んでください。', input: 'select',
    options: ['正社員', '契約社員', 'パート・アルバイト', 'その他'],
  },
  {
    id: 'contract_period', label: '契約期間', required: true,
    question: '契約期間を選んでください。', input: 'select',
    options: ['期間の定めなし', '期間の定めあり（期間を書く）'],
  },
  {
    id: 'renewal_rule', label: '契約の更新の基準', required: false,
    question: '更新の基準や上限を入力してください。', input: 'text',
    placeholder: '更新あり。勤務状況で判断。更新の上限なし',
  },
  {
    id: 'probation', label: '試用期間', required: true,
    question: '試用期間を選んでください。', input: 'select',
    options: ['なし', 'あり（期間と、その間の条件を書く）'],
  },
  {
    id: 'workplace', label: '就業場所', required: true,
    question: '就業場所を入力してください。', input: 'text',
  },
  {
    id: 'workplace_change_scope', label: '就業場所の変更の範囲', required: true,
    question: '就業場所の変更の範囲を選んでください。', input: 'select',
    options: ['変更なし', '転勤あり（範囲を書く）'],
    note: '2024年4月から書く項目になりました',
  },
  {
    id: 'working_hours', label: '始業・終業の時刻', required: true,
    question: '始業・終業の時刻を入力してください。', input: 'text',
  },
  {
    id: 'break_time', label: '休憩', required: true,
    question: '休憩時間を入力してください。', input: 'text',
  },
  {
    id: 'overtime', label: '時間外労働（残業）', required: true,
    question: '時間外労働を選んでください。', input: 'select',
    options: ['なし', 'あり（月の目安を書く）'],
  },
  {
    id: 'holidays', label: '休日', required: true,
    question: '休日を入力してください。', input: 'text',
  },
  {
    id: 'wage', label: '賃金', required: true,
    question: '賃金を入力してください。', input: 'text',
    placeholder: '月給 230,000円〜280,000円',
  },
  {
    id: 'insurance', label: '加入する保険', required: true,
    question: '加入する保険を選んでください。', input: 'checkboxes',
    options: ['雇用保険', '労災保険', '健康保険', '厚生年金'],
  },
  {
    id: 'smoking', label: '受動喫煙を防ぐ措置', required: true,
    question: '受動喫煙を防ぐ措置を選んでください。', input: 'select',
    options: ['屋内禁煙', '敷地内禁煙', '喫煙室あり（屋内）', 'その他（書く）'],
  },
  {
    id: 'qualifications', label: '応募資格', required: false,
    question: '応募資格があれば入力してください。', input: 'textarea',
  },
  {
    id: 'benefits', label: '待遇・福利厚生', required: false,
    question: '待遇・福利厚生があれば入力してください。', input: 'textarea',
  },
  {
    id: 'appeal', label: '職場のようす', required: false,
    question: '職場のようすがあれば入力してください。', input: 'textarea',
  },
  {
    id: 'how_to_apply', label: '応募の方法', required: false,
    question: '応募の方法があれば入力してください。', input: 'textarea',
  },
  {
    id: 'fixed_overtime', label: '固定残業代の内わけ', required: false,
    question: '基本給、固定残業代の時間数・金額、超過分の扱いを入力してください。',
    input: 'textarea',
  },
];

export const HEADINGS = [
  '職種名', 'ひとこと', '仕事の内容', '応募資格', '雇用の形・契約期間',
  '給与', '勤務時間・休憩', '休日', '勤務地', '待遇・福利厚生',
  '職場のようす', '応募の方法', '募集する事業所', 'その他の条件',
];

// 項目の値を文字列へそろえる。
const valueOf = (field) => {
  const value = typeof field === 'object' && field !== null ? field.value : field;
  return Array.isArray(value) ? value.join('・') : String(value ?? '');
};

// 必須項目と、条件により必須になる項目を返す。
export function findMissing(fields = {}, flags = {}) {
  return FIELDS.filter((field) => {
    if (field.id === 'renewal_rule' && flags.fixed_term !== true) return false;
    if (field.id === 'fixed_overtime' && flags.has_fixed_overtime !== true) return false;
    return field.required || field.id === 'renewal_rule' && flags.fixed_term === true
      || field.id === 'fixed_overtime' && flags.has_fixed_overtime === true;
  }).filter((field) => !valueOf(fields[field.id]).trim());
}

// 空白を詰めて引用文を比べやすくする。
const compact = (text) => String(text ?? '').replace(/[\s　]+/g, '').normalize('NFKC');

// AI が示した引用文がメモに存在するか確かめる。
export function validateQuotes(fields = {}, memo = '') {
  const source = compact(memo);
  return Object.entries(fields).flatMap(([id, field]) => {
    if (!field || field.value == null) return [];
    if (typeof field.quote === 'string' && field.quote.trim() && source.includes(compact(field.quote))) return [];
    return [{ id, unclear: true, message: 'メモの中に元の文が見つかりません' }];
  });
}

// 全角数字、万円、時刻の表記をそろえる。
function normalizeDigits(text) {
  return String(text ?? '').normalize('NFKC').replace(/,/g, '')
    .replace(/(\d+(?:\.\d+)?)\s*万(?:円)?/g, (_, number) => `${Number(number) * 10000}円`)
    .replace(/(\d{1,2}):(\d{2})/g, '$1時$2分')
    .replace(/(\d{1,2})時(\d{2})分/g, (_, hour, minute) => `${hour}:${minute}`)
    .replace(/(\d{1,2})時(?!\d)/g, (_, hour) => `${hour}:00`);
}

// 表記をそろえた数字だけを返す。
export function normalizeNumbers(text) {
  return normalizeDigits(text).replace(/\s+/g, '');
}

// 入力元のすべての文字を比較用にまとめる。
function sourceText(fields, answers, memo) {
  return [memo, ...Object.values(fields || {}).map(valueOf), ...Object.values(answers || {}).map(valueOf)].join('\n');
}

// 見出し名と本文だけの配列にする。
function draftSections(sections) {
  return sections.map((section) => ({
    section: section.heading || section.id,
    body: String(section.body || ''),
  }));
}

// 検出した語句に合う言い換え例を返す。
function suggestionFor(id, phrase) {
  if (id === 'age') return '未経験から始めた先輩もいます';
  if (id === 'gender') {
    if (/看護婦/.test(phrase)) return '看護師';
    if (/ウエイトレス|ウエイター/.test(phrase)) return 'ホールスタッフ';
    if (/営業マン/.test(phrase)) return '営業スタッフ';
    if (/ママ|主婦/.test(phrase)) return '家事や子育てと両立している方';
    if (/女性|男性|レディ/.test(phrase)) return '性別を問わず';
  }
  if (id === 'strong-claim') return '具体的な事実（平均の給与・地域の相場との比べなど）に置きかえるか、表現を削除してください';
  return 'メモや答えにないなら、消してください';
}

// 同じ確認語句をまとめて、該当見出しを並べる。
function mergeChecks(results) {
  const merged = new Map();
  for (const result of results) {
    const key = [result.id, result.level, result.message, result.phrase].join('|');
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, { ...result, sections: result.section ? [result.section] : [] });
    } else if (result.section && !existing.sections.includes(result.section)) {
      existing.sections.push(result.section);
    }
  }
  return [...merged.values()].map((result) => ({
    ...result,
    section: result.sections.join('・'),
  }));
}

// 原稿の不足や、入力との食い違いをプログラムで探す。
export function checkDraft(sections = [], fields = {}, answers = {}, memo = '') {
  const results = [];
  const all = draftSections(sections);
  const text = all.map((section) => section.body).join('\n');
  const source = sourceText(fields, answers, memo);
  const effective = { ...fields };
  for (const [id, answer] of Object.entries(answers || {})) {
    if (!valueOf(effective[id]).trim()) effective[id] = { ...(effective[id] || {}), value: answer };
  }
  const contract = normalizeDigits(valueOf(effective.contract_period));
  const flags = {
    fixed_term: /期間の定めあり|有期|契約期間.{0,12}(?:6か月|\d+年|\d+か月)|(?:\d+|[一二三四五六七八九十]+)\s*(?:か月|ヶ月|年)/.test(contract),
    has_fixed_overtime: /固定残業|みなし残業|残業代込み/i.test(`${source}\n${text}`),
  };

  for (const field of findMissing(effective, flags)) {
    results.push({
      id: 'missing', level: 'error', message: `まだ書いていません：${field.label}`,
      section: '', phrase: field.label, suggestion: '2 足りない所で入力してください', fieldId: field.id,
    });
  }

  const addMatches = (id, pattern, message) => {
    for (const section of all) {
      const matches = [...section.body.matchAll(pattern)];
      for (const match of new Set(matches.map((item) => item[0]))) {
        results.push({
          id, level: 'warn', message, section: section.section, phrase: match,
          suggestion: suggestionFor(id, match),
        });
      }
    }
  };

  addMatches('age', /(?:\d+\s*代|\d+\s*歳\s*(?:まで|以下|未満|位)|若い方|若手|ミドル)/g,
    '募集で年齢を限ることは原則できません（例外あり）。確かめてください');
  addMatches('gender', /(?:女性|男性|ママ(?:さん)?|主婦|ウエイトレス|ウエイター|営業マン|[\p{Script=Han}〇○]+レディ|看護婦)/gu,
    '性別を限るように読めます。確かめてください');

  if (flags.has_fixed_overtime) {
    const missing = [];
    if (!/基本給|固定残業代を除/i.test(text)) missing.push('固定残業代を除いた基本給');
    if (!/固定残業|みなし残業/i.test(text) || !/(?:\d+\s*時間).{0,30}\d[\d,]*\s*円|\d[\d,]*\s*円.{0,30}\d+\s*時間/.test(text)) missing.push('時間数と金額');
    if (!/超えた分|超過分|超過した時間|別途支給/i.test(text)) missing.push('超えた分を追加で払う旨');
    if (missing.length) results.push({
      id: 'fixed-overtime', level: 'warn', message: `固定残業代の表示を確かめてください。不足：${missing.join('、')}`,
      section: '給与', phrase: text.match(/固定残業|みなし残業|残業代込み/)?.[0] || '', suggestion: missing.join('・'),
    });
  }

  addMatches('strong-claim', /(?:必ず|絶対|業界\s*No\.?\s*1|業界トップ(?:クラス)?|誰でも|高収入|稼げる)/gi,
    '事実か確かめてください');

  const normalizedSource = normalizeNumbers(source);
  for (const section of all) {
    const numbers = [...section.body.matchAll(/[０-９\d][０-９\d,，]*(?:\s*万(?:円)?|\s*円|\s*歳|\s*代|:\d{2}|時\d{2}分)?/g)]
      .map((match) => match[0]);
    for (const phrase of new Set(numbers)) {
      if (!normalizedSource.includes(normalizeNumbers(phrase))) results.push({
        id: 'number', level: 'warn', message: '入力にない数字です（AI が足した可能性）',
        section: section.section, phrase, suggestion: suggestionFor('number', phrase),
      });
    }
  }

  const benefits = [
    '賞与', 'ボーナス', '昇給', '交通費', '退職金', '寮', '社宅',
    '資格取得支援', '研修', '社会保険完備',
  ];
  const benefitPattern = benefits.join('|');
  const undecidedBenefit = new RegExp(
    `[^。\\n]*(?:${benefitPattern})[^。\\n]*(?:未定|まだ決めていません|決めていない|予定なし|ありません|なし)[^。\\n]*(?:。|\\n|$)`,
    'g',
  );
  const assertedSource = source.replace(undecidedBenefit, '');
  for (const word of benefits) {
    const section = all.find((item) => item.body.includes(word));
    if (section && !assertedSource.includes(word)) results.push({
      id: 'benefit', level: 'warn', message: '入力にない待遇です（AI が足した可能性）',
      section: section.section, phrase: word, suggestion: suggestionFor('benefit', word),
    });
  }

  for (const [id, field] of Object.entries(fields || {})) {
    if (field?.unclear) results.push({
      id: 'unclear', level: 'warn', message: '読み取りがはっきりしません',
      section: '', phrase: valueOf(field), suggestion: 'メモと照らして項目を直してください', fieldId: id,
    });
  }

  return mergeChecks(results);
}
