// 학기 한 칸의 모양. 과목과 자유 선택 학점에 신청 한도, 앞에 낀 휴학, 교환학생과 학점교류, 뒤 방학의 계절학기를 더한 것이다.
// 여기에는 모양과 이름, 두 계획을 합치는 함수만 둔다. 학점과 달력은 lib/planView가 센다.
import type { AutoPlanResult } from "./autoPlan";

/** hidden은 공유할 때만 쓴다. 건강과 가족에 관한 휴학은 종류를 가린다 */
export type RestKind = "leave" | "army" | "care" | "startup" | "sick" | "hidden";
export const REST_LABEL: Record<RestKind, string> = { leave: "일반휴학", army: "군휴학", care: "출산·육아휴학", startup: "창업휴학", sick: "질병휴학", hidden: "휴학" };
/** 고를 수 있는 휴학 */
export const REST_KINDS = (Object.keys(REST_LABEL) as RestKind[]).filter((k) => k !== "hidden");
/** 이 학기를 시작하기 바로 전에 쉬는 학기 */
export interface Rest {
  /** 쉬는 학기를 모두 더한 수 */
  n: number;
  kind: RestKind;
  /** 복학하지 않고 이어서 쉬는 다른 휴학 (군휴학 뒤의 일반휴학 등). 그 학기 수도 n에 들어 있다 */
  then?: { n: number; kind: RestKind };
}
/** 휴학을 종류마다 나눈다 */
export const restParts = ({ n, kind, then }: Rest): { n: number; kind: RestKind }[] => (then ? [{ n: n - then.n, kind }, then] : [{ n, kind }]);
export const restText = (rest: Rest) =>
  restParts(rest)
    .map((x) => `${REST_LABEL[x.kind]} ${x.n}개 학기`)
    .join(" + ");
/** 학기 일정 창에서 한 자리에 고를 수 있는 휴학 학기 수 (두 가지를 이으면 더한 수) */
export const REST_PICK = 12;
/** 한 자리에 저장할 수 있는 휴학 학기 수. 성적표에서 읽은 휴학은 창에서 고르는 것보다 길 수 있다 */
export const REST_MAX = 60;

/** exchange: 해외 교환학생. 그 학기에는 본교 과목을 듣지 않는다 · domestic: 국내 대학 학점교류. 본교 과목과 함께 듣는다 */
export type AwayKind = "exchange" | "domestic";
export const AWAY_LABEL: Record<AwayKind, string> = { exchange: "교환학생", domestic: "학점교류" };
export interface Away {
  kind: AwayKind;
  /** 인정받을 것으로 잡아 둔 학점. 과목으로 적은 것은 빼고 센다 */
  credits: number;
  /** 학교나 나라 이름. 이 기기에만 두고 공유하지 않는다 */
  place?: string;
}
export const PLACE_MAX = 20;

/** 이 학기가 끝난 방학의 계절학기. 학기당 신청 한도와 따로 센다 */
export interface Season {
  courseIds: string[];
  free: number;
}
/** 1학기 뒤는 여름, 2학기 뒤는 겨울이다 */
export const seasonName = (term: 1 | 2) => (term === 1 ? "여름학기" : "겨울학기");

export interface SemesterPlan {
  courseIds: string[];
  /** 과목을 정하지 않고 잡아 둔 자유 선택(일반선택) 학점 */
  free: number;
  /** 이 학기만의 신청 한도. 없으면 학번의 기본 한도다 */
  cap?: number;
  rest?: Rest;
  away?: Away;
  season?: Season;
  /** 조기졸업을 신청하고 이 학기를 마지막으로 졸업한다. 7번째 학기에만 붙는다 */
  early?: boolean;
}

/** 지난 학기는 실제로 들은 기록이라 한도 대신 이만큼까지 적을 수 있다 */
export const RECORD_MAX = 24;
/** 계절학기 한 번에 신청할 수 있는 학점 */
export const SEASON_MAX = 6;

/** 학생이 직접 적어 넣은 과목. 2026학년도 목록에 없는 옛 과목이나 다른 학교에서 인정받은 과목이다 */
export const OWN = "my-";
/** 트랙을 바꾸면서 일반선택이 된 이전 트랙 과목의 id 앞에 붙인다 */
export const GENERAL_PREFIX = "gen:";
export const isOwn = (id: string) => id.startsWith(OWN) || id.startsWith(GENERAL_PREFIX + OWN);

export const emptyTerm = (): SemesterPlan => ({ courseIds: [], free: 0 });
/** 그 학기와 뒤 계절학기에 놓인 과목의 id */
export const idsOf = (p: SemesterPlan | undefined): string[] => (p ? (p.season ? [...p.courseIds, ...p.season.courseIds] : p.courseIds) : []);
/** 과목으로 정하지 않은 학점의 합 (자유 선택, 인정 예정, 계절학기 자유 선택) */
export const looseOf = (p: SemesterPlan | undefined): number => (p ? p.free + (p.away?.credits ?? 0) + (p.season?.free ?? 0) : 0);
/** 담은 것이 하나라도 있는지. 계절학기 칸만 열어 둔 것은 빈 것으로 본다 */
export const isFilled = (p: SemesterPlan | undefined) => !!p && (idsOf(p).length > 0 || looseOf(p) > 0 || !!p.away);
/** 늘린 한도(max)로 설계한 결과를 담을 때, 전 한도를 넘게 넣은 학기만 한도를 늘려 적는다. 설계의 cap은 max에서 정해진 학점을 뺀 값이다. 첫 학기는 한도를 늘릴 수 없다 */
export const raiseCaps = (plans: SemesterPlan[], result: AutoPlanResult, base: number, max: number): SemesterPlan[] =>
  plans.map((p, i) => {
    const s = result.semesters.find((x) => x.semester === i);
    return s && i > 0 && s.credits + s.free + (max - s.cap) > (p.cap ?? base) ? { ...p, cap: max } : p;
  });
/** 조기졸업하는 학기 (0 = 1-1). 7학기를 마치고 졸업한다 */
export const EARLY_AT = 6;
/** 조기졸업 계획을 넣거나 뺀다. 넣으면 4-2부터는 다니지 않으므로 비운다 */
export const withEarly = (plans: SemesterPlan[], on: boolean): SemesterPlan[] =>
  on
    ? plans.slice(0, EARLY_AT + 2).map((p, i) => (i === EARLY_AT ? { ...p, early: true } : i > EARLY_AT ? emptyTerm() : p))
    : plans.map((p, i) => (i === EARLY_AT ? { ...p, early: undefined } : p));
/** 조기졸업을 넣으면 빠지는 4-2부터의 일정 */
export const cutByEarly = (plans: SemesterPlan[]): string[] =>
  plans.slice(EARLY_AT + 1).flatMap((p) => [
    ...(p.rest ? [`휴학 ${p.rest.n}개 학기`] : []),
    ...(p.away ? [`${AWAY_LABEL[p.away.kind]} ${p.away.credits}학점`] : []),
    ...(p.season ? [p.season.free ? `계절학기 ${p.season.free}학점` : "계절학기"] : []),
  ]);
/** 기본 한도로 설계한 결과를 담을 때, 늘려 두었던 한도를 되돌린다. 직접 적은 과목(own은 그 학점)만으로 기본 한도를 넘는 학기는 그대로 둔다 */
export const lowerCaps = (plans: SemesterPlan[], result: AutoPlanResult, base: number, own: (semester: number) => number): SemesterPlan[] =>
  plans.map((p, i) => {
    const s = result.semesters.find((x) => x.semester === i);
    return s && (p.cap ?? 0) > base && s.credits + s.free + own(i) + (p.away?.credits ?? 0) <= base ? { ...p, cap: undefined } : p;
  });
/** 자동 설계가 과목을 넣지 않는 학기 */
export const isAbroad = (p: SemesterPlan | undefined) => p?.away?.kind === "exchange";

/**
 * 자동 설계 결과를 지금 계획에 합친다. 설계한 학기의 과목만 바꾸고 휴학, 교환학생, 계절학기, 한도는 그대로 둔다.
 * 설계 범위 앞의 학기와 교환학생 학기는 과목도 그대로다. 직접 적은 과목은 설계가 다시 고를 수 없어서 적어 둔 학기에 남긴다. map은 인정 트랙이나 제2트랙이 바뀐 과목의 id를 바꾼다.
 */
export function mergePlan(old: SemesterPlan[], result: AutoPlanResult, current: number, regular: number, map: (id: string) => string): SemesterPlan[] {
  const planned = new Map(result.semesters.map((s) => [s.semester, s]));
  const first = result.semesters[0]?.semester ?? current;
  const last = result.semesters[result.semesters.length - 1]?.semester ?? regular - 1;
  // 7학기 안에 요건을 못 채워 4-2까지 늘린 설계를 담으면 조기졸업 계획은 없어진다
  if (last > EARLY_AT) old = withEarly(old, false);
  const kept = old.reduce((acc, p, i) => (p.away || p.rest || p.season?.courseIds.length || p.season?.free || p.courseIds.some(isOwn) ? i : acc), -1);
  return Array.from({ length: Math.max(regular, last + 1, kept + 1) }, (_, i) => {
    const p = old[i] ?? emptyTerm();
    const base: SemesterPlan = p.season ? { ...p, season: { ...p.season, courseIds: p.season.courseIds.map(map) } } : p;
    const s = planned.get(i);
    const own = p.courseIds.filter(isOwn).map(map);
    if (s) return { ...base, courseIds: [...own, ...s.courseIds], free: s.free };
    if (i < first || isAbroad(p)) return { ...base, courseIds: p.courseIds.map(map) };
    return { ...base, courseIds: own, free: 0 };
  });
}
