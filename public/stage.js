// 画面遷移の状態を更新し、ボタン操作とプログラム操作で共通に使う。
export function transitionStage(state, stage) {
  if (stage === 3 && state.draftDirty) return false;

  state.stage = stage;
  state.maxStage = Math.max(state.maxStage, stage);
  return true;
}
