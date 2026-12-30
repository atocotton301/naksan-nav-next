// 자동 설계(lib/autoPlan.ts)를 실제 교육과정 데이터로 돌려 보는 점검 스크립트.
// 실행: npm run check:autoplan
// 모든 트랙 조합을 풀고, 나온 계획을 기존 졸업요건 계산(requirements.evaluate)으로 다시 검산한다.
import highsLoader from "highs";
import { basicTerm, buildCatalog, sharedTrack2Courses } from "../src/data/curriculum";
import { COLLEGES } from "../src/data/majors";
import { normName } from "../src/data/hansung";
import { applyReassigned, autoPlan, planToGraduate, type AutoPlanInput, type AutoPlanResult, type LpSolver } from "../src/lib/autoPlan";
import { applyRequirementVersion, evaluate, isMet, REQ } from "../src/lib/requirements";
import { anchorOf, evaluateCase, glance, scanVerdict, type SwitchContext, type TrackCase } from "../src/lib/trackSwitch";
import type { Course, Student, TrackRef } from "../src/types";

const refs: TrackRef[] = COLLEGES.flatMap((c) => c.units.flatMap((u) => u.tracks.filter((t) => !t.disabled).map((track) => ({ college: c.name, unit: u.name, track }))));
const termOf = (i: number) => ((i % 2) + 1) as 1 | 2;
const ALL = [0, 1, 2, 3, 4, 5, 6, 7];

/** 계획을 기존 졸업요건 계산으로 검산한다. 문제가 있으면 그 설명을 돌려준다. */
function verify(input: AutoPlanInput, result: AutoPlanResult): string[] {
  const byId = new Map(input.courses.map((c) => [c.id, c]));
  const problems: string[] = [];
  if (new Set(input.courses.map((c) => c.id)).size !== input.courses.length) problems.push("과목 id 중복");
  const planned: Course[] = [];
  // 인정 트랙을 바꿔 세기로 한 과목은 바꾼 쪽으로 검산한다.
  const taken = applyReassigned(input.taken, input.courses, result.reassigned);
  const takenNames = taken.map((c) => normName(c.name));
  if (new Set(takenNames).size !== takenNames.length) problems.push("이수 과목 이름 중복");
  for (const r of result.reassigned) {
    const from = input.taken.find((c) => c.id === r.takenId);
    const to = byId.get(r.altId);
    if (!from || !to || normName(from.name) !== normName(to.name) || !from.trackSlot || !to.trackSlot || from.trackSlot === to.trackSlot)
      problems.push(`잘못된 인정 트랙 변경 ${r.takenId} → ${r.altId}`);
  }
  const seen = new Set(taken.map((c) => c.id));
  for (const sem of result.semesters) {
    let credits = 0;
    for (const id of sem.courseIds) {
      const c = byId.get(id);
      if (!c) {
        problems.push(`없는 과목 ${id}`);
        continue;
      }
      if (seen.has(id)) problems.push(`중복 ${c.name}`);
      seen.add(id);
      planned.push(c);
      credits += c.credits;
      const pinned = input.pinned?.[sem.semester]?.includes(id);
      if (!pinned && c.term && c.term !== sem.term) problems.push(`${c.name}: ${c.term}학기 과목을 ${sem.term}학기에 배치`);
      if (!pinned && c.category === "필수교양" && c.open === false) problems.push(`${c.name}: 이제 열리지 않는 교양필수`);
      if (!pinned && c.category === "일반선택") problems.push(`${c.name}: 학생이 직접 고를 일반선택`);
      if (!pinned && !input.allowEarly && c.grade > 0 && Math.floor(sem.semester / 2) + 1 < c.grade) problems.push(`${c.name}: ${c.grade}학년 과목을 앞당김`);
    }
    if (credits !== sem.credits) problems.push(`${sem.semester}학기 학점 합이 다름`);
    if (credits + sem.free > sem.cap) problems.push(`${sem.semester}학기 한도 초과 ${credits + sem.free}/${sem.cap}`);
  }
  const free: Course = { id: "free", name: "자유 선택", category: "일반선택", credits: result.freeCredits, grade: 0, tags: [] };
  const plannedNames = planned.map((c) => normName(c.name));
  if (new Set(plannedNames).size !== plannedNames.length) problems.push("계획 안에 같은 이름의 과목이 두 번");
  if (plannedNames.some((n) => takenNames.includes(n))) problems.push("이미 들은 과목을 다시 계획");
  const st = evaluate([...taken, ...planned, free], 0, input.hasTrack2);
  const checks: [string, boolean][] = [
    ["필수교양", isMet(st.liberalBasicTotal)],
    ["분야 수", isMet(st.areaCount)],
    ["분야 학점", isMet(st.areaCredits)],
    ["1트랙 기초", isMet(st.track1.basic)],
    ["1트랙 필수", isMet(st.track1.required)],
    ["1트랙 합계", isMet(st.track1.total)],
    ["2트랙 기초", !st.track2 || isMet(st.track2.basic)],
    ["2트랙 필수", !st.track2 || isMet(st.track2.required)],
    ["2트랙 합계", !st.track2 || isMet(st.track2.total)],
    ["졸업학점", isMet(st.totalCredits)],
  ];
  const unmet = checks.filter(([, ok]) => !ok).map(([label]) => label);
  if (result.ok && unmet.length) problems.push(`충족이라고 했지만 검산에서 미충족: ${unmet.join(", ")}`);
  if (!result.ok && !unmet.length) problems.push("부족하다고 했지만 검산에서는 모두 충족");
  return problems;
}

const CAUSE = { data: "자료", shared: "겹침", capacity: "학기" };
const short = (r: AutoPlanResult) => r.shortfalls.map((s) => `${s.label} ${s.short}${s.unit}(${CAUSE[s.cause]})`).join(", ");

/** 오래 걸려서 넷으로 나눠 동시에 돌린다 (scripts/check-parts.mjs). PART가 없으면 모두 차례로 돈다 */
const PARTS = process.env.PART?.split(",").map(Number);
const inPart = (n: number) => !PARTS || PARTS.includes(n);

async function main() {
  const highs = (await highsLoader()) as unknown as LpSolver;
  let failures = 0;
  const times: number[] = [];

  for (const [k, entryYear] of [2022, 2024].entries()) {
    if (!inPart(k + 1)) continue;
    applyRequirementVersion(entryYear, { kind: "신입학" });
    console.log(`\n=== ${entryYear % 100}학번 요건 (${REQ.version}) · 1-1부터 8학기 · 학기당 ${REQ.baseCreditsPerSemester}학점`);
    let ok = 0;
    let dataShort = 0;
    let sharedShort = 0;
    for (let i = 0; i < refs.length; i++) {
      const track1 = refs[i]!;
      const mates = refs.filter((r) => r.unit === track1.unit && r.track.id !== track1.track.id);
      const track2 = mates[0] ?? refs[(i + 7) % refs.length]!;
      const catalog = buildCatalog({ track1, track2, entryYear });
      const input: AutoPlanInput = {
        courses: [...catalog.courses, ...sharedTrack2Courses({ track1, track2 })],
        taken: [],
        semesters: ALL,
        termOf,
        capOf: () => REQ.baseCreditsPerSemester,
        req: REQ,
        hasTrack2: true,
        interests: ["인공지능", "데이터분석", "디자인"],
      };
      const r = autoPlan(input, highs);
      times.push(r.ms);
      const problems = r.solved ? verify(input, r) : [`풀이 실패: ${r.status}`];
      if (problems.length) failures += 1;
      if (r.ok) ok += 1;
      else if (r.shortfalls.some((s) => s.cause === "data")) dataShort += 1;
      else if (r.shortfalls.some((s) => s.cause === "shared")) sharedShort += 1;
      const mark = problems.length ? "✗" : r.ok ? "○" : "△";
      console.log(
        `${mark} ${track1.track.name} + ${track2.track.name} | ${r.ms}ms 변수 ${r.size.variables} 제약 ${r.size.constraints} | 자유 ${r.freeCredits}학점 · 샘플 ${r.sampleCount}과목${r.ok ? "" : ` | 부족: ${short(r)}`}${problems.length ? ` | 문제: ${problems.join("; ")}` : ""}`,
      );
    }
    console.log(`→ ${refs.length}개 조합 중 요건 충족 ${ok}, 자료 부족 ${dataShort}, 두 트랙이 같은 과목 요구 ${sharedShort}`);
  }

  // 시나리오: 실제 개설 자료가 있는 조합으로 중간 재설계·늦은 트랙 변경·엇학기·편입을 본다.
  applyRequirementVersion(2024, { kind: "신입학" });
  const pick = (name: string) => refs.find((r) => r.track.name === name)!;
  const t1 = pick("빅데이터트랙");
  const t2 = pick("웹공학트랙");
  const t3 = pick("모바일소프트웨어트랙");
  const catalog = buildCatalog({ track1: t1, track2: t2, entryYear: 2024 });
  const base: AutoPlanInput = { courses: [...catalog.courses, ...sharedTrack2Courses({ track1: t1, track2: t2 })], taken: [], semesters: ALL, termOf, capOf: () => 18, req: REQ, hasTrack2: true, interests: ["인공지능"] };
  const full = autoPlan(base, highs);
  const byId = new Map(base.courses.map((c) => [c.id, c]));
  // 1~2학년에 계획한 과목과, 그때 직접 골라 들은 자유 선택 학점을 이수한 것으로 본다.
  const freeTaken: Course = { id: "free-taken", name: "자유 선택(이수)", category: "일반선택", credits: full.semesters.slice(0, 4).reduce((a, s) => a + s.free, 0), grade: 0, tags: [] };
  const firstTwoYears = [...full.semesters.slice(0, 4).flatMap((s) => s.courseIds.map((id) => byId.get(id)!)), freeTaken];
  console.log("\n=== 시나리오 (24학번 · 빅데이터트랙 + 웹공학트랙)");
  const show = (label: string, input: AutoPlanInput) => {
    const g = planToGraduate(input, highs);
    // 초과학기를 늘려서 채운 경우에는 늘린 계획을 검산한다.
    const r = g.extended ?? g.result;
    const problems = r.solved ? verify({ ...input, semesters: r.semesters.map((s) => s.semester) }, r) : [r.status];
    if (problems.length) failures += 1;
    times.push(r.ms);
    console.log(
      `${problems.length ? "X" : "-"} ${label}: ${r.ok ? (g.extraSemesters ? `초과학기 ${g.extraSemesters}개 필요` : "남은 학기 안에 가능") : `요건 미충족 (${short(r)})`} | ${r.ms}ms${problems.length ? ` | 문제: ${problems.join("; ")}` : ""}`,
    );
    return g;
  };
  const all = inPart(3);
  if (all) show("2학년까지 계획대로 듣고 3-1부터 다시 설계", { ...base, taken: firstTwoYears, semesters: [4, 5, 6, 7] });
  const noTrack2 = firstTwoYears.filter((c) => c.trackSlot !== 2);
  const cat3 = buildCatalog({ track1: t1, track2: t3, entryYear: 2024 });
  if (all) show("3-1에 제2트랙을 모바일소프트웨어트랙으로 바꿈", { ...base, courses: [...cat3.courses, ...sharedTrack2Courses({ track1: t1, track2: t3 })], taken: noTrack2, semesters: [4, 5, 6, 7] });
  if (all) show("2-2 뒤 한 학기 휴학 (엇학기)", { ...base, taken: firstTwoYears, semesters: [4, 5, 6, 7], termOf: (i) => (i >= 4 ? (((i + 1) % 2) + 1) as 1 | 2 : termOf(i)) });
  const recognized: Course = { id: "transfer-recognized", name: "편입 전 인정학점", category: "일반선택", credits: 65, grade: 0, tags: [] };
  if (all) show("3학년 편입 (인정 65학점, 전공 0학점)", { ...base, taken: [recognized], semesters: [4, 5, 6, 7] });
  if (all) show("학기당 15학점만 듣기", { ...base, capOf: () => 15 });

  if (all) {
    console.log("\n=== 교양필수와 학번별 요건");
    const same = (label: string, got: unknown, want: unknown) => {
      const ok = JSON.stringify(got) === JSON.stringify(want);
      if (!ok) failures += 1;
      console.log(`${ok ? "-" : "X"} ${label}${ok ? "" : ` | 받은 값 ${JSON.stringify(got)} 바라는 값 ${JSON.stringify(want)}`}`);
    };
    // 2026-2 학업이수가이드 14쪽의 표
    const groups = ["사고와표현", "영어청취회화", "이마기난스", "영어독해작문", "코딩"];
    const row = (unit: Parameters<typeof basicTerm>[1]) => groups.map((g) => basicTerm(g, unit) ?? 0).join("");
    same("인문예술, 사회과학, 디자인은 1학기에 사고와 표현, 청취/회화, 이마기난스", [row({ entryId: "인문" }), row({ entryId: "패션" }), row({ college: "디자인대학" })], ["11122", "11122", "11122"]);
    same("IT공과, 창의융합은 1학기에 독해/작문, AI와 SW기초", [row({ entryId: "IT" }), row({ college: "창의융합대학" })], ["22211", "22211"]);
    same("상상력인재학부는 1학기에 AI+X 전공탐색도 듣는다", row({ entryId: "상상력" }), "22111");
    same("표에 없는 단과대학은 정하지 않는다", [row({ entryId: "글로벌" }), row({ college: "미래플러스대학" }), row({})], ["00000", "00000", "00000"]);

    const basics = (entryYear: number) => buildCatalog({ track1: t1, track2: t2, entryYear }).courses.filter((c) => c.category === "필수교양");
    same("교양필수는 두 학기 모두 담을 수 있다", [2022, 2024].map((y) => basics(y).filter((c) => c.open && c.term).length), [0, 0]);
    const free = buildCatalog({ entry: { id: "상상력", name: "상상력인재학부", refs: [] }, entryYear: 2026 }).courses.find((c) => c.id === "lib25-ax");
    same("AI+X 전공탐색은 1학기에만 열린다", [free?.term, free?.open], [1, true]);
    same("19~23학번의 옛 과목은 남아 있고 열리지 않는다", basics(2022).filter((c) => !c.open).map((c) => c.id), ["lib-th1", "lib-th2", "lib-cd1"]);
    // 분야별 상상력의 글로벌인재대학 전용 과목. 이미 담아 둔 학생의 계획에서 사라지지 않게 목록에는 남긴다
    const only = (name: string) => buildCatalog({ track1: pick(name), entryYear: 2025 }).courses.filter((c) => ["GEN1054", "GEN1055"].includes(c.code ?? ""));
    same("글로벌인재대학 전용 과목은 그 학생에게만 열린다", [only("빅데이터트랙"), only("SW융합학과")].map((list) => [list.length, list.filter((c) => c.open !== false).length]), [[2, 0], [2, 2]]);
    const globals = new Set(only("빅데이터트랙").map((c) => c.id));
    same("자동 설계는 열리지 않는 전용 과목을 넣지 않는다", full.semesters.flatMap((s) => s.courseIds).filter((id) => globals.has(id)), []);

    for (const [entryId, unit] of [["인문", "디자인대학"], ["IT", "IT공과대학"]] as const) {
      const prefer = (c: Course) => (c.category === "필수교양" ? basicTerm(c.group ?? "", { entryId }) : undefined);
      const r = autoPlan({ ...base, prefer }, highs);
      const off = r.semesters.flatMap((s) => s.courseIds.map((id) => byId.get(id)!).filter((c) => prefer(c) && (prefer(c) !== s.term || s.semester > 1)).map((c) => c.name));
      failures += verify(base, r).length;
      same(`${unit}의 1학년 교양필수를 정해진 학기에 둔다`, [r.ok, off], [true, []]);
    }

    const note = (entryYear: number, name: string, kind: "신입학" | "일반편입" | "학사편입" = "신입학", transferGrade?: 2 | 3) => {
      applyRequirementVersion({ entryYear, track1: pick(name) }, { kind, transferGrade });
      return [REQ.extraPoints, ...(REQ.note?.match(/\d+(?=학점)/g) ?? [])].join(" ");
    };
    same("교양 요건이 다른 학번과 단과대학은 가이드의 숫자를 알린다", [note(2017, "빅데이터트랙"), note(2015, "빅데이터트랙"), note(2025, "SW융합학과"), note(2025, "융합행정학과"), note(2022, "융합행정학과"), note(2025, "빅데이터트랙")], ["800 16 22 12 24 39", "0 10 22 12 24 8 19 39", "800 13 15 31", "800 13 15 31", "800 18 28", "800"]);
    same("편입생의 비교과 포인트", [note(2025, "빅데이터트랙", "일반편입", 2), note(2025, "빅데이터트랙", "일반편입", 3), note(2025, "빅데이터트랙", "학사편입"), note(2014, "빅데이터트랙", "학사편입")], ["600", "400", "400 39 26 65", "0 39 31 70"]);
    applyRequirementVersion(2024, { kind: "신입학" });
  }

  // 트랙 변경: 2학년까지 계획대로 들은 학생이 3-1에 제2트랙을 다른 모든 트랙으로 바꿔 본다.
  console.log("\n=== 제2트랙 변경 검산 (24학번 · 2학년까지 계획대로 듣고 3-1에 바꿈)");
  const bases: [string, string][] = [
    ["빅데이터트랙", "웹공학트랙"],
    ["웹공학트랙", "빅데이터트랙"],
    ["모바일소프트웨어트랙", "웹공학트랙"],
    ["웹공학트랙", "디지털콘텐츠·가상현실트랙"],
  ];
  for (const [k, [n1, n2]] of bases.entries()) {
    if (!inPart(k + 4)) continue;
    const track1 = pick(n1);
    const track2 = pick(n2);
    if (!track1 || !track2) {
      console.log(`X ${n1} + ${n2}: 트랙을 찾지 못함`);
      failures += 1;
      continue;
    }
    const cat = buildCatalog({ track1, track2, entryYear: 2024 });
    const all = [...cat.courses, ...sharedTrack2Courses({ track1, track2 })];
    const first = autoPlan({ ...base, courses: all }, highs);
    const lookup = new Map(all.map((c) => [c.id, c]));
    const filler: Course = { id: "free-taken", name: "자유 선택(이수)", category: "일반선택", credits: first.semesters.slice(0, 4).reduce((a, x) => a + x.free, 0), grade: 0, tags: [] };
    const takenNow = [...first.semesters.slice(0, 4).flatMap((x) => x.courseIds.map((id) => lookup.get(id)!)), filler];
    const student: Student = { studentId: "2491234", entryYear: 2024, track1, track2, interests: ["인공지능"] };
    const ctx: SwitchContext = { student, taken: takenNow, startCourses: [], extraCourses: [], start: 4, semesters: [4, 5, 6, 7], capOf: () => 18, regular: 8, termOf };
    const tally = { ok: 0, extra: 0, blocked: 0, short: 0, error: 0 };
    let bad = 0;
    let reassignedCases = 0;
    let helped = 0;
    const started = Date.now();
    // 지금 트랙 계획에 맞춰 풀면(anchor) 판정은 그대로이고 학기가 달라지는 과목만 줄어야 한다.
    const baseCase = evaluateCase(ctx, track2, highs);
    const anchor = anchorOf(baseCase);
    const movedFrom = (c: TrackCase) => {
      const at = anchorOf(c);
      return Object.entries(at).filter(([name, sem]) => anchor[name] !== undefined && anchor[name] !== sem).length;
    };
    let movedFree = 0;
    let movedAnchored = 0;
    for (const ref of refs) {
      if (ref.track.id === track1.track.id) continue;
      const c = evaluateCase(ctx, ref, highs);
      const problems: string[] = [];
      tally[c.verdict] += 1;
      if (c.reassigned.length) reassignedCases += 1;
      // 과목을 잃거나 만들어 내지 않았는지
      const before = takenNow.map((x) => normName(x.name)).sort().join("|");
      const after = c.taken.map((x) => normName(x.name)).sort().join("|");
      if (before !== after) problems.push("이수 과목 목록이 달라짐");
      if (c.taken.reduce((a, x) => a + x.credits, 0) !== takenNow.reduce((a, x) => a + x.credits, 0)) problems.push("이수 학점 합이 달라짐");
      if (c.idMap.size !== takenNow.length) problems.push("id 대응이 모자람");
      for (const m of c.moves) {
        if (normName(m.from.name) !== normName(m.to.name)) problems.push(`다른 과목으로 바뀜 ${m.from.name}`);
        if (m.fate === "recognized" && m.to.trackSlot !== 2) problems.push(`인정이라면서 제2트랙이 아님 ${m.to.name}`);
        if (m.fate === "toTrack1" && m.to.trackSlot !== 1) problems.push(`제1트랙으로 센다면서 아님 ${m.to.name}`);
        if (m.fate === "general" && (m.to.trackSlot || m.to.category !== "일반선택")) problems.push(`일반선택이라면서 아님 ${m.to.name}`);
      }
      if (c.current && (c.moves.length || c.general)) problems.push("지금 트랙인데 바뀌는 과목이 있음");
      if ((c.verdict === "ok" || c.verdict === "extra") !== c.final.ok) problems.push("판정과 계획이 어긋남");
      if (c.verdict === "extra" && !c.plan.extraSemesters) problems.push("초과학기 수가 없음");
      if (c.final.solved) {
        const input: AutoPlanInput = { ...base, courses: c.courses, taken: c.taken, semesters: c.final.semesters.map((x) => x.semester), hasTrack2: true };
        problems.push(...verify(input, { ...c.final, reassigned: [] }));
      }
      // 전체 훑어보기의 가벼운 판정이 자세한 판정과 맞는지
      const quick = scanVerdict(ctx, ref, highs);
      const agree = quick === "ok" ? c.verdict === "ok" : quick === "blocked" ? c.verdict === "blocked" : quick === "more" ? c.verdict === "extra" || c.verdict === "short" : c.verdict === "error";
      if (!agree) problems.push(`가벼운 판정 ${quick} ≠ 자세한 판정 ${c.verdict}`);
      if (!c.current) {
        const tied = evaluateCase(ctx, ref, highs, anchor);
        if (tied.verdict !== c.verdict) problems.push(`계획을 맞춰 풀었더니 판정이 달라짐 ${c.verdict} → ${tied.verdict}`);
        if (tied.final.shortfalls.map((x) => `${x.key}:${x.short}`).join() !== c.final.shortfalls.map((x) => `${x.key}:${x.short}`).join())
          problems.push("계획을 맞춰 풀었더니 부족분이 달라짐");
        if (tied.final.solved) {
          const input: AutoPlanInput = { ...base, courses: tied.courses, taken: tied.taken, semesters: tied.final.semesters.map((x) => x.semester), hasTrack2: true };
          problems.push(...verify(input, { ...tied.final, reassigned: [] }).map((x) => `맞춰 푼 계획: ${x}`));
        }
        movedFree += movedFrom(c);
        movedAnchored += movedFrom(tied);
      }
      const g = glance(ctx, ref);
      if (g.general !== (c.current ? g.general : c.general)) problems.push("일반선택 학점이 목록과 다름");
      // 인정 트랙을 다시 고르지 못하게 하면 결과가 나빠지는지 (재배정이 실제로 도운 경우를 센다)
      if (c.reassigned.length && c.final.ok) helped += 1;
      if (problems.length) {
        bad += 1;
        console.log(`  X → ${ref.track.name}: ${[...new Set(problems)].join("; ")}`);
      }
    }
    failures += bad;
    console.log(
      `${bad ? "X" : "-"} ${n1} + ${n2} → 후보 ${refs.length - 1}개: 제때 ${tally.ok}, 초과학기 ${tally.extra}, 자료·겹침 ${tally.blocked}, 학기 부족 ${tally.short}, 오류 ${tally.error} | 인정 트랙을 바꿔 센 후보 ${reassignedCases}개(그중 요건 충족 ${helped}) | 학기가 달라진 과목 ${movedFree}개 → 맞춰 풀면 ${movedAnchored}개 | ${Date.now() - started}ms | 문제 ${bad}건`,
    );
  }

  // 한 학기 예시 출력
  if (all) console.log("\n=== 계획 예시 (24학번 · 빅데이터트랙 + 웹공학트랙 · 관심사 #인공지능)");
  for (const s of all ? full.semesters : []) {
    console.log(`${Math.floor(s.semester / 2) + 1}-${s.term} (${s.credits + s.free}/${s.cap}학점, 자유 ${s.free})`);
    for (const id of s.courseIds) console.log(`   ${byId.get(id)!.name} ${byId.get(id)!.credits} · ${full.reasons[id]!.join(" · ")}`);
  }

  times.sort((a, b) => a - b);
  console.log(`\n풀이 ${times.length}회 · 중앙값 ${times[Math.floor(times.length / 2)] ?? 0}ms · 최대 ${times[times.length - 1] ?? 0}ms · 검산 실패 ${failures}건`);
  process.exitCode = failures ? 1 : 0;
}

main();
