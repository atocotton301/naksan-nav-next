// 지난 학기가 통째로 비어 있을 때의 안내. 들은 과목을 담지 않으면 남은 학점과 요건이 실제보다 많이 나온다.
// 학업 현황, 학업계획, 자동 설계 맨 위에 둔다. 지난 학기에 과목이나 자유 선택 학점이 하나라도 있으면 나오지 않는다.
import { go } from "../App";
import { useApp } from "../state/store";

export function PastHint({ at }: { at: "home" | "plan" | "auto" }) {
  const { saved, labelOf } = useApp();
  const past = saved.plans.slice(0, saved.current);
  if (past.length === 0 || past.some((p) => p.courseIds.length > 0 || p.free > 0)) return null;
  const range = past.length === 1 ? labelOf(0) : `${labelOf(0)}부터 ${labelOf(past.length - 1)}까지`;
  return (
    <div className="verdict verdict--warn">
      <span className="verdict__tag">먼저 할 일</span>
      <b>지난 학기에 들은 과목이 비어 있어요</b>
      <p>
        {range} 들은 과목을 담아야 남은 학점과 요건을 바르게 셀 수 있어요.
        {at === "auto" && " 지금은 아무것도 듣지 않은 것으로 보고 설계해요."}
      </p>
      <div className="confirm__btns">
        <button type="button" className="btn btn--primary" onClick={() => go("import")}>
          지난 학기 과목 담기
        </button>
        {at !== "plan" && (
          <button type="button" className="btn" onClick={() => go("plan")}>
            학업계획에서 직접 담기
          </button>
        )}
      </div>
    </div>
  );
}
