import { FIELDS } from '../public/rules.js';

const MAX_MEMO = 2000;
const MAX_BODY = 16 * 1024;
const minuteWindows = new Map();
const dailyWindows = new Map();
const fieldIds = FIELDS.map((field) => field.id);

const fieldSchema = {
  type: 'OBJECT',
  properties: {
    value: { type: 'STRING', nullable: true },
    quote: { type: 'STRING', nullable: true },
    unclear: { type: 'BOOLEAN' },
  },
  required: ['value', 'quote', 'unclear'],
};

const extractSchema = {
  type: 'OBJECT',
  properties: {
    fields: {
      type: 'OBJECT',
      properties: Object.fromEntries(fieldIds.map((id) => [id, fieldSchema])),
      required: fieldIds,
    },
    flags: {
      type: 'OBJECT',
      properties: {
        fixed_term: { type: 'BOOLEAN', nullable: true },
        has_fixed_overtime: { type: 'BOOLEAN' },
      },
      required: ['fixed_term', 'has_fixed_overtime'],
    },
  },
  required: ['fields', 'flags'],
};

const headings = [
  '職種名', 'ひとこと', '仕事の内容', '応募資格', '雇用の形・契約期間',
  '給与', '勤務時間・休憩', '休日', '勤務地', '待遇・福利厚生',
  '職場のようす', '応募の方法', '募集する事業所', 'その他の条件',
];
const draftSchema = {
  type: 'OBJECT',
  properties: {
    sections: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          heading: { type: 'STRING', enum: headings },
          body: { type: 'STRING' },
        },
        required: ['id', 'heading', 'body'],
      },
    },
  },
  required: ['sections'],
};

// JSON 応答を組み立てる。
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
});

// 秘密の値を、長さと処理時間の差を使わずに比べる。
function secretMatches(first, second) {
  const encoder = new TextEncoder();
  const left = encoder.encode(String(first));
  const right = encoder.encode(String(second));
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

// 抽出結果を項目表に合わせ、引用文を確かめる。
function cleanExtract(data, memo) {
  const fields = {};
  for (const id of fieldIds) {
    const field = data?.fields?.[id] || {};
    const quote = typeof field.quote === 'string' ? field.quote : null;
    const value = typeof field.value === 'string' ? field.value : null;
    let unclear = Boolean(field.unclear);
    const invalidQuote = value !== null && (!quote?.trim()
      || !memo.replace(/[\s　]+/g, '').includes(quote.replace(/[\s　]+/g, '')));
    if (invalidQuote) unclear = true;
    fields[id] = {
      value, quote, unclear,
      ...(invalidQuote ? { quoteError: 'メモの中に元の文が見つかりません' } : {}),
    };
  }
  return {
    fields,
    flags: {
      fixed_term: typeof data?.flags?.fixed_term === 'boolean' ? data.flags.fixed_term : null,
      has_fixed_overtime: Boolean(data?.flags?.has_fixed_overtime),
    },
  };
}

// IP ごとの1分・1日の利用回数を制限する。
function countLimit(ip, env, now) {
  const minute = Math.floor(now / 60000);
  const day = new Date(now).toISOString().slice(0, 10);
  for (const [key, value] of minuteWindows) if (minute - value.minute > 1) minuteWindows.delete(key);
  for (const [key, value] of dailyWindows) if (day !== value.day) dailyWindows.delete(key);
  const minuteMax = Number(env.RATE_LIMIT_PER_MINUTE) || 6;
  const dayMax = Number(env.DAILY_LIMIT) || 100;
  const minuteCount = minuteWindows.get(ip);
  const dayCount = dailyWindows.get(ip);
  if ((dayCount?.count || 0) >= dayMax) return '本日の利用上限に達しました。';
  if (minuteCount?.minute === minute && minuteCount.count >= minuteMax) return '利用が集中しています。1分ほど待ってからお試しください。';
  minuteWindows.set(ip, { minute, count: minuteCount?.minute === minute ? minuteCount.count + 1 : 1 });
  dailyWindows.set(ip, { day, count: (dayCount?.count || 0) + 1 });
  return '';
}

// 本文サイズを確かめて JSON として読む。
async function bodyObject(request) {
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > MAX_BODY) return { tooLarge: true };
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return { invalid: true };
  }
}

// AI に渡す作業指示を、抽出か原稿作成かで分けて返す。
function instructions(action, body) {
  if (action === 'extract') {
    const extractInstructions = [
      '求人募集のメモから項目を抽出してください。',
      'メモに書いていない項目は null。推測で埋めない。',
      'quote はメモの中の元の文をそのまま写す（言い換えない）。',
      'あいまい・矛盾があれば unclear を true。',
      'fixed_term は期間の定めがある契約なら true、ないなら false、不明なら null。',
      'has_fixed_overtime は固定残業代・みなし残業代・残業代込みの記載があれば true。',
    ].join('\n');
    return `${extractInstructions}\n${JSON.stringify({ memo: body.memo })}`;
  }
  const draftInstructions = [
    '入力（項目と答え）にない事実・数字・待遇を足さない。',
    '入力の言葉と事実を勝手に消さない。読みやすく、求人サイトに貼れる自然な日本語にする。',
    '絵文字を使わない。見出しは指定順ですべて返す。',
    '入力がない見出しは空欄にする。空の見出しを推測で補わない。',
    '「その他の条件」は見出し名を付けた行にする。',
    '例：「試用期間：内容」「仕事の内容の変更の範囲：内容」「就業場所の変更の範囲：内容」「受動喫煙を防ぐ措置：内容」。',
    '保険名は「雇用保険・労災保険」のように「・」でつなぐ。',
    '勤務時間は「9:00〜18:00（休憩60分）／残業：なし」のように読みやすくまとめる。',
    '入力にない職場のようすやひとことは空欄にする。',
  ].join('\n');
  return `${draftInstructions}\n${JSON.stringify({
    fields: body.fields || {},
    answers: body.answers || {},
    memo: body.memo || '',
  })}`;
}

// 抽出・原稿作成のリクエストを検査して Gemini に渡す。
export async function handleAssistRequest(request, env = {}, options = {}) {
  const headers = request.headers;
  const origin = headers.get('origin');
  if (env.ALLOWED_ORIGIN && origin && origin !== env.ALLOWED_ORIGIN) return json({ error: 'この接続元からは利用できません。' }, 403);
  const cors = env.ALLOWED_ORIGIN && origin === env.ALLOWED_ORIGIN
    ? { 'access-control-allow-origin': env.ALLOWED_ORIGIN } : {};
  if (request.method === 'OPTIONS') return new Response(null, {
    status: 204,
    headers: { ...cors, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type, x-demo-passcode', 'access-control-max-age': '86400' },
  });
  if (request.method !== 'POST') return json({ error: 'POSTで送信してください。' }, 405, { Allow: 'POST', ...cors });
  if (env.DEMO_PASSCODE && !secretMatches(headers.get('x-demo-passcode') || '', env.DEMO_PASSCODE)) return json({ error: '合言葉が違います。' }, 401, cors);

  const action = new URL(request.url).pathname.split('/').pop();
  if (!['extract', 'draft'].includes(action)) return json({ error: '送信先が見つかりません。' }, 404, cors);
  const body = await bodyObject(request);
  if (body.tooLarge) return json({ error: '送信内容は16KB以下にしてください。' }, 413, cors);
  if (body.invalid) return json({ error: '送信内容を読み取れませんでした。' }, 400, cors);
  if (action === 'extract' && (typeof body.memo !== 'string' || !body.memo.trim())) return json({ error: 'メモを入力してください。' }, 400, cors);
  if (action === 'extract' && [...body.memo].length > MAX_MEMO) return json({ error: 'メモは2,000字以内で入力してください。' }, 413, cors);

  const now = (options.now || (() => Date.now()))();
  const ip = String(options.clientIp || headers.get('cf-connecting-ip') || headers.get('x-forwarded-for') || 'local').split(',')[0];
  const limit = countLimit(ip, env, now);
  if (limit) return json({ error: limit }, 429, cors);
  const unavailable = () => json({
    mode: 'unavailable',
    message: 'いまは AI につながりませんでした。サンプル1〜3 で操作をお試しいただけます。',
  }, 503, cors);
  if (!env.GOOGLE_API_KEY) return unavailable();

  const schema = action === 'extract' ? extractSchema : draftSchema;
  const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const send = () => (options.fetchImpl || fetch)(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GOOGLE_API_KEY },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: instructions(action, body) }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: schema },
      }),
    });
    // Gemini が混み合っている（500・503）ときだけ、少し待って最大2回まで送り直す。使い切り（429）は送り直さない。
    const retryDelayMs = options.retryDelayMs ?? 1000;
    let response = await send();
    for (let retry = 1; retry <= 2 && [500, 503].includes(response.status); retry += 1) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs * retry));
      response = await send();
    }
    if (!response.ok) return unavailable();
    const payload = await response.json();
    const raw = payload.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('');
    if (!raw) return unavailable();
    const parsed = JSON.parse(raw);
    return json({ mode: 'ai', ...(action === 'extract' ? { result: cleanExtract(parsed, body.memo) } : { result: parsed }) }, 200, cors);
  } catch {
    return unavailable();
  } finally {
    clearTimeout(timer);
  }
}
