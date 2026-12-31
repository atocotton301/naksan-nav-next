// 졸업요건 계산이 2026-2 「수강신청 안내 및 학업이수가이드」와 맞는지 본다. npm run check:rules
import highsLoader from "highs";
import { buildCatalog, commonCourses, sharedTrack2Courses } from "../src/data/curriculum";
import { autoPlan, type LpSolver } from "../src/lib/autoPlan";
import { requirementItems } from "../src/lib/chartData";
import { planView, REGULAR } from "../src/lib/planView";
import { applyRequirementVersion, asBasic, basicGroupOf, evaluate, isMet, placeBasics, REQ, transferCredits, withRequirement } from "../src/lib/requirements";
import { decodeShare, encodeShare, viewOfShare, type SharedRoadmap } from "../src/lib/share";
import { emptyTerm } from "../src/lib/termPlan";
import { TRACKS } from "../src/state/store";
import type { Admission, Category, Course, Student } from "../src/types";

let bad = 0;
const is = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) === JSON.stringify(want)) return;
  bad++;
  console.log(`X ${name}\n  나온 값 ${JSON.stringify(got)}\n  맞는 값 ${JSON.stringify(want)}`);
};
const course = (name: string, credits: number, category: Category, more: Partial<Course> = {}): Course => ({ id: `own:${name}`, name, credits, category, grade: 0, tags: [], ...more });

/* ───────── 직접 적은 필수교양 ───────── */

applyRequirementVersion(2022);
// 이수구분을 일반선택이나 「해당 없음」으로 적어도 들은 필수교양이다
for (const category of ["일반선택", "필수교양"] as const) {
  is(`${category}으로 적은 코딩`, asBasic(course("문제해결을 위한 코딩", 2, category)).group, "코딩");
  is(`${category}으로 적은 사고와표현`, asBasic(course("사고와표현(읽기와 쓰기)", 2, category)).group, "사고와표현");
}
is("이름에 낱말만 겹치는 과목", [basicGroupOf("일본어회화"), basicGroupOf("코딩과 예술"), basicGroupOf("시나리오 작문 연습")], [undefined, undefined, undefined]);
is("전공은 그대로", asBasic(course("소프트웨어의 이해", 3, "전공기초", { trackSlot: 1 })).category, "전공기초");
is("고른 묶음은 그대로", asBasic(course("사고와 표현", 3, "필수교양", { group: "코딩" })).group, "코딩");
{
  const taken = [course("문제해결을 위한 코딩", 2, "일반선택"), course("사고와표현", 2, "일반선택")].map(asBasic);
  const { liberalBasic } = evaluate(taken, 0, false, true);
  is("두 묶음이 찬다", liberalBasic.filter((r) => r.have >= r.need).length, 2);
}
applyRequirementVersion(2015);
is("그 학번의 요건에 없는 묶음으로는 세지 않는다", REQ.liberalBasic.some((g) => g.group === "이마기난스"), false);

/* ───────── 학번마다의 숫자 (2026-2 학업이수가이드 15~25쪽) ───────── */

const ref = (name: string) => TRACKS.find((r) => r.track.name === name)!;
const who = (entryYear: number, track1: string, track2?: string, admission?: Admission): Student => ({ studentId: String(entryYear % 100), entryYear, track1: ref(track1), track2: track2 ? ref(track2) : undefined, interests: ["인공지능"], admission });
/** 졸업학점, 비교과, 학기 한도, 전공(기초/필수/합계), 필수교양 합, 선택필수교양 학점과 분야 수, 교양 합계 */
const numbers = () =>
  [REQ.totalCredits, REQ.extraPoints, `${REQ.baseCreditsPerSemester}~${REQ.maxCreditsPerSemester}`, `${REQ.major.basic}/${REQ.major.required}/${REQ.major.total}`, REQ.liberalBasic.reduce((a, g) => a + g.need, 0), REQ.liberalAreaCredits.min, REQ.liberalAreaMin, REQ.liberalTotal].join(" ");
const spec = (s: Student) => withRequirement(s, numbers);
const two = (y: number) => who(y, "빅데이터트랙", "웹공학트랙");
is("24학번부터", [2024, 2026].map((y) => spec(two(y))), ["130 800 18~21 3/15/39 13 15 4 31", "130 800 18~21 3/15/39 13 15 4 31"]);
is("19~23학번", [2019, 2023].map((y) => spec(two(y))), ["130 800 18~21 3/15/39 8 7 3 28", "130 800 18~21 3/15/39 8 7 3 28"]);
is("17·18학번", [2017, 2018].map((y) => spec(two(y))), ["130 800 18~21 3/15/39 16 0 0 22", "130 800 18~21 3/15/39 16 0 0 22"]);
is("16학번", spec(two(2016)), "130 800 18~21 0/0/39 12 0 0 24");
is("10~15학번", [2010, 2015].map((y) => spec(two(y))), ["140 0 20~23 0/0/39 10 0 0 22", "140 0 20~23 0/0/39 10 0 0 22"]);
is("06~09학번", spec(two(2009)), "140 0 20~23 0/0/39 12 0 0 24");
is("05학번 이전", spec(two(2005)), "140 0 20~23 0/0/39 8 0 0 19");
const DEPT = "융합행정학과";
is("심화전공", [2025, 2018, 2016].map((y) => withRequirement(who(y, DEPT), () => [REQ.solo, REQ.major.basic, REQ.major.required, REQ.major.total].join(" "))), ["심화전공 3 15 78", "심화전공 3 15 78", "심화전공 0 0 78"]);
// 융합전공Ⅱ: 본 전공 57학점과 부전공 21학점 (25쪽)
{
  const minor = (y: number, t1: string, t2: string | undefined = "웹공학트랙", admission?: Admission) => withRequirement({ ...who(y, t1, t2, admission), minor: true }, () => [REQ.major, REQ.minor].map((m) => (m ? `${m.basic}/${m.required}/${m.total}` : "")).join(" "));
  is("융합전공Ⅱ", [2025, 2017, 2016].map((y) => minor(y, "AI응용학과")), ["3/15/57 3/12/21", "3/15/57 3/12/21", "0/0/57 0/0/21"]);
  is("트랙 학생과 학사편입생은 부전공으로 나누지 않는다", [minor(2025, "빅데이터트랙"), minor(2025, "AI응용학과", "웹공학트랙", { kind: "학사편입", transferGrade: 3 })], ["3/15/39 ", "3/15/39 "]);
  is("제2트랙이 없으면 심화전공이다", withRequirement({ ...who(2025, "AI응용학과"), minor: true }, () => [REQ.solo, REQ.major.total, REQ.minor ?? null]), ["심화전공", 78, null]);
  is("전공 합계", withRequirement({ ...who(2025, "AI응용학과", "웹공학트랙"), minor: true }, () => evaluate([], 0, true).majorTotal.need), 78);
}
is("글로벌인재대학 24학번부터", withRequirement(who(2025, "SW융합학과"), () => [numbers(), REQ.liberalCore?.need, REQ.liberalBasic.length]), ["130 800 18~21 3/15/78 13 15 3 31", 9, 5]);
is("미래플러스대학", [2025, 2022].map((y) => withRequirement(who(y, DEPT), () => [REQ.liberalBasic.reduce((a, g) => a + g.need, 0), REQ.liberalAreaCredits.min, REQ.liberalAreaMin, REQ.liberalTotal].join(" "))), ["13 15 0 31", "6 18 0 28"]);
const general = (transferGrade: 2 | 3): Admission => ({ kind: "일반편입", transferGrade });
const bachelor: Admission = { kind: "학사편입", transferGrade: 3 };
is("일반편입 인정 학점", [transferCredits(who(2025, "빅데이터트랙", undefined, general(3))), transferCredits(who(2025, "빅데이터트랙", undefined, general(2))), transferCredits(who(2014, "빅데이터트랙", undefined, general(3))), transferCredits(who(2025, "빅데이터트랙", undefined, bachelor))], [65, 32, 70, 0]);
is("일반편입 16학번 이전의 단일전공", withRequirement(who(2016, "빅데이터트랙", undefined, general(3)), () => [REQ.solo, REQ.major.basic, REQ.major.required, REQ.major.total, REQ.totalCredits, REQ.extraPoints].join(" ")), "단일전공 6 12 72 130 400");
is("학사편입", [2025, 2016, 2014].map((y) => spec(who(y, "빅데이터트랙", undefined, bachelor))), ["65 400 18~21 3/15/39 0 0 0 0", "65 400 18~21 0/0/39 0 0 0 0", "70 0 20~23 0/0/39 0 0 0 0"]);
applyRequirementVersion(2024);
is("앞 학생의 기준이 남지 않는다", (applyRequirementVersion(who(2025, "SW융합학과")), applyRequirementVersion(2018), applyRequirementVersion(2024), [REQ.solo, REQ.note, REQ.liberalCore, REQ.liberalSwaps].filter(Boolean)), []);

/* ───────── 없어진 필수교양을 대신하는 과목 ───────── */

applyRequirementVersion(2017);
{
  const own = (name: string, credits: number, category: Category, group?: string) => course(name, credits, category, { group });
  const imagine = own("한성 이마기난스", 3, "필수교양", "이노베이터");
  const film = own("영화로 보는 사회이슈", 3, "선택필수교양", "융합적 상상력");
  is("한 과목은 한 묶음만 채운다", [...placeBasics([imagine]).values()], ["이노베이터"]);
  is("두 묶음을 채울 수 있는 과목은 모자란 쪽에 센다", placeBasics([imagine, film]).get(imagine), "디자인");
  const s = evaluate([own("삶과 꿈", 3, "선택필수교양", "인문학적 상상력"), own("20대의 심리학", 3, "선택필수교양", "인문학적 상상력")], 0, true, true);
  is("삶과 꿈은 한 번만 필요하다", [s.liberalBasicTotal.have, s.liberalTotal.have], [2, 6]);
  const t = evaluate([own("일반교양 과목", 3, "일반선택", "일반교양"), own("일반선택 과목", 3, "일반선택")], 0, true, true);
  is("18학번 이전은 일반선택을 교양 합계에 세지 않는다", t.liberalTotal.have, 3);
}
applyRequirementVersion(2014);
is("옛 이름의 영어와 컴퓨터", [basicGroupOf("대학영어Ⅰ"), basicGroupOf("영어커뮤니케이션B"), basicGroupOf("대학과 지성"), basicGroupOf("컴퓨터와 인터넷개론")], ["영어독해작문", "영어청취회화", "대학과지성", undefined]);

/* ───────── 편입생의 계획 ───────── */

{
  const s = who(2025, "빅데이터트랙", "웹공학트랙", general(3));
  const { courses } = buildCatalog(s);
  const byId = new Map(courses.map((c) => [c.id, c]));
  const major = courses.find((c) => c.category === "전공기초" && c.trackSlot === 1)!;
  const view = (ids: string[]) => withRequirement(s, () => planView({ student: s, byId, plans: Array.from({ length: REGULAR }, (_, i) => ({ ...emptyTerm(), courseIds: i === 0 ? ids : [] })), current: 4, anchor: { year: 2025, term: 1 } }));
  is("인정 학점을 네 학기에 고르게 놓는다", view([]).plans.map((p) => p.free), [17, 16, 16, 16, 0, 0, 0, 0]);
  is("인정받은 과목을 적어도 합은 그대로다", [view([]).statusDone.totalCredits.have, view([major.id]).statusDone.totalCredits.have, view([major.id]).statusDone.track1!.basic.have], [65, 65, major.credits]);
  const share: SharedRoadmap = { id: "", entry: 25, track1: s.track1!.track.id, track2: s.track2!.track.id, current: 4, firstCal: 2023 * 2, plans: view([]).plans, admission: s.admission, extra: [], name: "", note: "" };
  const back = decodeShare(encodeShare(share))!;
  is("공유 주소에 편입 구분이 남는다", [back.admission, viewOfShare(back).statusDone.totalCredits.have], [general(3), 65]);
  const dept: SharedRoadmap = { ...share, track1: "AI응용학과", admission: undefined, minor: true, plans: Array.from({ length: REGULAR }, emptyTerm) };
  is("공유 주소에 부전공이 남는다", [dept, { ...dept, admission: general(3) }].map((x) => decodeShare(encodeShare(x))!).map((x) => [x.minor, x.admission?.kind ?? "", viewOfShare(x).statusDone.track2!.total.need]), [[true, "", 21], [true, "일반편입", 21]]);
  is("신입학은 예전 주소와 같다", decodeShare(encodeShare({ ...share, admission: undefined }))!.admission, undefined);
}

/* ───────── 학번과 편입 구분마다 자동 설계가 요건을 채우는지 ───────── */

const highs = (await highsLoader()) as unknown as LpSolver;
const cases: [string, Student][] = [
  ["24학번", two(2024)],
  ["22학번", two(2022)],
  ["18학번", two(2018)],
  ["16학번", two(2016)],
  ["15학번", two(2015)],
  ["18학번 심화전공", who(2018, "SW융합학과")],
  ["글로벌인재대학 25학번", who(2025, "SW융합학과")],
  ["융합전공Ⅱ 25학번", { ...who(2025, "AI응용학과", "웹공학트랙"), minor: true }],
  ["융합전공Ⅱ 22학번", { ...who(2022, DEPT, "빅데이터트랙"), minor: true }],
  ["융합전공Ⅱ 16학번", { ...who(2016, "AI응용학과", "빅데이터트랙"), minor: true }],
  ["미래플러스 25학번", who(2025, DEPT)],
  ["미래플러스 22학번", who(2022, DEPT)],
  ["일반편입 3학년", who(2025, "빅데이터트랙", "웹공학트랙", general(3))],
  ["학사편입", who(2025, "빅데이터트랙", undefined, bachelor)],
];
for (const [name, s] of cases)
  withRequirement(s, () => {
    const start = s.admission ? 4 : 0;
    const courses = [...buildCatalog(s).courses, ...sharedTrack2Courses(s), ...commonCourses(s)];
    const byId = new Map(courses.map((c) => [c.id, c]));
    const empty = planView({ student: s, byId, plans: Array.from({ length: REGULAR }, emptyTerm), current: start });
    const r = autoPlan({ courses, taken: empty.settled(start), semesters: Array.from({ length: REGULAR - start }, (_, i) => start + i), termOf: (i) => ((i % 2) + 1) as 1 | 2, capOf: () => REQ.baseCreditsPerSemester, req: REQ, hasTrack2: !!s.track2, interests: s.interests }, highs);
    const plans = Array.from({ length: REGULAR }, (_, i) => {
      const t = r.semesters.find((x) => x.semester === i);
      return { ...emptyTerm(), courseIds: t?.courseIds ?? [], free: t?.free ?? 0 };
    });
    const v = planView({ student: s, byId, plans, current: start });
    const items = requirementItems(v);
    const lack = items.filter((it) => it.verdict === "lack").map((it) => `${it.fullLabel} ${it.lack}`);
    // 설계가 채웠다고 하면 학업 현황도 채운 것으로 세어야 한다
    if (r.ok) is(`${name}: 설계와 학업 현황이 같다`, [lack, isMet(v.statusPlan.liberalTotal)], [[], true]);
    const basics = v.plans.flatMap((_, i) => v.coursesOf(i)).filter((c) => placeBasics([c]).size > 0 || c.category === "필수교양");
    console.log(`${r.ok ? "-" : "!"} ${name}: ${v.statusPlan.totalCredits.have}학점, ${r.ms}ms${r.ok ? "" : `, 모자람 ${r.shortfalls.map((x) => `${x.label} ${x.short}${x.unit}(${x.cause})`).join(", ")}`} | 필수교양 ${basics.map((c) => c.name).join(", ")}`);
  });

console.log(bad ? `\n틀린 곳 ${bad}` : "\n모두 맞음");
process.exit(bad ? 1 : 0);
