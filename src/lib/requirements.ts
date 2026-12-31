import { soloOf } from "../data/entries";
import { normName } from "../data/hansung";
import type { Course, Student } from "../types";

// 학번별 졸업요건. 2026-2 「수강신청 안내 및 학업이수가이드」와 「개인별 교육과정 이수 현황 조회」 화면 기준.
// 실제 서비스에서는 backend CHECK 엔진이 학번별 요건 버전을 내려준다.

export interface RequirementSpec {
  version: string;
  totalCredits: number;
  extraPoints: number;
  baseCreditsPerSemester: number;
  maxCreditsPerSemester: number;
  major: { basic: number; required: number; total: number };
  /** 제2트랙 없이 학과나 전공 하나로 졸업하는 심화전공인지 (data/entries의 soloOf). major가 그 기준으로 바뀌어 있다 */
  solo?: boolean;
  liberalBasic: { group: string; label: string; need: number }[];
  liberalAreas: string[];
  liberalAreaMin: number;
  liberalAreaCredits: { min: number; max: number };
  /** 앱의 계산과 다른 점. 있으면 이 버전은 근사치로 계산한다 */
  note?: string;
}

const AREAS = ["예술과 스포츠", "인문학적 상상력", "사회과학적 상상력", "과학기술 상상력", "융합적 상상력"];

const SPEC_19_23: RequirementSpec = {
  version: "19~23학번",
  totalCredits: 130,
  extraPoints: 800,
  baseCreditsPerSemester: 18,
  maxCreditsPerSemester: 21,
  major: { basic: 3, required: 15, total: 39 },
  liberalBasic: [
    { group: "사고와표현", label: "사고와표현", need: 2 },
    { group: "코딩", label: "코딩 첫걸음 / AI와 SW기초", need: 2 },
    { group: "영어독해작문", label: "영어 독해/작문", need: 2 },
    { group: "영어청취회화", label: "영어 청취/회화", need: 2 },
  ],
  liberalAreas: AREAS,
  liberalAreaMin: 3,
  liberalAreaCredits: { min: 7, max: 9 },
};

const SPEC_24: RequirementSpec = {
  ...SPEC_19_23,
  version: "24학번 이후",
  liberalBasic: [
    { group: "사고와표현", label: "사고와 표현", need: 3 },
    { group: "영어독해작문", label: "영어커뮤니케이션 독해·작문", need: 2 },
    { group: "영어청취회화", label: "영어커뮤니케이션 청취·회화", need: 2 },
    { group: "코딩", label: "AI와 SW기초", need: 3 },
    { group: "이마기난스", label: "한성 이마기난스", need: 3 },
  ],
  liberalAreaMin: 4,
  liberalAreaCredits: { min: 15, max: 15 },
};

// 18학번 이전은 교양 요건의 묶음이 달라서 19~23학번 구조로 어림잡고 실제 숫자는 note로 알린다.
// 근거: 2026-2 학업이수가이드 19쪽(17·18학번), 21쪽(16학번), 22쪽(15학번 이전), 25쪽(16학번 이전 트랙제 전공)
const OLD_LIBERAL = "앱은 19~23학번 구조로 계산하므로 학사운영팀 확인이 필요합니다.";

const SPEC_16_18: RequirementSpec = {
  ...SPEC_19_23,
  version: "16~18학번",
  note: `16~18학번은 교양 요건이 다릅니다. 17·18학번은 교양필수 16학점에 교양 합계 22학점 이상이고 16학번은 교양필수 12학점에 교양 합계 24학점 이상입니다. 16학번의 트랙 전공은 이수구분과 상관없이 39학점씩입니다. ${OLD_LIBERAL}`,
};

const SPEC_15: RequirementSpec = {
  ...SPEC_19_23,
  version: "15학번 이전",
  totalCredits: 140,
  extraPoints: 0,
  baseCreditsPerSemester: 20,
  maxCreditsPerSemester: 23,
  note: `15학번 이전은 교양 요건이 다릅니다. 교양필수와 교양 합계는 10~15학번 10학점과 22학점, 06~09학번 12학점과 24학점, 05학번 이전 8학점과 19학점 이상입니다. 트랙 전공은 이수구분과 상관없이 39학점씩입니다. ${OLD_LIBERAL}`,
};

export function specFor(entryYear: number): RequirementSpec {
  const yy = entryYear % 100;
  if (yy <= 15) return SPEC_15;
  if (yy <= 18) return SPEC_16_18;
  if (yy <= 23) return SPEC_19_23;
  return SPEC_24;
}

/** 학번 앞 두 자리 → 입학년도 */
export const entryYearOf = (studentId: string) => 2000 + Number(studentId.slice(0, 2));

/** 지금 로그인한 학생에게 적용 중인 요건. 로그인할 때 학번으로 바꾼다. */
export const REQ: RequirementSpec = { ...SPEC_19_23 };

/** 요건을 정하는 학생의 값 */
export type ReqStudent = Pick<Student, "entryYear" | "track1" | "track2" | "entry">;

/** 교양을 따로 정한 단과대학에서 실제로 채워야 하는 것. 계산은 다른 단과대학과 같은 구조로 한다 */
function collegeNote({ entryYear, track1, entry }: ReqStudent): string | undefined {
  const ask = "앱은 다른 단과대학과 같은 교양 구조로 계산하므로 학사운영팀 확인이 필요합니다.";
  const late = entryYear % 100 >= 24;
  // 2026-2 학업이수가이드 16쪽. 24학번 이후 기준 안에 실려 있고 그 전 학번의 표는 없다
  if (track1 ? track1.college === "글로벌인재대학" : entry?.id === "글로벌")
    return late
      ? `글로벌인재대학은 교양 요건이 다릅니다. 교양필수는 한국어 4과목과 대학생활 길라잡이로 13학점, 선택필수교양은 3개 영역 이상에서 15학점, 교양 합계는 31학점 이상입니다. ${ask}`
      : `글로벌인재대학은 교양 요건이 다릅니다. 이수가이드에는 24학번 이후 기준만 있습니다. ${ask}`;
  // 2026-2 수강신청 책자 122쪽 「미래플러스 교양안내」
  if (track1?.college === "미래플러스대학")
    return late
      ? `미래플러스대학은 교양 요건이 다릅니다. 교양필수 13학점과 대학 자체 교양 5과목 15학점이 필수이고 교양 합계는 31학점 이상입니다. ${ask}`
      : `미래플러스대학은 교양 요건이 다릅니다. 사고와 표현 1과목, 영어 2과목, 대학 자체 교양 18학점이 필수이고 교양 합계는 28학점 이상입니다. ${ask}`;
  return undefined;
}

/** 편입한 학년마다 채워야 하는 비교과 포인트 (2026-2 학업이수가이드 35쪽) */
const TRANSFER_POINTS: Record<number, number> = { 2: 600, 3: 400, 4: 200 };

/** freeEntry는 한성 이마기난스 대신 AI+X 전공탐색을 듣는 학생이다 (data/curriculum의 takesFreeEntry). 학점은 같고 이름만 다르다 */
export function applyRequirementVersion(who: number | ReqStudent, admission?: import("../types").Admission, freeEntry = false) {
  REQ.note = undefined;
  REQ.solo = undefined;
  Object.assign(REQ, structuredClone(specFor(typeof who === "number" ? who : who.entryYear)));
  const solo = typeof who === "number" ? null : soloOf(who);
  if (solo) Object.assign(REQ, { major: solo, solo: true });
  const own = typeof who === "number" ? undefined : collegeNote(who);
  if (own) REQ.note = own;
  if (freeEntry) for (const g of REQ.liberalBasic) if (g.group === "이마기난스") g.label = "AI+X 전공탐색";
  if (!admission) return;
  // 편입생 졸업요건 (한성대 졸업 안내, 2026-2 학업이수가이드 28쪽과 35쪽). 15학번 이전 기준은 비교과 요건이 없다
  // 일반편입: 본교 4학기 이상 등록, 인정+취득 130학점, 비교과 2학년 편입 600pt · 3학년 편입 400pt · 4학년 편입 200pt
  // 학사편입: 본교 4학기 이상 등록, 취득 65학점(전공 39 + 자유선택 26, 15학번 이전은 39 + 31로 70), 비교과 400pt, 교양 이수 의무 없음
  const old = REQ.extraPoints === 0;
  if (admission.kind === "일반편입") {
    if (!old) REQ.extraPoints = TRANSFER_POINTS[admission.transferGrade ?? 3] ?? 400;
    REQ.note = `${admission.transferGrade ?? 3}학년 일반편입 기준입니다. 편입 전 인정학점은 학과 학점인정 결과에 따라 다릅니다.`;
  }
  if (admission.kind === "학사편입") {
    if (!old) REQ.extraPoints = 400;
    REQ.liberalBasic = [];
    REQ.liberalAreaMin = 0;
    REQ.liberalAreaCredits = { ...REQ.liberalAreaCredits, min: 0 };
    REQ.note = `학사편입 기준: 본교에서 전공 39학점과 자유선택 ${old ? 31 : 26}학점을 더해 ${old ? 70 : 65}학점 이상 취득. 교양 이수 의무 없음. 비교과 ${old ? "요건 없음" : "400포인트"}.`;
  }
  if (admission.kind === "미래플러스") {
    REQ.note = "미래플러스대학(성인학습자) 기준: 130학점·800pt에 학과별 졸업작품·논문 요건이 더해집니다. " + (own ?? "교양은 대학 자체 개설 과목으로 이수합니다.");
  }
}

/** 다른 학번의 기준으로 한 번 계산한다. 끝나면 지금 학생의 기준으로 되돌린다 */
export function withRequirement<T>(who: number | ReqStudent, run: () => T, freeEntry = false): T {
  const keep = { note: undefined, solo: undefined, ...structuredClone(REQ) };
  applyRequirementVersion(who, undefined, freeEntry);
  try {
    return run();
  } finally {
    Object.assign(REQ, keep);
  }
}

export interface Progress {
  have: number;
  need: number;
}

export interface TrackProgress {
  basic: Progress;
  required: Progress;
  total: Progress;
}

export interface RequirementStatus {
  liberalBasic: (Progress & { label: string })[];
  liberalBasicTotal: Progress;
  areas: { name: string; credits: number }[];
  areaCount: Progress;
  areaCredits: Progress;
  /** 제1트랙을 정하지 않았으면 null. 전공기초로 담은 과목은 졸업학점에만 센다 */
  track1: TrackProgress | null;
  track2: TrackProgress | null;
  majorTotal: Progress;
  totalCredits: Progress;
  extraPoints: Progress;
}

export const isMet = (p: Progress) => p.have >= p.need;

const sum = (courses: Course[]) => courses.reduce((acc, c) => acc + c.credits, 0);

function trackProgress(courses: Course[], slot: 1 | 2): TrackProgress {
  const mine = courses.filter((c) => c.trackSlot === slot);
  return {
    basic: { have: sum(mine.filter((c) => c.category === "전공기초")), need: REQ.major.basic },
    required: { have: sum(mine.filter((c) => c.category === "전공필수")), need: REQ.major.required },
    total: { have: sum(mine), need: REQ.major.total },
  };
}

export function evaluate(courses: Course[], points: number, hasTrack2: boolean, hasTrack1 = true): RequirementStatus {
  const liberalBasic = REQ.liberalBasic.map((r) => ({
    label: r.label,
    have: sum(courses.filter((c) => c.category === "필수교양" && c.group === r.group)),
    need: r.need,
  }));
  const areas = REQ.liberalAreas.map((name) => ({
    name,
    credits: sum(courses.filter((c) => c.category === "선택필수교양" && c.group === name)),
  }));
  const track1 = hasTrack1 ? trackProgress(courses, 1) : null;
  const track2 = hasTrack2 ? trackProgress(courses, 2) : null;

  return {
    liberalBasic,
    liberalBasicTotal: {
      have: liberalBasic.reduce((acc, r) => acc + Math.min(r.have, r.need), 0),
      need: REQ.liberalBasic.reduce((acc, r) => acc + r.need, 0),
    },
    areas,
    areaCount: { have: areas.filter((a) => a.credits > 0).length, need: REQ.liberalAreaMin },
    areaCredits: { have: areas.reduce((acc, a) => acc + a.credits, 0), need: REQ.liberalAreaCredits.min },
    track1,
    track2,
    majorTotal: { have: (track1?.total.have ?? 0) + (track2?.total.have ?? 0), need: REQ.major.total * (REQ.solo ? 1 : 2) },
    totalCredits: { have: sum(courses), need: REQ.totalCredits },
    extraPoints: { have: points, need: REQ.extraPoints },
  };
}

/** 학번 앞 두 자리로 적용할 졸업요건 버전 이름을 고른다. */
export const requirementVersion = (entryYear: number) => specFor(entryYear).version;

/* ───────── 이름으로 알아보는 필수교양 ───────── */

/** 이름만으로 어느 필수교양인지 분명한 과목. 지금은 열리지 않는 옛 이름까지 넣는다 */
const BASIC_NAMES: [RegExp, string][] = [
  [/^사고와표현/, "사고와표현"],
  [/^(?:문제해결을위한코딩|코딩첫걸음|AI와SW기초|소프트웨어의이해)/i, "코딩"],
  [/^영어커뮤니케이션.*(?:독해|작문)/, "영어독해작문"],
  [/^영어커뮤니케이션.*(?:청취|회화)/, "영어청취회화"],
];
/** 그 이름의 과목이 채우는 필수교양 묶음. 적용 중인 요건에 없는 묶음이면 undefined */
export const basicGroupOf = (name: string): string | undefined => {
  const key = normName(name);
  const group = BASIC_NAMES.find(([re]) => re.test(key))?.[1];
  return REQ.liberalBasic.some((g) => g.group === group) ? group : undefined;
};
/**
 * 직접 적은 과목이 필수교양이면 이수구분을 바로잡는다. 일반선택이나 「해당 없음」으로 적어도 들은 필수교양이다.
 * 그대로 두면 자동 설계가 이미 들은 필수교양을 다시 넣는다
 */
export function asBasic(c: Course): Course {
  if (c.trackSlot || (c.category !== "일반선택" && c.category !== "필수교양") || (c.group && REQ.liberalBasic.some((g) => g.group === c.group))) return c;
  const group = basicGroupOf(c.name);
  return group ? { ...c, category: "필수교양", group } : c;
}
