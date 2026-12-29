// 트랙 비교의 표와 그래프가 같이 쓰는 값. lib/trackSwitch가 계산한 TrackCase에서 꺼내기만 한다.
// 여기서 새로 세는 것은 없다. 더하기와 빼기뿐이다. 표와 그래프가 이 파일의 같은 함수에서 값을 받아야 숫자가 어긋나지 않는다.
import { useEffect, useState } from "react";
import type { Shortfall } from "../lib/autoPlan";
import type { TakenMove, TrackCase } from "../lib/trackSwitch";
import { looseOf } from "../lib/termPlan";
import { REGULAR, type App } from "../state/store";
import type { Course } from "../types";

export const sumCredits = (list: Course[]) => list.reduce((acc, c) => acc + c.credits, 0);
/** 졸업 시기가 정해지는 판정인지 */
export const graduates = (c: TrackCase) => c.verdict === "ok" || c.verdict === "extra";
/** 졸업하는 학기. 설계가 넣지 않는 학점(교환학생, 계절학기, 직접 적은 과목)이 더 뒤에 있으면 그 학기다 */
export const endAt = (app: App, c: TrackCase) => app.plans.reduce((acc, _, i) => (app.fixedOf(i) > 0 ? Math.max(acc, i) : acc), Math.max(c.lastSemester, app.lastTerm));
/** 계산을 끝내지 못했는지 */
export const broken = (c: TrackCase) => c.verdict === "error";

/** 화면 폭 조건. 틀의 기준(1199 / 899 / 719px)만 넘긴다 */
export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    // 인쇄하는 동안에는 폭 조건이 종이 폭으로 바뀐다. 찍는 도중에 칸 수가 달라지면 끝에 빈 쪽이 남아서 화면의 값을 그대로 둔다.
    const change = () => {
      if (!window.matchMedia("print").matches) setOn(media.matches);
    };
    change();
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, [query]);
  return on;
}

/** 받침에 따라 「으로」나 「로」를 붙인다. 마지막 한글로 정한다 */
export function withRo(name: string): string {
  const last = [...name].reverse().find((ch) => /[가-힣]/.test(ch));
  if (!last) return `${name}(으)로`;
  const final = (last.charCodeAt(0) - 0xac00) % 28;
  return `${name}${final === 0 || final === 8 ? "로" : "으로"}`;
}

/** 「+2」「−2」. 0은 부르는 쪽에서 따로 적는다 */
export const signed = (n: number) => `${n > 0 ? "+" : "−"}${Math.abs(n)}`;

/* ───────── 계열: 지금 트랙과 후보 트랙 ───────── */

export interface Series {
  /** 트랙 id */
  id: string;
  /** 색. 0 지금(파랑), 1 후보 1(보라), 2 후보 2(진한 보라). compare.css의 cp-s0~2 */
  slot: 0 | 1 | 2;
  /** 「지금」「후보」「후보 1」 */
  role: string;
  name: string;
  /** 단과대학과 학부 */
  unit: string;
}

/** 비교하는 트랙마다 하나. cases와 같은 순서다 (지금 제2트랙이 있으면 맨 앞) */
export function seriesOf(cases: TrackCase[]): Series[] {
  const many = cases.filter((c) => !c.current).length > 1;
  let n = 0;
  return cases.map((c) => {
    if (!c.current) n += 1;
    return {
      id: c.ref.track.id,
      slot: c.current ? 0 : n >= 2 ? 2 : 1,
      role: c.current ? "지금" : many ? `후보 ${n}` : "후보",
      name: c.ref.track.name,
      unit: `${c.ref.college} ${c.ref.unit}`,
    };
  });
}

/* ───────── 판정 ───────── */

export interface View {
  /** ok 파랑, bad 빨강, hold 회색 (판정을 내리지 못함) */
  tone: "ok" | "bad" | "hold";
  /** 판정 앞에 붙는 말. 비교표에서는 큰 판정 아래에 작게 적는다 */
  lead?: string;
  title: string;
  detail?: string;
}

/** 조기졸업 계획이면 4-1까지 7학기만 본다 */
const leadOf = (app: App) => (app.early ? `${app.lastTerm + 1}학기 내` : "정규 학기 내");

/** 두 트랙이 같은 과목을 요구해서 모자라는지. 한 과목은 한 트랙에만 센다 */
export const overlaps = (c: TrackCase) => c.final.shortfalls.some((s) => s.cause === "shared");

/** 비교표의 판정 줄에 적는 글. 색과 함께 글이 판정을 말한다 */
export function viewOf(app: App, c: TrackCase): View {
  const lead = leadOf(app);
  if (c.verdict === "ok") return { tone: "ok", lead, title: "졸업 가능" };
  const over = c.lastSemester - REGULAR + 1;
  if (c.verdict === "extra") return { tone: "bad", lead, title: "졸업 불가", detail: over > 0 ? `초과학기 ${over}학기 필요` : `${app.labelOf(c.lastSemester)}까지 다니면 충족` };
  if (c.verdict === "error") return { tone: "hold", title: "계산 실패" };
  if (c.verdict === "short") return { tone: "bad", lead, title: "졸업 불가", detail: "학기와 학점 한도 부족" };
  // 겹치는 과목을 어떻게 셀지는 학과가 정할 몫이라 졸업할 수 없다고 적지 않는다.
  // 개설 자료가 모자라 끝까지 계산하지 못한 것도 불가능하다는 뜻이 아니라서 판정을 미룬다.
  return overlaps(c) ? { tone: "bad", title: "요건 미충족", detail: "두 트랙 과목 중복, 학과 확인 필요" } : { tone: "hold", title: "판정 보류", detail: "개설 자료 부족" };
}

export const fullTitle = (v: View) => (v.lead ? `${v.lead} ${v.title}` : v.title);

/** 요건을 못 채운 까닭 */
export const CAUSE: Record<Shortfall["cause"], string> = {
  data: "개설 과목 부족",
  shared: "두 트랙 과목 중복",
  capacity: "학기·한도 부족",
};

/** 다른 트랙 찾기의 판정 (남은 정규 학기로만 본다). 미충족과 보류는 비교 결과의 판정과 같은 말을 쓴다 */
export type ScanKind = "ok" | "more" | "lack" | "hold" | "error";

/** regular는 계획의 학기 수다. 조기졸업 계획이면 7학기로 센다 */
export const scanText = (regular: number): Record<ScanKind, { text: string; cls: string }> => ({
  ok: { text: regular < REGULAR ? `${regular}학기 내 가능` : "정규 학기 내 가능", cls: "v-plan" },
  more: { text: regular < REGULAR ? `${regular}학기 내 불가` : "학기 추가 필요", cls: "cp-warn" },
  lack: { text: "요건 미충족", cls: "v-lack" },
  hold: { text: "판정 보류", cls: "cp-warn" },
  error: { text: "계산 실패", cls: "cp-z" },
});

export const scanKind = (c: TrackCase): ScanKind =>
  c.verdict === "error" ? "error" : graduates(c) ? "ok" : c.verdict === "short" ? "more" : overlaps(c) ? "lack" : "hold";

/* ───────── 이수 과목 인정 변화 ───────── */

/** 이수 과목 하나가 그 트랙에서 마지막에 세어지는 과목. 계획이 인정 트랙을 바꿔 셌으면 바꾼 뒤의 과목이다 */
export const landed = (c: TrackCase, m: TakenMove): Course => c.reassigned.find((r) => r.from.id === m.to.id)?.to ?? m.to;

/** 표의 한 열을 그릴 때 읽는 값. TrackCase에 있는 값을 꺼내 쓸 뿐이다 */
export function factsOf(app: App, c: TrackCase, base: TrackCase | undefined) {
  const lost = c.moves.filter((m) => m.fate === "general");
  /** 앞서 트랙을 바꾸면서 이미 일반선택이 된 과목. 이번에 새로 바뀌는 것이 아니다 */
  const already = lost.filter((m) => m.from.category === "일반선택").length;
  /** 견줄 지금 트랙. 지금 트랙 열에서는 없다. 어느 한쪽이라도 계산하지 못했으면 견주지 않는다 */
  const other = c.current || broken(c) || !base || broken(base) ? undefined : base;
  /** 졸업 학기의 차이 (학기 수) */
  const gap = other && graduates(c) && graduates(other) ? endAt(app, c) - endAt(app, other) : null;
  /** 앞으로 들을 제2트랙 전공 학점의 차이 */
  const more = other ? c.toTake - other.toTake : null;
  return { lost, already, count: c.count, gap, more };
}

/** 한 번에 보일 수보다 트랙이 많을 때 보일 트랙과 탭. 두 열이면 지금 트랙을 두고 후보 하나를 고른다 */
export function pickShown(cases: TrackCase[], cols: number, tab: string | null): { shown: TrackCase[]; tabs: TrackCase[] } {
  const [first, ...rest] = cases;
  if (!first || cases.length <= cols) return { shown: cases, tabs: [] };
  if (cols === 1) {
    // 지금 트랙이 있으면 후보부터 보인다. 후보 칸에 달라지는 과목이 다 적혀 있어서다.
    const fallback = first.current ? (rest[0] ?? first) : first;
    return { shown: [cases.find((c) => c.ref.track.id === tab) ?? fallback], tabs: cases };
  }
  const side = rest.find((c) => c.ref.track.id === tab) ?? rest[0];
  return { shown: side ? [first, side] : [first], tabs: rest };
}

/* ───────── 요건 막대: 제2트랙 전공 요건 ───────── */

export interface BarRow {
  series: Series;
  /** 이수: 지금 학기 전까지 들은 과목 가운데 이 트랙 전공으로 세는 학점 */
  now: number;
  /** 계획 포함: 이수 + 이 트랙 계획의 전공 학점 */
  end: number;
}

export interface BarGroup {
  key: string;
  label: string;
  /** 졸업 기준 */
  need: number;
  rows: BarRow[];
}

/** 요건 표와 같은 순서: 전공 합계, 전공기초, 전공필수 */
const REQ_ORDER = ["total", "basic", "required"] as const;

/** 요건마다 한 묶음. 계산을 끝내지 못한 트랙은 줄을 두지 않는다 */
export function barGroups(cases: TrackCase[], series: Series[]): BarGroup[] {
  const live = cases.flatMap((c, i) => (broken(c) ? [] : [{ c, s: series[i]! }]));
  const head = live[0]?.c ?? cases[0];
  if (!head) return [];
  return REQ_ORDER.flatMap((key) => {
    const first = head.progress.find((p) => p.key === key);
    if (!first) return [];
    const rows = live.flatMap(({ c, s }) => {
      const p = c.progress.find((x) => x.key === key);
      return p ? [{ series: s, now: p.now, end: p.end }] : [];
    });
    return [{ key, label: first.label, need: first.need, rows }];
  });
}

/* ───────── 누적 학점: 학기마다 그 트랙 기준의 학점 ───────── */

/**
 * 학기마다 그 트랙 기준의 학점 (0 = 1-1).
 * 지난 학기는 그 트랙 기준으로 다시 센 이수 과목(c.taken)에서, 시작 학기부터는 그 트랙의 계획(c.final)에서 온다.
 * c.taken은 스토어의 takenBefore(start)와 같은 순서라서 (학기 순서대로 과목, 맨 끝에 자유 선택 학점) 학기별 과목 수만큼 잘라 읽는다.
 */
export function caseCredits(app: App, c: TrackCase, start: number): number[] {
  const out: number[] = [];
  let at = 0;
  for (let i = 0; i < start; i++) {
    const count = app.coursesOf(i).length;
    out.push(sumCredits(c.taken.slice(at, at + count)) + looseOf(app.saved.plans[i]));
    at += count;
  }
  const planned = new Map(c.final.semesters.map((s) => [s.semester, s.credits + s.free]));
  for (let i = start; i <= endAt(app, c); i++) out[i] = (planned.get(i) ?? 0) + app.fixedOf(i);
  return Array.from(out, (v) => v ?? 0);
}

export interface LineData {
  series: Series;
  /** 학기별 학점 */
  credits: number[];
  /** 학기별 누적 학점 */
  values: number[];
  /** 계획의 마지막 학기 번호 */
  last: number;
  /** 마지막 학기까지의 누적 학점 */
  total: number;
  graduates: boolean;
  /** 판정의 색 (표의 판정 줄과 같다) */
  tone: View["tone"];
  /** 「2029년 2월 졸업 예정」「요건 미충족」「판정 보류」 */
  end: string;
}

/** 트랙마다 한 줄. 계획이 없는 트랙(계산 실패)은 줄을 두지 않는다 */
export function lineData(app: App, cases: TrackCase[], series: Series[], start: number): LineData[] {
  return cases.flatMap((c, i) => {
    if (broken(c) || c.final.semesters.length === 0) return [];
    const credits = caseCredits(app, c, start);
    let acc = 0;
    const values = credits.map((v) => (acc += v));
    const tone = viewOf(app, c).tone;
    const end = graduates(c) ? `${app.gradOf(endAt(app, c))} 졸업 예정` : tone === "hold" ? "판정 보류" : "요건 미충족";
    return [{ series: series[i]!, credits, values, last: credits.length - 1, total: acc, graduates: graduates(c), tone, end }];
  });
}

/** 학기의 상태. 틀의 학생 띠, 학기별 계획과 같은 말을 쓴다 */
export const stateOf = (semester: number, start: number) => (semester < start ? "이수" : semester === start ? "수강 중" : "계획");

export interface TermName {
  index: number;
  /** 「1-1」「초과 1학기」 */
  label: string;
  /** 가로축에 쓰는 짧은 이름. 「초과1」 */
  short: string;
  /** 가로축이 아주 좁을 때. 「초1」 */
  tiny: string;
}

/** 가로축의 학기 이름. 가장 긴 계획의 마지막 학기까지 */
export function termNames(app: App, lines: LineData[]): TermName[] {
  const count = Math.max(app.lastTerm + 1, ...lines.map((l) => l.last + 1));
  return Array.from({ length: count }, (_, index) => {
    const n = index - REGULAR + 1;
    const label = app.labelOf(index);
    return { index, label, short: n > 0 ? `초과${n}` : label, tiny: n > 0 ? `초${n}` : label };
  });
}
