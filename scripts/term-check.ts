// 학기 한 칸에 더한 것(한도, 휴학, 교환학생, 학점교류, 계절학기, 조기졸업)이 달력과 학점, 자동 설계, 공유 주소에서 맞게 도는지 본다. 실행: npm run check:terms
import highsLoader from "highs";
import { buildCatalog, sharedTrack2Courses } from "../src/data/curriculum";
import { COLLEGES } from "../src/data/majors";
import { planToGraduate, type AutoPlanInput, type LpSolver } from "../src/lib/autoPlan";
import { planView, REGULAR } from "../src/lib/planView";
import { applyRequirementVersion, REQ } from "../src/lib/requirements";
import { decodeShare, encodeShare, shareOf, viewOfShare, type SharedRoadmap } from "../src/lib/share";
import { cutByEarly, EARLY_AT, emptyTerm, isAbroad, lowerCaps, mergePlan, raiseCaps, withEarly, type SemesterPlan } from "../src/lib/termPlan";
import { capNote, scheduleIssues } from "../src/lib/termRules";
import type { Course, Student, TrackRef } from "../src/types";

let bad = 0;
const same = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? "  맞음" : "✗ 틀림"}  ${name}${ok ? "" : `  받은 값 ${JSON.stringify(got)}  바라는 값 ${JSON.stringify(want)}`}`);
};

const refs: TrackRef[] = COLLEGES.flatMap((c) => c.units.flatMap((u) => u.tracks.filter((t) => !t.disabled).map((track) => ({ college: c.name, unit: u.name, track }))));
const ref = (id: string) => refs.find((r) => r.track.id === id)!;
const student: Student = { studentId: "2491234", entryYear: 2024, track1: ref("빅데이터트랙"), track2: ref("웹공학트랙"), interests: ["데이터분석"] };
applyRequirementVersion(2024);
const catalog = [...buildCatalog(student).courses, ...sharedTrack2Courses(student)];
const own: Course = { id: "my-1", name: "옛 과목", category: "전공선택", credits: 3, trackSlot: 1, grade: 0, tags: [], source: "own" };
const byId = new Map([...catalog, own].map((c) => [c.id, c]));
const view = (plans: SemesterPlan[], current: number, anchor?: { year: number; term: 1 | 2 }) => planView({ student, byId, plans, current, anchor });
const terms = (n = REGULAR) => Array.from({ length: n }, emptyTerm);
const cal = (v: ReturnType<typeof view>, i: number) => `${v.calOf(i).year}-${v.calOf(i).term}`;

console.log("달력");
{
  const p = terms();
  same("휴학이 없으면 1-1부터 이어진다", [0, 1, 7].map((i) => cal(view(p, 3, { year: 2025, term: 2 }), i)), ["2024-1", "2024-2", "2027-2"]);
  p[5] = { ...p[5]!, rest: { n: 3, kind: "army" } };
  const v = view(p, 3, { year: 2025, term: 2 });
  same("앞으로의 휴학 3학기는 그 뒤만 민다", [2, 3, 4, 5, 6].map((i) => cal(v, i)), ["2025-1", "2025-2", "2026-1", "2028-1", "2028-2"]);
  same("홀수 학기를 쉬면 엇학기가 된다", [4, 5, 6, 7].map(v.offbeat), [false, true, true, true]);
  same("졸업하는 달도 밀린다", v.gradOf(7), "2029년 8월");
  const q = terms();
  q[2] = { ...q[2]!, rest: { n: 2, kind: "leave" } };
  same("지난 휴학은 앞 학기를 당긴다", [0, 1, 2, 3].map((i) => cal(view(q, 3, { year: 2026, term: 2 }), i)), ["2024-1", "2024-2", "2026-1", "2026-2"]);
  same("지금 학기를 다른 학기로 두면 엇학기다", [view(terms(), 2, { year: 2025, term: 2 }).offbeat(2), view(terms(), 2, { year: 2025, term: 1 }).offbeat(2)], [true, false]);
  same("달력이 없으면 입학년도에서 휴학을 넣어 센다", cal(view(q, 3), 3), "2026-2");
}

console.log("학점과 한도");
{
  const p = terms();
  const three = catalog.filter((c) => c.credits === 3).slice(0, 8);
  p[0] = { courseIds: three.slice(0, 7).map((c) => c.id), free: 0 };
  p[1] = { courseIds: [own.id], free: 2, season: { courseIds: [three[7]!.id], free: 1 } };
  p[4] = { courseIds: [], free: 0, cap: 21 };
  p[5] = { courseIds: [], free: 0, away: { kind: "exchange", credits: 15 } };
  const v = view(p, 2);
  same("지난 학기는 21학점을 들었으면 한도도 21이다", [v.creditsOf(0), v.capOf(0), v.limitOf(0)], [21, 21, 24]);
  same("계절학기는 학점에 들고 한도에는 들지 않는다", [v.creditsOf(1), v.loadOf(1)], [9, 5]);
  same("한도를 정한 학기만 21이다", [v.capOf(3), v.capOf(4)], [18, 21]);
  same("교환학생 학점까지 졸업학점에 든다", v.statusPlan.totalCredits.have, 21 + 9 + 15);
  same("지금까지의 학점에는 앞으로의 것이 들지 않는다", v.statusDone.totalCredits.have, 30);
  same("직접 적은 전공 과목은 제1트랙에 든다", v.statusDone.track1.total.have >= 3, true);
  same("자동 설계에 넘기는 과목의 학점", v.settled(2).reduce((a, c) => a + c.credits, 0), 45);
  same("설계가 건드리지 않는 학점", [2, 5].map(v.fixedOf), [0, 15]);
}

async function main() {
  const solver = (await highsLoader()) as unknown as LpSolver;
  console.log("자동 설계");
  const base = terms();
  base[5] = { courseIds: [], free: 0, away: { kind: "exchange", credits: 15 } };
  base[4] = { courseIds: [], free: 0, cap: 21, season: { courseIds: [], free: 3 } };
  base[6] = { courseIds: [], free: 0, rest: { n: 1, kind: "leave" } };
  const run = (plans: SemesterPlan[], from = 0, boost = 0) => {
    const v = view(plans, 0);
    const input: AutoPlanInput = {
      courses: catalog,
      taken: v.settled(from),
      semesters: plans.map((_, i) => i).filter((i) => i >= from && i <= v.lastTerm && !isAbroad(plans[i])),
      regular: v.lastTerm + 1,
      termOf: (i) => v.calOf(i).term,
      capOf: (i) => (i > 0 && boost ? boost : v.capOf(i)) - (plans[i]?.away?.credits ?? 0) - v.ownOf(i).reduce((a, c) => a + c.credits, 0),
      req: REQ,
      hasTrack2: true,
      interests: student.interests,
    };
    const plan = planToGraduate(input, solver);
    const merged = mergePlan(plans, plan.extended ?? plan.result, 0, REGULAR, (id) => id);
    const next = boost ? raiseCaps(merged, plan.extended ?? plan.result, REQ.baseCreditsPerSemester, boost) : merged;
    return { plan, next, after: view(next, 0) };
  };
  const { plan, next, after } = run(base);
  same("요건을 모두 채운다", plan.extended ? plan.extended.ok : plan.result.ok, true);
  same("교환학생 학기에는 과목을 넣지 않는다", [next[5]!.courseIds.length, next[5]!.free, next[5]!.away?.credits], [0, 0, 15]);
  same("휴학과 한도, 계절학기가 남는다", [next[6]!.rest?.n, next[4]!.cap, next[4]!.season?.free], [1, 21, 3]);
  same("졸업학점이 기준 이상이다", after.statusPlan.totalCredits.have >= REQ.totalCredits, true);
  same("어느 학기도 한도를 넘지 않는다", next.every((_, i) => after.loadOf(i) <= after.capOf(i)), true);
  same("과목은 열리는 학기에만 놓인다", next.every((_, i) => after.mainOf(i).every((c) => !c.term || c.term === after.calOf(i).term)), true);
  const typed = terms();
  typed[2] = { courseIds: [own.id], free: 0 };
  typed[4] = { courseIds: [], free: 0, away: { kind: "domestic", credits: 3 }, season: { courseIds: [], free: 3 } };
  const keep = run(typed);
  same("직접 적은 과목은 설계한 뒤에도 그 학기에 남는다", keep.next[2]!.courseIds.includes(own.id), true);
  same("직접 적은 과목을 두 번 세지 않는다", keep.next.flatMap((p) => p.courseIds).filter((id) => id === own.id).length, 1);
  same("직접 적은 과목과 학점교류까지 한도를 넘지 않는다", keep.next.every((_, i) => keep.after.loadOf(i) <= keep.after.capOf(i)), true);
  same("설계에 넘긴 학점과 담은 뒤의 졸업학점이 맞는다", keep.after.statusPlan.totalCredits.have >= REQ.totalCredits, true);
  same("트랙을 바꿔 일반선택이 된 직접 입력 과목도 남긴다", mergePlan([{ courseIds: ["gen:my-1"], free: 0 }], { ...plan.result, semesters: [{ semester: 0, courseIds: [], credits: 0, free: 0, cap: 18 }] }, 0, 1, (id) => id)[0]!.courseIds, ["gen:my-1"]);
  const oddEnd = terms();
  oddEnd[4] = { ...emptyTerm(), rest: { n: 1, kind: "leave" } };
  oddEnd[7] = { ...emptyTerm(), away: { kind: "exchange", credits: 18 } };
  const odd = run(oddEnd, 4);
  same("엇학기에 4-2 교환학생이면 초과학기로 요건을 채운다", [odd.plan.result.ok, odd.plan.result.shortfalls.some((s) => s.cause === "data"), !!odd.plan.extended?.ok], [false, false, true]);
  const lastAway = terms();
  lastAway[6] = { courseIds: [], free: 0, away: { kind: "exchange", credits: 6 } };
  lastAway[7] = { courseIds: [], free: 0, away: { kind: "exchange", credits: 6 } };
  const tail = run(lastAway);
  const extra = tail.plan.extended?.semesters.map((s) => s.semester) ?? [];
  same("마지막 학기가 교환학생이면 초과학기는 그 뒤에 붙는다", extra.length === 0 || (extra.includes(8) && !extra.includes(6) && !extra.includes(7)), true);

  console.log("조기졸업");
  const filled = terms();
  filled[6] = { ...emptyTerm(), free: 3 };
  same("요건을 일찍 채워도 졸업은 8학기를 마친 뒤다", [view(filled, 0).gradAt, view(filled, 0).gradOf(view(filled, 0).gradAt)], [7, "2028년 2월"]);
  filled[7] = { ...emptyTerm(), free: 5, rest: { n: 1, kind: "leave" } };
  const early = withEarly([...filled, emptyTerm()], true);
  const ev = view(early, 0);
  same("조기졸업이면 4-1을 마치고 졸업한다", [ev.early, ev.gradAt, ev.gradOf(ev.gradAt), ev.termCount], [true, EARLY_AT, "2027년 8월", 7]);
  same("4-2부터 담은 것과 초과학기는 빠지고 앞은 남는다", [early.length, early[7], early[6]!.free], [8, emptyTerm(), 3]);
  same("빼면 다시 8학기로 센다", [view(withEarly(early, false), 0).early, view(withEarly(early, false), 0).gradAt], [false, 7]);
  same("4-2에 다니고 있으면 조기졸업이 아니다", [view(early, 7).early, view(early, 7).gradAt], [false, 7]);
  const busyEnd = terms();
  busyEnd[7] = { courseIds: [], free: 0, rest: { n: 2, kind: "army" }, away: { kind: "exchange", credits: 15 }, season: { courseIds: [], free: 6 } };
  const wide = terms().map((p, i) => (i === 3 || i === 5 ? { ...p, cap: 21 } : p));
  const made = { semesters: [3, 5].map((semester) => ({ semester, term: 1, cap: 18, courseIds: [], credits: semester === 3 ? 15 : 0, free: 0 })) } as unknown as Parameters<typeof lowerCaps>[1];
  same("기본 한도로 되돌려도 직접 적은 과목이 넘는 학기는 남긴다", lowerCaps(wide, made, 18, (i) => (i === 5 ? 21 : 3)).map((p) => p.cap ?? 0), [0, 0, 0, 0, 0, 21, 0, 0]);
  same("조기졸업을 넣으면 빠지는 일정을 모두 말한다", [cutByEarly(busyEnd), cutByEarly(terms())], [["휴학 2개 학기", "교환학생 15학점", "계절학기 6학점"], []]);
  const e18 = run(withEarly(terms(), true));
  same("한도 18학점으로는 7학기에 130학점을 못 채운다", [e18.plan.result.ok, e18.plan.result.shortfalls.find((x) => x.key === "total")?.short, e18.plan.extended?.ok, e18.plan.extraSemesters], [false, 4, true, 1]);
  same("4-2까지 늘린 설계를 담으면 조기졸업 계획은 없어진다", [e18.after.early, e18.after.gradAt], [false, 7]);
  const e21 = run(withEarly(terms(), true), 0, 21);
  same("한도를 21학점으로 늘리면 7학기에 요건을 채운다", [e21.plan.result.ok, e21.after.early, e21.after.gradAt, e21.next[7]], [true, true, EARLY_AT, emptyTerm()]);
  same("늘린 한도는 넘친 학기에만 적고 첫 학기는 늘리지 않는다", [e21.next.every((p, i) => (p.cap === 21) === e21.after.loadOf(i) > 18), e21.after.loadOf(0) <= 18, e21.next.every((_, i) => e21.after.loadOf(i) <= e21.after.capOf(i))], [true, true, true]);
  const four = withEarly(terms().map((p, i) => (i < 4 ? { ...p, season: { courseIds: [], free: 3 } } : p)), true);
  same("계절학기 네 번이면 알린다", scheduleIssues(view(four, 0)).map((x) => x.semester), [EARLY_AT]);
  same("계절학기 세 번은 괜찮다", scheduleIssues(view(four.map((p, i) => (i === 3 ? { ...p, season: undefined } : p)), 0)), []);
  same("마지막 학기 교환학생이면 알린다", scheduleIssues(view(four.map((p, i) => (i < 4 ? emptyTerm() : i === EARLY_AT ? { ...p, away: { kind: "exchange" as const, credits: 15 } } : p)), 0)).length, 1);
  same("조기졸업 대상자에게 학점 이월을 권하지 않는다", capNote(view(four.map((p, i) => (i === 5 ? { ...p, cap: 21 } : p)), 0), 5)?.startsWith("조기졸업 대상자는 학점을 이월할 수 없습니다."), true);

  console.log("공유 주소");
  const plans = next.map((p, i) => (i === 1 ? { ...p, courseIds: ["x:0"] } : p));
  plans[5] = { ...plans[5]!, away: { kind: "exchange", credits: 15, place: "보내면 안 되는 이름" } };
  const shared: SharedRoadmap = {
    id: "",
    entry: 24,
    track1: student.track1.track.id,
    track2: student.track2!.track.id,
    current: 2,
    firstCal: 2024 * 2,
    plans,
    extra: [{ name: "옛 과목", credits: 3, category: "전공선택", trackSlot: 1 }],
    name: "이름",
    note: "",
  };
  const code = encodeShare(shared);
  const back = decodeShare(code)!;
  same("다시 열린다", !!back, true);
  same("학교 이름은 주소에 없다", back.plans[5]!.away, { kind: "exchange", credits: 15 });
  same("한도, 휴학, 계절학기가 그대로다", [back.plans[4]!.cap, back.plans[6]!.rest, back.plans[4]!.season?.free], [21, { n: 1, kind: "leave" }, 3]);
  same("달력이 같다", [0, 5, 6, 7].map((i) => viewOfShare(back).calOf(i)), [0, 5, 6, 7].map((i) => after.calOf(i)));
  same("직접 적은 과목이 전공으로 남는다", viewOfShare(back).mainOf(1).map((c) => [c.name, c.trackSlot]), [["옛 과목", 1]]);
  same("다시 담아도 같은 주소다", encodeShare(back), code);
  const eShared = { ...shared, plans: e21.next.map((p) => ({ ...p, courseIds: [] })) };
  const eBack = decodeShare(encodeShare(eShared))!;
  same("조기졸업도 그대로다", [eBack.plans[EARLY_AT]!.early, viewOfShare(eBack).gradAt, encodeShare(eBack) === encodeShare(eShared)], [true, EARLY_AT, true]);
  same("조기졸업이 없으면 예전 주소와 같은 모양이다", [code.length, encodeShare({ ...shared, plans: plans.map((p) => ({ ...p, early: undefined })) }).length], [code.length, code.length]);
  const [, , , , , , , , , , more] = JSON.parse(Buffer.from(code.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  same("일정이 있는 학기만 따로 적는다", more.length, plans.filter((p) => p.cap || p.rest || p.away || p.season).length);
  const chain = plans.map((p, i) => (i === 6 ? { ...p, rest: { n: 4, kind: "army" as const, then: { n: 1, kind: "leave" as const } } } : p));
  const chained = encodeShare({ ...shared, plans: chain });
  same("이어진 휴학 두 가지도 그대로다", decodeShare(chained)?.plans[6]!.rest, chain[6]!.rest);
  same("이어진 휴학은 더한 만큼 달력을 민다", [viewOfShare(decodeShare(chained)!).calOf(6).year, viewOfShare(decodeShare(chained)!).calOf(6).term], [2029, 1]);
  const app = (plans: SemesterPlan[], courses: Course[] = []) => ({ ...view(plans, 0), byId: new Map([...byId, ...courses.map((c) => [c.id, c] as const)]) }) as unknown as Parameters<typeof shareOf>[0];
  const sick = terms();
  sick[3] = { ...sick[3]!, rest: { n: 1, kind: "sick" }, cap: 15 };
  sick[5] = { ...sick[5]!, rest: { n: 3, kind: "care", then: { n: 1, kind: "sick" } }, cap: 21 };
  sick[6] = { ...sick[6]!, rest: { n: 4, kind: "army", then: { n: 1, kind: "sick" } } };
  const open = decodeShare(encodeShare(shareOf(app(sick), "", "")))!;
  same("질병휴학과 육아휴학은 종류를 가린다", [3, 5, 6].map((i) => open.plans[i]!.rest), [{ n: 1, kind: "hidden" }, { n: 3, kind: "hidden" }, { n: 4, kind: "army", then: { n: 1, kind: "hidden" } }]);
  same("신청 한도는 담지 않는다", [3, 5].map((i) => open.plans[i]!.cap), [undefined, undefined]);
  const many = Array.from({ length: 45 }, (_, i): Course => ({ ...own, id: `my-m${i}`, name: `직접 적은 과목 ${i}`, credits: i === 0 ? 18 : 1, category: "일반선택", trackSlot: undefined }));
  const full = terms();
  full[0] = { courseIds: many.slice(0, 1).map((c) => c.id), free: 0 };
  full[1] = { courseIds: many.slice(1, 21).map((c) => c.id), free: 0 };
  full[2] = { courseIds: many.slice(21).map((c) => c.id), free: 0 };
  same("18학점 과목과 한 학기 24과목, 직접 적은 45과목도 열린다", decodeShare(encodeShare(shareOf(app(full, many), "", "")))?.extra.length, 45);
  const broken = (edit: (v: unknown[]) => void) => {
    const v = JSON.parse(Buffer.from(code.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    edit(v);
    return decodeShare(Buffer.from(JSON.stringify(v)).toString("base64url"));
  };
  same("없는 학기나 어긋난 값은 열지 않는다", [broken((v) => ((v[10] as unknown[][])[0]![0] = 40)), broken((v) => ((v[10] as unknown[][])[0]![1] = 99)), broken((v) => (v[10] = "x")), broken((v) => ((v[10] as unknown[][])[0]![5] = 1)), broken((v) => ((v[10] as unknown[][])[0]![5] = "1"))], [null, null, null, null, null]);
  console.log(bad ? `\n${bad}개 틀림` : "\n모두 맞음");
  process.exit(bad ? 1 : 0);
}
void main();
