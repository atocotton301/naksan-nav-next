// 지난 학기가 통째로 비어 있거나 예시로 채워져 있을 때 먼저 할 일을 알리는 한 줄. 학업 현황, 학업계획, 자동 설계의 맨 위에 둔다.
// 학업계획과 자동 설계에서는 막 끝난 학기만 비어 있을 때도 알린다. 그대로 설계하면 그 학기의 학점이 남은 학기로 밀린다.
// 들은 과목을 담지 않으면 남은 학점과 요건이 실제보다 많이 나온다.
import "../screens/past-import.css";
import { useState } from "react";
import { recentGaps, termName } from "../lib/pasteImport";
import { isFilled } from "../lib/termPlan";
import { calIndex, upcomingCalendar, useApp, type App, type Saved } from "../state/store";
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

/** 바로 앞 학기가 비었으면 비어 있는 학기의 이름. 「3학년 2학기 과목 없음」. filled로 아직 담지 않은 것까지 셀 수 있다 */
export const gapTitle = (app: App, filled?: (i: number) => boolean) => {
  const gaps = recentGaps(app, calIndex(upcomingCalendar()), filled);
  return gaps.length ? `${gaps.map((i) => termName({ at: i, season: false })).join(", ")} 과목 없음` : "";
};
export const GAP_WHY = "성적 정정기간에는 누적 성적표에 없습니다";

export function PastHint({ at }: { at: "home" | "plan" | "auto" }) {
  const app = useApp();
  const { saved, plans, current, entryAt } = app;
  const [closed, setClosed] = useState(closedAs);
  // 편입하기 전 학기는 본교에서 다닌 학기가 아니라서 비어 있어도 알리지 않는다
  const empty = !plans.slice(entryAt, current).some(isFilled);
  const demo = !empty && pastIsExample(saved);
  const gap = empty || demo || at === "home" ? "" : gapTitle(app);
  const kind = empty ? "empty" : demo ? "demo" : "gap";
  if (current <= entryAt || (kind === "gap" && !gap) || closed === kind) return null;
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
      <Icon name={demo ? "info" : "alert"} />
      <p>
        <b>{gap || (empty ? "지난 학기가 비어 있습니다" : "지난 학기는 예시 과목입니다")}</b>
        {empty && <span>{at === "auto" ? "들은 과목 없이 설계합니다" : "들은 과목을 담아야 남은 학점이 정확합니다"}</span>}
        {gap && <span>{GAP_WHY}. 「성적조회(현학기)」 표를 붙여 넣거나 직접 담습니다</span>}
      </p>
      <Button size="sm" variant="pri" href="#/import">
        {demo ? "내 과목으로" : "과목 담기"}
      </Button>
      <button type="button" className="past__x" aria-label="안내 닫기" onClick={close}>
        <Icon name="close" />
      </button>
    </aside>
  );
}
