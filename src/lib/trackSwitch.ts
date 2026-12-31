// 제2트랙을 바꾸면 어떻게 되는지 계산한다.
// 근거: 학사운영팀 공지 「트랙제 소속 학생의 트랙변경에 따른 학점인정 전공과목 전공 인정 신청 안내」(2026-09-10)
// - 트랙 간 전공과목 상호인정 과목은 자동으로 인정된다 (유의사항 6).
// - 인정되지 않은 이전 트랙 전공과목은 일반선택으로 이수구분이 바뀐다 (유의사항 4).
// - 같은 과목을 제1트랙과 제2트랙에서 중복 인정받을 수 없다 (유의사항 5).
// 「선택 트랙 간 상호(제1트랙⇄제2트랙) 전공과목 변경신청 시행 안내」(2026-10-13)
// - 두 트랙이 서로 인정하는 과목은 성적이 나온 뒤에도 신청 기간에 인정 트랙을 바꿀 수 있다.
// 상호인정 과목 목록 자료가 없어서 "새 트랙 교육과정에 같은 이름으로 있는 과목"을 상호인정 과목으로 본다.
// 이 가정은 화면에도 적는다.
import { buildCatalog, commonCourses, majorCourses, preferTerm, sharedTrack2Courses, takesFreeEntry } from "../data/curriculum";
import { normName } from "../data/hansung";
import { applyReassigned, autoPlan, planToGraduate, type AutoPlanInput, type AutoPlanResult, type GraduationPlan, type LpSolver } from "./autoPlan";
import { majorOf, REQ, withRequirement } from "./requirements";
import { GENERAL_PREFIX, isOwn } from "./termPlan";
import type { Course, Student, TrackRef } from "../types";

export interface TakenMove {
  /** 지금 기준 과목 */
  from: Course;
  /** 바꾼 뒤 기준 과목 */
  to: Course;
  /** recognized: 새 제2트랙 전공으로 인정 · toTrack1: 제1트랙 과목으로 셈 · general: 일반선택으로 바뀜 */
  fate: "recognized" | "toTrack1" | "general";
}

export interface SwitchContext {
  student: Student;
  /** 시작 학기 전에 들은 과목 (지금 트랙 기준). 앞으로의 교환학생과 계절학기에서 받을 과목, 직접 적은 과목은 맨 뒤에 붙는다 */
  taken: Course[];
  /** taken 앞쪽에서 이미 이수한 과목의 수. 그 뒤는 앞으로 받을 과목이다. 없으면 모두 이수한 것으로 본다 */
  done?: number;
  /** 시작 학기에 담아 둔 과목 (지금 트랙 기준) */
  startCourses: Course[];
  /** 교육과정에 없는 과목 (성적표에서 읽은 과목, 편입 인정학점 등). 담아 둔 것을 그대로 두는 데 쓴다 */
  extraCourses: Course[];
  /** 계획을 시작할 학기 (0 = 1-1) */
  start: number;
  /** 자동 설계로 채울 학기 (교환학생 학기는 빠져 있다) */
  semesters: number[];
  /** 그 학기에 자동 설계가 넣을 수 있는 학점 */
  capOf: (semester: number) => number;
  /** 정규 학기 수 */
  regular: number;
  termOf: (semester: number) => 1 | 2;
}

export interface Progress2 {
  key: "basic" | "required" | "total";
  label: string;
  /** 지금까지 */
  now: number;
  /** 계획을 다 들었을 때 */
  end: number;
  need: number;
}

export type Verdict = "ok" | "extra" | "blocked" | "short" | "error";

export interface TrackCase {
  ref: TrackRef;
  /** 지금 제2트랙인지 */
  current: boolean;
  /** 이 트랙을 부전공으로 듣는 계획인지 (융합전공Ⅱ) */
  minor: boolean;
  /** 이 조합의 과목 목록 */
  courses: Course[];
  /** 바꾼 뒤 기준으로 다시 센 이수 과목 (인정 트랙을 바꿔 센 것까지 반영) */
  taken: Course[];
  /** 이전 제2트랙 과목이 어떻게 되는지 */
  moves: TakenMove[];
  /** 인정 트랙을 바꿔 센 과목. 실제로는 신청이 필요하다 */
  reassigned: { from: Course; to: Course }[];
  /** 지금 기준 이수 과목 id → 바꾼 뒤 과목 id */
  idMap: Map<string, string>;
  /** 일반선택으로 남는 과목 (교육과정 밖 과목으로 따로 보관해야 한다) */
  generals: Course[];
  plan: GraduationPlan;
  /** 화면에 보일 계획 (초과학기로 채웠으면 그 계획) */
  final: AutoPlanResult;
  /** ok: 남은 학기 안에 충족 · extra: 초과학기 필요 · blocked: 자료 부족이나 과목 겹침 · short: 학기를 늘려도 부족 · error: 계산 실패 */
  verdict: Verdict;
  /** 이미 들은 과목 가운데 제2트랙 전공으로 세는 학점 */
  recognized: number;
  /** 그 과목 수 */
  count: number;
  /** 일반선택으로 바뀌는 학점 */
  general: number;
  /** 앞으로 들을 제2트랙 전공 학점 */
  toTake: number;
  /** 계획의 마지막 학기 번호 */
  lastSemester: number;
  progress: Progress2[];
  /** 실제 개설 자료가 없어 예시 과목으로 채운 수 */
  sampleCount: number;
}

const sum = (list: Course[]) => list.reduce((acc, c) => acc + c.credits, 0);

/** 전공으로 인정되지 않아 일반선택으로 남는 과목 */
const asGeneral = (c: Course): Course => ({
  ...c,
  id: `${GENERAL_PREFIX}${c.id}`,
  category: "일반선택",
  grade: 0,
  term: undefined,
  trackSlot: undefined,
  group: undefined,
  open: undefined,
  code: undefined,
  forTracks: undefined,
});

/** 과목을 세는 기준이 되는 두 트랙 */
type Tracks = Pick<Student, "track1" | "track2">;

/**
 * 학생 정보(학번, 입학 학부, 두 트랙)를 바꾼 뒤, 담아 둔 과목을 새 과목 목록(catalog)으로 다시 센다. 과목은 빠지지 않는다.
 * - 그대로인 트랙의 전공은 그대로다. 직접 적은 전공도 적은 이수구분을 지킨다.
 * - 바뀐 트랙의 전공(트랙을 정하기 전의 전공기초 포함)은 같은 이름을 새 트랙에서 찾는다. 어디에도 없으면 일반선택이다.
 * - 교양은 학번마다 과목 목록이 달라서 같은 과목이 없으면 이름으로 찾는다. 이름도 없으면 일반선택이다.
 */
export function relabelAll(taken: Course[], from: Tracks, to: Tracks, catalog: Course[]): Course[] {
  const ids = new Map(catalog.map((c) => [c.id, c]));
  const by = (pick: (c: Course) => boolean) => new Map(catalog.filter(pick).map((c) => [normName(c.name), c]));
  const majors = { 1: by((c) => c.trackSlot === 1), 2: by((c) => c.trackSlot === 2) };
  const basics = by((c) => !c.trackSlot && c.category === "필수교양");
  const trackIn = (t: Tracks, slot: 1 | 2) => (slot === 1 ? t.track1 : t.track2)?.track.id;
  return taken.map((c) => {
    const wasGeneral = c.id.startsWith(GENERAL_PREFIX);
    const key = normName(c.name);
    // 학교 공통 과목은 어느 트랙이든 같은 자리에 센다
    if (c.apply && !wasGeneral) return ids.get(c.id) ?? asGeneral(c);
    if (c.trackSlot) {
      const slot = c.trackSlot;
      const track = trackIn(from, slot);
      // 그 트랙이 지금은 제1트랙인지 제2트랙인지. 두 트랙을 맞바꾸면 자리도 바뀐다
      const now = track ? ([slot, slot === 1 ? 2 : 1] as const).find((s) => trackIn(to, s) === track) : undefined;
      if (now && isOwn(c.id)) return now === slot ? c : { ...c, trackSlot: now };
      const first = now ?? slot;
      return (now === slot ? ids.get(c.id) : undefined) ?? majors[first].get(key) ?? majors[first === 1 ? 2 : 1].get(key) ?? asGeneral(c);
    }
    // 앞서 일반선택이 된 과목은 새 트랙에 있으면 전공이고, 학번이나 학부가 돌아오면 다시 교양이다
    if (wasGeneral) return majors[1].get(key) ?? majors[2].get(key) ?? ids.get(c.id.slice(GENERAL_PREFIX.length)) ?? basics.get(key) ?? c;
    return ids.get(c.id) ?? (isOwn(c.id) ? c : ((c.category === "필수교양" ? basics.get(key) : undefined) ?? asGeneral(c)));
  });
}

/** 이미 들은 과목을 새 제2트랙 기준으로 다시 센다. next2가 비어 있으면 제2트랙을 없앤 경우다. */
export function relabelTaken(taken: Course[], track1: Course[], next2: Course[]): { taken: Course[]; moves: TakenMove[] } {
  const by1 = new Map(track1.map((c) => [normName(c.name), c]));
  const by2 = new Map(next2.map((c) => [normName(c.name), c]));
  const names1 = new Set(taken.filter((c) => c.trackSlot === 1).map((c) => normName(c.name)));
  const moves: TakenMove[] = [];
  const out = taken.map((c) => {
    // 이전 제2트랙 전공과목, 그리고 앞서 트랙을 바꾸면서 일반선택이 된 과목만 다시 본다.
    const wasGeneral = c.id.startsWith(GENERAL_PREFIX);
    if ((c.trackSlot !== 2 || c.apply) && !wasGeneral) return c;
    const key = normName(c.name);
    const as2 = by2.get(key);
    if (as2) {
      moves.push({ from: c, to: as2, fate: "recognized" });
      return as2;
    }
    const as1 = by1.get(key);
    if (as1 && !names1.has(key)) {
      names1.add(key);
      moves.push({ from: c, to: as1, fate: "toTrack1" });
      return as1;
    }
    const general: Course = wasGeneral ? c : asGeneral(c);
    moves.push({ from: c, to: general, fate: "general" });
    return general;
  });
  return { taken: out, moves };
}

interface Prepared {
  current: boolean;
  courses: Course[];
  taken: Course[];
  moves: TakenMove[];
  input: AutoPlanInput;
}

/** 이수 과목을 그 트랙 기준으로 센다. 지금 트랙이면 학업 현황과 같게 그대로 둔다 */
const countAs = (ctx: SwitchContext, ref: TrackRef, next2: Course[]): { taken: Course[]; moves: TakenMove[] } =>
  ctx.student.track2?.track.id === ref.track.id ? { taken: ctx.taken, moves: [] } : relabelTaken(ctx.taken, ctx.student.track1 ? majorCourses(ctx.student.track1, 1) : [], next2);

/** 후보 트랙의 과목 목록과 다시 센 이수 과목, 자동 설계 입력을 만든다. */
function prepare(ctx: SwitchContext, ref: TrackRef, anchor?: Record<string, number>): Prepared {
  const student = { ...ctx.student, track2: ref };
  const current = ctx.student.track2?.track.id === ref.track.id;
  const next2 = majorCourses(ref, 2);
  const { taken, moves } = countAs(ctx, ref, next2);
  // 교육과정 밖 과목은 담아 둔 것을 그대로 두려고 목록에 함께 넣는다 (자동 설계는 일반선택을 새로 고르지 않는다).
  const base = [...buildCatalog(student).courses, ...sharedTrack2Courses(student), ...commonCourses(student)];
  const baseIds = new Set(base.map((c) => c.id));
  const courses = [...base, ...ctx.extraCourses.filter((c) => !baseIds.has(c.id))];

  // 시작 학기에 담아 둔 과목은 그대로 둔다. 이전 제2트랙 과목은 새 트랙에 같은 과목이 있을 때만 남긴다.
  const ids = new Set(courses.map((c) => c.id));
  const by2 = new Map(next2.map((c) => [normName(c.name), c]));
  const pinned = [
    ...new Set(
      ctx.startCourses.flatMap((c) => {
        if (c.trackSlot === 2 && !current) return by2.get(normName(c.name))?.id ?? [];
        return ids.has(c.id) ? c.id : [];
      }),
    ),
  ];

  // 학과 하나로 졸업하려던 학생도 제2트랙을 고르면 두 트랙에 39학점씩(부전공이면 57과 21)으로 바뀐다
  const req = withRequirement(student, () => structuredClone(REQ), takesFreeEntry(student));
  const input: AutoPlanInput = {
    // 직접 적어 넣은 과목은 taken에 들어 있어 다시 고르지 않는다
    courses: courses.filter((c) => !isOwn(c.id)),
    taken,
    semesters: ctx.semesters,
    regular: ctx.regular,
    termOf: ctx.termOf,
    capOf: ctx.capOf,
    req,
    hasTrack2: true,
    interests: ctx.student.interests,
    prefer: preferTerm(student),
    pinned: pinned.length ? { [ctx.start]: pinned } : undefined,
    anchor,
  };
  return { current, courses, taken, moves, input };
}

const verdictOf = (final: AutoPlanResult, extra: number | null): Verdict =>
  !final.solved ? "error" : final.ok ? (extra ? "extra" : "ok") : final.shortfalls.some((s) => s.cause !== "capacity") ? "blocked" : "short";

/** 계획에서 과목이 놓인 학기 (과목 이름 → 학기 번호). 다른 후보를 이 계획에 맞춰 풀 때 쓴다. */
export function anchorOf(c: TrackCase): Record<string, number> {
  const byId = new Map(c.courses.map((x) => [x.id, x]));
  const out: Record<string, number> = {};
  for (const s of c.final.semesters) for (const id of s.courseIds) if (byId.has(id)) out[normName(byId.get(id)!.name)] = s.semester;
  return out;
}

/**
 * 제2트랙을 ref로 했을 때의 이수 인정과 남은 학기 계획을 계산한다. ref가 지금 제2트랙이면 지금 그대로다.
 * anchor를 주면 요건이 같은 한 그 계획과 같은 학기에 과목을 둔다 (나란히 볼 때 꼭 달라지는 것만 달라 보이게).
 */
export function evaluateCase(ctx: SwitchContext, ref: TrackRef, solver: LpSolver, anchor?: Record<string, number>): TrackCase {
  const p = prepare(ctx, ref, anchor);
  const plan = planToGraduate(p.input, solver);
  const final = plan.extended ?? plan.result;
  const byId = new Map(p.courses.map((c) => [c.id, c]));
  const taken = applyReassigned(p.taken, p.courses, final.reassigned);
  const planned = final.semesters.flatMap((s) => s.courseIds.flatMap((id) => byId.get(id) ?? []));
  const reassigned = p.taken.flatMap((c, i) => (taken[i]!.id !== c.id ? [{ from: c, to: taken[i]! }] : []));
  const mine = (c: Course) => c.trackSlot === 2;
  const past = taken.slice(0, ctx.done);
  const part = (key: Progress2["key"], label: string, need: number, pred: (c: Course) => boolean): Progress2 => ({
    key,
    label,
    now: sum(past.filter(pred)),
    end: sum([...taken, ...planned].filter(pred)),
    need,
  });

  return {
    ref,
    current: p.current,
    minor: !!p.input.req.minor,
    courses: p.courses,
    taken,
    moves: p.moves,
    reassigned,
    idMap: new Map(ctx.taken.map((c, i) => [c.id, taken[i]!.id])),
    generals: taken.filter((c) => c.id.startsWith(GENERAL_PREFIX)),
    plan,
    final,
    verdict: verdictOf(final, plan.extraSemesters),
    recognized: sum(past.filter(mine)),
    count: past.filter(mine).length,
    general: sum(p.moves.filter((m) => m.fate === "general").map((m) => m.to)),
    toTake: sum(planned.filter(mine)),
    lastSemester: final.semesters[final.semesters.length - 1]?.semester ?? ctx.start,
    progress: [
      part("basic", "전공기초", majorOf(2, p.input.req).basic, (c) => mine(c) && c.category === "전공기초"),
      part("required", "전공필수", majorOf(2, p.input.req).required, (c) => mine(c) && c.category === "전공필수"),
      part("total", "전공 합계", majorOf(2, p.input.req).total, mine),
    ],
    sampleCount: final.sampleCount,
  };
}

export interface TrackGlance {
  ref: TrackRef;
  /** 이미 들은 과목 가운데 이 트랙 전공으로 인정되는 학점 */
  recognized: number;
  /** 일반선택으로 바뀌는 학점 */
  general: number;
  /** 실제 개설 자료 대신 예시 과목이 섞인 트랙인지 */
  sample: boolean;
}

/** 풀이 없이 바로 알 수 있는 값. 전체 트랙 목록을 정렬하고 채우는 데 쓴다. */
export function glance(ctx: SwitchContext, ref: TrackRef): TrackGlance {
  const next2 = majorCourses(ref, 2);
  const { taken, moves } = countAs(ctx, ref, next2);
  return {
    ref,
    recognized: sum(taken.slice(0, ctx.done).filter((c) => c.trackSlot === 2)),
    general: sum(moves.filter((m) => m.fate === "general").map((m) => m.to)),
    sample: next2.some((c) => c.source === "sample"),
  };
}

/** ok: 남은 학기 안에 충족 · more: 학기가 더 필요 · blocked: 자료 부족이나 과목 겹침 · error: 계산 실패 */
export type ScanVerdict = "ok" | "more" | "blocked" | "error";

/** 전체 트랙을 훑을 때 쓰는 가벼운 판정. 남은 정규 학기로 한 번만 풀고 초과학기 수는 세지 않는다. */
export function scanVerdict(ctx: SwitchContext, ref: TrackRef, solver: LpSolver): ScanVerdict {
  const result = autoPlan(prepare(ctx, ref).input, solver);
  if (!result.solved) return "error";
  if (result.ok) return "ok";
  return result.shortfalls.some((s) => s.cause !== "capacity") ? "blocked" : "more";
}
