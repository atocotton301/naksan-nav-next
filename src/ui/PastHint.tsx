// 지난 학기가 비어 있을 때의 안내
export function PastHint({ at }: { at: "home" | "plan" | "auto" }) {
  void at;
  return null;
}
