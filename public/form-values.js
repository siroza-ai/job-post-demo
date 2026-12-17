// 詳細記入を促す選択肢か調べる。
export function isCustomOption(option) {
  return /その他|あり|期間の定めあり|転勤あり/.test(option);
}

// 選択肢にない読み取り値は、記入できる選択肢へ割り当てる。
export function resolveChoice(field, value) {
  if (!value) return { selectedOption: '', customValue: '', usesCustomInput: false };
  if (field.options.includes(value)) return { selectedOption: value, customValue: '', usesCustomInput: false };
  const selectedOption = field.options.find((option) => /その他/.test(option))
    || field.options.find(isCustomOption) || '';
  return { selectedOption, customValue: value, usesCustomInput: Boolean(selectedOption) };
}

// 選択内容と自由記入欄から、保存する値を取り出す。
export function readChoiceValue(selectedOption, customValue) {
  return selectedOption?.custom ? customValue : selectedOption?.value || '';
}
