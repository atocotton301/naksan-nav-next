// 앱의 상태 한 곳. 서버가 없어서 이 기기의 localStorage에만 저장한다.
// 화면은 useApp()으로 값을 읽고 동작을 부른다. 계산은 lib/ 의 함수를 그대로 쓴다.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { buildCatalog, majorCourses, sharedTrack2Courses } from "../data/curriculum";
import { normName } from "../data/hansung";
import { COLLEGES } from "../data/majors";
import type { AutoPlanInput, AutoPlanResult } from "../lib/autoPlan";
import { STUDY_LABELS } from "../lib/leave";
import { applyRequirementVersion, entryYearOf, evaluate, REQ, type RequirementStatus } from "../lib/requirements";
import { relabelTaken, type SwitchContext, type TrackCase } from "../lib/trackSwitch";
import type { Course, Student, TrackRef } from "../types";

/** 정규 학기 수 (1-1 ~ 4-2) */
export const REGULAR = STUDY_LABELS.length;
/** 초과학기는 이만큼까지 */
export const MAX_EXTRA = 4;
const KEY = "naksan-nav-next:v1";

/** 고를 수 있는 모든 트랙 (신입생을 받지 않는 신설 학과 제외) */
export const TRACKS: TrackRef[] = COLLEGES.flatMap((c) => c.units.flatMap((u) => u.tracks.filter((t) => !t.disabled).map((track) => ({ college: c.name, unit: u.name, track }))));
export const trackOf = (id: string | null | undefined) => TRACKS.find((r) => r.track.id === id);
/** 단과대학별로 묶은 트랙. select의 optgroup에 쓴다 */
export const TRACK_GROUPS = COLLEGES.map((c) => ({ name: c.name, refs: TRACKS.filter((r) => r.college === c.name) })).filter((g) => g.refs.length);

export interface SemesterPlan {
  courseIds: string[];
  /** 과목을 정하지 않고 잡아 둔 자유 선택(일반선택) 학점 */
  free: number;
}

interface Core {
  track2: string | null;
  plans: SemesterPlan[];
  /** 교육과정에 없는 과목. 트랙을 바꾸면서 일반선택이 된 이전 트랙 과목이 여기 남는다 */
  extraCourses: Course[];
}

export interface Version {
  id: string;
  name: string;
  savedAt: string;
  data: Core;
}

export interface Saved extends Core {
  v: 1;
  /** 학번. 앞 두 자리로 입학년도와 졸업요건 버전을 정한다 */
  studentId: string;
  track1: string;
  interests: string[];
  /** 지금 학기 (0 = 1-1). 이보다 앞 학기는 이미 들은 학기로 본다 */
  current: number;
  /** 지금 학기가 실제로 열리는 연도와 학기. 휴학을 했으면 학번만으로는 알 수 없어서 따로 둔다. 없으면 휴학 없이 다닌 것으로 본다 */
  anchor?: Calendar;
  versions: Version[];
  /** 예시 학생으로 채운 데이터인지 */
  demo?: boolean;
}

export interface SetupInput {
  studentId: string;
  track1: string;
  track2: string | null;
  interests: string[];
  current: number;
  anchor?: Calendar;
}

const emptyPlans = (n = REGULAR): SemesterPlan[] => Array.from({ length: n }, () => ({ courseIds: [], free: 0 }));
const stamp = () => new Date().toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const sum = (list: Course[]) => list.reduce((acc, c) => acc + c.credits, 0);

/** 과목을 정하지 않은 자유 선택 학점을 요건 계산에 넣기 위한 가상 과목 */
export const FREE_ID = "free:credits";
const freeCourse = (credits: number): Course => ({ id: FREE_ID, name: "자유 선택", category: "일반선택", credits, grade: 0, tags: [], professorId: "" });

function load(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Saved;
    if (data.v !== 1 || !trackOf(data.track1) || !Array.isArray(data.plans)) return null;
    if (data.track2 && !trackOf(data.track2)) data.track2 = null;
    return data;
  } catch {
    return null;
  }
}

export interface Calendar {
  year: number;
  term: 1 | 2;
}

/** 달력 학기를 반 학기 단위 숫자로 바꾼다. 견주고 더하기 쉽다 */
export const calIndex = (c: Calendar) => c.year * 2 + (c.term - 1);
export const calFrom = (n: number): Calendar => ({ year: Math.floor(n / 2), term: ((n % 2) + 1) as 1 | 2 });
/** 오늘 날짜에서 곧 들을 학기. 6월 21일부터는 2학기, 12월 21일부터는 다음 해 1학기로 본다 */
export function upcomingCalendar(today = new Date()): Calendar {
  const month = today.getMonth() + 1;
  const late = today.getDate() >= 21;
  if (month === 12 && late) return { year: today.getFullYear() + 1, term: 1 };
  return { year: today.getFullYear(), term: month > 6 || (month === 6 && late) ? 2 : 1 };
}

export interface App {
  saved: Saved;
  student: Student;
  /** 고를 수 있는 모든 과목 */
  courses: Course[];
  byId: Map<string, Course>;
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

  /** 자동 설계에 넘길 입력 */
  planInput: (start: number, opts: { light: boolean; keepStart: boolean }) => AutoPlanInput;
  /** 트랙 비교에 넘길 값 */
  switchContext: (start: number, light: boolean) => SwitchContext;

  /** 과목을 담는다. 담지 못하면 이유를 돌려준다 */
  addCourse: (semester: number, courseId: string) => string | null;
  removeCourse: (semester: number, courseId: string) => void;
  /** 과목을 다른 학기로 옮긴다. 옮기지 못하면 이유를 돌려준다 */
  moveCourse: (courseId: string, from: number, to: number) => string | null;
  setFree: (semester: number, credits: number) => void;
  setCurrent: (semester: number) => void;
  /** 지금 학기가 실제로 열리는 연도와 학기를 고친다 (휴학했을 때) */
  setAnchor: (cal: Calendar) => void;
  addSemester: () => void;
  removeLastSemester: () => void;
  clearFrom: (semester: number) => void;
  /** 자동 설계 결과를 학업계획에 넣는다. 넣기 전 설계는 버전으로 남긴다 */
  applyPlan: (result: AutoPlanResult) => void;
  /** 제2트랙을 바꾸고 그 계획을 넣는다. 바꾸기 전 설계는 버전으로 남긴다 */
  applySwitch: (picked: TrackCase) => void;
  /** 계획은 그대로 두고 제2트랙만 바꾼다. 이전 제2트랙 과목은 인정되거나 일반선택으로 남는다 */
  changeTrack2: (trackId: string | null) => void;
  setInterests: (interests: string[]) => void;
  /**
   * 들은 과목을 학기에 한꺼번에 더한다 (지난 학기 붙여넣기). 이미 어느 학기에든 담긴 같은 이름의 과목은 건너뛴다.
   * 들은 기록이라 학점 한도와 개설 학기는 따지지 않는다. 넣기 전 설계는 버전으로 남긴다. 더한 과목 수를 돌려준다
   */
  importCourses: (entries: { semester: number; courseIds: string[] }[]) => number;
  saveVersion: (name: string) => void;
  restoreVersion: (id: string) => void;
  deleteVersion: (id: string) => void;
}

interface Root {
  app: App | null;
  /** 처음 설정하거나 처음부터 다시 시작한다 */
  setup: (input: SetupInput, plans?: SemesterPlan[], demo?: boolean) => void;
  reset: () => void;
}

const Ctx = createContext<Root | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved | null>(load);

  useEffect(() => {
    try {
      if (saved) localStorage.setItem(KEY, JSON.stringify(saved));
      else localStorage.removeItem(KEY);
    } catch {
      // 저장 공간이 막혀 있어도 화면은 그대로 쓴다.
    }
  }, [saved]);

  const update = useCallback((fn: (prev: Saved) => Saved) => setSaved((prev) => (prev ? fn(prev) : prev)), []);

  // 과목 목록은 학번과 트랙이 바뀔 때만 다시 만든다.
  const catalog = useMemo(() => {
    if (!saved) return null;
    const track1 = trackOf(saved.track1);
    if (!track1) return null;
    const entryYear = entryYearOf(saved.studentId);
    applyRequirementVersion(entryYear);
    const student: Student = { studentId: saved.studentId, entryYear, track1, track2: trackOf(saved.track2), interests: saved.interests };
    const base = [...buildCatalog(student).courses, ...sharedTrack2Courses(student)];
    const ids = new Set(base.map((c) => c.id));
    const courses = [...base, ...saved.extraCourses.filter((c) => !ids.has(c.id))];
    return { student, courses, byId: new Map(courses.map((c) => [c.id, c])) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved?.studentId, saved?.track1, saved?.track2, saved?.extraCourses, saved?.interests]);

  const app = useMemo<App | null>(() => {
    if (!saved || !catalog) return null;
    const { student, courses, byId } = catalog;
    const { plans } = saved;
    const labelOf = (i: number) => STUDY_LABELS[i] ?? `초과 ${i - REGULAR + 1}학기`;
    // 지금 학기의 달력이 있으면 거기서 앞뒤로 세고 없으면 입학년도에서 휴학 없이 센다.
    const firstCal = saved.anchor ? calIndex(saved.anchor) - saved.current : student.entryYear * 2;
    const calOf = (i: number): Calendar => calFrom(firstCal + i);
    const gradOf = (i: number) => {
      const c = calOf(i);
      return c.term === 1 ? `${c.year}년 8월` : `${c.year + 1}년 2월`;
    };
    const capOf = () => REQ.baseCreditsPerSemester;
    const coursesOf = (i: number) => (plans[i]?.courseIds ?? []).flatMap((id) => byId.get(id) ?? []);
    const creditsOf = (i: number) => sum(coursesOf(i)) + (plans[i]?.free ?? 0);
    const upTo = (end: number) => {
      const list = plans.slice(0, end).flatMap((_, i) => coursesOf(i));
      const free = plans.slice(0, end).reduce((acc, p) => acc + p.free, 0);
      return free > 0 ? [...list, freeCourse(free)] : list;
    };
    const status = (end: number) => evaluate(upTo(end), 0, !!student.track2);
    const lastPlanned = plans.reduce((acc, p, i) => (p.courseIds.length || p.free ? i : acc), -1);

    const placedAt = (courseId: string) => plans.findIndex((p) => p.courseIds.includes(courseId));
    /** 그 학기에 이 과목을 놓을 수 있는지. 못 놓으면 이유 */
    const blocked = (semester: number, course: Course, ignore?: string) => {
      const name = normName(course.name);
      const dup = plans.some((p) => p.courseIds.some((id) => id !== ignore && normName(byId.get(id)?.name ?? "") === name));
      if (dup) return `${course.name}은(는) 이미 담은 과목이에요.`;
      // 지난 학기는 실제로 들은 기록이고 휴학이 끼면 달력을 알 수 없어서 개설 학기를 따지지 않는다.
      if (semester >= saved.current && course.term && course.term !== calOf(semester).term) return `${course.name}은(는) ${course.term}학기에만 열려요.`;
      const load = creditsOf(semester) - (plans[semester]?.courseIds.includes(ignore ?? "") ? course.credits : 0);
      if (load + course.credits > capOf()) return `${labelOf(semester)}은 ${capOf()}학점까지 담을 수 있어요.`;
      return null;
    };
    const version = (prev: Saved, name: string): Version => ({
      id: `v${Date.now()}`,
      name: `${name} (${stamp()})`,
      savedAt: stamp(),
      data: { track2: prev.track2, plans: prev.plans.map((p) => ({ ...p, courseIds: [...p.courseIds] })), extraCourses: prev.extraCourses },
    });
    /** 계획 결과로 start 학기부터 덮어쓴다. 그 앞 학기는 map으로 과목 id만 바꾼다 */
    const withPlan = (prev: Saved, result: AutoPlanResult, map: (id: string) => string): SemesterPlan[] => {
      const planned = new Map(result.semesters.map((s) => [s.semester, s]));
      const first = result.semesters[0]?.semester ?? prev.current;
      const last = result.semesters[result.semesters.length - 1]?.semester ?? REGULAR - 1;
      return Array.from({ length: Math.max(REGULAR, last + 1) }, (_, i) => {
        const s = planned.get(i);
        if (s) return { courseIds: [...s.courseIds], free: s.free };
        const old = prev.plans[i] ?? { courseIds: [], free: 0 };
        return i < first ? { courseIds: old.courseIds.map(map), free: old.free } : { courseIds: [], free: 0 };
      });
    };

    return {
      saved,
      student,
      courses,
      byId,
      labelOf,
      calOf,
      gradOf,
      capOf,
      coursesOf,
      creditsOf,
      takenBefore: upTo,
      statusDone: status(saved.current),
      statusNow: status(saved.current + 1),
      statusPlan: status(plans.length),
      lastPlanned,

      planInput: (start, { light, keepStart }) => ({
        courses,
        taken: upTo(start),
        semesters: Array.from({ length: Math.max(0, REGULAR - start) }, (_, k) => start + k),
        termOf: (i) => calOf(i).term,
        capOf: () => (light ? Math.min(15, capOf()) : capOf()),
        req: REQ,
        hasTrack2: !!student.track2,
        interests: student.interests,
        pinned: keepStart && plans[start]?.courseIds.length ? { [start]: plans[start]!.courseIds.filter((id) => byId.has(id)) } : undefined,
      }),
      switchContext: (start, light) => ({
        student,
        taken: upTo(start),
        startCourses: coursesOf(start),
        extraCourses: saved.extraCourses,
        start,
        startLimit: capOf(),
        regular: REGULAR,
        termOf: (i) => calOf(i).term,
        light,
      }),

      addCourse: (semester, courseId) => {
        const course = byId.get(courseId);
        if (!course) return "과목을 찾지 못했어요.";
        const why = blocked(semester, course);
        if (why) return why;
        update((prev) => ({ ...prev, plans: prev.plans.map((p, i) => (i === semester ? { ...p, courseIds: [...p.courseIds, courseId] } : p)) }));
        return null;
      },
      removeCourse: (semester, courseId) =>
        update((prev) => ({ ...prev, plans: prev.plans.map((p, i) => (i === semester ? { ...p, courseIds: p.courseIds.filter((id) => id !== courseId) } : p)) })),
      moveCourse: (courseId, from, to) => {
        const course = byId.get(courseId);
        if (!course || placedAt(courseId) !== from) return "과목을 찾지 못했어요.";
        if (from === to) return null;
        const why = blocked(to, course, courseId);
        if (why) return why;
        update((prev) => ({
          ...prev,
          plans: prev.plans.map((p, i) =>
            i === from ? { ...p, courseIds: p.courseIds.filter((id) => id !== courseId) } : i === to ? { ...p, courseIds: [...p.courseIds, courseId] } : p,
          ),
        }));
        return null;
      },
      setFree: (semester, credits) =>
        update((prev) => ({
          ...prev,
          plans: prev.plans.map((p, i) => (i === semester ? { ...p, free: Math.max(0, Math.min(credits, capOf() - sum(coursesOf(i)))) } : p)),
        })),
      setCurrent: (semester) => update((prev) => ({ ...prev, current: Math.max(0, Math.min(semester, REGULAR - 1)) })),
      setAnchor: (cal) => update((prev) => ({ ...prev, anchor: cal })),
      addSemester: () => update((prev) => (prev.plans.length >= REGULAR + MAX_EXTRA ? prev : { ...prev, plans: [...prev.plans, { courseIds: [], free: 0 }] })),
      removeLastSemester: () => update((prev) => (prev.plans.length <= REGULAR ? prev : { ...prev, plans: prev.plans.slice(0, -1) })),
      clearFrom: (semester) =>
        update((prev) => ({
          ...prev,
          versions: [...prev.versions, version(prev, "비우기 전")],
          plans: prev.plans.slice(0, Math.max(REGULAR, semester)).map((p, i) => (i >= semester ? { courseIds: [], free: 0 } : p)),
        })),
      applyPlan: (result) =>
        update((prev) => {
          const swap = new Map(result.reassigned.map((r) => [r.takenId, r.altId]));
          return { ...prev, versions: [...prev.versions, version(prev, "자동 설계 전")], plans: withPlan(prev, result, (id) => swap.get(id) ?? id) };
        }),
      applySwitch: (picked) =>
        update((prev) => {
          const keep = prev.extraCourses.filter((e) => !picked.generals.some((g) => g.id === e.id));
          return {
            ...prev,
            versions: [...prev.versions, version(prev, "제2트랙 변경 전")],
            track2: picked.ref.track.id,
            extraCourses: [...keep, ...picked.generals],
            plans: withPlan(prev, picked.final, (id) => picked.idMap.get(id) ?? id),
          };
        }),
      changeTrack2: (trackId) =>
        update((prev) => {
          if ((prev.track2 ?? null) === (trackId ?? null)) return prev;
          const next = trackOf(trackId);
          // 놓여 있는 과목을 새 제2트랙 기준으로 다시 센다. 같은 과목이 있으면 인정하고 없으면 일반선택으로 남긴다.
          const placed = prev.plans.map((p) => p.courseIds.flatMap((id) => byId.get(id) ?? []));
          const { taken } = relabelTaken(placed.flat(), majorCourses(student.track1, 1), next ? majorCourses(next, 2) : []);
          let k = 0;
          const plansNext = prev.plans.map((p, i) => ({ ...p, courseIds: placed[i]!.map(() => taken[k++]!.id) }));
          const generals = taken.filter((c) => c.category === "일반선택" && !byId.has(c.id));
          const keep = prev.extraCourses.filter((e) => !generals.some((g) => g.id === e.id));
          return {
            ...prev,
            versions: [...prev.versions, version(prev, "제2트랙 변경 전")],
            track2: next ? next.track.id : null,
            extraCourses: [...keep, ...generals],
            plans: plansNext,
          };
        }),
      setInterests: (interests) => update((prev) => ({ ...prev, interests })),
      importCourses: (entries) => {
        const placed = new Set(plans.flatMap((p) => p.courseIds.map((id) => normName(byId.get(id)?.name ?? id))));
        const adds = new Map<number, string[]>();
        let count = 0;
        for (const e of entries) {
          if (e.semester < 0 || e.semester >= plans.length) continue;
          for (const id of e.courseIds) {
            const key = normName(byId.get(id)?.name ?? "");
            if (!key || placed.has(key)) continue;
            placed.add(key);
            adds.set(e.semester, [...(adds.get(e.semester) ?? []), id]);
            count += 1;
          }
        }
        if (count)
          update((prev) => ({
            ...prev,
            versions: [...prev.versions, version(prev, "과목 가져오기 전")],
            plans: prev.plans.map((p, i) => (adds.has(i) ? { ...p, courseIds: [...p.courseIds, ...adds.get(i)!] } : p)),
          }));
        return count;
      },
      saveVersion: (name) => update((prev) => ({ ...prev, versions: [...prev.versions, version(prev, name)] })),
      restoreVersion: (id) =>
        update((prev) => {
          const v = prev.versions.find((x) => x.id === id);
          if (!v) return prev;
          return { ...prev, versions: [...prev.versions, version(prev, "되돌리기 전")], ...v.data };
        }),
      deleteVersion: (id) => update((prev) => ({ ...prev, versions: prev.versions.filter((x) => x.id !== id) })),
    };
  }, [saved, catalog, update]);

  const root = useMemo<Root>(
    () => ({
      app,
      setup: (input, plans, demo) =>
        setSaved({
          v: 1,
          studentId: input.studentId,
          track1: input.track1,
          track2: input.track2,
          interests: input.interests,
          current: Math.max(0, Math.min(input.current, REGULAR - 1)),
          anchor: input.anchor,
          plans: plans ?? emptyPlans(),
          extraCourses: [],
          versions: [],
          demo,
        }),
      reset: () => setSaved(null),
    }),
    [app],
  );

  return <Ctx.Provider value={root}>{children}</Ctx.Provider>;
}

export function useRoot(): Root {
  const root = useContext(Ctx);
  if (!root) throw new Error("AppProvider 밖에서 불렀어요");
  return root;
}

/** 설정을 마친 뒤의 화면에서 쓴다 */
export function useApp(): App {
  const { app } = useRoot();
  if (!app) throw new Error("학생 정보를 먼저 설정해야 해요");
  return app;
}
