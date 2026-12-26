// 자동 설계 화면의 그림과 표가 쓰는 값.
// 풀이 결과(AutoPlanResult)를 학업계획에 담았을 때의 학기 계획을 만들고, 요건과 학기 값은 lib의 같은 함수(evaluate, requirementItems, termData)로 다시 센다.
// 여기서 새로 정하는 규칙은 없다. 학업 현황과 학업계획이 담은 뒤에 보일 숫자와 같은 숫자가 나온다.
import { normName } from "../data/hansung";
import type { AutoPlanResult, GraduationPlan, Shortfall } from "../lib/autoPlan";
import { requirementItems, termData, yearData, type RequirementItem, type TermDatum, type YearDatum } from "../lib/chartData";
import { evaluate } from "../lib/requirements";
import { FREE_ID, REGULAR, type App, type SemesterPlan } from "../state/store";
import type { Course } from "../types";

const sum = (list: Course[]) => list.reduce((acc, c) => acc + c.credits, 0);

/** 과목을 정하지 않은 자유 선택 학점을 요건 계산에 넣는 가상 과목. 스토어의 것과 같은 모양이다 */
const freeCourse = (credits: number): Course => ({ id: FREE_ID, name: "자유 선택", category: "일반선택", credits, grade: 0, tags: [], professorId: "" });

/**
 * 설계 결과를 학업계획에 담았을 때의 앱 값.
 * 학기 계획은 스토어의 applyPlan과 같은 방법으로 만든다: 설계한 학기는 결과로 바꾸고, 그 앞 학기는 그대로 두되 인정 트랙을 바꿔 센 과목만 바꾼 쪽으로 적고, 설계 범위 뒤는 비운다.
 * 요건은 lib/requirements의 evaluate로 다시 센다. 화면은 이 값을 lib/chartData의 함수에 그대로 넘긴다.
 */
export function previewApp(app: App, result: AutoPlanResult): App {
  const { saved, student, byId } = app;
  const swap = new Map(result.reassigned.map((r) => [r.takenId, r.altId]));
  const planned = new Map(result.semesters.map((s) => [s.semester, s]));
  const first = result.semesters[0]?.semester ?? saved.current;
  const last = result.semesters[result.semesters.length - 1]?.semester ?? REGULAR - 1;
  const plans: SemesterPlan[] = Array.from({ length: Math.max(REGULAR, last + 1) }, (_, i) => {
    const s = planned.get(i);
    if (s) return { courseIds: [...s.courseIds], free: s.free };
    const old = saved.plans[i] ?? { courseIds: [], free: 0 };
    return i < first ? { courseIds: old.courseIds.map((id) => swap.get(id) ?? id), free: old.free } : { courseIds: [], free: 0 };
  });
  const coursesOf = (i: number) => (plans[i]?.courseIds ?? []).flatMap((id) => byId.get(id) ?? []);
  const creditsOf = (i: number) => sum(coursesOf(i)) + (plans[i]?.free ?? 0);
  const upTo = (end: number) => {
    const list = plans.slice(0, end).flatMap((_, i) => coursesOf(i));
    const free = plans.slice(0, end).reduce((acc, p) => acc + p.free, 0);
    return free > 0 ? [...list, freeCourse(free)] : list;
  };
  const status = (end: number) => evaluate(upTo(end), 0, !!student.track2);
  return {
    ...app,
    saved: { ...saved, plans },
    coursesOf,
    creditsOf,
    takenBefore: upTo,
    statusDone: status(saved.current),
    statusNow: status(saved.current + 1),
    statusPlan: status(plans.length),
    lastPlanned: plans.reduce((acc, p, i) => (p.courseIds.length || p.free ? i : acc), -1),
  };
}

/** 요건 한 줄의 지금(저장된 계획)과 설계 뒤 */
export interface ReqPair {
  now: RequirementItem;
  after: RequirementItem;
}

export interface DesignView {
  /** 화면에 그리는 계획. 초과학기를 넣어 채웠으면 그 계획이다 */
  final: AutoPlanResult;
  /** 설계를 담았을 때의 앱 값 */
  after: App;
  /** 설계 뒤의 학기 (초과학기만큼 길어진다) */
  terms: TermDatum[];
  years: YearDatum[];
  /** 요건 줄. 순서는 학업 현황의 요건 표와 같다 */
  pairs: ReqPair[];
  /** 설계 뒤에도 모자라는 요건 */
  lacks: RequirementItem[];
  /** 설계한 첫 학기와 마지막 학기 */
  first: number;
  last: number;
  /** 설계한 학기 번호 */
  designed: Set<number>;
  /** 더 다녀야 하는 초과학기 수. 정규 학기 안에 끝나면 0 */
  extra: number;
  /** 설계한 학기의 과목 수와 그 학점, 자유 선택 학점, 예시 과목 수 */
  placed: number;
  placedCredits: number;
  freeCredits: number;
  sampleCount: number;
  /** 저장된 계획의 그 학기에 없던 과목 수 (「신규」로 적는 과목) */
  fresh: number;
  /** 누적 학점이 졸업 기준에 닿는 학기. 닿지 않으면 null */
  reach: TermDatum | null;
  /** 정규 학기 안에서 풀이가 못 채운 요건. 초과학기로 채운 계획이면 그 전 계획의 부족분이다 */
  shorts: Shortfall[];
  /** 인정 트랙을 바꿔 센 이수 과목의 이름 */
  moved: string[];
}

/**
 * 저장된 계획의 그 학기에 없던 과목인지.
 * 두 트랙에 걸친 과목은 트랙마다 id가 다르다. 풀이가 인정 트랙만 바꿔 놓은 과목을 새 과목으로 세지 않게 이름으로도 견준다.
 */
export const isFresh = (app: App, semester: number, courseId: string) => {
  const ids = app.saved.plans[semester]?.courseIds ?? [];
  if (ids.includes(courseId)) return false;
  const course = app.byId.get(courseId);
  if (!course) return true;
  const name = normName(course.name);
  return !ids.some((id) => {
    const old = app.byId.get(id);
    return !!old && normName(old.name) === name;
  });
};

/** 풀이 결과를 화면이 그릴 값으로 바꾼다. 숫자는 풀이가 준 학기별 과목과 lib의 요건 계산에서만 나온다 */
export function designView(app: App, plan: GraduationPlan): DesignView {
  const final = plan.extended ?? plan.result;
  const after = previewApp(app, final);
  const terms = termData(after);
  const nowItems = requirementItems(app);
  const afterItems = requirementItems(after);
  const pairs = afterItems.map((it) => ({ now: nowItems.find((n) => n.key === it.key) ?? it, after: it }));
  const first = final.semesters[0]?.semester ?? app.saved.current;
  const last = final.semesters[final.semesters.length - 1]?.semester ?? REGULAR - 1;
  const need = after.statusPlan.totalCredits.need;
  return {
    final,
    after,
    terms,
    years: yearData(terms),
    pairs,
    lacks: afterItems.filter((it) => it.verdict === "lack"),
    first,
    last,
    designed: new Set(final.semesters.map((s) => s.semester)),
    extra: plan.extended ? (plan.extraSemesters ?? 0) : 0,
    placed: final.semesters.reduce((acc, s) => acc + s.courseIds.length, 0),
    placedCredits: final.semesters.reduce((acc, s) => acc + s.credits, 0),
    freeCredits: final.freeCredits,
    sampleCount: final.sampleCount,
    fresh: final.semesters.reduce((acc, s) => acc + s.courseIds.filter((id) => isFresh(app, s.semester, id)).length, 0),
    reach: terms.find((t) => t.cumulative >= need) ?? null,
    shorts: plan.extended ? plan.result.shortfalls : final.shortfalls,
    moved: final.reassigned.map((r) => app.byId.get(r.altId)?.name ?? "과목"),
  };
}

/** 부족한 까닭 (명사형) */
export const CAUSE: Record<Shortfall["cause"], string> = {
  data: "개설 과목 자료 부족",
  shared: "두 트랙 공통 과목 (한 트랙에만 인정)",
  capacity: "남은 학기와 학점 한도 부족",
};

/** 풀이가 적어 준 배정 사유를 화면에 보일 글로 바꾼다. 해시 표시(#)만 뗀다. 모르는 글은 그대로 둔다 */
export function reasonText(raw: string): string {
  const tags = /^관심사 (.+)$/.exec(raw);
  if (tags) return `관심 분야 ${tags[1]!.split(/\s+/).map((t) => t.replace(/^#/, "")).join(", ")}`;
  return raw;
}
