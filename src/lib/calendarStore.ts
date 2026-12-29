// 학사일정을 새로 맞춘 결과를 이 기기에 둔다. 앱에 든 자료가 더 새것이면 앱의 것을 쓴다.
// 학교가 주소를 열어 주면(lib/schoolLink의 SCHOOL.calendar) 하루에 한 번 스스로 맞춘다.
import { useEffect, useSyncExternalStore } from "react";
import { BUILT_IN, cleanEvents, mergeEvents, parseIcs, type SchoolCalendar } from "./calendar";
import { todayOf } from "./days";
import { getSchool, SCHOOL } from "./schoolLink";

const KEY = "naksan-nav-next:cal";
const listeners = new Set<() => void>();
let kept: SchoolCalendar | null = null;

function read(): SchoolCalendar {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<SchoolCalendar> | null;
    const events = cleanEvents(v?.events);
    if (events.length > 0 && typeof v?.checked === "string" && v.checked >= BUILT_IN.checked) return { events, checked: v.checked.slice(0, 10) };
  } catch {
    // 저장된 것이 망가졌으면 앱의 자료를 쓴다
  }
  return BUILT_IN;
}
const snapshot = () => (kept ??= read());
const tell = () => {
  kept = null;
  listeners.forEach((fn) => fn());
};

export interface SyncDone {
  added: number;
  changed: number;
  gone: number;
}
/** 받은 ICS 글로 맞춘다. 읽지 못하면 이유를 돌려준다 */
export function syncCalendar(text: string): SyncDone | { why: string } {
  const fresh = parseIcs(text);
  if (fresh.length < 5) return { why: "학사일정 파일이 아닙니다. 학교 홈페이지에서 받은 schedule.ics를 고릅니다." };
  const { events, added, changed, gone } = mergeEvents(snapshot().events, fresh);
  try {
    localStorage.setItem(KEY, JSON.stringify({ events, checked: todayOf() }));
  } catch {
    return { why: "이 기기에 저장할 자리가 없습니다." };
  }
  tell();
  return { added: added.length, changed: changed.length, gone: gone.length };
}
export function resetCalendar() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // 막혀 있으면 지울 것도 없다
  }
  tell();
}

let asked = false;
export function useCalendar(): SchoolCalendar & { own: boolean } {
  const cal = useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, snapshot);
  useEffect(() => {
    if (asked || !SCHOOL.calendar || cal.checked >= todayOf()) return;
    asked = true;
    void getSchool("calendar").then((got) => "text" in got && syncCalendar(got.text));
  }, [cal.checked]);
  return { ...cal, own: cal !== BUILT_IN };
}
