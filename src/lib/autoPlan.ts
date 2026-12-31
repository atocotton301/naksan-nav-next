// 학업계획 자동 설계.
// 졸업요건(requirements.ts) · 학기별 수강 한도 · 개설 학기 · 권장 학년을 조건으로 넣고
// 남은 학기에 과목을 배치하는 정수계획 문제를 만들어 HiGHS(lib/highsSolver.ts)로 푼다.
//
// 근거로 쓰는 것은 학칙과 실제 개설 데이터뿐이다. 추천 점수나 졸업생 데이터는 쓰지 않는다.
// 가정은 화면에도 그대로 밝힌다.
// 1) 앞으로도 2026-1·2학기와 같은 학기에 과목이 열린다.
// 2) 선수과목 자료가 없어서 "권장 학년보다 먼저 듣지 않는다"로 순서를 대신한다.
// 3) 두 트랙에 모두 있는 과목은 한 트랙에만 세고, 어느 트랙으로 셀지는 풀이가 고른다.
//    근거: 학사운영팀 공지 「트랙변경에 따른 학점인정…」(2026-09-10) "동일과목을 제1트랙과 제2트랙에서 중복 인정받는 것은 불가",
//    「선택 트랙 간 상호 전공과목 변경신청」(2026-10-13) "상호 인정되는 과목에 한하여 학생 자율로 인정트랙을 선택".
// 4) 이미 들은 과목도 두 트랙에 모두 있으면 인정 트랙을 바꿔 셀 수 있다 (같은 10-13 공지).
//    정해진 기간에 종합정보시스템에서 신청해야 하므로, 바꾸지 않고는 요건을 못 채울 때만 바꾼다.
//    상호 인정 과목 목록 자료가 없어서 "두 트랙 교육과정에 같은 이름으로 있는 과목"을 상호 인정 과목으로 본다.
import { normName } from "../data/hansung";
import type { Course } from "../types";
import { basicGroups, isLiberal, majorOf, placeBasics, type RequirementSpec } from "./requirements";

/** HiGHS의 solve()만 쓴다. 테스트(Node)와 브라우저가 같은 코드를 쓰도록 주입받는다. */
export interface LpSolver {
  solve(problem: string, options?: Record<string, unknown>): LpSolution;
}

interface LpSolution {
  Status: string;
  ObjectiveValue: number;
  Columns: Record<string, { Primal?: number }>;
}

export interface AutoPlanInput {
  /** 고를 수 있는 과목 (카탈로그) */
  courses: Course[];
  /** 이미 이수했거나 확정한 과목. 다시 넣지 않고 요건에만 센다 */
  taken: Course[];
  /** 계획할 재학 학기 번호 (0 = 1-1), 오름차순 */
  semesters: number[];
  /** 그 학기가 실제로 1학기인지 2학기인지 (휴학을 반영한 달력 기준) */
  termOf: (semester: number) => 1 | 2;
  /** 그 학기에 신청할 수 있는 최대 학점 */
  capOf: (semester: number) => number;
  req: RequirementSpec;
  hasTrack2: boolean;
  interests: string[];
  /** 학기별로 그대로 둘 과목 id (예: 이번 학기에 이미 담은 과목) */
  pinned?: Record<number, string[]>;
  /** 정규 학기 수. 마지막 정규 학기가 교환학생이라 semesters에서 빠져 있어도 초과학기는 그 뒤에 붙는다 */
  regular?: number;
  /** 권장 학년보다 먼저 듣는 것을 허용할지. 기본은 허용하지 않는다 */
  allowEarly?: boolean;
  /** 이미 들은 과목 가운데 두 트랙에 모두 있는 과목의 인정 트랙을 다시 고르게 할지. 기본은 허용한다 */
  allowReassign?: boolean;
  /**
   * 견줄 계획에서 과목이 놓인 학기 (과목 이름 → 학기 번호). 요건이 같다면 같은 학기에 두는 쪽을 고른다.
   * 두 계획을 나란히 볼 때 꼭 달라져야 하는 과목만 달라 보이게 하려는 것이고 요건 충족에는 영향이 없다.
   */
  anchor?: Record<string, number>;
  /** 두 학기 모두 열리는 과목을 되도록 듣는 학기 (1학년 교양필수의 단과대학별 학기, data/curriculum의 basicTerm). 다른 학기에 두어도 요건은 채운다 */
  prefer?: (course: Course) => 1 | 2 | undefined;
}

/** 이미 들은 과목의 인정 트랙을 바꿔 세기로 한 것. takenId 과목을 altId(다른 트랙 쪽 같은 과목)로 센다 */
export interface Reassigned {
  takenId: string;
  altId: string;
}

export interface PlannedSemester {
  semester: number;
  term: 1 | 2;
  cap: number;
  courseIds: string[];
  /** 배치한 과목 학점 합 */
  credits: number;
  /** 학생이 직접 고를 자유 선택 학점 (졸업학점을 채우는 데 필요한 만큼) */
  free: number;
}

export interface Shortfall {
  key: string;
  label: string;
  short: number;
  unit: "학점" | "개";
  /** data: 개설 과목 자체가 모자람 · shared: 두 트랙이 같은 과목을 요구함 · capacity: 남은 학기와 한도로는 다 못 넣음 */
  cause: "data" | "shared" | "capacity";
}

export interface AutoPlanResult {
  /** 풀이가 끝났는지 (false면 status에 이유) */
  solved: boolean;
  /** 교과 졸업요건을 모두 채웠는지 */
  ok: boolean;
  status: string;
  semesters: PlannedSemester[];
  /** 과목 id → 이 과목을 넣은 이유 */
  reasons: Record<string, string[]>;
  shortfalls: Shortfall[];
  /** 이미 들은 과목 가운데 인정 트랙을 바꿔 센 것. 실제로는 신청이 필요하다 */
  reassigned: Reassigned[];
  freeCredits: number;
  /** 실제 개설 자료가 없어 샘플(가상) 과목으로 채운 수 */
  sampleCount: number;
  size: { variables: number; constraints: number };
  ms: number;
}

const yearOf = (semester: number) => Math.floor(semester / 2) + 1;
const sumCredits = (list: Course[]) => list.reduce((acc, c) => acc + c.credits, 0);

/** 선택필수교양은 분야마다 관심사와 많이 겹치는 과목만 후보로 남긴다 (같은 조건의 과목이 수백 개라 풀이가 느려진다). */
const AREA_CANDIDATES = 8;
const SHORT_PENALTY = 5000;
/** 인정 트랙을 바꾸는 비용. 과목 하나를 더 듣는 것보다 비싸고 요건을 못 채우는 것보다는 훨씬 싸다 */
const REASSIGN_COST = 40;
/** 견줄 계획과 같은 학기에 둘 때 깎아 주는 비용. 과목을 더 듣게 만들 만큼 크지 않게 둔다 */
const ANCHOR_BONUS = 4;
/** 되도록 듣는 학기(prefer)와 다른 학기에 둘 때의 비용. 한 학년 미루는 비용(6)보다 싸게 둔다 */
const TERM_COST = 3;

interface Need {
  key: string;
  label: string;
  need: number;
  have: number;
  /** 후보 과목 번호 */
  members: number[];
  /** 이 요건에 세는 과목인지 */
  pred: (c: Course) => boolean;
  /** 과목을 정하지 않은 자유 선택 학점도 세는지 */
  open?: boolean;
}

/** 이미 들은 과목(taken)과 다른 트랙 쪽의 같은 과목(alt) */
interface Flex {
  taken: Course;
  alt: Course;
}

/** 이 과목의 인정 트랙을 바꾸면 그 요건에 세는 학점이 얼마나 달라지는지 */
const shift = (pred: (c: Course) => boolean, f: Flex) => (pred(f.alt) ? f.alt.credits : 0) - (pred(f.taken) ? f.taken.credits : 0);

interface Model {
  lp: string;
  candidates: Course[];
  /** [과목 번호, 학기 위치] → 변수 이름 */
  vars: { name: string; course: number; slot: number }[];
  needs: Need[];
  flex: Flex[];
  areaNeed: { need: number; have: number } | null;
  size: { variables: number; constraints: number };
  caps: number[];
  matched: string[][];
}

function linear(terms: [number, string][]): string {
  if (!terms.length) return "0 zero";
  const parts = terms.map(([k, v], i) => {
    const sign = k < 0 ? "-" : i === 0 ? "" : "+";
    const abs = Math.abs(k);
    return `${sign}${sign ? " " : ""}${abs === 1 ? "" : `${abs} `}${v}`;
  });
  // LP 형식은 한 줄이 너무 길면 읽지 못하는 구현이 있어 몇 항마다 줄을 바꾼다.
  const lines: string[] = [];
  for (let i = 0; i < parts.length; i += 6) lines.push(parts.slice(i, i + 6).join(" "));
  return lines.join("\n  ");
}

function buildModel(input: AutoPlanInput): Model {
  const { req, semesters, interests } = input;
  const wanted = new Set(interests);
  const takenIds = new Set(input.taken.map((c) => c.id));
  const takenNames = new Set(input.taken.map((c) => normName(c.name)));
  const pinnedAt = new Map<string, number>();
  for (const [sem, ids] of Object.entries(input.pinned ?? {})) {
    const slot = semesters.indexOf(Number(sem));
    if (slot >= 0) for (const id of ids) pinnedAt.set(id, slot);
  }

  const matchOf = (c: Course) => c.tags.filter((t) => wanted.has(t));
  // 일반선택은 학생이 직접 고를 몫이라 자유 선택 학점으로만 잡는다. 이미 담아 둔 것만 그대로 둔다.
  const usable = input.courses.filter(
    (c) => !takenIds.has(c.id) && (pinnedAt.has(c.id) || (!c.apply && !takenNames.has(normName(c.name)) && c.category !== "일반선택")),
  );
  // 이미 채운 필수교양 묶음의 과목은 다시 넣지 않는다 (같은 묶음에 이름이 다른 과목이 있다)
  const placed = placeBasics(input.taken, req);
  const basicHave = (group: string) => sumCredits(input.taken.filter((c) => placed.get(c) === group));
  const basicDone = new Set(req.liberalBasic.filter((g) => basicHave(g.group) >= g.need).map((g) => g.group));
  /** 이 과목으로 채울 필수교양 묶음. 두 묶음을 채울 수 있는 과목도 한 묶음에만 센다 */
  const fills = (c: Course) => basicGroups(c, req).find((g) => !basicDone.has(g));
  // 분야별 선택필수교양 후보 줄이기
  const perArea = new Map<string, Course[]>();
  for (const c of usable) {
    if (c.category !== "선택필수교양" || !c.group || c.open === false) continue;
    perArea.set(c.group, [...(perArea.get(c.group) ?? []), c]);
  }
  const keepArea = new Set<string>();
  for (const list of perArea.values()) {
    const ranked = [...list].sort((a, b) => matchOf(b).length - matchOf(a).length || Number(!!b.open) - Number(!!a.open));
    for (const c of ranked.slice(0, AREA_CANDIDATES)) keepArea.add(c.id);
  }
  const candidates = usable.filter((c) => pinnedAt.has(c.id) || !!c.trackSlot || (c.open !== false && !!fills(c)) || (c.category === "선택필수교양" && keepArea.has(c.id)));
  const matched = candidates.map(matchOf);

  const caps = semesters.map((s) => input.capOf(s));
  const vars: Model["vars"] = [];
  const byCourse: string[][] = candidates.map(() => []);
  const bySlot: [number, string][][] = semesters.map(() => []);
  const objective: [number, string][] = [];
  const fixed: string[] = [];

  candidates.forEach((c, ci) => {
    const pin = pinnedAt.get(c.id);
    semesters.forEach((sem, slot) => {
      if (pin !== undefined) {
        if (pin !== slot) return;
      } else {
        if (c.term && c.term !== input.termOf(sem)) return;
        if (!input.allowEarly && c.grade > 0 && yearOf(sem) < c.grade) return;
      }
      const name = `x${ci}_${slot}`;
      vars.push({ name, course: ci, slot });
      byCourse[ci]!.push(name);
      bySlot[slot]!.push([c.credits, name]);
      if (pin !== undefined) fixed.push(name);
      // 권장 학년에서 멀어질수록, 꼭 필요하지 않은 과목일수록 비용이 든다. 관심사와 겹치면 조금 싸진다.
      const off = c.grade > 0 ? Math.abs(yearOf(sem) - c.grade) : 0;
      const early = c.grade > 0 ? 0 : 0.3 * slot;
      const pick = Math.max(1, 5 * c.credits - 2 * Math.min(matched[ci]!.length, 3));
      const liked = input.prefer?.(c);
      const cost = 6 * off + early + pick + (liked && liked !== input.termOf(sem) ? TERM_COST : 0);
      const anchored = input.anchor?.[normName(c.name)] === sem;
      objective.push([Number((anchored ? Math.max(0.5, cost - ANCHOR_BONUS) : cost).toFixed(2)), name]);
    });
  });

  // 고정한 과목 때문에 한도를 넘으면 그 학기 한도를 그만큼 올려 준다 (이미 담은 것을 빼지는 않는다).
  semesters.forEach((_, slot) => {
    const pinnedLoad = candidates.reduce((acc, c) => acc + (pinnedAt.get(c.id) === slot ? c.credits : 0), 0);
    if (pinnedLoad > caps[slot]!) caps[slot] = pinnedLoad;
  });

  const idx = (pred: (c: Course) => boolean) => candidates.flatMap((c, i) => (pred(c) ? [i] : []));
  const needs: Need[] = [];
  const addNeed = (key: string, label: string, need: number, pred: (c: Course) => boolean) =>
    needs.push({ key, label, need, have: sumCredits(input.taken.filter(pred)), members: idx(pred), pred });
  const slots: (1 | 2)[] = input.hasTrack2 ? [1, 2] : [1];
  for (const s of slots) {
    const label = req.solo ? "" : `제${s}트랙 `;
    const mine = (c: Course) => c.trackSlot === s;
    const major = majorOf(s, req);
    addNeed(`t${s}-basic`, `${label}전공기초`, major.basic, (c) => mine(c) && c.category === "전공기초");
    addNeed(`t${s}-required`, `${label}전공필수`, major.required, (c) => mine(c) && c.category === "전공필수");
    addNeed(`t${s}-total`, `${label}전공 합계`, major.total, mine);
  }
  for (const g of req.liberalBasic)
    needs.push({ key: `lb-${g.group}`, label: `필수교양 ${g.label}`, need: g.need, have: basicHave(g.group), members: idx((c) => fills(c) === g.group), pred: () => false });
  const inArea = (c: Course) => c.category === "선택필수교양" && !!c.group && req.liberalAreas.includes(c.group);
  if (req.liberalAreaCredits.min > 0) addNeed("area-credits", "선택필수교양 학점", req.liberalAreaCredits.min, inArea);
  const { liberalCore } = req;
  if (liberalCore) addNeed("area-core", liberalCore.area, liberalCore.need, (c) => inArea(c) && c.group === liberalCore.area);
  // 교양 합계. 19학번부터는 일반선택도 세어서 자유 선택 학점으로 채워도 된다
  if (req.liberalTotal > 0) {
    addNeed("liberal-total", "교양 합계", req.liberalTotal, (c) => isLiberal(c, req));
    needs[needs.length - 1]!.open = req.liberalOpen;
  }

  // 이미 들은 과목 가운데 두 트랙에 모두 있는 과목. 어느 트랙으로 셀지 다시 고를 수 있다 (z = 1이면 다른 트랙으로 센다).
  const flex: Flex[] = [];
  if (input.hasTrack2 && input.allowReassign !== false) {
    const keyOf = (c: Course, slot = c.trackSlot) => `${slot}:${normName(c.name)}`;
    const twins = new Map<string, Course>();
    for (const c of input.courses) if (c.trackSlot && !twins.has(keyOf(c))) twins.set(keyOf(c), c);
    const takenKeys = new Set(input.taken.filter((c) => c.trackSlot).map((c) => keyOf(c)));
    for (const t of input.taken) {
      if (!t.trackSlot) continue;
      const other = t.trackSlot === 1 ? 2 : 1;
      const alt = twins.get(keyOf(t, other));
      if (alt && !takenKeys.has(keyOf(t, other))) flex.push({ taken: t, alt });
    }
  }

  const rows: string[] = [];
  const binaries = vars.map((v) => v.name);
  const generals: string[] = [];
  const bounds: string[] = [];
  let n = 0;
  const row = (expr: string) => rows.push(` c${n++}: ${expr}`);

  // 한 과목은 한 번만. 이름이 같은 과목(다른 코드)도 한 번만.
  byCourse.forEach((names) => names.length > 1 && row(`${linear(names.map((v) => [1, v]))} <= 1`));
  const sameName = new Map<string, number[]>();
  candidates.forEach((c, i) => sameName.set(normName(c.name), [...(sameName.get(normName(c.name)) ?? []), i]));
  for (const list of sameName.values()) {
    if (list.length < 2) continue;
    const names = list.flatMap((i) => byCourse[i]!);
    if (names.length > 1) row(`${linear(names.map((v) => [1, v]))} <= 1`);
  }
  for (const name of fixed) row(`${name} = 1`);

  // 학기별 수강 한도. f = 학생이 직접 고를 자유 선택 학점, L = 가장 무거운 학기의 학점.
  semesters.forEach((_, slot) => {
    const load: [number, string][] = [...bySlot[slot]!, [1, `f${slot}`]];
    row(`${linear(load)} <= ${caps[slot]}`);
    row(`${linear([...load, [-1, "L"]])} <= 0`);
    generals.push(`f${slot}`);
    bounds.push(` 0 <= f${slot} <= ${caps[slot]}`);
  });
  objective.push([3, "L"]);

  // 졸업요건. 못 채우면 s(부족분)가 생기고, 부족분은 큰 벌점으로 최대한 줄인다.
  // 인정 트랙을 바꾸면(z) 한쪽 트랙의 이수 학점이 줄고 다른 쪽이 는다. 그래서 오른쪽 값을 0으로 자르지 않는다.
  const creditsOf = (members: number[]) => members.flatMap((i) => byCourse[i]!.map((v): [number, string] => [candidates[i]!.credits, v]));
  const shifts = (pred: (c: Course) => boolean) =>
    flex.flatMap((f, k): [number, string][] => {
      const d = shift(pred, f);
      return d ? [[d, `z${k}`]] : [];
    });
  needs.forEach((need, k) => {
    objective.push([SHORT_PENALTY, `s${k}`]);
    const free = need.open ? semesters.map((_, slot): [number, string] => [1, `f${slot}`]) : [];
    row(`${linear([...creditsOf(need.members), ...shifts(need.pred), ...free, [1, `s${k}`]])} >= ${need.need - need.have}`);
  });
  flex.forEach((_, k) => {
    binaries.push(`z${k}`);
    objective.push([REASSIGN_COST, `z${k}`]);
  });
  const total: [number, string][] = [
    ...vars.map((v): [number, string] => [candidates[v.course]!.credits, v.name]),
    ...semesters.map((_, slot): [number, string] => [1, `f${slot}`]),
    ...shifts(() => true),
    [1, "sT"],
  ];
  objective.push([SHORT_PENALTY, "sT"]);
  row(`${linear(total)} >= ${req.totalCredits - sumCredits(input.taken)}`);

  // 선택필수교양은 분야 수도 채워야 한다. y = 그 분야를 한 과목이라도 들었는지.
  let areaNeed: Model["areaNeed"] = null;
  if (req.liberalAreaMin > 0) {
    const takenAreas = new Set(input.taken.filter(inArea).map((c) => c.group!));
    const open = req.liberalAreas.filter((a) => !takenAreas.has(a));
    const ys: [number, string][] = [];
    open.forEach((area, a) => {
      const names = idx((c) => inArea(c) && c.group === area).flatMap((i) => byCourse[i]!);
      if (!names.length) return;
      binaries.push(`y${a}`);
      ys.push([1, `y${a}`]);
      row(`${linear([...names.map((v): [number, string] => [1, v]), [-1, `y${a}`]])} >= 0`);
    });
    areaNeed = { need: req.liberalAreaMin, have: takenAreas.size };
    objective.push([SHORT_PENALTY * 3, "sA"]);
    row(`${linear([...ys, [1, "sA"]])} >= ${Math.max(0, req.liberalAreaMin - takenAreas.size)}`);
  }

  const lp = [
    "Minimize",
    ` obj: ${linear(objective)}`,
    "Subject To",
    ...rows,
    "Bounds",
    ...bounds,
    ...(generals.length ? ["General", ` ${generals.join(" ")}`] : []),
    ...(binaries.length ? ["Binary", ...chunk(binaries, 12).map((c) => ` ${c.join(" ")}`)] : []),
    "End",
  ].join("\n");

  return { lp, candidates, vars, needs, flex, areaNeed, size: { variables: binaries.length + generals.length + needs.length + 3, constraints: n }, caps, matched };
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

const empty = (input: AutoPlanInput, status: string, size = { variables: 0, constraints: 0 }, ms = 0): AutoPlanResult => ({
  solved: false,
  ok: false,
  status,
  semesters: input.semesters.map((semester) => ({ semester, term: input.termOf(semester), cap: input.capOf(semester), courseIds: [], credits: 0, free: 0 })),
  reasons: {},
  shortfalls: [],
  reassigned: [],
  freeCredits: 0,
  sampleCount: 0,
  size,
  ms,
});

/** 남은 학기에 과목을 배치한다. 요건을 다 못 채워도 가장 가까운 계획과 부족분을 돌려준다. */
export function autoPlan(input: AutoPlanInput, solver: LpSolver): AutoPlanResult {
  if (!input.semesters.length) return empty(input, "계획할 학기 없음");
  const started = Date.now();
  const model = buildModel(input);
  let solution: LpSolution;
  try {
    solution = solver.solve(model.lp, { time_limit: 10, mip_rel_gap: 0.005 });
  } catch (error) {
    return empty(input, `풀이 중 오류: ${error instanceof Error ? error.message : String(error)}`, model.size, Date.now() - started);
  }
  const ms = Date.now() - started;
  if (solution.Status !== "Optimal" && solution.Status !== "Time limit reached") return empty(input, solution.Status, model.size, ms);

  const value = (name: string) => solution.Columns[name]?.Primal ?? 0;
  const { candidates, needs } = model;
  const semesters: PlannedSemester[] = input.semesters.map((semester, slot) => ({
    semester,
    term: input.termOf(semester),
    cap: model.caps[slot]!,
    courseIds: [],
    credits: 0,
    free: Math.round(value(`f${slot}`)),
  }));
  const pinnedIds = new Set(Object.values(input.pinned ?? {}).flat());
  const reasons: Record<string, string[]> = {};
  let sampleCount = 0;
  for (const v of model.vars) {
    if (value(v.name) < 0.5) continue;
    const c = candidates[v.course]!;
    const sem = semesters[v.slot]!;
    sem.courseIds.push(c.id);
    sem.credits += c.credits;
    if (c.source === "sample") sampleCount += 1;
    const why: string[] = [];
    if (pinnedIds.has(c.id)) why.push("직접 담아 둔 과목");
    if (c.trackSlot) why.push(input.req.solo ? c.category : `제${c.trackSlot}트랙 ${c.category}`);
    else if (c.category === "필수교양") why.push("필수교양");
    else if (c.category === "선택필수교양") why.push(`선택필수교양 · ${c.group}`);
    const m = model.matched[v.course]!;
    if (m.length) why.push(`관심사 ${m.map((t) => `#${t}`).join(" ")}`);
    if (c.grade > 0 && yearOf(sem.semester) > c.grade) why.push(`권장 ${c.grade}학년 과목`);
    if (c.term) why.push(`${c.term}학기에만 개설`);
    reasons[c.id] = why;
  }

  // 인정 트랙을 바꿔 센 과목
  const moved = model.flex.filter((_, k) => value(`z${k}`) > 0.5);
  const reassigned: Reassigned[] = moved.map((f) => ({ takenId: f.taken.id, altId: f.alt.id }));
  const takenCredits = sumCredits(input.taken) + moved.reduce((acc, f) => acc + f.alt.credits - f.taken.credits, 0);

  // 자유 선택 학점은 어느 학기에 두어도 요건이 같다. 졸업학점에 꼭 필요한 만큼만 남기고 가벼운 학기부터 고르게 나눈다.
  const plannedCredits = semesters.reduce((acc, s) => acc + s.credits, 0);
  // 졸업학점은 찼는데 교양 합계가 모자라면 그만큼 남긴다
  const chosen = model.vars.filter((v) => value(v.name) > 0.5).map((v) => candidates[v.course]!);
  const openShort = needs.filter((n) => n.open).map((n) => n.need - n.have - sumCredits(chosen.filter(n.pred)));
  let freeLeft = Math.max(0, input.req.totalCredits - takenCredits - plannedCredits, ...openShort);
  for (const s of semesters) s.free = 0;
  while (freeLeft > 0) {
    const lightest = semesters.filter((s) => s.credits + s.free < s.cap).sort((a, b) => a.credits + a.free - (b.credits + b.free))[0];
    if (!lightest) break;
    lightest.free += 1;
    freeLeft -= 1;
  }

  // 부족분과 그 이유. 후보 과목을 다 들어도 모자라면 자료(개설 과목) 문제다.
  // 남은 학기에 놓을 수 없는 과목(개설 학기나 권장 학년이 안 맞음)도 후보로 센다. 학기를 늘리면 들을 수 있어서 자료가 모자란 것이 아니다.
  const shortfalls: Shortfall[] = [];
  needs.forEach((need, k) => {
    const short = Math.round(value(`s${k}`));
    if (short <= 0) return;
    // 인정 트랙을 바꿔서 얻을 수 있는 학점까지 더해도 모자라면 자료 문제다.
    const gain = model.flex.reduce((acc, f) => acc + Math.max(0, shift(need.pred, f)), 0);
    const available = need.have + gain + sumCredits(need.members.map((i) => candidates[i]!));
    // 두 트랙의 같은 요건을 합쳐서 봤을 때 과목(이름 기준)이 모자라면, 겹치는 과목을 한 트랙에만 셀 수 있어서 생긴 부족이다.
    const twin = /^t[12]-/.test(need.key) ? needs.find((n) => n !== need && n.key.slice(2) === need.key.slice(2)) : undefined;
    const both = twin ? [...need.members, ...twin.members] : [];
    const distinct = [...new Map(both.map((i) => [normName(candidates[i]!.name), candidates[i]!])).values()];
    const pairGain = twin ? model.flex.reduce((acc, f) => acc + Math.max(0, shift(need.pred, f) + shift(twin.pred, f)), 0) : 0;
    const cause =
      available < need.need ? "data" : twin && need.have + twin.have + pairGain + sumCredits(distinct) < need.need + twin.need ? "shared" : "capacity";
    shortfalls.push({ key: need.key, label: need.label, short, unit: "학점", cause });
  });
  if (Math.round(value("sT")) > 0) shortfalls.push({ key: "total", label: "졸업학점", short: Math.round(value("sT")), unit: "학점", cause: "capacity" });
  if (model.areaNeed && Math.round(value("sA")) > 0) {
    const areas = new Set(candidates.filter((c) => c.category === "선택필수교양" && c.group).map((c) => c.group));
    shortfalls.push({
      key: "area-count",
      label: "선택필수교양 분야 수",
      short: Math.round(value("sA")),
      unit: "개",
      cause: model.areaNeed.have + areas.size < model.areaNeed.need ? "data" : "capacity",
    });
  }

  return {
    solved: true,
    ok: shortfalls.length === 0,
    status: solution.Status,
    semesters,
    reasons,
    shortfalls,
    reassigned,
    freeCredits: semesters.reduce((acc, s) => acc + s.free, 0),
    sampleCount,
    size: model.size,
    ms,
  };
}

/** 인정 트랙을 바꿔 세기로 한 과목을 이수 과목 목록에 반영한다. */
export function applyReassigned(taken: Course[], courses: Course[], reassigned: Reassigned[]): Course[] {
  if (!reassigned.length) return taken;
  const byId = new Map(courses.map((c) => [c.id, c]));
  const swap = new Map(reassigned.map((r) => [r.takenId, r.altId]));
  return taken.map((c) => byId.get(swap.get(c.id) ?? "") ?? c);
}

export interface GraduationPlan {
  /** 주어진 학기 안에서 짠 계획. 요건을 다 못 채워도 가장 가까운 계획이다 */
  result: AutoPlanResult;
  /** 학기를 더 다니면 요건을 채우는 경우 그 계획 */
  extended: AutoPlanResult | null;
  /** 더 다녀야 하는 학기 수. 주어진 학기 안에 되면 0, 늘려도 안 되면 null */
  extraSemesters: number | null;
}

/**
 * 정규 학기 안에 못 끝내면 초과학기를 하나씩 늘려 가며 언제 졸업요건을 채우는지 찾는다.
 * 개설 과목 자체가 모자란 요건은 학기를 늘려도 풀리지 않으므로 그때는 멈춘다.
 */
export function planToGraduate(input: AutoPlanInput, solver: LpSolver, maxExtra = 4): GraduationPlan {
  const result = autoPlan(input, solver);
  if (!result.solved || result.ok) return { result, extended: null, extraSemesters: result.ok ? 0 : null };
  const onlyData = (r: AutoPlanResult) => r.shortfalls.every((s) => s.cause !== "capacity");
  if (onlyData(result)) return { result, extended: null, extraSemesters: null };
  let last = Math.max((input.regular ?? 0) - 1, ...input.semesters);
  let semesters = input.semesters;
  for (let extra = 1; extra <= maxExtra; extra++) {
    last += 1;
    semesters = [...semesters, last];
    const next = autoPlan({ ...input, semesters }, solver);
    if (!next.solved) break;
    if (next.ok) return { result, extended: next, extraSemesters: extra };
    if (onlyData(next)) break;
  }
  return { result, extended: null, extraSemesters: null };
}
