// 지난 학기가 통째로 비어 있거나 예시로 채워져 있을 때 먼저 할 일을 알리는 한 줄. 학업 현황, 학업계획, 자동 설계의 맨 위에 둔다.
// 들은 과목을 담지 않으면 남은 학점과 요건이 실제보다 많이 나온다.
import "../screens/past-import.css";
import { useState } from "react";
import { isFilled } from "../lib/termPlan";
import { useApp, type Saved } from "../state/store";
import { Icon } from "./icons";
import { Button } from "./kit";

// 닫은 띠는 이 탭을 닫을 때까지 다시 보이지 않는다
const KEY = "naksan-nav-next:past-hint";
const closedAs = () => {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/** 지난 학기를 비우고 담기 전의 설계에 붙이는 이름 */
export const SWAPPED = "지난 학기 비우기 전";
/** 지난 학기가 아직 예시 과목인지. 처음 비우기 전의 설계와 지금이 다르면 자기 과목으로 본다. 되돌리면 다시 예시다 */
export const pastIsExample = ({ demo, versions, plans, current }: Saved) => {
  const past = (of: Saved["plans"]) => JSON.stringify(of.slice(0, current));
  const example = versions.find((v) => v.name.startsWith(SWAPPED));
  return !!demo && (!example || past(example.data.plans) === past(plans));
};

export function PastHint({ at }: { at: "home" | "plan" | "auto" }) {
  const { saved, plans, current } = useApp();
  const [closed, setClosed] = useState(closedAs);
  const empty = !plans.slice(0, current).some(isFilled);
  const kind = empty ? "empty" : "demo";
  if (current === 0 || (!empty && !pastIsExample(saved)) || closed === kind) return null;
  const close = () => {
    try {
      sessionStorage.setItem(KEY, kind);
    } catch {
      // 저장이 막혀 있으면 이 화면에서만 닫힌다
    }
    setClosed(kind);
    document.getElementById("main")?.focus({ preventScroll: true });
  };
  return (
    <aside className="past noprint" aria-label="지난 학기 안내">
      <Icon name={empty ? "alert" : "info"} />
      <p>
        <b>{empty ? "지난 학기가 비어 있습니다" : "지난 학기는 예시 과목입니다"}</b>
        {empty && <span>{at === "auto" ? "들은 과목 없이 설계합니다" : "들은 과목을 담아야 남은 학점이 정확합니다"}</span>}
      </p>
      <Button size="sm" variant="pri" href="#/import">
        {empty ? "과목 담기" : "내 과목으로"}
      </Button>
      <button type="button" className="past__x" aria-label="안내 닫기" onClick={close}>
        <Icon name="close" />
      </button>
    </aside>
  );
}
