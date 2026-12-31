// 학기마다 놓인 과목에서 학점과 졸업요건을 세는 곳. 내 계획(store)과 공유받은 로드맵(share)이 같은 계산을 쓴다.
import type { Calendar } from "../state/store";
import { soloOf } from "../data/entries";
import type { Course, Student } from "../types";
import { STUDY_LABELS } from "./terms";
import { baseOf, evaluate, REQ, transferCredits, type RequirementStatus } from "./requirements";
import { EARLY_AT, idsOf, isAbroad, isFilled, isOwn, looseOf, RECORD_MAX, type SemesterPlan } from "./termPlan";

/** 정규 학기 수 (1-1 ~ 4-2) */
export const REGULAR = STUDY_LABELS.length;

/** 과목을 정하지 않은 자유 선택 학점을 요건 계산에 넣기 위한 가상 과목 */
export const FREE_ID = "free:credits";
const freeCourse = (credits: number): Course => ({ id: FREE_ID, name: "자유 선택", category: "일반선택", credits, grade: 0, tags: [] });
const sum = (list: Course[]) => list.reduce((acc, c) => acc + c.credits, 0);

export interface PlanView {
  student: Student;
  /** 지금 학기 (0 = 1-1). 이보다 앞 학기는 이미 들은 학기다. 졸업했으면 학기 수와 같다 */
  current: number;
  plans: SemesterPlan[];
  /** 학기 이름. 1-1 ~ 4-2, 그 뒤는 "초과 1학기" */
  labelOf: (semester: number) => string;
  /** 그 학기의 실제 연도와 학기. 지금 학기의 달력(anchor)에서 앞뒤로 세고 사이에 낀 휴학을 건너뛴다 */
  calOf: (semester: number) => Calendar;
  /** 엇학기인지. 1학기 순서의 재학 학기가 달력으로는 2학기이거나 그 반대다 */
  offbeat: (semester: number) => boolean;
  /** 그 학기를 마치면 졸업하는 달. "2027년 2월" */
  gradOf: (semester: number) => string;
  /** 그 학기의 신청 한도. 지난 학기는 실제로 들은 학점이 더 많으면 그 학점이다 */
  capOf: (semester: number) => number;
  /** 그 학기에 더 담을 수 있는 학점까지의 위 끝. 지난 학기는 기록이라 한도보다 넉넉하다 */
  limitOf: (semester: number) => number;
  /** 그 학기에 놓인 과목. 뒤 방학의 계절학기 과목까지 넣는다 */
  coursesOf: (semester: number) => Course[];
  /** 계절학기를 뺀 그 학기의 과목 */
  mainOf: (semester: number) => Course[];
  /** 뒤 방학의 계절학기 과목 */
  seasonOf: (semester: number) => Course[];
  /** 그 학기의 학점 합 (과목 + 자유 선택 + 인정 예정 + 계절학기) */
  creditsOf: (semester: number) => number;
  /** 신청 한도에 드는 학점. 계절학기는 뺀다 */
  loadOf: (semester: number) => number;
  /** start 학기 전에 들은 과목. 자유 선택 학점은 가상 과목 하나로 합친다 */
  takenBefore: (start: number) => Course[];
  /** 그 학기에 직접 적어 넣은 과목. 자동 설계가 다시 고를 수 없어서 정해진 것으로 둔다 */
  ownOf: (semester: number) => Course[];
  /** 자동 설계에 넘길 정해진 과목. takenBefore에 start 뒤의 교환학생, 학점교류, 계절학기에서 받을 것과 직접 적은 과목을 더한다 */
  settled: (start: number) => Course[];
  /** 자동 설계가 건드리지 않는 그 학기의 학점 (인정 예정, 계절학기, 직접 적은 과목, 교환학생 학기의 과목) */
  fixedOf: (semester: number) => number;
  /** 들은 학기(지금 학기 전)까지의 졸업요건 */
  statusDone: RequirementStatus;
  /** 지금 학기까지 포함한 졸업요건 */
  statusNow: RequirementStatus;
  /** 계획까지 모두 들었을 때의 졸업요건 */
  statusPlan: RequirementStatus;
  /** 과목이 하나라도 놓인 마지막 학기. 없으면 -1 */
  lastPlanned: number;
  /** 조기졸업 계획이 있는지. 이미 4-2에 다니고 있으면 아니다 */
  early: boolean;
  /** 졸업에 필요한 만큼 등록하는 마지막 학기. 8학기라서 4-2, 조기졸업이면 4-1이다 */
  lastTerm: number;
  /** 계획에 있는 학기 수. 조기졸업이면 4-2에 다니지 않아서 하나 적다 */
  termCount: number;
  /** 졸업하는 학기. 과목을 일찍 다 들어도 8학기(조기졸업은 7학기)를 등록해야 졸업한다 */
  gradAt: number;
  /** 편입한 첫 학기. 신입학이면 0이다. 일반편입생은 이보다 앞 학기의 자유 선택이 전적 대학에서 인정받은 학점이다 */
  entryAt: number;
}

/** 더 고를 트랙이 남지 않은 것까지 센 수. 학과나 전공 하나로 졸업하는 학생은 제2트랙이 없어도 2다 */
export const tracksSettled = (s: Pick<Student, "track1" | "track2">) => (soloOf(s) ? 2 : trackCount(s));
/** 정한 트랙의 수 (0~2). 1학년은 트랙이 없을 수 있다 */
export const trackCount = (s: Pick<Student, "track1" | "track2">) => (s.track2 ? 2 : s.track1 ? 1 : 0);

/**
 * 일반편입생이 편입하기 전 학기에 전적 대학 인정 학점을 고르게 놓는다. 인정받은 과목을 그 학기에 적었으면 그만큼 빼서 합이 늘지 않게 한다.
 * 저장하지 않고 볼 때마다 센다. 과목을 적거나 빼도, 편입 구분을 고쳐도 늘 맞는다
 */
export function withTransfer(plans: SemesterPlan[], student: Student, load: (p: SemesterPlan) => number): SemesterPlan[] {
  const all = transferCredits(student);
  const at = baseOf(student.admission);
  if (!all) return plans;
  const has = plans.slice(0, at).map(load);
  const free = has.map(() => 0);
  for (let left = all - has.reduce((acc, n) => acc + n, 0); left > 0; left--) {
    const sums = has.map((n, i) => n + free[i]!);
    free[sums.indexOf(Math.min(...sums))]! += 1;
  }
  return plans.map((p, i) => (i < at ? { ...p, free: free[i]! } : p));
}

/** firstCal은 1-1이 열린 달력 학기다. 공유받은 로드맵은 이것을 알고, 내 계획은 지금 학기의 달력(anchor)에서 거꾸로 센다 */
export function planView(input: { student: Student; byId: Map<string, Course>; plans: SemesterPlan[]; current: number; anchor?: Calendar; firstCal?: number }): PlanView {
  const { student, byId, current, anchor } = input;
  const find = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? []);
  const plans = withTransfer(input.plans, student, (p) => sum(find(idsOf(p))) + looseOf({ ...p, free: 0 }));
  // 1-1에서 그 학기까지 달력으로 몇 학기가 지나는지. 사이에 낀 휴학만큼 밀린다.
  let rests = 0;
  const steps = plans.map((p, i) => i + (rests += i > 0 ? (p.rest?.n ?? 0) : 0));
  const stepOf = (i: number) => steps[i] ?? i + rests;
  // 지금 학기의 달력이 있으면 거기서 앞뒤로 세고 없으면 입학년도에서 센다.
  const firstCal = input.firstCal ?? (anchor ? anchor.year * 2 + (anchor.term - 1) - stepOf(current) : student.entryYear * 2);
  const calOf = (i: number): Calendar => {
    const n = firstCal + stepOf(i);
    return { year: Math.floor(n / 2), term: ((n % 2) + 1) as 1 | 2 };
  };
  const mainOf = (i: number) => find(plans[i]?.courseIds ?? []);
  const seasonOf = (i: number) => find(plans[i]?.season?.courseIds ?? []);
  const coursesOf = (i: number) => find(idsOf(plans[i]));
  const ownOf = (i: number) => mainOf(i).filter((c) => isOwn(c.id));
  const loadOf = (i: number) => sum(mainOf(i)) + (plans[i]?.free ?? 0) + (plans[i]?.away?.credits ?? 0);
  const capOf = (i: number) => {
    const cap = plans[i]?.cap ?? REQ.baseCreditsPerSemester;
    return i < current ? Math.max(cap, loadOf(i)) : cap;
  };
  const withFree = (list: Course[], free: number) => (free > 0 ? [...list, freeCourse(free)] : list);
  const takenBefore = (end: number) =>
    withFree(
      plans.slice(0, end).flatMap((_, i) => coursesOf(i)),
      plans.slice(0, end).reduce((acc, p) => acc + looseOf(p), 0),
    );
  const settled = (start: number) => {
    const list = plans.slice(0, start).flatMap((_, i) => coursesOf(i));
    let free = plans.slice(0, start).reduce((acc, p) => acc + looseOf(p), 0);
    plans.forEach((p, i) => {
      if (i < start) return;
      list.push(...(isAbroad(p) ? coursesOf(i) : [...ownOf(i), ...seasonOf(i)]));
      free += looseOf(p) - (isAbroad(p) ? 0 : p.free);
    });
    return withFree(list, free);
  };
  const early = !!plans[EARLY_AT]?.early && current !== EARLY_AT + 1;
  const lastTerm = early ? EARLY_AT : REGULAR - 1;
  const lastPlanned = plans.reduce((acc, p, i) => (isFilled(p) ? i : acc), -1);
  const status = (end: number) => evaluate(takenBefore(end), 0, !!student.track2, !!student.track1);
  return {
    student,
    current,
    plans,
    labelOf: (i) => STUDY_LABELS[i] ?? `초과 ${i - REGULAR + 1}학기`,
    calOf,
    offbeat: (i) => calOf(i).term !== (i % 2) + 1,
    gradOf: (i) => {
      const c = calOf(i);
      return c.term === 1 ? `${c.year}년 8월` : `${c.year + 1}년 2월`;
    },
    capOf,
    limitOf: (i) => (i < current ? RECORD_MAX : capOf(i)),
    coursesOf,
    mainOf,
    seasonOf,
    ownOf,
    creditsOf: (i) => sum(coursesOf(i)) + looseOf(plans[i]),
    loadOf,
    takenBefore,
    settled,
    fixedOf: (i) => looseOf(plans[i]) + (isAbroad(plans[i]) ? sum(coursesOf(i)) : sum(ownOf(i)) + sum(seasonOf(i)) - (plans[i]?.free ?? 0)),
    statusDone: status(current),
    statusNow: status(current + 1),
    statusPlan: status(plans.length),
    lastPlanned,
    early,
    lastTerm,
    termCount: early ? lastTerm + 1 : plans.length,
    gradAt: Math.max(lastPlanned, lastTerm),
    entryAt: baseOf(student.admission),
  };
}
