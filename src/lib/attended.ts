// 다닌 학기 고르기의 계산. 입학한 해부터 이번 학기까지 쉰 학기만 빼면 지금이 몇 학년 몇 학기인지, 1-1이 언제였는지, 휴학이 어디에 몇 학기 끼었는지가 모두 정해진다.
// 학기는 모두 calIndex(연도 * 2 + 학기 - 1)로 센다.
import type { Calendar } from "../state/store";
import type { Admission } from "../types";
import { REGULAR } from "./planView";
import { baseOf } from "./requirements";
import { emptyTerm, REST_MAX, type SemesterPlan } from "./termPlan";

/** 초과학기를 넣을 수 있는 칸 수 */
const EXTRA_MAX = 4;
const at = (c: Calendar) => c.year * 2 + (c.term - 1);
const cal = (n: number): Calendar => ({ year: Math.floor(n / 2), term: ((n % 2) + 1) as 1 | 2 });

/** 입학 구분마다 건너뛴 학기 수. 2학년 편입은 2-1부터, 3학년 편입은 3-1부터 다닌다 */
export const ENTRY_BASES = [
  { base: 0, name: "신입학" },
  { base: 2, name: "2학년 편입" },
  { base: 4, name: "3학년 편입" },
] as const;

/** 학생이 고른 값 */
export interface Attended {
  base: number;
  /** 편입생이면 학사편입인지 */
  bachelor?: boolean;
  /** 쉰 학기 */
  off: number[];
  /** 이번 학기에 쉬고 있을 때 복학하기로 해 둔 학기. 없거나 지났으면 다음 학기에 복학하는 것으로 본다 */
  back?: number;
}

export interface Standing {
  /** 고를 수 있는 학기. 입학한 해 1학기부터 이번 학기까지 */
  slots: number[];
  /** 그 달력 학기가 몇 번째 재학 학기인지 (0 = 1-1). 쉰 학기는 없다 */
  stepOf: (slot: number) => number | undefined;
  /** 이번 학기(쉬고 있으면 복학할 학기)가 몇 번째 재학 학기인지. 8 이상이면 초과학기다 */
  step: number;
  /** 그 학기가 열리는 달력 학기 */
  slot: number;
  /** 이번 학기에 쉬는지 */
  resting: boolean;
  /** 지금까지 쉰 학기 수 */
  rested: number;
  /** 저장할 값. 앱은 지금 학기를 4-2까지만 두므로 초과학기에 다니면 4-2가 지금 학기가 되고 그 뒤에 초과학기 칸을 연다 */
  save: AttendedSave | null;
}
export interface AttendedSave {
  current: number;
  anchor: Calendar;
  /** 학기마다 바로 앞에 쉰 학기 수. 적지 않은 학기는 0이다. step까지만 정한다 */
  rests: Record<number, number>;
  /** 정해진 마지막 재학 학기 */
  last: number;
  /** 편입생이면 편입 구분과 학년 */
  admission?: Admission;
}

/** now는 이번 학기다 (store의 upcomingCalendar) */
export function standingOf(entryYear: number, { base, bachelor, off, back = 0 }: Attended, now: number): Standing {
  const first = entryYear * 2;
  const slots = Array.from({ length: Math.max(1, now - first + 1) }, (_, i) => first + i);
  const gone = new Set(off);
  const went = slots.filter((s) => !gone.has(s));
  const resting = gone.has(slots[slots.length - 1]!);
  // 이번 학기에 쉬면 다음 학기에 돌아오는 것으로 본다. 학기 일정에서 휴학을 더 길게 잡아 두었으면 그 학기에 돌아온다
  const all = resting ? [...went, Math.max(slots[slots.length - 1]! + 1, back)] : went;
  const step = base + all.length - 1;
  const slot = all[all.length - 1]!;
  const rests: Record<number, number> = {};
  all.forEach((s, i) => {
    const gap = i ? s - all[i - 1]! - 1 : 0;
    if (gap > 0) rests[base + i] = Math.min(gap, REST_MAX);
  });
  const current = Math.min(step, REGULAR - 1);
  // 편입한 첫 학기가 4-2보다 뒤일 수는 없어서 all[current - base]는 늘 있다
  const admission: Admission | undefined = base > 0 ? { kind: bachelor ? "학사편입" : "일반편입", transferGrade: (base / 2 + 1) as 2 | 3 } : undefined;
  const save = step < REGULAR + EXTRA_MAX ? { current, anchor: cal(all[current - base]!), rests, last: step, ...(admission && { admission }) } : null;
  return { slots, stepOf: (s) => (went.includes(s) ? base + went.indexOf(s) : undefined), step, slot, resting, rested: slots.length - went.length, save };
}

/**
 * 고른 학기대로 휴학을 다시 놓는다. 담은 과목은 학기 이름(1-1, 1-2)을 따라가고 앞으로의 휴학은 그대로다. 학기 수가 같은 휴학은 종류도 남긴다.
 * was는 고치기 전에 이미 지난 마지막 재학 학기다 (lastWent). 그 칸까지의 휴학은 지난 휴학이라 고른 학기에 없으면 지운다
 */
export function withAttended(plans: SemesterPlan[], { rests, last }: AttendedSave, was = last): SemesterPlan[] {
  const more = Array.from({ length: Math.max(0, last + 1 - plans.length) }, emptyTerm);
  return [...plans, ...more].map((p, i) => {
    const n = i <= last ? (rests[i] ?? 0) : 0;
    if (i === 0 || i > Math.max(last, was) || (p.rest?.n ?? 0) === n) return p;
    return { ...p, rest: n > 0 ? { n, kind: p.rest?.kind ?? "leave" } : undefined };
  });
}

/** 지금 학기 뒤에 계획해 둔 학기도 달력이 이미 왔으면 다닌 것으로 본다. 초과학기에 다니면 지금 학기(4-2)보다 뒤다 */
const isPast = (i: number, calOf: (semester: number) => Calendar, current: number, now: number) => i <= current || at(calOf(i)) <= now;
/** 저장된 계획에서 이미 지났거나 다니고 있는 마지막 재학 학기. 이번 학기에 쉬면 복학할 학기다 */
export const lastWent = (plans: SemesterPlan[], calOf: (semester: number) => Calendar, current: number, now: number) => plans.reduce((hit, _, i) => (isPast(i, calOf, current, now) ? i : hit), current);

/** 입학한 해보다 앞에 놓인 학기 수로 편입한 학년을 짐작한다. 편입 구분을 저장하기 전의 자료에 쓴다 */
export const guessBase = (before: number): number => ENTRY_BASES.reduce<number>((hit, e) => (Math.abs(e.base - before) < Math.abs(hit - before) ? e.base : hit), 0);

/** 저장된 계획에서 거꾸로 읽는다. 창을 다시 열었을 때의 첫 값이다 */
export function attendedOf(entryYear: number, plans: SemesterPlan[], calOf: (semester: number) => Calendar, current: number, now: number, admission?: Admission): Attended {
  const first = entryYear * 2;
  const base = baseOf(admission);
  const slots = plans.flatMap((_, i) => (i >= base && isPast(i, calOf, current, now) ? [at(calOf(i))] : []));
  const off: number[] = [];
  for (let s = first; s <= now; s++) if (!slots.includes(s)) off.push(s);
  const back = slots.find((s) => s > now);
  return { base, off, ...(admission?.kind === "학사편입" && { bachelor: true }), ...(back !== undefined && { back }) };
}

/**
 * 성적이 있는 학기로 다닌 학기를 고른다. 바로 앞 학기와 이번 학기는 성적이 없어도 쉬었는지 알 수 없어서 was(전에 고른 값)를 따른다. 없으면 다닌 것으로 둔다.
 * late가 참이면 성적표의 마지막 학기보다 뒤도 was를 따른다. 저장해 둔 내 자료가 오래된 성적표보다 새것일 때 쓴다
 */
export function attendedFrom(entryYear: number, graded: number[], now: number, was?: Attended, late = false): Attended {
  const off: number[] = [];
  const end = late && graded.length ? Math.min(now - 1, Math.max(...graded) + 1) : now - 1;
  for (let s = entryYear * 2; s <= now; s++) if (!graded.includes(s) && (s < end || was?.off.includes(s))) off.push(s);
  return { base: was?.base ?? 0, off, ...(was?.bachelor && { bachelor: true }), ...(was?.back !== undefined && { back: was.back }) };
}
