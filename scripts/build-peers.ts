// 예시 로드맵(src/data/peers.ts)을 만든다. 실행: npm run build:peers
// 실제 졸업생 자료가 아니다. 트랙 조합과 관심 분야를 정해 자동 설계(lib/autoPlan.ts)로 짜고, 졸업요건을 모두 채운 것만 남긴다.
import { writeFileSync } from "node:fs";
import highsLoader from "highs";
import { buildCatalog, sharedTrack2Courses } from "../src/data/curriculum";
import { COLLEGES } from "../src/data/majors";
import { autoPlan, type LpSolver } from "../src/lib/autoPlan";
import { applyRequirementVersion, evaluate, isMet, REQ } from "../src/lib/requirements";
import type { Course, Family, TrackRef } from "../src/types";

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

/** 2027년 1학기를 지금으로 본다. 22학번과 23학번은 정규 학기를 마쳤다 */
const nowOf = (entry: number) => Math.min(8, (2027 - 2000 - entry) * 2);

async function main() {
  const solver = (await highsLoader()) as unknown as LpSolver;
  const rows: string[] = [];
  let dropped = 0;
  const seen = new Set<string>();
  for (const { entry, a, b, tags } of wants()) {
    const entryYear = 2000 + entry;
    applyRequirementVersion(entryYear);
    const student = { track1: a, track2: b ?? undefined, entryYear };
    const courses: Course[] = [...buildCatalog(student).courses, ...sharedTrack2Courses(student)];
    const result = autoPlan(
      { courses, taken: [], semesters: [0, 1, 2, 3, 4, 5, 6, 7], termOf: (i) => ((i % 2) + 1) as 1 | 2, capOf: () => REQ.baseCreditsPerSemester, req: REQ, hasTrack2: !!b, interests: tags },
      solver,
    );
    const byId = new Map(courses.map((c) => [c.id, c]));
    const placed = result.semesters.flatMap((s) => s.courseIds.flatMap((id) => byId.get(id) ?? []));
    const free: Course = { id: "free", name: "자유 선택", category: "일반선택", credits: result.freeCredits, grade: 0, tags: [], professorId: "" };
    const st = evaluate([...placed, free], 0, !!b);
    const t = [st.track1, ...(st.track2 ? [st.track2] : [])].flatMap((x) => [x.basic, x.required, x.total]);
    const ok = result.ok && [st.liberalBasicTotal, st.areaCount, st.areaCredits, st.totalCredits, ...t].every(isMet);
    const row = JSON.stringify([entry, a.track.id, b?.track.id ?? null, nowOf(entry), tags, result.semesters.map((s) => [s.free, ...s.courseIds])]);
    // 개설 과목 자료가 없어서 데모 과목으로 채운 트랙은 예시로 쓰지 않는다
    const demo = placed.some((c) => c.trackSlot && c.source === "sample");
    if (!ok || demo || seen.has(row)) {
      dropped++;
      continue;
    }
    seen.add(row);
    rows.push(row);
  }
  const text = `// 자동으로 만든 파일. 손으로 고치지 않는다. 만들기: npm run build:peers
// 실제 학생이나 졸업생의 기록이 아니다. 트랙 조합마다 자동 설계로 짜서 졸업요건을 모두 채운 예시 로드맵이다.
/** [입학년도 두 자리, 제1트랙, 제2트랙, 지금 학기, 관심 분야, 학기별 [자유 선택 학점, ...과목 id]] */
export type PeerRow = [number, string, string | null, number, string[], [number, ...string[]][]];
export const PEER_ROWS = [
${rows.map((r) => `  ${r},`).join("\n")}
] as unknown as PeerRow[];
`;
  writeFileSync("src/data/peers.ts", text);
  console.log(`예시 ${rows.length}개, 요건을 못 채워 뺀 것 ${dropped}개, ${Math.round(text.length / 1024)}KB`);
}
void main();
