// 학사일정을 새로 맞춘 결과를 이 기기에 둔다. 앱에 든 자료가 더 새것이면 앱의 것을 쓴다.
// 학교가 주소를 열어 주면(lib/schoolLink의 SCHOOL.calendar) 하루에 한 번 스스로 맞춘다.
import { useEffect, useSyncExternalStore } from "react";
import { BUILT_IN, cleanEvents, mergeEvents, readSchoolIcs, type SchoolCalendar } from "./calendar";
import { addDays, isDay, todayOf } from "./days";
import { getSchool, SCHOOL } from "./schoolLink";

const KEY = "naksan-nav-next:cal";
const dayText = (d: string) => `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
const listeners = new Set<() => void>();
let kept: SchoolCalendar | null = null;

function read(): SchoolCalendar {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<SchoolCalendar> | null;
    const events = cleanEvents(v?.events);
    if (events.length > 0 && isDay(v?.checked) && v.checked >= BUILT_IN.checked && v.checked <= addDays(todayOf(), 1)) return { events, checked: v.checked };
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
/**
 * 받은 ICS 글로 맞춘다. 읽지 못하면 이유를 돌려준다. live는 방금 학교 주소에서 받은 것이다.
 * 파일은 받아 둔 지 오래됐을 수 있어서 만든 날을 확인한 날로 적고, 지금 일정보다 옛것이면 맞추지 않는다.
 */
export function syncCalendar(text: string, live = false): SyncDone | { why: string } {
  const got = readSchoolIcs(text);
  if ("why" in got) return got;
  const now = snapshot();
  const today = todayOf();
  if (!live && !got.made) return { why: "언제 받은 파일인지 적혀 있지 않아 맞추지 않았습니다. 학교 홈페이지에서 다시 받습니다." };
  if (!live && got.made! < now.checked) return { why: `${dayText(got.made!)}에 받은 파일입니다. 지금 일정은 ${dayText(now.checked)}에 확인한 것이라 맞추지 않았습니다.` };
  const { events, added, changed, gone } = mergeEvents(now.events, got.events);
  try {
    localStorage.setItem(KEY, JSON.stringify({ events, checked: live || got.made! > today ? today : got.made }));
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

const listen = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};

let asked = false;
/** 학교 주소에서 새로 받지 못했는지 */
let missed = false;
export function useCalendar(): SchoolCalendar & { own: boolean; missed: boolean } {
  const cal = useSyncExternalStore(listen, snapshot);
  const failed = useSyncExternalStore(listen, () => missed);
  useEffect(() => {
    if (asked || !SCHOOL.calendar || cal.checked >= todayOf()) return;
    asked = true;
    void getSchool("calendar").then((got) => {
      missed = "why" in ("text" in got ? syncCalendar(got.text, true) : got);
      // 받지 못했으면 다음에 화면을 열 때 다시 부른다
      asked = !missed;
      if (missed) listeners.forEach((fn) => fn());
    });
  }, [cal.checked]);
  return { ...cal, own: cal !== BUILT_IN, missed: failed };
}
