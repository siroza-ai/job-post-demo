import { HEADINGS } from './rules.js';

// 項目に入っている文字や保険の配列を取り出す。
const value = (field) => {
  if (field == null) return '';
  const raw = typeof field === 'object' && 'value' in field ? field.value : field;
  return Array.isArray(raw) ? raw.join('・') : String(raw ?? '').trim();
};

// 入力された事実だけを使って、原稿の各欄を組み立てる。
export function buildTemplateDraft(fields = {}) {
  const jobTitle = value(fields.job_title);
  const workplace = value(fields.workplace);
  const period = value(fields.contract_period);
  const employmentType = value(fields.employment_type);
  const employment = [employmentType, period].filter(Boolean).join('（')
    + (period && employmentType ? '）' : '');
  const hours = value(fields.working_hours)
    .replace(/から/g, '〜')
    .replace(/(\d{1,2})時(?!\d)/g, '$1:00');
  const breakTime = value(fields.break_time)
    .replace(/^60分$/, '休憩60分')
    .replace(/^1時間$/, '休憩60分')
    .replace(/^なし$/, '休憩なし');
  const overtime = value(fields.overtime);
  const conditions = [
    ['試用期間', fields.probation],
    ['仕事の内容の変更の範囲', fields.job_change_scope],
    ['就業場所の変更の範囲', fields.workplace_change_scope],
    ['受動喫煙を防ぐ措置', fields.smoking],
  ].flatMap(([heading, field]) => value(field) ? [`${heading}：${value(field)}`] : []);

  return {
    sections: HEADINGS.map((heading, index) => {
      let body = '';

      switch (heading) {
        case '職種名':
          body = jobTitle;
          break;
        case 'ひとこと':
          body = jobTitle && workplace ? `${workplace}で、${jobTitle}を募集します。` : '';
          break;
        case '仕事の内容':
          body = value(fields.job_description);
          break;
        case '応募資格':
          body = value(fields.qualifications);
          break;
        case '雇用の形・契約期間':
          body = employment;
          break;
        case '給与':
          body = [value(fields.wage), value(fields.fixed_overtime)].filter(Boolean).join('\n');
          break;
        case '勤務時間・休憩':
          body = [
            hours ? `${hours}${breakTime ? `（${breakTime}）` : ''}` : breakTime,
            overtime && `残業：${overtime}`,
          ].filter(Boolean).join('／');
          break;
        case '休日':
          body = value(fields.holidays);
          break;
        case '勤務地':
          body = workplace;
          break;
        case '待遇・福利厚生':
          body = [value(fields.benefits), value(fields.insurance)].filter(Boolean).join('\n');
          break;
        case '職場のようす':
          body = value(fields.appeal);
          break;
        case '応募の方法':
          body = value(fields.how_to_apply);
          break;
        case '募集する事業所':
          body = value(fields.company_name);
          break;
        case 'その他の条件':
          body = conditions.join('\n');
          break;
      }

      return { id: `section-${index + 1}`, heading, body };
    }),
  };
}

// 空欄の見出しを除いて、コピー用の本文にする。
export function formatDraftForCopy(sections = []) {
  return sections
    .filter((section) => String(section.body ?? '').trim())
    .map((section) => `【${section.heading}】\n${section.body.trim()}`)
    .join('\n\n');
}
