// 학기마다 놓인 과목에서 학점과 졸업요건을 세는 곳. 내 계획(store)과 공유받은 로드맵(share)이 같은 계산을 쓴다.
import type { Calendar, SemesterPlan } from "../state/store";
import type { Course, Student } from "../types";
import { STUDY_LABELS } from "./leave";
import { evaluate, REQ, type RequirementStatus } from "./requirements";

/** 정규 학기 수 (1-1 ~ 4-2) */
export const REGULAR = STUDY_LABELS.length;

/** 과목을 정하지 않은 자유 선택 학점을 요건 계산에 넣기 위한 가상 과목 */
export const FREE_ID = "free:credits";
const freeCourse = (credits: number): Course => ({ id: FREE_ID, name: "자유 선택", category: "일반선택", credits, grade: 0, tags: [], professorId: "" });
const sum = (list: Course[]) => list.reduce((acc, c) => acc + c.credits, 0);

export interface PlanView {
  student: Student;
  /** 지금 학기 (0 = 1-1). 이보다 앞 학기는 이미 들은 학기다. 졸업했으면 학기 수와 같다 */
  current: number;
  plans: SemesterPlan[];
  /** 학기 이름. 1-1 ~ 4-2, 그 뒤는 "초과 1학기" */
  labelOf: (semester: number) => string;
  /** 그 학기의 실제 연도와 학기. 지금 학기의 달력(anchor)에서 앞뒤로 센다 */
  calOf: (semester: number) => Calendar;
  /** 그 학기를 마치면 졸업하는 달. "2027년 2월" */
  gradOf: (semester: number) => string;
  /** 학기당 신청할 수 있는 학점 */
  capOf: (semester: number) => number;
  /** 그 학기에 놓인 과목 */
  coursesOf: (semester: number) => Course[];
  /** 그 학기의 학점 합 (과목 + 자유 선택) */
  creditsOf: (semester: number) => number;
  /** start 학기 전에 들은 과목. 자유 선택 학점은 가상 과목 하나로 합친다 */
  takenBefore: (start: number) => Course[];
  /** 들은 학기(지금 학기 전)까지의 졸업요건 */
  statusDone: RequirementStatus;
  /** 지금 학기까지 포함한 졸업요건 */
  statusNow: RequirementStatus;
  /** 계획까지 모두 들었을 때의 졸업요건 */
  statusPlan: RequirementStatus;
  /** 과목이 하나라도 놓인 마지막 학기. 없으면 -1 */
  lastPlanned: number;
}

export function planView(input: { student: Student; byId: Map<string, Course>; plans: SemesterPlan[]; current: number; anchor?: Calendar }): PlanView {
  const { student, byId, plans, current, anchor } = input;
  // 지금 학기의 달력이 있으면 거기서 앞뒤로 세고 없으면 입학년도에서 휴학 없이 센다.
  const firstCal = anchor ? anchor.year * 2 + (anchor.term - 1) - current : student.entryYear * 2;
  const calOf = (i: number): Calendar => ({ year: Math.floor((firstCal + i) / 2), term: (((firstCal + i) % 2) + 1) as 1 | 2 });
  const coursesOf = (i: number) => (plans[i]?.courseIds ?? []).flatMap((id) => byId.get(id) ?? []);
  const takenBefore = (end: number) => {
    const list = plans.slice(0, end).flatMap((_, i) => coursesOf(i));
    const free = plans.slice(0, end).reduce((acc, p) => acc + p.free, 0);
    return free > 0 ? [...list, freeCourse(free)] : list;
  };
  const status = (end: number) => evaluate(takenBefore(end), 0, !!student.track2);
  return {
    student,
    current,
    plans,
    labelOf: (i) => STUDY_LABELS[i] ?? `초과 ${i - REGULAR + 1}학기`,
    calOf,
    gradOf: (i) => {
      const c = calOf(i);
      return c.term === 1 ? `${c.year}년 8월` : `${c.year + 1}년 2월`;
    },
    capOf: () => REQ.baseCreditsPerSemester,
    coursesOf,
    creditsOf: (i) => sum(coursesOf(i)) + (plans[i]?.free ?? 0),
    takenBefore,
    statusDone: status(current),
    statusNow: status(current + 1),
    statusPlan: status(plans.length),
    lastPlanned: plans.reduce((acc, p, i) => (p.courseIds.length || p.free ? i : acc), -1),
  };
}
