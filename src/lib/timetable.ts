// 시간표 짜기. 학업계획의 한 학기에 담은 과목마다 분반을 하나씩 골라 겹치지 않는 시간표를 만든다. 같은 조건이면 늘 같은 결과가 나온다.
import { normName } from "../data/hansung";
import type { SectionBook, SectionRow } from "../data/sections2026";
import type { Course } from "../types";

export const WEEK = ["월", "화", "수", "목", "금"] as const;
export const SAT = "토";

export interface Section {
  /** 과목코드-분반 */
  key: string;
  name: string;
  /** 0 주간 · 1 야간 · 2 합반 */
  night: 0 | 1 | 2;
  online: number;
  meets: { day: string; from: number; to: number; room: string; text: string }[];
  /** 1학년만 듣는 분반 */
  first: boolean;
  /** 주간과 야간이 서로 들을 수 없는 분반 */
  cross: boolean;
}

export const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** 토요일 교시의 순서. 1, 1M, 2, 2M… 토요일은 시각 안내가 없어 교시로만 겹침을 본다 */
const rank = (p: string) => (parseInt(p, 10) - 1) * 2 + (p.endsWith("M") ? 1 : 0);

function toSection(code: string, [name, night, online, meets, limit = ""]: SectionRow): Section {
  return {
    key: `${code}-${name}`,
    name,
    night,
    online,
    first: limit.includes("1"),
    cross: !limit.includes("x"),
    meets: meets.map(([day, from, to, room = ""]) =>
      typeof from === "number"
        ? { day, from, to: to as number, room, text: `${day} ${clock(from)}~${clock(to as number)}` }
        : { day, from: rank(from), to: rank(String(to)) + 1, room, text: `${day} ${from === to ? from : `${from}~${to}`}교시` },
    ),
  };
}

/** 과목의 분반. 과목코드로 찾고 코드가 없으면 이름이 같은 과목에서 찾는다 */
export function sectionsOf(book: SectionBook, course: Pick<Course, "code" | "name">): Section[] {
  const own = course.code ? book[course.code] : undefined;
  if (own) return own[1].map((row) => toSection(course.code!, row));
  const name = normName(course.name);
  return Object.entries(book).flatMap(([code, [n, rows]]) => (normName(n) === name ? rows.map((row) => toSection(code, row)) : []));
}

export interface Prefs {
  /** 수업 시간대: 모두 · 18시 전에 끝나는 수업 · 18시부터 시작하는 수업 */
  span: "all" | "day" | "night";
  /** 비우고 싶은 요일 */
  free: string[];
  /** 9시에 시작하는 수업 빼기 */
  late: boolean;
}
export const NO_PREFS: Prefs = { span: "all", free: [], late: false };
export const NIGHT_AT = 18 * 60;

export interface Want {
  id: string;
  sections: Section[];
}
export interface Table {
  /** 과목마다 고른 분반. 넣지 못한 과목은 null */
  picks: Record<string, Section | null>;
  /** 수업이 있는 요일 */
  days: string[];
  /** 수업 사이에 비는 시간(분) */
  gap: number;
  /** 지키지 못한 조건: 비우고 싶던 요일과 시간대를 벗어난 수업의 수 */
  broken: number;
  dropped: string[];
  cost: number;
}

export const clash = (a: Section, b: Section) => a.meets.some((x) => b.meets.some((y) => x.day === y.day && x.from < y.to && y.from < x.to));
/** 한 분반 안에서 시간이 겹치면 시험이나 묶음 수업이라 그대로 둔다 */
const off = (m: Section["meets"][number], p: Prefs) =>
  m.day !== SAT && ((p.span === "day" && m.to > NIGHT_AT) || (p.span === "night" && m.from < NIGHT_AT) || (p.late && m.from < 10 * 60)) ? 1 : 0;

const DROP = 1e8;
const BREAK = 1e5;
const DAY = 400;
const SATURDAY = 600;

/** 넣지 못한 과목, 지키지 못한 조건, 학교에 가는 날, 비는 시간의 차례로 따진다 */
export function costOf(list: Section[], dropped: number, p: Prefs): { cost: number; days: string[]; gap: number; broken: number } {
  const meets = list.flatMap((s) => s.meets);
  const days = [...WEEK, SAT].filter((d) => meets.some((m) => m.day === d));
  let gap = 0;
  for (const d of WEEK) {
    const day = meets.filter((m) => m.day === d).sort((a, b) => a.from - b.from);
    let end = day[0]?.to ?? 0;
    for (const m of day) {
      gap += Math.max(0, m.from - end - 15);
      end = Math.max(end, m.to);
    }
  }
  const broken = meets.reduce((n, m) => n + off(m, p), 0) + days.filter((d) => p.free.includes(d)).length;
  return { cost: dropped * DROP + broken * BREAK + days.length * DAY + (days.includes(SAT) ? SATURDAY : 0) + gap, days, gap, broken };
}

/** 한 번에 따져 볼 자리의 끝. 여기까지 가면 그때까지 가장 나은 것을 낸다 */
const NODES = 400_000;

/**
 * 나은 차례로 count개까지 낸다. 첫째보다 과목을 덜 넣거나 조건을 덜 지키는 것은 넣지 않는다.
 * locks에 분반을 적은 과목은 그 분반만 쓴다.
 */
export function makeTables(wants: Want[], prefs: Prefs, locks: Record<string, string> = {}, count = 8): { tables: Table[]; done: boolean } {
  const items = wants
    .map((w) => {
      const own = w.sections.filter((s) => s.key === locks[w.id]);
      const use = own.length ? own : w.sections;
      // 시간이 똑같은 분반은 하나만 따진다
      const seen = new Map<string, Section>();
      for (const s of use) {
        const k = s.meets.map((m) => `${m.day}${m.from}-${m.to}`).sort().join();
        if (!seen.has(k)) seen.set(k, s);
      }
      return { id: w.id, options: [...seen.values()].map((s) => ({ s, own: costOf([s], 0, prefs).cost })).sort((a, b) => a.own - b.own).map((o) => o.s) };
    })
    .filter((w) => w.options.length > 0)
    .sort((a, b) => a.options.length - b.options.length);

  const best: Table[] = [];
  let nodes = 0;
  const picked: (Section | null)[] = [];
  /** 앞으로 무엇을 더 넣어도 줄지 않는 값: 비는 시간은 채워질 수 있어 뺀다 */
  const floor = () => {
    const list = picked.filter((s): s is Section => s !== null);
    const c = costOf(list, picked.length - list.length, prefs);
    return c.cost - c.gap;
  };
  const walk = (at: number) => {
    if (nodes >= NODES) return;
    nodes += 1;
    if (at === items.length) {
      const list = picked.filter((s): s is Section => s !== null);
      const c = costOf(list, picked.length - list.length, prefs);
      if (best.length === count && c.cost >= best[count - 1]!.cost) return;
      const to = best.findIndex((t) => t.cost > c.cost);
      best.splice(to < 0 ? best.length : to, 0, {
        picks: Object.fromEntries(items.map((w, i) => [w.id, picked[i]!])),
        dropped: items.filter((_, i) => !picked[i]).map((w) => w.id),
        ...c,
      });
      if (best.length > count) best.pop();
      return;
    }
    if (best.length === count && floor() >= best[count - 1]!.cost) return;
    for (const s of items[at]!.options) {
      if (picked.some((o) => o && clash(o, s))) continue;
      picked.push(s);
      walk(at + 1);
      picked.pop();
    }
    picked.push(null);
    walk(at + 1);
    picked.pop();
  };
  walk(0);
  const top = best[0];
  return { tables: top ? best.filter((t) => t.dropped.length === top.dropped.length && t.broken === top.broken) : [], done: nodes < NODES };
}
