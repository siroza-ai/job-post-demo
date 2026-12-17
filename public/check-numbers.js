// 確認ポイントを未記入優先で並べ、共通番号を付ける。
export function numberChecks(checks) {
  const sorted = [...checks].sort((a, b) => Number(b.level === 'error') - Number(a.level === 'error'));
  return sorted.map((check, index) => ({ check, number: index + 1 }));
}

// 読み上げ用の札の名前を作る。
export function checkAriaLabel(number, heading, phrase) {
  return `確認ポイント${number}：${heading}の「${phrase || '未記入'}」`;
}
