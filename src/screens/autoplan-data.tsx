// 자동 설계 화면의 그림과 표가 쓰는 값.
// 풀이 결과(AutoPlanResult)를 학업계획에 담았을 때의 학기 계획을 만들고, 요건과 학기 값은 lib의 같은 함수(planView, requirementItems, termData)로 다시 센다.
// 여기서 새로 정하는 규칙은 없다. 학업 현황과 학업계획이 담은 뒤에 보일 숫자와 같은 숫자가 나온다.
import { normName } from "../data/hansung";
import { planToGraduate, type AutoPlanResult, type GraduationPlan, type LpSolver, type Shortfall } from "../lib/autoPlan";
import { requirementItems, termData, yearData, type RequirementItem, type TermDatum, type YearDatum } from "../lib/chartData";
import { planView, REGULAR } from "../lib/planView";
import { idsOf, isAbroad } from "../lib/termPlan";
import { boostCap, designedPlans, LIGHT_CAP, type App, type DesignOpts } from "../state/store";

/**
 * 설계 결과를 학업계획에 담았을 때의 앱 값.
 * 학기 계획은 스토어의 applyPlan과 같은 함수(designedPlans)로 만든다.
 * 학점과 요건은 스토어와 같은 lib/planView로 다시 센다. 화면은 이 값을 lib/chartData의 함수에 그대로 넘긴다.
 */
export function previewApp(app: App, result: AutoPlanResult, opts: DesignOpts): App {
  const { saved, student, byId } = app;
  const plans = designedPlans(saved.plans, result, saved.current, opts, app.early, app.ownOf);
  return { ...app, saved: { ...saved, plans }, ...planView({ student, byId, plans, current: saved.current, anchor: saved.anchor }) };
}

/**
 * 설계를 푼다. 조기졸업은 7학기로만 풀어 보고, 학기가 모자라면 조기졸업이 아닌 설계로 다시 푼다.
 * 그래야 4-2에 넣어 둔 휴학과 교환학생, 계절학기를 세고 담을 때도 남긴다.
 */
export function solveDesign(app: App, cond: DesignOpts & { start: number; light: boolean; keepStart: boolean }, solver: LpSolver): GraduationPlan {
  const input = app.planInput(cond.start, cond);
  if (!cond.early) return planToGraduate(input, solver);
  const seven = planToGraduate(input, solver, 0);
  if (!seven.result.solved || seven.result.ok || seven.result.shortfalls.every((s) => s.cause !== "capacity")) return seven;
  const longer = planToGraduate(app.planInput(cond.start, { ...cond, early: false }), solver);
  const extended = longer.result.ok ? longer.result : longer.extended;
  return extended ? { result: seven.result, extended, extraSemesters: (longer.extraSemesters ?? 0) + 1 } : seven;
}
/** 담을 때의 조건. 7학기로 안 되어 늘린 설계는 조기졸업이 아니다 */
export const optsFor = (plan: GraduationPlan, { early, boost }: DesignOpts): DesignOpts => ({ early: !!early && !plan.extended, boost });

/** 설계할 학기의 한도. 학기마다 다르면 가장 작은 것과 큰 것을 적는다 */
export function capText(app: App, start: number, light: boolean, last = app.lastTerm, boost?: boolean): string {
  const open = app.plans.flatMap((p, i) => (i >= start && i <= last && !isAbroad(p) ? [i] : []));
  const caps = (open.length ? open : [start]).map((i) => (light ? Math.min(LIGHT_CAP, app.capOf(i)) : boostCap(app, i, boost)));
  const [low, high] = [Math.min(...caps), Math.max(...caps)];
  return low === high ? `${low}학점` : `${low}~${high}학점`;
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
  /** 졸업하는 학기. 요건을 일찍 채워도 8학기(조기졸업은 7학기)는 등록한다 */
  end: number;
  /** 요건을 다 채우는 학기. 설계한 학기 뒤에 교환학생처럼 정해진 학기가 남아 있으면 그 학기다 */
  until: number;
  /** 설계한 학기 번호 */
  designed: Set<number>;
  /** 정한 학기(8학기, 조기졸업은 7학기)로 모자라 학기를 늘린 설계인지 */
  longer: boolean;
  /** 더 다녀야 하는 초과학기 수. 정규 학기 안에 끝나면 0 */
  extra: number;
  /** 설계한 학기의 과목 수와 그 학점, 자유 선택 학점, 예시 과목 수 */
  placed: number;
  placedCredits: number;
  freeCredits: number;
  sampleCount: number;
  /** 저장된 계획에 없던 과목 수 (「신규」)와 다른 학기에서 옮겨 온 과목 수 (「이동」) */
  fresh: number;
  shifted: number;
  /** 누적 학점이 졸업 기준에 닿는 학기. 닿지 않으면 null */
  reach: TermDatum | null;
  /** 정규 학기 안에서 풀이가 못 채운 요건. 초과학기로 채운 계획이면 그 전 계획의 부족분이다 */
  shorts: Shortfall[];
  /** 인정 트랙을 바꿔 센 이수 과목의 이름 */
  moved: string[];
}

/** 저장된 계획과 견준 과목 하나. 말은 트랙 비교와 같다: 신규는 지금 계획에 없는 과목, 이동은 학기가 바뀐 과목 */
export type Change = { kind: "same" | "new" } | { kind: "moved"; from: number };

/**
 * 설계한 과목이 저장된 계획에 견주어 그대로인지, 다른 학기에서 옮겨 왔는지, 새 과목인지.
 * 두 트랙에 걸친 과목은 트랙마다 id가 다르다. 풀이가 인정 트랙만 바꿔 놓은 과목을 새 과목으로 세지 않게 이름으로도 견준다.
 */
export function changeOf(app: App, semester: number, courseId: string): Change {
  const course = app.byId.get(courseId);
  const name = course && normName(course.name);
  const same = (id: string) => {
    if (id === courseId) return true;
    const old = app.byId.get(id);
    return !!old && !!name && normName(old.name) === name;
  };
  const has = (i: number) => idsOf(app.saved.plans[i]).some(same);
  if (has(semester)) return { kind: "same" };
  const from = app.saved.plans.findIndex((_, i) => has(i));
  return from < 0 ? { kind: "new" } : { kind: "moved", from };
}

/** 풀이 결과를 화면이 그릴 값으로 바꾼다. 숫자는 풀이가 준 학기별 과목과 lib의 요건 계산에서만 나온다 */
export function designView(app: App, plan: GraduationPlan, opts: DesignOpts): DesignView {
  const final = plan.extended ?? plan.result;
  const after = previewApp(app, final, optsFor(plan, opts));
  const terms = termData(after);
  const nowItems = requirementItems(app);
  const afterItems = requirementItems(after);
  const pairs = afterItems.map((it) => ({ now: nowItems.find((n) => n.key === it.key) ?? it, after: it }));
  const first = final.semesters[0]?.semester ?? app.saved.current;
  const last = final.semesters[final.semesters.length - 1]?.semester ?? REGULAR - 1;
  const need = after.statusPlan.totalCredits.need;
  const kinds = final.semesters.flatMap((s) => s.courseIds.map((id) => changeOf(app, s.semester, id).kind));
  return {
    final,
    after,
    terms,
    years: yearData(terms),
    pairs,
    lacks: afterItems.filter((it) => it.verdict === "lack"),
    first,
    last,
    end: Math.max(last, after.gradAt),
    until: Math.max(last, after.lastPlanned),
    designed: new Set(final.semesters.map((s) => s.semester)),
    longer: !!plan.extended,
    extra: plan.extended ? Math.max(0, last - REGULAR + 1) : 0,
    placed: final.semesters.reduce((acc, s) => acc + s.courseIds.length, 0),
    placedCredits: final.semesters.reduce((acc, s) => acc + s.credits, 0),
    freeCredits: final.freeCredits,
    sampleCount: final.sampleCount,
    fresh: kinds.filter((k) => k === "new").length,
    shifted: kinds.filter((k) => k === "moved").length,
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
