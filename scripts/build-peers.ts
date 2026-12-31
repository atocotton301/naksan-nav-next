// 예시 로드맵(src/data/peers.ts)을 만든다. 실행: npm run build:peers
// 실제 졸업생 자료가 아니다. 트랙 조합과 관심 분야를 정해 자동 설계(lib/autoPlan.ts)로 짜고, 졸업요건을 모두 채운 것만 남긴다.
import { writeFileSync } from "node:fs";
import highsLoader from "highs";
import { buildCatalog, majorCourses, sharedTrack2Courses } from "../src/data/curriculum";
import { normName } from "../src/data/hansung";
import { COLLEGES } from "../src/data/majors";
import type { PeerMore } from "../src/data/peers";
import { autoPlan, type LpSolver } from "../src/lib/autoPlan";
import { planView } from "../src/lib/planView";
import { applyRequirementVersion, isMet, REQ, specFor } from "../src/lib/requirements";
import { emptyTerm, isAbroad, type SemesterPlan } from "../src/lib/termPlan";
import { scheduleIssues } from "../src/lib/termRules";
import type { Category, Family, Student, TrackRef } from "../src/types";

const refs: TrackRef[] = COLLEGES.flatMap((c) => c.units.flatMap((u) => u.tracks.filter((t) => !t.disabled).map((track) => ({ college: c.name, unit: u.name, track }))));
const ref = (id: string) => refs.find((r) => r.track.id === id)!;

/** 계열마다 관심 분야 둘. 예시를 두 갈래로 다르게 짠다 */
const TAGS: Record<Family, [string[], string[]]> = {
  ai: [["인공지능", "데이터분석", "클라우드"], ["웹개발", "인공지능", "창업"]],
  cs: [["웹개발", "클라우드", "데이터분석"], ["앱개발", "게임", "메타버스"]],
  security: [["보안", "클라우드", "법"], ["보안", "인공지능", "웹개발"]],
  design: [["디자인", "UXUI", "브랜딩"], ["디자인", "마케팅", "미술"]],
  media: [["영상", "애니메이션", "게임"], ["영상", "글쓰기", "문화콘텐츠"]],
  fashion: [["패션", "브랜딩", "마케팅"], ["패션", "디자인", "미술"]],
  beauty: [["뷰티", "브랜딩", "마케팅"], ["뷰티", "창업", "경영전략"]],
  business: [["경영전략", "마케팅", "창업"], ["무역", "회계", "글로벌"]],
  econ: [["금융투자", "회계", "데이터분석"], ["금융투자", "경영전략", "무역"]],
  public: [["공공정책", "법", "도시"], ["부동산", "도시", "법"]],
  humanities: [["언어", "문화콘텐츠", "글쓰기"], ["역사", "큐레이션", "교육"]],
  fineart: [["미술", "큐레이션", "디자인"], ["미술", "문화콘텐츠", "교육"]],
  dance: [["공연예술", "문화콘텐츠", "교육"], ["공연예술", "심리", "글로벌"]],
  engineering: [["로봇", "반도체", "인공지능"], ["반도체", "창업", "환경"]],
  industrial: [["데이터분석", "경영전략", "인공지능"], ["환경", "창업", "데이터분석"]],
};

interface Want {
  entry: number;
  a: TrackRef;
  b: TrackRef | null;
  tags: string[];
  /** 휴학, 교환학생, 계절학기 */
  more?: PeerMore[];
}

function wants(): Want[] {
  const out: Want[] = [];
  // 자주 찾을 조합은 학번마다 하나씩 둔다
  for (const [a, b] of [
    ["AI응용학과", "기계시스템디자인트랙"],
    ["빅데이터트랙", "웹공학트랙"],
  ] as const)
    [22, 23, 24, 25, 26].forEach((entry, i) => out.push({ entry, a: ref(a), b: ref(b), tags: TAGS[ref(i % 2 ? b : a).track.family][i % 2 ? 1 : 0] }));
  // 트랙마다 같은 단과대학의 다음 트랙과 묶어 두 학번. 그래서 모든 트랙이 네 번 안팎으로 나온다
  for (const college of new Set(refs.map((r) => r.college))) {
    const list = refs.filter((r) => r.college === college);
    list.forEach((a, i) => {
      const b = list.length > 1 ? list[(i + 1) % list.length]! : null;
      const n = refs.indexOf(a);
      out.push({ entry: 22 + (n % 5), a, b, tags: TAGS[a.track.family][0] });
      out.push({ entry: 22 + ((n + 3) % 5), a, b, tags: TAGS[(b ?? a).track.family][1] });
    });
  }
  return out;
}

/**
 * 일정이 든 예시. 규정(lib/termRules)에 맞는 것만 둔다: 교환학생은 4학기를 마친 뒤 학기당 18학점까지, 일반휴학은 한 번에 2학기, 계절학기는 6학점까지다.
 * 계절학기에 어떤 과목이 열리는지는 자료가 없어서 자유 선택 학점으로만 둔다
 */
const SCHEDULED: [number, string, string, PeerMore[]][] = [
  [22, "역사콘텐츠트랙", "영상·애니메이션디자인트랙", [[5, 0, ["exchange", 15], 0]]],
  [25, "패션디자인트랙", "글로벌비즈니스트랙", [[5, 0, ["exchange", 18], 0]]],
  [24, "영미언어정보트랙", "국제무역트랙", [[3, 0, 0, 3], [5, 0, ["exchange", 15], 0]]],
  [22, "모바일소프트웨어트랙", "UX/UI디자인트랙", [[4, [4, "army"], 0, 0]]],
  [23, "미래모빌리티학과", "전자트랙", [[4, [2, "leave"], 0, 0], [5, 0, 0, 3]]],
  [24, "문학문화콘텐츠학과", "미디어디자인트랙", [[2, 0, 0, 3], [5, 0, 0, 3]]],
  [22, "뷰티디자인매니지먼트학과", "기업경영트랙", [[6, [2, "leave"], 0, 0]]],
  [23, "디지털콘텐츠·가상현실트랙", "게임그래픽디자인트랙", [[3, 0, 0, 3], [6, [2, "leave"], 0, 0]]],
  [25, "역사문화큐레이션트랙", "동양화전공", [[2, 0, 0, 3], [5, 0, 0, 3]]],
];

/** 2027년 1학기를 지금으로 본다. 휴학을 하지 않은 22학번과 23학번은 정규 학기를 마쳤다 */
function nowOf(entry: number, plans: SemesterPlan[]): number {
  const passed = (2027 - 2000 - entry) * 2;
  let rests = 0;
  const left = plans.findIndex((p, i) => i + (rests += p.rest?.n ?? 0) >= passed);
  return left < 0 ? plans.length : left;
}

/** 이 트랙의 진짜 개설 과목으로 채울 수 있는 전공기초, 전공필수, 전공 합계 학점. 이름이 같은 과목은 한 번만 센다 */
function offered(ref: TrackRef): [number, number, number] {
  const list = [...new Map(majorCourses(ref, 1).flatMap((c) => (c.source === "sample" ? [] : [[normName(c.name), c]]))).values()];
  const of = (category?: Category) => list.reduce((acc, c) => acc + (!category || c.category === category ? c.credits : 0), 0);
  return [of("전공기초"), of("전공필수"), of()];
}

async function main() {
  const solver = (await highsLoader()) as unknown as LpSolver;
  const rows = new Set<string>();
  const count = new Map<string, number>();
  let dropped = 0;

  /** 자동 설계로 짜서 졸업요건을 모두 채우면 넣는다. 못 넣으면 까닭을 돌려준다 */
  const add = ({ entry, a, b, tags, more = [] }: Want): string | null => {
    const entryYear = 2000 + entry;
    const student: Student = { studentId: String(entry), track1: a, track2: b ?? undefined, entryYear, interests: tags };
    applyRequirementVersion(student);
    const courses = [...buildCatalog(student).courses, ...sharedTrack2Courses(student)];
    const byId = new Map(courses.map((c) => [c.id, c]));
    const view = (plans: SemesterPlan[], current = 0) => planView({ student, byId, plans, current, firstCal: entryYear * 2 });
    const plans = Array.from({ length: 8 }, emptyTerm);
    for (const [i, rest, away, season] of more)
      Object.assign(plans[i]!, rest && { rest: { n: rest[0], kind: rest[1] } }, away && { away: { kind: away[0], credits: away[1] } }, season && { season: { courseIds: [], free: season } });
    const base = view(plans);
    const issues = scheduleIssues(base);
    if (issues.length) return issues.map((x) => x.text).join(" ");
    const result = autoPlan(
      {
        courses,
        taken: base.settled(0),
        semesters: plans.map((_, i) => i).filter((i) => !isAbroad(plans[i])),
        termOf: (i) => base.calOf(i).term,
        capOf: () => REQ.baseCreditsPerSemester,
        req: REQ,
        hasTrack2: !!b,
        interests: tags,
      },
      solver,
    );
    for (const s of result.semesters) Object.assign(plans[s.semester]!, { courseIds: s.courseIds, free: s.free });
    const st = view(plans).statusPlan;
    const t = [st.track1, ...(st.track2 ? [st.track2] : [])].flatMap((x) => [x.basic, x.required, x.total]);
    if (!result.ok || ![st.liberalBasicTotal, st.areaCount, st.areaCredits, st.areaCore, st.liberalTotal, st.totalCredits, ...t].every(isMet)) return result.shortfalls.map((s) => `${s.label} ${s.short}${s.unit} 부족`).join(", ");
    // 개설 과목 자료가 없어서 데모 과목으로 채운 트랙은 예시로 쓰지 않는다
    if (plans.some((p) => p.courseIds.some((id) => byId.get(id)?.trackSlot && byId.get(id)?.source === "sample"))) return "개설 과목 자료 없음";
    const row = JSON.stringify([entry, a.track.id, b?.track.id ?? null, nowOf(entry, plans), tags, plans.map((p) => [p.free, ...p.courseIds]), ...(more.length ? [more] : [])]);
    if (rows.has(row)) return "같은 예시가 있음";
    rows.add(row);
    for (const r of [a, b]) if (r) count.set(r.track.id, (count.get(r.track.id) ?? 0) + 1);
    return null;
  };

  for (const w of wants()) if (add(w)) dropped++;

  // 위에서 두 개를 못 채운 트랙은 가까운 트랙(같은 학부, 같은 단과대학, 같은 계열)부터 짝을 바꿔 본다. 번호가 밀리지 않게 새 예시는 뒤에 붙인다
  const spec = specFor(2025).major;
  const major = [spec.basic, spec.required, spec.total];
  const able = (r: TrackRef) => offered(r).every((n, i) => n >= major[i]!);
  for (const a of refs.filter(able)) {
    const near = (r: TrackRef) => (r.unit === a.unit ? 3 : r.college === a.college ? 2 : r.track.family === a.track.family ? 1 : 0);
    const mates = refs.filter((r) => r !== a && able(r)).sort((x, y) => near(y) - near(x));
    for (const b of mates) {
      const n = count.get(a.track.id) ?? 0;
      if (n >= 2) break;
      add({ entry: n ? 24 : 25, a, b, tags: TAGS[a.track.family][n ? 1 : 0] });
    }
  }
  for (const [entry, a, b, more] of SCHEDULED) {
    const why = add({ entry, a: ref(a), b: ref(b), tags: TAGS[ref(a).track.family][0], more });
    if (why) console.log(`일정 예시를 넣지 못함: ${entry} ${a} + ${b}. ${why}`);
  }

  const none = refs.filter((r) => !count.get(r.track.id)).map((r) => [r.track.id, offered(r)] as const);
  const text = `// 자동으로 만든 파일. 손으로 고치지 않는다. 만들기: npm run build:peers
// 실제 학생이나 졸업생의 기록이 아니다. 트랙 조합마다 자동 설계로 짜서 졸업요건을 모두 채운 예시 로드맵이다.
import type { AwayKind, RestKind } from "../lib/termPlan";

/** 학기에 붙는 일정: [학기, 바로 앞의 휴학, 다른 학교에서 인정받는 학점, 뒤 방학의 계절학기 자유 선택 학점]. 없는 것은 0 */
export type PeerMore = [semester: number, rest: 0 | [n: number, kind: RestKind], away: 0 | [kind: AwayKind, credits: number], season: number];
/** [입학년도 두 자리, 제1트랙, 제2트랙, 지금 학기, 관심 분야, 학기별 [자유 선택 학점, ...과목 id], 일정] */
export type PeerRow = [number, string, string | null, number, string[], [number, ...string[]][], PeerMore[]?];
export const PEER_ROWS = [
${[...rows].map((r) => `  ${r},`).join("\n")}
] as unknown as PeerRow[];

/** 예시가 없는 트랙과 2026학년도 개설 과목 자료에 있는 전공 학점 [전공기초, 전공필수, 전공 합계]. 졸업요건에 모자라서 예시를 만들지 못했다 */
export const PEER_NONE: Record<string, [basic: number, required: number, total: number]> = {
${none.map(([id, n]) => `  ${JSON.stringify(id)}: [${n.join(", ")}],`).join("\n")}
};
`;
  writeFileSync("src/data/peers.ts", text);
  console.log(`예시 ${rows.size}개, 요건을 못 채워 뺀 조합 ${dropped}개, ${Math.round(Buffer.byteLength(text) / 1024)}KB`);
  console.log(`예시가 하나뿐인 트랙: ${refs.filter((r) => count.get(r.track.id) === 1).map((r) => r.track.id).join(", ") || "없음"}`);
  for (const [id, n] of none) console.log(`예시 없음: ${id} (개설 과목의 전공기초 ${n[0]}, 전공필수 ${n[1]}, 합계 ${n[2]}학점)`);
}
void main();
