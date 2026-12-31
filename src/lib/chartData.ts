// 화면의 표와 그래프가 같이 쓰는 값. 스토어(useApp)가 계산해 둔 값을 표와 그래프가 쓰기 좋은 모양으로 꺼내기만 한다.
// 여기서 새로 세는 것은 없다. 더하기와 빼기뿐이다. 표와 그래프는 이 파일의 같은 함수에서 값을 받아야 숫자가 어긋나지 않는다.
import { soloOf } from "../data/entries";
import type { Category } from "../types";
import { STUDY_LABELS } from "./terms";
import type { PlanView } from "./planView";
import { REQ, type Progress, type RequirementStatus, type TrackProgress } from "./requirements";
import { looseOf, seasonName, type Away, type Rest } from "./termPlan";

/* ───────── 이수구분 ───────── */

export type CatKey = "pg" | "sg" | "jg" | "jp" | "js" | "is";

export interface CatDef {
  /** CSS 변수 --c-<key> 와 클래스 tag--<key> 에 쓰는 이름 */
  key: CatKey;
  category: Category;
  /** 두 글자 줄임말 */
  short: string;
}

/** 이수구분의 정해진 순서. 쌓은 막대, 범례, 표의 칸이 모두 이 순서다 (교양, 전공, 일반선택). 색은 app.css의 --c-* */
export const CATS: CatDef[] = [
  { key: "pg", category: "필수교양", short: "필교" },
  { key: "sg", category: "선택필수교양", short: "선교" },
  { key: "jg", category: "전공기초", short: "전기" },
  { key: "jp", category: "전공필수", short: "전필" },
  { key: "js", category: "전공선택", short: "전선" },
  { key: "is", category: "일반선택", short: "일선" },
];
const CAT_BY_NAME = new Map(CATS.map((c) => [c.category, c]));
export const catOf = (category: Category): CatDef => CAT_BY_NAME.get(category)!;
const zeroCats = (): Record<CatKey, number> => ({ pg: 0, sg: 0, jg: 0, jp: 0, js: 0, is: 0 });

/* ───────── 학점 나누기: 이수 / 수강 중 / 계획 / 부족 ───────── */

export interface CreditSplit {
  /** 기준 */
  need: number;
  /** 이수: 지금 학기 전까지 */
  done: number;
  /** 수강 중: 지금 학기 */
  now: number;
  /** 계획: 지금 학기 뒤 */
  plan: number;
  /** 취득 = 이수 + 수강 중 */
  have: number;
  /** 계획 포함 = 취득 + 계획 */
  total: number;
  /** 부족 = 기준 - 계획 포함 (0 아래로 내려가지 않는다) */
  lack: number;
}

/** 세 시점의 값(지금 학기 전, 지금 학기까지, 계획 끝)을 이수 / 수강 중 / 계획 / 부족으로 나눈다 */
function split(done: Progress, now: Progress, plan: Progress): CreditSplit {
  return {
    need: plan.need,
    done: done.have,
    now: now.have - done.have,
    plan: plan.have - now.have,
    have: now.have,
    total: plan.have,
    lack: Math.max(0, plan.need - plan.have),
  };
}

/** 졸업학점 */
export const creditSplit = (app: PlanView): CreditSplit => split(app.statusDone.totalCredits, app.statusNow.totalCredits, app.statusPlan.totalCredits);

/** 막대에 그릴 길이. 기준을 넘는 학점은 기준에서 자른다 (숫자는 자르지 않고 그대로 적는다) */
export function barParts(s: CreditSplit): { done: number; now: number; plan: number; rest: number } {
  const done = Math.min(s.done, s.need);
  const now = Math.min(s.have, s.need) - done;
  const plan = Math.min(s.total, s.need) - done - now;
  return { done, now, plan, rest: s.need - done - now - plan };
}

/* ───────── 졸업요건 줄 ───────── */

/** met: 취득으로 채움. planned: 계획을 다 들으면 채움. lack: 계획으로도 모자람 */
export type ReqVerdict = "met" | "planned" | "lack";

export interface RequirementItem extends CreditSplit {
  key: string;
  group: "total" | "track1" | "track2" | "liberal";
  /** 묶음 이름. 「제1트랙」「교양」. 졸업학점은 묶음이 없다 */
  groupLabel?: string;
  /** 묶음 이름 옆에 붙는 말 (트랙 이름) */
  groupNote?: string;
  /** 묶음 안에서의 이름. 「전공 합계」 */
  label: string;
  /** 묶음 없이 혼자 쓸 때의 이름. 「제1트랙 전공 합계」 */
  fullLabel: string;
  /** 합계 줄 아래의 세부 줄 */
  sub: boolean;
  unit: "학점" | "개";
  verdict: ReqVerdict;
  /** 트랙을 아직 고르지 않아서 생긴 줄. 트랙을 골라야 채울 수 있다 */
  pickTrack?: boolean;
}

/** 제1트랙을 정하지 않은 학생의 트랙 이름 자리에 적는 말 */
export const UNDECIDED = "트랙 미정";

/** 「분야 수」는 줄이 바뀔 때 한 덩어리로 내려간다 (좁은 칸에서 「수」만 혼자 떨어지지 않게 끊지 않는 빈칸을 쓴다) */
const AREA_COUNT = "선택필수교양 분야\u00A0수";

const verdictOf = (s: CreditSplit): ReqVerdict => (s.have >= s.need ? "met" : s.total >= s.need ? "planned" : "lack");

/**
 * 졸업요건 줄. 학업 현황의 막대와 표, 학업계획의 표가 같은 줄을 같은 순서로 쓴다.
 * 순서: 졸업학점, 제1트랙(전공 합계, 전공기초, 전공필수), 제2트랙, 교양(필수교양, 선택필수교양 학점, 선택필수교양 분야 수).
 * 학과나 전공 하나로 졸업하는 학생(심화전공)은 제2트랙 줄이 없다.
 * 기준이 0인 요건은 줄을 두지 않는다 (16학번 이전의 전공기초와 전공필수, 학사편입생의 교양). 교양 합계는 일반선택까지 세는 학번이면 늘 차서 모자랄 때만 둔다. 트랙을 고르지 않았으면 「전공 합계」 한 줄만 둔다 (트랙 하나의 전공 학점이 통째로 남아 있다).
 */
export function requirementItems(app: PlanView): RequirementItem[] {
  const { student, statusDone: d, statusNow: n, statusPlan: p } = app;
  const item = (more: Omit<RequirementItem, keyof CreditSplit | "verdict">, pick: (s: RequirementStatus) => Progress): RequirementItem => {
    const s = split(pick(d), pick(n), pick(p));
    return { ...more, ...s, verdict: verdictOf(s) };
  };
  const track = (slot: 1 | 2, name: string): RequirementItem[] => {
    const of = (s: RequirementStatus): TrackProgress => (slot === 1 ? s.track1 : s.track2)!;
    const group = slot === 1 ? "track1" : "track2";
    const pre = REQ.solo ? "" : `제${slot}트랙 `;
    const base = { group, groupLabel: REQ.solo ?? `제${slot}트랙`, groupNote: slot === 2 && REQ.minor ? `${name} · 부전공` : name, unit: "학점" } as const;
    return [
      item({ ...base, key: `t${slot}-total`, label: "전공 합계", fullLabel: `${pre}전공 합계`, sub: false }, (s) => of(s).total),
      item({ ...base, key: `t${slot}-basic`, label: "전공기초", fullLabel: `${pre}전공기초`, sub: true }, (s) => of(s).basic),
      item({ ...base, key: `t${slot}-required`, label: "전공필수", fullLabel: `${pre}전공필수`, sub: true }, (s) => of(s).required),
    ];
  };
  const liberal = { group: "liberal", groupLabel: "교양", unit: "학점", sub: false } as const;
  const none = (slot: 1 | 2, groupNote: string): RequirementItem => ({
    key: `t${slot}-none`,
    group: slot === 1 ? "track1" : "track2",
    groupLabel: `제${slot}트랙`,
    groupNote,
    label: "전공 합계",
    fullLabel: `제${slot}트랙 전공`,
    sub: false,
    unit: "학점",
    pickTrack: true,
    need: REQ.major.total,
    done: 0,
    now: 0,
    plan: 0,
    have: 0,
    total: 0,
    lack: REQ.major.total,
    verdict: "lack",
  });
  const all = [
    item({ key: "total", group: "total", label: "졸업학점", fullLabel: "졸업학점", sub: false, unit: "학점" }, (s) => s.totalCredits),
    ...(student.track1 ? track(1, student.track1.track.name) : [none(1, UNDECIDED)]),
    ...(student.track2 && p.track2 ? track(2, student.track2.track.name) : REQ.solo ? [] : [none(2, "미선택")]),
    item({ ...liberal, key: "liberal-basic", label: "필수교양", fullLabel: "필수교양" }, (s) => s.liberalBasicTotal),
    item({ ...liberal, key: "area-credits", label: "선택필수교양 학점", fullLabel: "선택필수교양 학점" }, (s) => s.areaCredits),
    item({ ...liberal, key: "area-core", label: p.areaCore.name, fullLabel: p.areaCore.name, sub: true }, (s) => s.areaCore),
    item({ ...liberal, key: "area-count", label: AREA_COUNT, fullLabel: AREA_COUNT, unit: "개" }, (s) => s.areaCount),
    item({ ...liberal, key: "liberal-total", label: "교양 합계", fullLabel: "교양 합계" }, (s) => s.liberalTotal),
  ];
  return all.filter((it) => it.need > 0 && (it.key !== "liberal-total" || !REQ.liberalOpen || it.lack > 0));
}

/** 판정별 줄 수. 미충족 + 계획 충족 + 충족 = 전체 */
export function verdictCounts(items: RequirementItem[]): Record<ReqVerdict, number> {
  const out: Record<ReqVerdict, number> = { met: 0, planned: 0, lack: 0 };
  for (const it of items) out[it.verdict] += 1;
  return out;
}

/* ───────── 학기 ───────── */

export type TermState = "done" | "now" | "plan";
export const TERM_STATE_LABEL: Record<TermState, string> = { done: "이수", now: "수강 중", plan: "계획" };

export interface TermDatum {
  /** 0 = 1-1 */
  index: number;
  /** 「1-1」「초과 1학기」 */
  label: string;
  /** 그래프 가로축에 쓰는 짧은 이름. 「1-1」「초과1」 */
  short: string;
  /** 가로축이 아주 좁을 때 쓰는 이름. 「1-1」「초1」 */
  tiny: string;
  year: number;
  term: 1 | 2;
  /**
   * 「2025년 1학기」. 지금 학기의 달력에서 앞뒤로 센 값이다.
   * 지난 학기(state가 done)에는 화면에 적지 않는다: 휴학이 끼면 지난 학기의 달력은 알 수 없다.
   */
  calText: string;
  state: TermState;
  /** 초과학기 */
  extra: boolean;
  /** 이수구분별 학점. 과목을 정하지 않은 자유 선택 학점은 일반선택(is)에 들어 있다 */
  credits: Record<CatKey, number>;
  /** 이수구분별 과목 수 (자유 선택 학점은 과목이 아니라서 세지 않는다) */
  counts: Record<CatKey, number>;
  /** 그 학기 학점 합 (스토어의 creditsOf와 같은 값). 뒤 방학의 계절학기까지 넣는다 */
  total: number;
  /** 신청 한도에 드는 학점. 계절학기를 뺀 것이다 */
  load: number;
  /** 이 학기의 신청 한도 */
  cap: number;
  /** 그 학번의 기본 한도 */
  baseCap: number;
  /** 이 학기까지의 누적 학점 */
  cumulative: number;
  courseCount: number;
  /** 과목 미지정 자유 선택 학점 (계절학기의 것은 season에 있다) */
  free: number;
  /** 이 학기 바로 앞의 휴학 */
  rest?: Rest;
  /** 교환학생이나 학점교류 */
  away?: Away;
  /** 이 학기를 마치고 조기졸업한다 */
  early: boolean;
  /** 뒤 방학의 계절학기. name은 「여름학기」 */
  season?: { name: string; courses: number; free: number; credits: number };
  /** 엇학기 (1학기 순서의 학기가 달력으로는 2학기이거나 그 반대) */
  offbeat: boolean;
}

/** 학기마다 한 줄. 학기 수는 초과학기를 더한 만큼이다 (8~12) */
export function termData(app: PlanView): TermDatum[] {
  let cumulative = 0;
  return app.plans.slice(0, app.termCount).map((p, index) => {
    const credits = zeroCats();
    const counts = zeroCats();
    const list = app.coursesOf(index);
    for (const c of list) {
      const key = catOf(c.category).key;
      credits[key] += c.credits;
      counts[key] += 1;
    }
    credits.is += looseOf(p);
    const total = app.creditsOf(index);
    cumulative += total;
    const cal = app.calOf(index);
    const extra = index >= STUDY_LABELS.length;
    const n = index - STUDY_LABELS.length + 1;
    return {
      index,
      label: app.labelOf(index),
      short: extra ? `초과${n}` : app.labelOf(index),
      tiny: extra ? `초${n}` : app.labelOf(index),
      year: cal.year,
      term: cal.term,
      calText: `${cal.year}년 ${cal.term}학기`,
      state: index < app.current ? "done" : index === app.current ? "now" : "plan",
      extra,
      credits,
      counts,
      total,
      load: app.loadOf(index),
      cap: app.capOf(index),
      baseCap: REQ.baseCreditsPerSemester,
      cumulative,
      courseCount: list.length,
      free: p.free,
      rest: index > 0 ? p.rest : undefined,
      away: p.away,
      early: app.early && index === app.lastTerm,
      season: p.season && {
        name: seasonName(cal.term),
        courses: p.season.courseIds.length,
        free: p.season.free,
        credits: total - app.loadOf(index),
      },
      offbeat: app.offbeat(index),
    };
  });
}

/** 이수 / 수강 중 / 계획 학기의 학점 합. creditSplit의 done, now, plan과 같은 값이다 */
export function stateTotals(terms: TermDatum[]): Record<TermState, number> {
  const out: Record<TermState, number> = { done: 0, now: 0, plan: 0 };
  for (const t of terms) out[t.state] += t.total;
  return out;
}

/** 이수구분별 학점 합 */
export function catTotals(terms: TermDatum[]): Record<CatKey, number> {
  const out = zeroCats();
  for (const t of terms) for (const c of CATS) out[c.key] += t.credits[c.key];
  return out;
}

export interface YearDatum {
  key: string;
  /** 「1학년」「초과학기」 */
  title: string;
  terms: TermDatum[];
  /** 이수구분별 학점 (이수 + 수강 중 + 계획) */
  credits: Record<CatKey, number>;
  /** 그 가운데 계획 학기(지금 학기 뒤)의 학점 */
  planned: Record<CatKey, number>;
  total: number;
  /** 신청 한도에 드는 학점과 그 학년 학기들의 한도 합 */
  load: number;
  cap: number;
  /** 한도 밖의 계절학기 학점 */
  season: number;
  extra: boolean;
}

/** 학년마다 한 묶음. 초과학기는 맨 뒤에 한 묶음으로 둔다 */
export function yearData(terms: TermDatum[]): YearDatum[] {
  const make = (key: string, title: string, list: TermDatum[], extra: boolean): YearDatum => ({
    key,
    title,
    terms: list,
    credits: catTotals(list),
    planned: catTotals(list.filter((t) => t.state === "plan")),
    total: list.reduce((acc, t) => acc + t.total, 0),
    load: list.reduce((acc, t) => acc + t.load, 0),
    cap: list.reduce((acc, t) => acc + t.cap, 0),
    season: list.reduce((acc, t) => acc + (t.season?.credits ?? 0), 0),
    extra,
  });
  const regular = terms.filter((t) => !t.extra);
  const extra = terms.filter((t) => t.extra);
  const years = Array.from({ length: Math.ceil(regular.length / 2) }, (_, y) => make(`y${y + 1}`, `${y + 1}학년`, regular.slice(y * 2, y * 2 + 2), false));
  return extra.length > 0 ? [...years, make("extra", "초과학기", extra, true)] : years;
}

/* ───────── 학생 띠 ───────── */

export interface StudentFacts {
  /** 「25학번」 */
  idText: string;
  /** 지금 학기. 「3-1」 */
  nowLabel: string;
  /** 「3학년 1학기」 */
  nowLong: string;
  /** 「2027-1」 */
  nowCal: string;
  /** 제1트랙 이름. 정하지 않았으면 null이고 entry에 입학한 학부가 있다 */
  track1: string | null;
  entry: string | null;
  /** 제2트랙 이름. 고르지 않았으면 null */
  track2: string | null;
  /** 제2트랙 없이 학과나 전공 하나로 졸업하면 「심화전공 78학점」 */
  solo: string | null;
  /** 전체 학기 칸 */
  terms: TermDatum[];
  /** 이수한 학기 수, 남은 학기 수 (지금 학기는 빼고 센다), 그 가운데 초과학기 수 */
  doneCount: number;
  leftCount: number;
  extraCount: number;
  /** 예시 학생 자료인지 */
  demo: boolean;
}

/**
 * 학생 띠에 적는 값. 휴학 학기 수는 적지 않는다: 앱이 받는 값이 아니고 학번과 지금 학기의 달력 차이로는 알 수 없다
 * (초과학기, 재입학, 시작 화면의 기본값으로도 차이가 난다).
 */
export function studentFacts(app: PlanView & { saved?: { demo?: boolean } }, terms: TermDatum[] = termData(app)): StudentFacts {
  const { student } = app;
  const now = terms[app.current];
  const solo = soloOf(student);
  const [grade, half] = app.labelOf(app.current).split("-");
  return {
    idText: `${String(student.entryYear % 100).padStart(2, "0")}학번`,
    nowLabel: app.labelOf(app.current),
    nowLong: half ? `${grade}학년 ${half}학기` : app.labelOf(app.current),
    nowCal: now ? `${now.year}-${now.term}` : "",
    track1: student.track1?.track.name ?? null,
    entry: student.entry?.name ?? null,
    track2: student.track2?.track.name ?? null,
    solo: solo ? `${solo.name} ${solo.total}학점` : null,
    terms,
    doneCount: terms.filter((t) => t.state === "done").length,
    leftCount: terms.filter((t) => t.state === "plan").length,
    extraCount: terms.filter((t) => t.extra).length,
    demo: !!app.saved?.demo,
  };
}
