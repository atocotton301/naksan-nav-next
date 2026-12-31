// 앱의 상태 한 곳. 서버가 없어서 이 기기의 localStorage에만 저장한다.
// 화면은 useApp()으로 값을 읽고 동작을 부른다. 계산은 lib/ 의 함수를 그대로 쓴다.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { buildCatalog, commonCourses, majorCourses, preferTerm, sharedTrack2Courses, takesFreeEntry } from "../data/curriculum";
import { canMinor, entryOf } from "../data/entries";
import { normName } from "../data/hansung";
import { COLLEGES } from "../data/majors";
import { guessBase, lastWent, withAttended, type AttendedSave } from "../lib/attended";
import type { AutoPlanInput, AutoPlanResult } from "../lib/autoPlan";
import { withTopic } from "../lib/josa";
import { todayOf } from "../lib/days";
import { placeAll } from "../lib/pasteImport";
import { FREE_ID, planView, REGULAR, type PlanView } from "../lib/planView";
import { applyRequirementVersion, asBasic, entryYearOf, REQ } from "../lib/requirements";
import { cleanRecord, type SchoolKept, type StudyRecord, type Points } from "../lib/schoolLink";
import { EARLY_AT, emptyTerm, idsOf, isAbroad, isFilled, isOwn, lowerCaps, mergePlan, raiseCaps, GENERAL_PREFIX, OWN, RECORD_MAX, SEASON_MAX, type Away, type Rest, type SemesterPlan, withEarly } from "../lib/termPlan";
import { relabelAll, relabelTaken, type SwitchContext, type TrackCase } from "../lib/trackSwitch";
import type { Admission, Category, Course, Student, TrackRef } from "../types";

export { FREE_ID, REGULAR };
export type { SemesterPlan };
/** 초과학기는 이만큼까지 */
export const MAX_EXTRA = 4;
/** 자동 설계에서 「학점 줄이기」를 고른 학기의 한도 */
export const LIGHT_CAP = 15;
const KEY = "naksan-nav-next:v1";

/** 고를 수 있는 모든 트랙 (신입생을 받지 않는 신설 학과 제외) */
export const TRACKS: TrackRef[] = COLLEGES.flatMap((c) => c.units.flatMap((u) => u.tracks.filter((t) => !t.disabled).map((track) => ({ college: c.name, unit: u.name, track }))));
export const trackOf = (id: string | null | undefined) => TRACKS.find((r) => r.track.id === id);
/** 단과대학별로 묶은 트랙. select의 optgroup에 쓴다 */
export const TRACK_GROUPS = COLLEGES.map((c) => ({ name: c.name, refs: TRACKS.filter((r) => r.college === c.name) })).filter((g) => g.refs.length);

interface Core {
  /** 제1트랙. 1학년은 아직 없을 수 있고 그때는 entry가 있다 */
  track1: string | null;
  /** 입학한 학부 (data/entries의 id). 트랙 없이 시작한 학생에게만 있고 트랙을 정한 뒤에도 남는다 */
  entry?: string;
  /** 제2트랙. 제1트랙이 없으면 제2트랙도 없다 */
  track2: string | null;
  /** 제2트랙을 부전공으로 듣는지 (융합전공Ⅱ) */
  minor?: boolean;
  plans: SemesterPlan[];
  /** 교육과정에 없는 과목. 트랙을 바꾸면서 일반선택이 된 이전 트랙 과목과 직접 적어 넣은 과목이 여기 남는다 */
  extraCourses: Course[];
}

export interface Version {
  id: string;
  name: string;
  savedAt: string;
  /** 1-1이 열린 달력 학기(calIndex). 휴학을 되돌리면 지금 학기의 달력도 함께 돌아와야 한다 */
  firstCal?: number;
  /** studentId는 학번을 고칠 수 있게 된 뒤에 저장한 설계에만 있다. 학번이 다르면 교양 과목의 목록이 달라서 함께 되돌린다 */
  data: Core & { studentId?: string };
}

export interface Saved extends Core {
  v: 1;
  /** 학번. 앞 두 자리로 입학년도와 졸업요건 버전을 정한다 */
  studentId: string;
  interests: string[];
  /** 지금 학기 (0 = 1-1). 이보다 앞 학기는 이미 들은 학기로 본다 */
  current: number;
  /** 지금 학기가 실제로 열리는 연도와 학기. 휴학을 했으면 학번만으로는 알 수 없어서 따로 둔다. 없으면 휴학 없이 다닌 것으로 본다 */
  anchor?: Calendar;
  /** 편입 구분과 학년. 신입학이면 없다 */
  admission?: Admission;
  versions: Version[];
  /** 학교 시스템에서 옮긴 비교과 포인트와 성적. 이 기기에만 두고 공유 주소에 담지 않는다 */
  school?: SchoolKept;
  /** 예시 학생으로 채운 데이터인지 */
  demo?: boolean;
}

export interface SetupInput {
  studentId: string;
  /** null이면 트랙 미정. entry에 입학한 학부가 있어야 한다 */
  track1: string | null;
  entry?: string;
  track2: string | null;
  minor?: boolean;
  interests: string[];
  /** 다닌 학기에서 나온 지금 학기와 지난 휴학 (lib/attended) */
  attended: AttendedSave;
}
/** 시작 화면을 다시 열어 고친 값. 다닌 학기를 건드리지 않았으면 attended가 null이다 */
export type ReopenInput = Omit<SetupInput, "attended"> & { attended: AttendedSave | null };

/** 직접 적어 넣는 과목 */
export interface OwnCourse {
  name: string;
  credits: number;
  category: Category;
  /** 전공이면 어느 트랙인지 */
  trackSlot?: 1 | 2;
  /** 필수교양의 묶음이나 선택필수교양의 분야 */
  group?: string;
  /** 성적표에는 전공인데 그 트랙을 아직 고르지 않아 일반선택으로 담는 과목. 트랙을 고르면 전공으로 다시 센다 (trackSwitch) */
  waits?: boolean;
}

const ownCourse = ({ waits, ...input }: OwnCourse): Course => ({
  ...input,
  name: input.name.replace(/\s+/g, " ").trim().slice(0, 40),
  id: `${waits ? GENERAL_PREFIX : ""}${OWN}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
  grade: 0,
  tags: [],
  source: "own",
});

/** 설계에 쓰는 그 학기의 한도 (DesignOpts의 boost). 성적우수는 직전 학기 15학점 이상, 평점 4.0 이상, F 없음이라 직전 학기가 없는 첫 학기는 늘리지 않는다 */
export const boostCap = (v: PlanView, i: number, boost?: boolean) => (boost === undefined ? v.capOf(i) : boost ? (i > 0 ? Math.max(v.capOf(i), REQ.maxCreditsPerSemester) : v.capOf(i)) : Math.min(v.capOf(i), REQ.baseCreditsPerSemester));

/** 자동 설계 결과를 담은 학기 계획. 화면의 미리 보기와 저장이 같은 값에서 나온다 */
export function designedPlans(plans: SemesterPlan[], result: AutoPlanResult, current: number, opts: DesignOpts, was: boolean, ownOf: PlanView["ownOf"]): SemesterPlan[] {
  const swap = new Map(result.reassigned.map((r) => [r.takenId, r.altId]));
  const base = !!opts.early === was ? plans : withEarly(plans, !!opts.early);
  const next = mergePlan(base, result, current, REGULAR, (id) => swap.get(id) ?? id);
  if (opts.boost === undefined) return next;
  return opts.boost ? raiseCaps(next, result, REQ.baseCreditsPerSemester, REQ.maxCreditsPerSemester) : lowerCaps(next, result, REQ.baseCreditsPerSemester, (i) => sum(ownOf(i)));
}

/** 그 학생이 고를 수 있는 교육과정의 과목 */
const catalogOf = (student: Student): Course[] => [...buildCatalog(student).courses, ...sharedTrack2Courses(student)];
const emptyPlans = (n = REGULAR): SemesterPlan[] => Array.from({ length: n }, emptyTerm);
const stamp = () => new Date().toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const sum = (list: Course[]) => list.reduce((acc, c) => acc + c.credits, 0);

function load(): Saved | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Saved;
    if (data.v !== 1 || !Array.isArray(data.plans)) return null;
    if (data.track1 ? !trackOf(data.track1) : !entryOf(data.entry, entryYearOf(data.studentId))) return null;
    if (data.track2 && (!data.track1 || !trackOf(data.track2))) data.track2 = null;
    // 제1트랙이나 학번을 바꿀 수 없던 때에 저장한 설계에는 그 값이 적혀 있지 않다. 그때의 값은 지금과 같다
    for (const v of data.versions ?? []) {
      if (v.data.track1 === undefined) v.data.track1 = data.track1;
      v.data.studentId ??= data.studentId;
    }
    data.school = cleanRecord(data.school);
    // 편입 구분을 묻기 전에 저장한 편입생은 1-1이 입학한 해보다 앞에 있다. 그때는 인정 학점을 세지 않았다
    if (!data.admission && data.anchor) {
      const first = calIndex(data.anchor) - data.plans.slice(1, data.current + 1).reduce((acc, p) => acc + 1 + (p.rest?.n ?? 0), 0);
      const base = guessBase(Math.max(0, entryYearOf(data.studentId) * 2 - first));
      if (base > 0) data.admission = { kind: "일반편입", transferGrade: (base / 2 + 1) as 2 | 3 };
    }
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

/** 자동 설계에서 저장된 계획과 다르게 해 보는 것 */
export interface DesignOpts {
  /** 7학기 조기졸업으로 설계한다 */
  early?: boolean;
  /** 참이면 성적우수로 늘린 한도까지, 거짓이면 늘려 둔 한도가 있어도 기본 한도까지 넣는다. 없으면 학기마다 정해 둔 한도를 따른다 */
  boost?: boolean;
}

export interface App extends PlanView {
  saved: Saved;
  /** 고를 수 있는 모든 과목 */
  courses: Course[];
  /** 신청하고 승인받아 듣는 학교 공통 과목. 과목 검색과 성적표 읽기에만 쓴다 */
  common: Course[];
  byId: Map<string, Course>;

  /** 시작 학기에 담아 둔 것 가운데 자동 설계가 그대로 둘 수 있는 과목 */
  keepable: (start: number) => Course[];
  /** 자동 설계에 넘길 입력 */
  planInput: (start: number, opts: DesignOpts & { light: boolean; keepStart: boolean }) => AutoPlanInput;
  /** 트랙 비교에 넘길 값 */
  switchContext: (start: number, light: boolean) => SwitchContext;

  /** 과목을 담는다. season이면 그 학기 뒤의 계절학기에 담는다. 담지 못하면 이유를 돌려준다 */
  addCourse: (semester: number, courseId: string, season?: boolean) => string | null;
  /** 목록에 없는 과목을 직접 적어 담는다. 담지 못하면 이유를 돌려준다 */
  addOwn: (semester: number, input: OwnCourse, season?: boolean) => string | null;
  /**
   * 여러 학기의 과목을 한 번에 담는다 (지난 학기 이수 내역). 담은 수를 돌려준다.
   * 앞 학기에 담겨 있던 과목은 재수강이라 뒤 학기로 옮기고, 같은 학기나 더 뒤의 지난 학기에 있으면 건너뛴다 (pasteImport의 placeAll).
   * 학생이 확인한 기록이라 개설 학기와 한도는 따지지 않는다. 담기 전 설계는 버전으로 남긴다
   */
  importCourses: (entries: { semester: number; courseIds: string[]; own?: OwnCourse[]; season?: boolean }[], kept?: boolean) => number;
  /** 정규 학기와 계절학기 어느 쪽에 있든 뺀다. 직접 적은 과목은 목록에서도 지운다 */
  removeCourse: (semester: number, courseId: string) => void;
  /** 과목을 다른 학기로 옮긴다. 옮기지 못하면 이유를 돌려준다 */
  moveCourse: (courseId: string, from: number, to: number) => string | null;
  /** 이미 담은 과목을 다시 들은 학기로 옮긴다 (재수강). 계절학기에서도, 계절학기로도 옮긴다. back이면 옮긴 것을 되돌리는 것이라 한도와 개설 학기를 따지지 않는다 */
  retake: (courseId: string, to: number, season?: boolean, back?: boolean) => string | null;
  setFree: (semester: number, credits: number, season?: boolean) => void;
  /** 그 학기의 신청 한도. null이면 기본 한도로 되돌린다 */
  setCap: (semester: number, cap: number | null) => void;
  /** 그 학기 바로 앞의 휴학. 뒤 학기의 달력이 그만큼 밀린다 */
  setRest: (semester: number, rest: Rest | null) => void;
  /** 교환학생이나 학점교류. 앞으로의 학기를 교환학생으로 바꾸면 담아 둔 본교 과목을 뺀다 (빼기 전 설계는 버전으로 남긴다) */
  setAway: (semesters: number[], away: Away | null) => void;
  /** 그 학기 뒤의 계절학기 칸을 열거나 없앤다 */
  setSeason: (semester: number, on: boolean) => void;
  /** 지금 학기가 실제로 열리는 연도와 학기를 고친다 (앞으로의 휴학을 넣을 때) */
  setAnchor: (cal: Calendar) => void;
  /** 다닌 학기를 고친다. 지금 학기와 그 달력, 지난 휴학이 함께 바뀌고 담은 과목은 그대로다 */
  setAttended: (picked: AttendedSave) => void;
  /** 시작 화면을 다시 열어 고친 값을 담는다. 담은 과목은 새 학번과 트랙으로 다시 세고 바꾸기 전 설계는 버전으로 남긴다 */
  reopen: (input: ReopenInput) => void;
  /** 조기졸업 계획. 넣으면 4-2부터 비운다 (담은 것이 있으면 비우기 전 설계를 버전으로 남긴다) */
  setEarly: (on: boolean) => void;
  addSemester: () => void;
  removeLastSemester: () => void;
  clearFrom: (semester: number) => void;
  /** 자동 설계 결과를 학업계획에 넣는다. 설계할 때 고른 것(opts)도 계획에 적는다. 넣기 전 설계는 버전으로 남긴다 */
  applyPlan: (result: AutoPlanResult, opts?: DesignOpts) => void;
  /** 제2트랙을 바꾸고 그 계획을 넣는다. 바꾸기 전 설계는 버전으로 남긴다 */
  applySwitch: (picked: TrackCase) => void;
  /** 계획은 그대로 두고 제2트랙만 바꾼다. 이전 제2트랙 과목은 인정되거나 일반선택으로 남는다 */
  changeTrack2: (trackId: string | null) => void;
  /** 제2트랙을 부전공으로 들을지. 담은 과목은 그대로고 기준만 바뀐다 */
  setMinor: (on: boolean) => void;
  /**
   * 제1트랙을 정하거나 바꾼다. null이면 트랙 미정으로 되돌리고 그때는 entry에 입학한 학부를 넣는다.
   * 담아 둔 과목은 새 트랙의 전공으로 다시 세고 없으면 일반선택으로 남긴다. 바꾸기 전 설계는 버전으로 남긴다
   */
  changeTrack1: (trackId: string | null, entry?: string) => void;
  /** 트랙을 바꾸면 담아 둔 과목이 어떻게 세어지는지 미리 본다 */
  previewTrack1: (trackId: string) => { from: Course; to: Course }[];
  /** 1학년 설계를 담는다. 적힌 학기의 과목만 바꾼다. 담기 전 설계는 버전으로 남긴다 */
  applyFirstYear: (terms: { semester: number; courseIds: string[] }[]) => void;
  setInterests: (interests: string[]) => void;
  /** 비교과 포인트. null이면 지운다 */
  setPoints: (points: Points | null) => void;
  /** 종합정보시스템에서 받은 평점과 F 여부, 입학 구분. null이면 지운다 */
  setRecord: (record: StudyRecord | null) => void;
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

  const fresh = useRef(true);
  useEffect(() => {
    // 막 열었을 때는 쓰지 않는다. 읽지 못한 자료가 있어도 새로 시작하기 전까지는 지우지 않는다
    if (fresh.current && !saved) return;
    fresh.current = false;
    try {
      if (saved) localStorage.setItem(KEY, JSON.stringify(saved));
      else localStorage.removeItem(KEY);
    } catch {
      // 저장 공간이 막혀 있어도 화면은 그대로 쓴다.
    }
  }, [saved]);

  // 다른 탭에서 고치면 여기서도 다시 읽는다. 읽지 않으면 이 탭에서 저장할 때 그쪽에서 담은 것을 덮어쓴다
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea !== localStorage || (e.key !== KEY && e.key !== null)) return;
      const next = load();
      // 다른 탭이 지웠거나 읽지 못하는 자료를 썼으면 이 탭이 그 자료를 건드리지 않는다
      if (!next) fresh.current = true;
      setSaved(next);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const update = useCallback((fn: (prev: Saved) => Saved) => setSaved((prev) => (prev ? fn(prev) : prev)), []);

  // 과목 목록은 학번과 학부, 트랙이 바뀔 때만 다시 만든다.
  const catalog = useMemo(() => {
    if (!saved) return null;
    const entryYear = entryYearOf(saved.studentId);
    const track1 = trackOf(saved.track1);
    const entry = entryOf(saved.entry, entryYear);
    if (!track1 && !entry) return null;
    const student: Student = { studentId: saved.studentId, entryYear, track1, track2: track1 && trackOf(saved.track2), entry, interests: saved.interests, admission: saved.admission, minor: saved.minor };
    applyRequirementVersion(student, takesFreeEntry(student));
    const base = catalogOf(student);
    const ids = new Set(base.map((c) => c.id));
    const extras = saved.extraCourses.filter((c) => !ids.has(c.id)).map(asBasic);
    const courses = [...base, ...extras];
    const common = commonCourses(student);
    return { student, courses, extras, common, byId: new Map([...common, ...courses].map((c) => [c.id, c])) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved?.studentId, saved?.track1, saved?.entry, saved?.track2, saved?.extraCourses, saved?.interests, saved?.admission, saved?.minor]);

  const app = useMemo<App | null>(() => {
    if (!saved || !catalog) return null;
    const { student, courses, extras, common, byId } = catalog;
    const { plans } = saved;
    const view = planView({ student, byId, plans, current: saved.current, anchor: saved.anchor });
    const { labelOf, calOf, capOf, limitOf, loadOf, mainOf, coursesOf, seasonOf, ownOf, settled } = view;

    const placedAt = (courseId: string) => plans.findIndex((p) => p.courseIds.includes(courseId));
    /** 과목을 담은 학기와 그 뒤의 계절학기인지 */
    const spotOf = (courseId: string) => {
      const semester = plans.findIndex((p) => idsOf(p).includes(courseId));
      return semester < 0 ? null : { semester, season: !plans[semester]!.courseIds.includes(courseId) };
    };
    const seasonLoad = (semester: number) => sum(seasonOf(semester)) + (plans[semester]?.season?.free ?? 0);
    /** 그 학기에 이 과목을 놓을 수 있는지. 못 놓으면 이유 */
    const blocked = (semester: number, course: Course, ignore?: string, season?: boolean) => {
      const name = normName(course.name);
      const dup = plans.some((p) => idsOf(p).some((id) => id !== ignore && normName(byId.get(id)?.name ?? "") === name));
      if (dup) return `${withTopic(course.name)} 이미 담은 과목입니다.`;
      // 계절학기에 무엇이 열리는지는 학기마다 달라서 학점만 본다.
      if (view.early && semester > view.lastTerm) return `조기졸업 계획이라 ${labelOf(semester)}에는 담을 수 없습니다.`;
      if (season) return seasonLoad(semester) + course.credits > SEASON_MAX ? `계절학기에는 ${SEASON_MAX}학점까지 담을 수 있습니다.` : null;
      if (semester >= saved.current && isAbroad(plans[semester]) && !isOwn(course.id)) return `${withTopic(labelOf(semester))} 교환학생 학기입니다. 인정받을 과목은 직접 입력합니다.`;
      // 지난 학기는 실제로 들은 기록이고 휴학이 끼면 달력을 알 수 없어서 개설 학기를 따지지 않는다.
      if (semester >= saved.current && course.term && course.term !== calOf(semester).term) return `${withTopic(course.name)} ${course.term}학기에만 열립니다.`;
      // 편입하기 전 학기의 인정 학점은 과목을 적은 만큼 줄어들어서 자리를 막지 않는다
      const load = loadOf(semester) - (semester < view.entryAt ? view.plans[semester]!.free : 0) - (plans[semester]?.courseIds.includes(ignore ?? "") ? course.credits : 0);
      if (load + course.credits > limitOf(semester)) return `${withTopic(labelOf(semester))} ${limitOf(semester)}학점까지 담을 수 있습니다.`;
      return null;
    };
    const version = (prev: Saved, name: string): Version => ({
      id: `v${Date.now()}-${prev.versions.length}`,
      name: `${name} (${stamp()})`,
      savedAt: stamp(),
      firstCal: calIndex(calOf(0)),
      data: { studentId: prev.studentId, track1: prev.track1, entry: prev.entry, track2: prev.track2, minor: prev.minor, plans: prev.plans.map((p) => ({ ...p, courseIds: [...p.courseIds] })), extraCourses: prev.extraCourses },
    });
    /** 다닌 학기를 담은 값. 4-2에 다니면 조기졸업이 아니다. 표시를 남겨 두면 4-1로 되돌렸을 때 4-2에 담은 것이 숨는다 */
    const attend = (prev: Pick<Saved, "plans" | "current">, picked: AttendedSave) => {
      const next = withAttended(prev.plans, picked, lastWent(prev.plans, calOf, prev.current, calIndex(upcomingCalendar())));
      return { current: picked.current, anchor: picked.anchor, admission: picked.admission, plans: Math.max(prev.current, picked.current) > EARLY_AT ? withEarly(next, false) : next };
    };
    const withPlan = (prev: Saved, result: AutoPlanResult, map: (id: string) => string) => mergePlan(prev.plans, result, prev.current, REGULAR, map);
    /** 한 학기만 고친다 */
    const edit = (semester: number, fn: (p: SemesterPlan) => SemesterPlan) => update((prev) => ({ ...prev, plans: prev.plans.map((p, i) => (i === semester ? fn(p) : p)) }));
    const put = (p: SemesterPlan, id: string, season?: boolean): SemesterPlan =>
      season ? { ...p, season: { free: p.season?.free ?? 0, courseIds: [...(p.season?.courseIds ?? []), id] } } : { ...p, courseIds: [...p.courseIds, id] };
    const drop = (p: SemesterPlan, id: string): SemesterPlan => ({
      ...p,
      courseIds: p.courseIds.filter((x) => x !== id),
      season: p.season && { ...p.season, courseIds: p.season.courseIds.filter((x) => x !== id) },
    });
    /** 자동 설계가 채울 학기와 그 학기에 넣을 수 있는 학점. 학점교류로 잡아 둔 학점과 직접 적은 과목은 빼 둔다 */
    const openFrom = (start: number, v: PlanView = view) => Array.from({ length: Math.max(0, v.lastTerm + 1 - start) }, (_, k) => start + k).filter((i) => !isAbroad(plans[i]));
    const roomOf = (light: boolean, boost?: boolean) => (i: number) => {
      const cap = light ? Math.min(LIGHT_CAP, capOf(i)) : boostCap(view, i, boost);
      return Math.max(0, cap - (plans[i]?.away?.credits ?? 0) - sum(ownOf(i)));
    };
    /** 시작 학기에 담아 둔 것 가운데 그대로 둘 과목. 휴학으로 달력이 밀려 그 학기에 열리지 않게 된 과목은 다시 배정한다 */
    const keepable = (start: number) => (isAbroad(plans[start]) ? [] : mainOf(start).filter((c) => !isOwn(c.id) && (!c.term || c.term === calOf(start).term)));

    /** 트랙을 바꾼 뒤 남길 교육과정 밖 과목. 계획에 놓인 것만 남겨서 되돌린 트랙의 과목이 두 번 나오지 않게 한다 */
    const keepExtra = (prev: Saved, generals: Course[], next: SemesterPlan[]) => {
      const used = new Set(next.flatMap(idsOf));
      return [...prev.extraCourses.filter((e) => !generals.some((g) => g.id === e.id)), ...generals].filter((e) => used.has(e.id));
    };

    /** 놓여 있는 과목을 새 학번과 트랙 기준으로 다시 센다 */
    const recount = (prev: Saved, relabel: (placed: Course[]) => Course[]) => {
      const placed = prev.plans.map((p) => idsOf(p).flatMap((id) => byId.get(id) ?? []));
      const flat = placed.flat();
      const taken = relabel(flat);
      let k = 0;
      const plansNext = prev.plans.map((p, i) => {
        const ids = placed[i]!.map(() => taken[k++]!.id);
        const cut = p.courseIds.filter((id) => byId.has(id)).length;
        return { ...p, courseIds: ids.slice(0, cut), season: p.season && { ...p.season, courseIds: ids.slice(cut) } };
      });
      // 새로 일반선택이 된 과목과 트랙 자리가 바뀐 직접 입력 과목
      const generals = taken.filter((c, i) => c !== flat[i] && (isOwn(c.id) || (c.category === "일반선택" && !byId.has(c.id))));
      return { extraCourses: keepExtra(prev, generals, plansNext), plans: plansNext };
    };
    /** 제1트랙을 바꾼 뒤의 학생. 제2트랙이 그 트랙이었으면 제2트랙을 비운다 */
    const withTrack1 = (prev: Saved, trackId: string | null, entryId = prev.entry): Student => {
      const track1 = trackOf(trackId);
      return { ...student, track1, entry: entryOf(entryId, student.entryYear), track2: track1 && prev.track2 !== trackId ? trackOf(prev.track2) : undefined };
    };

    return {
      ...view,
      saved,
      courses,
      common,
      byId,

      keepable,
      planInput: (start, { light, keepStart, early = view.early, boost }) => {
        const keep = keepStart ? keepable(start).map((c) => c.id) : [];
        // 저장하지 않고 졸업 시기만 바꿔 설계해 볼 때는 바꾼 계획으로 센다
        const v = early === view.early ? view : planView({ student, byId, plans: withEarly(plans, early), current: saved.current, anchor: saved.anchor });
        return {
          // 직접 적어 넣은 과목은 taken에 들어 있어 다시 고르지 않는다
          courses: [...courses.filter((c) => !isOwn(c.id)), ...common],
          taken: v.settled(start),
          semesters: openFrom(start, v),
          regular: v.lastTerm + 1,
          termOf: (i) => calOf(i).term,
          capOf: roomOf(light, boost),
          req: REQ,
          hasTrack2: !!student.track2,
          interests: student.interests,
          prefer: preferTerm(student),
          pinned: keep.length ? { [start]: keep } : undefined,
        };
      },
      switchContext: (start, light) => ({
        student,
        taken: settled(start),
        done: plans.slice(0, start).reduce((acc, _, i) => acc + coursesOf(i).length, 0),
        startCourses: keepable(start),
        extraCourses: extras,
        start,
        semesters: openFrom(start),
        capOf: roomOf(light),
        regular: view.lastTerm + 1,
        termOf: (i) => calOf(i).term,
      }),

      addCourse: (semester, courseId, season) => {
        const course = byId.get(courseId);
        if (!course) return "과목을 찾지 못했습니다.";
        const why = blocked(semester, course, undefined, season);
        if (why) return why;
        edit(semester, (p) => put(p, courseId, season));
        return null;
      },
      addOwn: (semester, input, season) => {
        const course = ownCourse(input);
        if (!course.name) return "과목 이름을 입력합니다.";
        const why = blocked(semester, course, undefined, season);
        if (why) return why;
        update((prev) => ({ ...prev, extraCourses: [...prev.extraCourses, course], plans: prev.plans.map((p, i) => (i === semester ? put(p, course.id, season) : p)) }));
        return null;
      },
      importCourses: (entries, kept = false) => {
        const made: Course[] = [];
        const list = entries.map((e) => {
          const own = (e.own ?? []).map(ownCourse);
          made.push(...own);
          return { semester: e.semester, season: e.season, courses: [...e.courseIds.flatMap((id) => byId.get(id) ?? []), ...own] };
        });
        const { plans: next, added, gone } = placeAll(plans, list, (id) => byId.get(id)?.name ?? id, saved.current);
        if (added.length)
          update((prev) => ({
            ...prev,
            versions: kept ? prev.versions : [...prev.versions, version(prev, "과목 가져오기 전")],
            extraCourses: [...prev.extraCourses.filter((c) => !gone.includes(c.id)), ...made.filter((c) => added.includes(c))],
            plans: next,
          }));
        return added.length;
      },
      removeCourse: (semester, courseId) =>
        update((prev) => ({
          ...prev,
          extraCourses: isOwn(courseId) ? prev.extraCourses.filter((c) => c.id !== courseId) : prev.extraCourses,
          plans: prev.plans.map((p, i) => (i === semester ? drop(p, courseId) : p)),
        })),
      moveCourse: (courseId, from, to) => {
        const course = byId.get(courseId);
        if (!course || placedAt(courseId) !== from) return "과목을 찾지 못했습니다.";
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
      retake: (courseId, to, season, back) => {
        const course = byId.get(courseId);
        const spot = spotOf(courseId);
        if (!course || !spot || !plans[to]) return "과목을 찾지 못했습니다.";
        if (spot.semester === to && spot.season === !!season) return null;
        const why = back ? null : blocked(to, course, courseId, season);
        if (why) return why;
        update((prev) => ({ ...prev, plans: prev.plans.map((p, i) => (i === to ? put(drop(p, courseId), courseId, season) : drop(p, courseId))) }));
        return null;
      },
      setFree: (semester, credits, season) =>
        edit(semester, (p) => {
          const fit = (room: number) => Math.max(0, Math.min(credits, room));
          if (season) return { ...p, season: { courseIds: p.season?.courseIds ?? [], free: fit(SEASON_MAX - sum(seasonOf(semester))) } };
          return { ...p, free: fit(limitOf(semester) - (loadOf(semester) - p.free)) };
        }),
      setCap: (semester, cap) => edit(semester, (p) => ({ ...p, cap: cap === null || cap === REQ.baseCreditsPerSemester ? undefined : Math.max(1, Math.min(cap, RECORD_MAX)) })),
      setRest: (semester, rest) => edit(semester, (p) => ({ ...p, rest: rest && rest.n > 0 && semester > 0 ? rest : undefined })),
      setAway: (semesters, away) =>
        update((prev) => {
          let lost = false;
          const plans = prev.plans.map((p, i) => {
            if (!semesters.includes(i)) return p;
            if (i < prev.current || away?.kind !== "exchange" || isAbroad(p)) return { ...p, away: away ?? undefined };
            const kept = p.courseIds.filter(isOwn);
            lost ||= kept.length < p.courseIds.length || p.free > 0;
            return { ...p, courseIds: kept, free: 0, away };
          });
          return { ...prev, versions: lost ? [...prev.versions, version(prev, "교환학생 계획 전")] : prev.versions, plans };
        }),
      setSeason: (semester, on) =>
        update((prev) => {
          const gone = on ? [] : (prev.plans[semester]?.season?.courseIds ?? []).filter(isOwn);
          return {
            ...prev,
            extraCourses: prev.extraCourses.filter((c) => !gone.includes(c.id)),
            plans: prev.plans.map((p, i) => (i === semester ? { ...p, season: on ? (p.season ?? { courseIds: [], free: 0 }) : undefined } : p)),
          };
        }),
      setAttended: (picked) => update((prev) => ({ ...prev, ...attend(prev, picked) })),
      reopen: (input) =>
        update((prev) => {
          const entryYear = entryYearOf(input.studentId);
          const track1 = trackOf(input.track1);
          const next: Student = { studentId: input.studentId, entryYear, track1, track2: track1 && trackOf(input.track2), entry: entryOf(input.entry, entryYear), interests: input.interests, admission: input.attended ? input.attended.admission : prev.admission };
          const same = prev.studentId === input.studentId && prev.track1 === input.track1 && prev.track2 === input.track2 && prev.entry === input.entry;
          const counted = same ? {} : recount(prev, (placed) => relabelAll(placed, student, next, [...catalogOf(next), ...commonCourses(next)]));
          return {
            ...prev,
            ...counted,
            ...(input.attended && attend({ ...prev, ...counted }, input.attended)),
            studentId: input.studentId,
            track1: input.track1,
            entry: input.entry,
            track2: input.track1 ? input.track2 : null,
            minor: input.minor || undefined,
            interests: input.interests,
            versions: same ? prev.versions : [...prev.versions, version(prev, "학생 정보 변경 전")],
          };
        }),
      setAnchor: (cal) => update((prev) => ({ ...prev, anchor: cal })),
      setEarly: (on) =>
        update((prev) => {
          if (!on) return { ...prev, plans: withEarly(prev.plans, false) };
          const lost = prev.plans.some((p, i) => i > EARLY_AT && (isFilled(p) || p.rest || p.season));
          const plansNext = withEarly(prev.plans, true);
          return { ...prev, versions: lost ? [...prev.versions, version(prev, "조기졸업 계획 전")] : prev.versions, extraCourses: keepExtra(prev, [], plansNext), plans: plansNext };
        }),
      addSemester: () => update((prev) => (view.early || prev.plans.length >= REGULAR + MAX_EXTRA ? prev : { ...prev, plans: [...prev.plans, emptyTerm()] })),
      removeLastSemester: () => update((prev) => (prev.plans.length <= REGULAR ? prev : { ...prev, plans: prev.plans.slice(0, -1) })),
      clearFrom: (semester) =>
        update((prev) => ({
          ...prev,
          versions: [...prev.versions, version(prev, "비우기 전")],
          // 과목만 비운다. 휴학과 교환학생, 계절학기 칸은 일정이라 남긴다
          plans: prev.plans
            .slice(0, Math.max(REGULAR, semester))
            .map((p, i) => (i >= semester && !isAbroad(p) ? { ...p, courseIds: [], free: 0, season: p.season && { courseIds: [], free: 0 } } : p)),
        })),
      applyPlan: (result, opts) =>
        update((prev) => {
          const plansNext = designedPlans(prev.plans, result, prev.current, { early: view.early, ...opts }, view.early, view.ownOf);
          return { ...prev, versions: [...prev.versions, version(prev, "자동 설계 전")], extraCourses: keepExtra(prev, [], plansNext), plans: plansNext };
        }),
      applySwitch: (picked) =>
        update((prev) => {
          const plansNext = withPlan(prev, picked.final, (id) => picked.idMap.get(id) ?? id);
          return {
            ...prev,
            versions: [...prev.versions, version(prev, "제2트랙 변경 전")],
            track2: picked.ref.track.id,
            minor: picked.minor || undefined,
            extraCourses: keepExtra(prev, picked.generals, plansNext),
            plans: plansNext,
          };
        }),
      changeTrack2: (trackId) =>
        update((prev) => {
          if ((prev.track2 ?? null) === (trackId ?? null)) return prev;
          const { track1 } = student;
          if (!track1) return prev;
          const next = trackOf(trackId);
          // 같은 과목이 새 제2트랙에 있으면 인정하고 없으면 일반선택으로 남긴다.
          return {
            ...prev,
            ...recount(prev, (placed) => relabelTaken(placed, majorCourses(track1, 1), next ? majorCourses(next, 2) : []).taken),
            versions: [...prev.versions, version(prev, "제2트랙 변경 전")],
            track2: next ? next.track.id : null,
            minor: next ? prev.minor : undefined,
          };
        }),
      setMinor: (on) => update((prev) => ({ ...prev, minor: on || undefined })),
      changeTrack1: (trackId, entryId) =>
        update((prev) => {
          const next = withTrack1(prev, trackId, entryId);
          const entry = next.entry?.id;
          if ((!next.track1 && !next.entry) || (prev.track1 === trackId && prev.entry === entry)) return prev;
          return {
            ...prev,
            ...recount(prev, (placed) => relabelAll(placed, student, next, [...catalogOf(next), ...commonCourses(next)])),
            versions: [...prev.versions, version(prev, prev.track1 ? "제1트랙 변경 전" : "제1트랙 선택 전")],
            track1: next.track1?.track.id ?? null,
            entry,
            track2: next.track2?.track.id ?? null,
            minor: (next.track2 && canMinor(next) && prev.minor) || undefined,
          };
        }),
      previewTrack1: (trackId) => {
        const placed = plans.flatMap((p) => idsOf(p).flatMap((id) => byId.get(id) ?? []));
        const next = withTrack1(saved, trackId);
        const after = relabelAll(placed, student, next, [...catalogOf(next), ...commonCourses(next)]);
        return placed.map((from, i) => ({ from, to: after[i]! }));
      },
      applyFirstYear: (terms) =>
        update((prev) => {
          const plansNext = prev.plans.map((p, i) => {
            const t = terms.find((x) => x.semester === i);
            return t ? { ...p, courseIds: t.courseIds } : p;
          });
          return { ...prev, versions: [...prev.versions, version(prev, "1학년 설계 전")], extraCourses: keepExtra(prev, [], plansNext), plans: plansNext };
        }),
      setInterests: (interests) => update((prev) => ({ ...prev, interests })),
      setPoints: (points) => update((prev) => ({ ...prev, school: { ...prev.school, points: points ? { ...points, at: todayOf() } : undefined } })),
      setRecord: (record) => update((prev) => ({ ...prev, school: { ...prev.school, record: record ? { ...record, at: todayOf() } : undefined } })),
      saveVersion: (name) => update((prev) => ({ ...prev, versions: [...prev.versions, version(prev, name)] })),
      restoreVersion: (id) =>
        update((prev) => {
          const v = prev.versions.find((x) => x.id === id);
          if (!v) return prev;
          const back = { ...prev, versions: [...prev.versions, version(prev, "되돌리기 전")], ...v.data, entry: v.data.entry ?? undefined, minor: v.data.minor ?? undefined };
          if (v.firstCal === undefined) return back;
          // 휴학이 다르면 같은 달력 학기가 다른 학년이다. 되돌린 설계에서 지금 다니는 학기를 다시 찾는다
          const cals = v.data.plans.slice(0, REGULAR).map((_, i, list) => v.firstCal! + i + list.slice(1, i + 1).reduce((acc, p) => acc + (p.rest?.n ?? 0), 0));
          const was = calIndex(calOf(prev.current));
          const here = Math.min(was, calIndex(upcomingCalendar()));
          const found = cals.findIndex((c) => c >= here);
          const current = cals[prev.current] === was ? prev.current : found < 0 ? REGULAR - 1 : found;
          return { ...back, plans: current > EARLY_AT ? withEarly(back.plans, false) : back.plans, current, anchor: calFrom(cals[current]!) };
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
          entry: input.entry,
          track2: input.track1 ? input.track2 : null,
          minor: input.minor || undefined,
          interests: input.interests,
          current: input.attended.current,
          anchor: input.attended.anchor,
          admission: input.attended.admission,
          plans: withAttended(plans ?? emptyPlans(), input.attended),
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
  if (!root) throw new Error("AppProvider 밖에서 부름");
  return root;
}

/** 설정을 마친 뒤의 화면에서 쓴다 */
export function useApp(): App {
  const { app } = useRoot();
  if (!app) throw new Error("학생 정보가 아직 없음");
  return app;
}
