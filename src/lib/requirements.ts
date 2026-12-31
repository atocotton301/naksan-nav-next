import { liberalSide, minorOf, soloOf, type MajorNeed } from "../data/entries";
import { normName } from "../data/hansung";
import type { Admission, Course, Student } from "../types";

// 학번별 졸업요건. 2026-2 「수강신청 안내 및 학업이수가이드」와 「개인별 교육과정 이수 현황 조회」 화면 기준.
// 실제 서비스에서는 backend CHECK 엔진이 학번별 요건 버전을 내려준다.

export interface RequirementSpec {
  version: string;
  totalCredits: number;
  extraPoints: number;
  baseCreditsPerSemester: number;
  maxCreditsPerSemester: number;
  /** 전공 하나의 기준. 제2트랙도 같다 */
  major: MajorNeed;
  /** 제2트랙을 부전공으로 들을 때 제2트랙의 기준 (융합전공Ⅱ). 이때 major는 본 전공의 기준이다 */
  minor?: MajorNeed;
  /** 제2트랙 없이 한 곳의 전공으로 졸업하는지 (data/entries의 soloOf). major가 그 기준으로 바뀌어 있고 값은 「심화전공」 같은 이름이다 */
  solo?: string;
  liberalBasic: { group: string; label: string; need: number }[];
  /** 이수구분이나 이름이 달라도 필수교양 묶음을 채우는 과목. 없어진 필수교양을 대신하는 과목이 있는 학번에만 있다 */
  liberalSwaps?: [name: RegExp, group: string][];
  liberalAreas: string[];
  liberalAreaMin: number;
  liberalAreaCredits: { min: number; max: number };
  /** 선택필수교양 가운데 한 분야에서 꼭 들어야 하는 학점 */
  liberalCore?: { area: string; need: number };
  /** 필수교양과 선택필수교양, 일반교양을 더해 채워야 하는 학점 */
  liberalTotal: number;
  /** 교양 합계에 일반선택까지 세는지. 19학번부터 「일반교양 및 일반선택」을 자율로 채운다. 그 전 학번은 교양만 센다 */
  liberalOpen: boolean;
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
  liberalTotal: 28,
  liberalOpen: true,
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
  liberalTotal: 31,
};

// 18학번 이전은 필수교양의 묶음이 다르고 분야별 기준이 없다. 필수교양 밖의 교양은 어느 과목이든 합계만 채운다.
// 없어진 필수교양은 가이드가 정한 과목으로 대신한다. 한 과목은 한 묶음만 채운다.
// 근거: 2026-2 학업이수가이드 19~20쪽(17·18학번), 21쪽(16학번), 22쪽(15학번 이전), 25쪽(16학번 이전 전공)
const G = {
  think: { group: "사고와표현", label: "사고와 표현 Ⅰ·Ⅱ", need: 4 },
  read: { group: "영어독해작문", label: "영어 독해/작문", need: 2 },
  talk: { group: "영어청취회화", label: "영어 청취/회화", need: 2 },
  code: { group: "코딩", label: "소프트웨어의 이해", need: 2 },
  imagine: { group: "이노베이터", label: "상상력이노베이터", need: 2 },
  design: { group: "디자인", label: "디자인", need: 2 },
  dream: { group: "삶과꿈", label: "삶과 꿈", need: 2 },
  wisdom: { group: "대학과지성", label: "대학과 지성", need: 2 },
  computer: { group: "컴퓨터", label: "컴퓨터와 인터넷개론", need: 2 },
};
const SWAP_THINK: [RegExp, string] = [/^(?:사고와표현|융복합적사고와글쓰기|성찰을위한자기서사|논리적사고와토의토론|교양인을위한세상읽기)/, "사고와표현"];
const SWAP_CODE: [RegExp, string] = [/^(?:소프트웨어의이해|문제해결을위한코딩|AI와SW기초)/, "코딩"];
const SWAP_DESIGN: [RegExp, string] = [/^(?:디자인$|한성이마기난스|생성형AI와디자인씽킹|생각을디자인하는디자인씽킹|디자인씽킹)/, "디자인"];
const old = (version: string, liberalTotal: number, liberalBasic: RequirementSpec["liberalBasic"], liberalSwaps: [RegExp, string][], more: Partial<RequirementSpec> = {}): RequirementSpec => ({
  ...SPEC_19_23,
  version,
  liberalBasic,
  liberalSwaps,
  liberalAreaMin: 0,
  liberalAreaCredits: { min: 0, max: 0 },
  liberalTotal,
  liberalOpen: false,
  ...more,
});
const OLD_TRACK = { major: { basic: 0, required: 0, total: 39 } };
const OLD_140 = { ...OLD_TRACK, totalCredits: 140, extraPoints: 0, baseCreditsPerSemester: 20, maxCreditsPerSemester: 23 };
const SWAP_WISDOM: [RegExp, string] = [/^(?:대학과지성|삶과꿈|영화로보는사회이슈)/, "대학과지성"];
const SWAP_COMPUTER: [RegExp, string] = [/^(?:컴퓨터와인터넷개론|컴퓨터와ICT기술의이해)/, "컴퓨터"];

const SPEC_17_18 = old("17·18학번", 22, [G.imagine, G.think, G.read, G.talk, G.code, G.design, G.dream], [[/^(?:상상력이노베이터|한성이마기난스|영화로보는사회이슈)/, "이노베이터"], SWAP_THINK, SWAP_CODE, SWAP_DESIGN, [/^(?:삶과꿈|20대의심리학)/, "삶과꿈"]]);
const SPEC_16 = old("16학번", 24, [G.think, G.read, G.talk, G.code, G.design], [SWAP_THINK, SWAP_CODE, SWAP_DESIGN], OLD_TRACK);
const SPEC_10_15 = old("10~15학번", 22, [G.think, G.read, G.talk, G.wisdom], [SWAP_THINK, SWAP_WISDOM], OLD_140);
const SPEC_06_09 = old("06~09학번", 24, [G.think, G.read, G.talk, G.wisdom, G.computer], [SWAP_THINK, SWAP_WISDOM, SWAP_COMPUTER], OLD_140);
const SPEC_05 = old("05학번 이전", 19, [{ ...G.think, label: "사고와 표현", need: 2 }, G.read, G.talk, G.computer], [SWAP_THINK, SWAP_COMPUTER], OLD_140);

export function specFor(entryYear: number): RequirementSpec {
  const yy = entryYear % 100;
  if (yy <= 5) return SPEC_05;
  if (yy <= 9) return SPEC_06_09;
  if (yy <= 15) return SPEC_10_15;
  if (yy <= 16) return SPEC_16;
  if (yy <= 18) return SPEC_17_18;
  if (yy <= 23) return SPEC_19_23;
  return SPEC_24;
}

/** 학번 앞 두 자리 → 입학년도 */
export const entryYearOf = (studentId: string) => 2000 + Number(studentId.slice(0, 2));

/** 지금 로그인한 학생에게 적용 중인 요건. 로그인할 때 학번으로 바꾼다. */
export const REQ: RequirementSpec = { ...SPEC_19_23 };

/** 요건을 정하는 학생의 값 */
export type ReqStudent = Pick<Student, "entryYear" | "track1" | "track2" | "entry" | "admission" | "minor">;

/** 글로벌인재대학의 한국어 집중 과목과 미래플러스대학의 자체 교양을 세는 선택필수교양 분야 */
export const KOREAN_AREA = "한국어 집중 과목";
export const PLUS_AREA = "대학 자체 교양";

/** 교양 교육과정이 따로 있는 단과대학의 기준. 기준표가 없는 학번은 note로 알린다 */
function collegeSpec(who: ReqStudent): Partial<RequirementSpec> | undefined {
  const side = liberalSide(who);
  const yy = who.entryYear % 100;
  // 2026-2 학업이수가이드 16쪽. 24학번 이후 기준 안에 실려 있고 그 전 학번의 표는 없다
  if (side === "global") {
    if (yy < 24) return { note: "글로벌인재대학은 교양 요건이 다릅니다. 이수가이드에는 24학번 이후 기준만 있어 다른 단과대학의 기준으로 계산하므로 학사운영팀 확인이 필요합니다." };
    return {
      liberalBasic: [
        { group: "한국어작문", label: "창의적 사고와 한국어 작문", need: 3 },
        { group: "한국어청취", label: "학술적 소통을 위한 한국어 청취", need: 3 },
        { group: "한국어독해", label: "비판적 사고와 한국어 독해", need: 3 },
        { group: "한국어토론", label: "한국어 발표와 토론", need: 3 },
        { group: "길라잡이", label: "유학생을 위한 대학생활 길라잡이", need: 1 },
      ],
      liberalAreas: [...AREAS, KOREAN_AREA],
      liberalAreaMin: 3,
      liberalCore: { area: KOREAN_AREA, need: 9 },
      note: "글로벌인재대학의 한국어트랙 기준입니다. 영어트랙은 들어야 하는 교양 과목이 따로 정해져 있어 학사운영팀 확인이 필요합니다.",
    };
  }
  // 2026-2 수강신청 책자 122~123쪽 「미래플러스 교양안내」
  if (side === "plus") {
    if (yy < 19) return { note: "미래플러스대학은 교양 요건이 다릅니다. 책자에는 24학번부터와 그 전으로만 나뉘어 있어 학사운영팀 확인이 필요합니다." };
    const own = { liberalAreas: [PLUS_AREA], liberalAreaMin: 0 };
    if (yy >= 24) return own;
    return { ...own, liberalBasic: SPEC_19_23.liberalBasic.filter((g) => g.group !== "코딩"), liberalAreaCredits: { min: 18, max: 18 } };
  }
  return undefined;
}

/** 편입한 학년마다 채워야 하는 비교과 포인트 (2026-2 학업이수가이드 35쪽) */
const TRANSFER_POINTS: Record<number, number> = { 2: 600, 3: 400, 4: 200 };
/** 편입한 학기 앞에 비어 있는 학기 수. 신입학이면 0이다 */
export const baseOf = (admission?: Admission) => (admission?.kind === "일반편입" || admission?.kind === "학사편입" ? ((admission.transferGrade ?? 3) - 1) * 2 : 0);
/**
 * 일반편입생이 전적 대학에서 인정받는 학점. 3학년 편입은 졸업학점의 절반(65, 15학번 이전 70)이고 정원외 2학년 편입은 4분의 1까지다.
 * 근거: 2026-2 학업이수가이드 28쪽, 학사운영규정 제26조의2 제1항. 학사편입생은 본교에서 들은 학점만 센다
 */
export function transferCredits({ entryYear, admission }: Pick<Student, "entryYear" | "admission">): number {
  if (admission?.kind !== "일반편입") return 0;
  return Math.floor(specFor(entryYear).totalCredits / (admission.transferGrade === 2 ? 4 : 2));
}

/** freeEntry는 한성 이마기난스 대신 AI+X 전공탐색을 듣는 학생이다 (data/curriculum의 takesFreeEntry). 학점은 같고 이름만 다르다 */
export function applyRequirementVersion(who: number | ReqStudent, freeEntry = false) {
  // 앞 학생에게만 있던 값이 남지 않게 지운다
  for (const key of ["note", "solo", "minor", "liberalSwaps", "liberalCore"] as const) REQ[key] = undefined;
  Object.assign(REQ, structuredClone(specFor(typeof who === "number" ? who : who.entryYear)));
  if (typeof who === "number") return;
  const solo = soloOf(who);
  if (solo) Object.assign(REQ, { major: { basic: solo.basic, required: solo.required, total: solo.total }, solo: solo.name });
  const two = minorOf(who);
  if (two) Object.assign(REQ, { major: two.main, minor: two.minor });
  Object.assign(REQ, structuredClone(collegeSpec(who)));
  if (freeEntry) for (const g of REQ.liberalBasic) if (g.group === "이마기난스") g.label = "AI+X 전공탐색";
  // 편입생 졸업요건 (2026-2 학업이수가이드 28쪽과 35쪽). 15학번 이전 기준은 비교과 요건이 없다
  const { admission } = who;
  if (admission?.kind !== "일반편입" && admission?.kind !== "학사편입") return;
  const grade = admission.transferGrade ?? 3;
  if (REQ.extraPoints > 0) REQ.extraPoints = TRANSFER_POINTS[grade] ?? 400;
  if (admission.kind === "일반편입") {
    REQ.note = `${grade}학년 일반편입 기준입니다. 전적 대학에서 인정받은 ${transferCredits(who)}학점을 편입하기 전 학기에 넣었습니다. 전공이나 교양으로 인정받은 과목은 그 학기에 직접 입력하면 요건에 셉니다.`;
    return;
  }
  // 학사편입: 본교에서 전공 39학점과 자유선택 26학점(15학번 이전 31학점). 교양을 따로 정하지 않는다
  const total = REQ.totalCredits / 2;
  Object.assign(REQ, { totalCredits: total, liberalBasic: [], liberalSwaps: undefined, liberalAreaMin: 0, liberalAreaCredits: { min: 0, max: 0 }, liberalCore: undefined, liberalTotal: 0 });
  REQ.note = `학사편입 기준입니다. 본교에서 전공 39학점과 자유선택 ${total - 39}학점을 더해 ${total}학점 이상 듣습니다. 트랙은 하나만 골라도 됩니다.`;
}

/** 다른 학번의 기준으로 한 번 계산한다. 끝나면 지금 학생의 기준으로 되돌린다 */
export function withRequirement<T>(who: number | ReqStudent, run: () => T, freeEntry = false): T {
  const keep = { note: undefined, solo: undefined, minor: undefined, liberalSwaps: undefined, liberalCore: undefined, ...structuredClone(REQ) };
  applyRequirementVersion(who, freeEntry);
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
  /** 한 분야에서 꼭 들어야 하는 학점 (글로벌인재대학의 한국어 집중 과목). 없으면 need가 0이다 */
  areaCore: Progress & { name: string };
  /** 교양 합계 */
  liberalTotal: Progress;
  /** 제1트랙을 정하지 않았으면 null. 전공기초로 담은 과목은 졸업학점에만 센다 */
  track1: TrackProgress | null;
  track2: TrackProgress | null;
  majorTotal: Progress;
  totalCredits: Progress;
  extraPoints: Progress;
}

export const isMet = (p: Progress) => p.have >= p.need;

const sum = (courses: Course[]) => courses.reduce((acc, c) => acc + c.credits, 0);

/** 그 자리(제1트랙, 제2트랙)의 전공 기준. 제2트랙이 부전공이면 다르다 */
export const majorOf = (slot: 1 | 2, req: RequirementSpec = REQ): MajorNeed => (slot === 2 && req.minor) || req.major;

function trackProgress(courses: Course[], slot: 1 | 2): TrackProgress {
  const need = majorOf(slot);
  const mine = courses.filter((c) => c.trackSlot === slot);
  return {
    basic: { have: sum(mine.filter((c) => c.category === "전공기초")), need: need.basic },
    required: { have: sum(mine.filter((c) => c.category === "전공필수")), need: need.required },
    total: { have: sum(mine), need: need.total },
  };
}

/* ───────── 교양을 세는 규칙. 학업 현황과 자동 설계가 같이 쓴다 ───────── */

/** 그 과목이 채울 수 있는 필수교양 묶음. 앞의 것부터 채운다 */
export function basicGroups(c: Course, req: RequirementSpec = REQ): string[] {
  if (c.trackSlot) return [];
  const key = normName(c.name);
  const swaps = (req.liberalSwaps ?? []).filter(([re]) => re.test(key)).map(([, group]) => group);
  const own = c.category === "필수교양" && c.group ? [c.group] : [];
  return [...new Set([...own, ...swaps])].filter((group) => req.liberalBasic.some((g) => g.group === group));
}
/** 과목마다 채우는 필수교양 묶음. 두 묶음을 채울 수 있는 과목은 아직 모자란 쪽에 센다 */
export function placeBasics(courses: Course[], req: RequirementSpec = REQ): Map<Course, string> {
  const have = new Map<string, number>();
  const out = new Map<Course, string>();
  const list = courses.map((c) => ({ c, groups: basicGroups(c, req) })).filter((x) => x.groups.length > 0);
  for (const { c, groups } of list.sort((a, b) => a.groups.length - b.groups.length)) {
    const short = (group: string) => (have.get(group) ?? 0) < req.liberalBasic.find((g) => g.group === group)!.need;
    const group = groups.find(short) ?? groups[0]!;
    have.set(group, (have.get(group) ?? 0) + c.credits);
    out.set(c, group);
  }
  return out;
}
/** 일반선택으로 담은 과목 가운데 일반교양. 18학번 이전은 교양 합계에 이것까지만 센다 */
export const GENERAL_LIBERAL = "일반교양";
/** 교양 합계에 세는 과목인지 */
export const isLiberal = (c: Course, req: RequirementSpec = REQ) =>
  !c.trackSlot && (c.category === "필수교양" || c.category === "선택필수교양" || (c.category === "일반선택" && (req.liberalOpen || c.group === GENERAL_LIBERAL)));

export function evaluate(courses: Course[], points: number, hasTrack2: boolean, hasTrack1 = true): RequirementStatus {
  const basics = placeBasics(courses);
  const liberalBasic = REQ.liberalBasic.map((r) => ({
    label: r.label,
    have: sum(courses.filter((c) => basics.get(c) === r.group)),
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
    areaCore: { name: REQ.liberalCore?.area ?? "", have: areas.find((a) => a.name === REQ.liberalCore?.area)?.credits ?? 0, need: REQ.liberalCore?.need ?? 0 },
    liberalTotal: { have: sum(courses.filter((c) => isLiberal(c))), need: REQ.liberalTotal },
    track1,
    track2,
    majorTotal: { have: (track1?.total.have ?? 0) + (track2?.total.have ?? 0), need: REQ.major.total + (REQ.solo ? 0 : majorOf(2).total) },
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
  // 옛 이름. 가이드 22쪽의 동일과목 (A와 Ⅰ이 독해/작문, B와 Ⅱ가 청취/회화)
  [/^(?:영어커뮤니케이션A|(?:대학)?영어Ⅰ)$/, "영어독해작문"],
  [/^(?:영어커뮤니케이션B|(?:대학)?영어Ⅱ)$/, "영어청취회화"],
  [/^창의적사고와한국어작문/, "한국어작문"],
  [/^학술적소통을위한한국어청취/, "한국어청취"],
  [/^비판적사고와한국어독해/, "한국어독해"],
  [/^한국어발표와토론/, "한국어토론"],
  [/^유학생을위한대학생활길라잡이/, "길라잡이"],
];
/** 그 이름의 과목이 채우는 필수교양 묶음. 적용 중인 요건에 없는 묶음이면 undefined */
export const basicGroupOf = (name: string): string | undefined => {
  const key = normName(name);
  return [...BASIC_NAMES, ...(REQ.liberalSwaps ?? [])].find(([re, group]) => re.test(key) && REQ.liberalBasic.some((g) => g.group === group))?.[1];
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
