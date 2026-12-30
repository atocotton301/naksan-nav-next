// 자동 설계의 결과를 학생이 고친 것. 학기에서 과목을 빼고, 옮기고, 바꾸고, 더하고 자유 선택 학점을 늘리거나 줄인다.
// 여기서는 학기별 과목과 학점만 고친다. 요건을 채우는지는 고친 결과를 담았을 때의 값으로 화면이 다시 센다 (autoplan-data의 designView).
import type { Course } from "../types";
import type { AutoPlanResult, GraduationPlan, PlannedSemester } from "./autoPlan";

export type DesignOp =
  /** instead가 있으면 그 과목 대신 넣는다. why는 과목 아래에 적을 배정 사유. limit은 넣을 학기의 신청 한도다 */
  | { kind: "add"; at: number; id: string; limit: number; instead?: string; why?: string[] }
  | { kind: "drop"; at: number; id: string }
  | { kind: "move"; from: number; to: number; id: string; limit: number }
  | { kind: "free"; at: number; credits: number };

export const PICKED = "직접 고름";
export const SHIFTED = "직접 옮김";

/**
 * 고친 결과. 학기마다의 학점과 자유 선택, 예시 과목 수를 다시 센다.
 * 과목을 넣은 학기가 한도를 넘으면 과목을 정하지 않은 자유 선택이 비켜 준다. 옮긴 것이면 비켜 준 학점을 원래 학기로 보내 총 학점을 지킨다.
 * 풀이가 적어 둔 부족분(shortfalls)은 고치기 전의 것이라 비운다. lastTerm 뒤의 초과학기가 비면 그 학기를 없앤다.
 */
export function editDesign(result: AutoPlanResult, op: DesignOp, byId: Map<string, Course>, lastTerm: number): AutoPlanResult {
  const without = (ids: string[], id: string) => ids.filter((x) => x !== id);
  const change = (s: PlannedSemester): Pick<PlannedSemester, "courseIds" | "free"> => {
    const { courseIds, free } = s;
    if (op.kind === "free") return { courseIds, free: s.semester === op.at ? Math.max(0, op.credits) : free };
    if (op.kind === "drop") return { courseIds: s.semester === op.at ? without(courseIds, op.id) : courseIds, free };
    if (op.kind === "move") return { courseIds: s.semester === op.to ? [...without(courseIds, op.id), op.id] : without(courseIds, op.id), free };
    if (s.semester !== op.at || courseIds.includes(op.id)) return { courseIds, free };
    const spot = op.instead ? courseIds.indexOf(op.instead) : -1;
    return { courseIds: spot < 0 ? [...courseIds, op.id] : courseIds.map((x, i) => (i === spot ? op.id : x)), free };
  };
  const semesters = result.semesters.map((s) => {
    const next = change(s);
    return { ...s, ...next, credits: next.courseIds.reduce((acc, id) => acc + (byId.get(id)?.credits ?? 0), 0) };
  });
  if (op.kind === "add" || op.kind === "move") {
    const into = semesters.find((s) => s.semester === (op.kind === "add" ? op.at : op.to));
    const give = into ? Math.min(into.free, Math.max(0, into.credits + into.free - op.limit)) : 0;
    if (into) into.free -= give;
    const left = op.kind === "move" && semesters.find((s) => s.semester === op.from);
    if (left) left.free += give;
  }
  for (let last = semesters[semesters.length - 1]; last && semesters.length > 1 && last.semester > lastTerm && !last.courseIds.length && !last.free; last = semesters[semesters.length - 1]) semesters.pop();

  const reasons = { ...result.reasons };
  if (op.kind === "add") reasons[op.id] = [...(op.why ?? []), PICKED];
  if (op.kind === "move") reasons[op.id] = [...(reasons[op.id] ?? []).filter((x) => x !== SHIFTED), SHIFTED];
  return {
    ...result,
    solved: true,
    ok: true,
    semesters,
    reasons,
    shortfalls: [],
    freeCredits: semesters.reduce((acc, s) => acc + s.free, 0),
    sampleCount: semesters.reduce((acc, s) => acc + s.courseIds.filter((id) => byId.get(id)?.source === "sample").length, 0),
  };
}

/** 고친 결과로 만든 설계. 초과학기가 남아 있으면 늘린 설계로, 정한 학기 안에 끝나면 처음부터 그렇게 설계한 것으로 둔다 */
export function withEdit(plan: GraduationPlan, edited: AutoPlanResult, lastTerm: number): GraduationPlan {
  const last = edited.semesters[edited.semesters.length - 1]?.semester ?? 0;
  if (!plan.extended || last <= lastTerm) return { result: edited, extended: null, extraSemesters: 0 };
  return { ...plan, extended: edited, extraSemesters: last - lastTerm };
}
