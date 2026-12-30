// 시간표 화면에서 고른 것: 조건과 직접 고른 분반. 시간표는 저장하지 않고 이것으로 다시 짠다. 이 기기에만 둔다.
import { useSyncExternalStore } from "react";
import { NO_PREFS, WEEK, type Prefs } from "./timetable";

const KEY = "naksan-nav-next:tt:v1";
/** 학기마다: 과목마다 직접 고른 분반, 몇 번째 시간표를 보는지 */
export interface TermPick {
  locks: Record<string, string>;
  at: number;
}
interface Kept {
  prefs: Prefs;
  terms: Record<string, TermPick>;
}
export const NO_PICK: TermPick = { locks: {}, at: 0 };
const EMPTY: Kept = { prefs: NO_PREFS, terms: {} };

function parse(raw: string | null): Kept {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<Kept> | null;
    if (!v || typeof v !== "object") return EMPTY;
    const p = (v.prefs ?? {}) as Partial<Prefs>;
    const terms: Kept["terms"] = {};
    for (const [k, t] of Object.entries(v.terms ?? {})) {
      const locks = Object.fromEntries(Object.entries(t?.locks ?? {}).filter(([, s]) => typeof s === "string"));
      terms[k] = { locks, at: Number.isInteger(t?.at) && t.at > 0 ? t.at : 0 };
    }
    return { prefs: { span: p.span === "day" || p.span === "night" ? p.span : "all", free: Array.isArray(p.free) ? WEEK.filter((d) => p.free!.includes(d)) : [], late: p.late === true }, terms };
  } catch {
    return EMPTY;
  }
}

let raw: string | null | undefined;
let kept = EMPTY;
const watchers = new Set<() => void>();
function read(): Kept {
  let now: string | null = null;
  try {
    now = localStorage.getItem(KEY);
  } catch {
    // 저장 공간이 막혀 있으면 이 창이 열려 있는 동안만 기억한다
    return kept;
  }
  if (now !== raw) {
    raw = now;
    kept = parse(now);
  }
  return kept;
}
function commit(next: Kept) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    kept = next;
  }
  watchers.forEach((fn) => fn());
}
function watch(fn: () => void) {
  watchers.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    watchers.delete(fn);
    window.removeEventListener("storage", fn);
  };
}

export const useTimetable = () => useSyncExternalStore(watch, read);
/** 조건을 바꾸면 모든 학기를 다시 짜므로 첫 시간표부터 보인다 */
export const setPrefs = (prefs: Prefs) => commit({ prefs, terms: Object.fromEntries(Object.entries(read().terms).map(([k, t]) => [k, { ...t, at: 0 }])) });
export const setTermPick = (term: number, pick: TermPick) => commit({ ...read(), terms: { ...read().terms, [term]: pick } });
export function clearTimetable() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    kept = EMPTY;
  }
  watchers.forEach((fn) => fn());
}
