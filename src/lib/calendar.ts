// 학부 학사일정. 자료는 학교 홈페이지의 ICS를 옮긴 data/calendar.ts이고 이 기기에서 새 파일로 바꿀 수 있다 (lib/calendarStore).
// 학생의 계획(지금 학기, 휴학, 계절학기, 조기졸업)을 보고 내가 챙길 일정인지 가린다.
import { CALENDAR_LINES, CALENDAR_SOURCE } from "../data/calendar";
import { addDays, daysBetween, isDay } from "./days";
import { REGULAR, type PlanView } from "./planView";
import { EARLY_AT } from "./termPlan";

export interface CalEvent {
  id: string;
  /** 2027-03-29 */
  from: string;
  /** 끝나는 날. 그날도 들어간다 */
  to: string;
  title: string;
}
export interface SchoolCalendar {
  events: CalEvent[];
  /** 학교 홈페이지에서 받은 날 */
  checked: string;
}

const iso = (d: string) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
const byDate = (a: CalEvent, b: CalEvent) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.title.localeCompare(b.title, "ko");

/** 모양이 맞는 일정만 날짜 순서로 남긴다. 저장된 값과 밖에서 온 파일도 이 문을 지난다 */
export function cleanEvents(list: unknown): CalEvent[] {
  if (!Array.isArray(list)) return [];
  const seen = new Map<string, CalEvent>();
  for (const x of list.slice(0, 2000) as Partial<CalEvent>[]) {
    if (!x || typeof x.id !== "string" || typeof x.from !== "string" || typeof x.to !== "string" || typeof x.title !== "string") continue;
    const title = x.title.replace(/\s+/g, " ").trim().slice(0, 80);
    if (!title || !isDay(x.from) || !isDay(x.to) || x.to < x.from) continue;
    seen.set(x.id, { id: x.id.slice(0, 80), from: x.from, to: x.to, title });
  }
  return [...seen.values()].sort(byDate);
}

export const BUILT_IN: SchoolCalendar = {
  checked: CALENDAR_SOURCE.checked,
  events: cleanEvents(CALENDAR_LINES.split("\n").map((l) => {
    const [id, from, to, title] = l.split("|") as [string, string, string, string];
    return { id, from: iso(from), to: iso(to), title };
  })),
};

/**
 * ICS 글을 읽는다. 학교 파일은 끝나는 날을 그대로 적고(2일이면 2일) 표준의 종일 일정은 그다음 날을 적는다.
 * 그래서 날짜만 적힌 끝(VALUE=DATE)은 하루 앞으로 당기고, 학교 파일처럼 시각이 붙은 끝은 그대로 둔다.
 */
export const parseIcs = (text: string): CalEvent[] => cleanEvents(rawIcs(text));

/** 학부 학사일정의 일정 번호 앞에 학교가 붙이는 글자. 대학원이나 개인 캘린더의 파일과 가른다 */
const UID = /^schedule-39-(\d+)(?:@hansung\.ac\.kr)?$/;
/**
 * 학교 홈페이지에서 받은(또는 이 앱이 내보낸) 학부 학사일정 파일만 읽는다. 다른 일정이 하나라도 섞이면 받지 않는다.
 * made는 파일을 만든 날이다. 학교는 받는 순간의 시각을 모든 일정의 DTSTAMP에 적는다.
 */
export function readSchoolIcs(text: string): { events: CalEvent[]; made?: string } | { why: string } {
  const raw = rawIcs(text);
  const events = cleanEvents(raw);
  if (events.length < 5 || raw.some((e) => !UID.test(e.uid))) return { why: "학부 학사일정 파일이 아닙니다. 학교 홈페이지의 「학부학사일정」에서 받은 schedule.ics를 고릅니다." };
  if (events.length !== new Set(raw.map((e) => e.id)).size) return { why: "파일의 일정 가운데 읽지 못한 것이 있어 맞추지 않았습니다. 파일을 다시 받습니다." };
  const stamps = raw.map((e) => e.stamp).filter(isDay).sort();
  return { events, made: stamps[0] };
}

function rawIcs(text: string): (CalEvent & { uid: string; stamp: string })[] {
  // 긴 줄은 다음 줄 첫 칸을 비워 접어 둔다
  const lines = text.slice(0, 2_000_000).replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const out: (CalEvent & { uid: string; stamp: string })[] = [];
  let now: Record<string, { value: string; date: boolean }> | null = null;
  for (const l of lines) {
    if (l.startsWith("BEGIN:VEVENT")) now = {};
    else if (l.startsWith("END:VEVENT") && now) {
      // 날짜가 망가진 일정도 넘겨서 부르는 쪽이 몇 건을 못 읽었는지 알게 한다
      const from = iso(now.DTSTART?.value ?? "");
      const last = iso((now.DTEND ?? now.DTSTART)?.value ?? "");
      const to = now.DTEND?.date && isDay(last) && last > from ? addDays(last, -1) : last;
      const title = (now.SUMMARY?.value ?? "").replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1");
      const uid = (now.UID?.value ?? `${from}-${title}`).trim();
      out.push({ uid, id: UID.exec(uid)?.[1] ?? uid, from, to, title, stamp: iso(now.DTSTAMP?.value ?? "") });
      now = null;
    } else if (now) {
      const cut = l.indexOf(":");
      if (cut < 0) continue;
      const [name, ...rest] = l.slice(0, cut).split(";");
      now[name!.toUpperCase()] = { value: l.slice(cut + 1).trim(), date: rest.some((r) => /^VALUE=DATE$/i.test(r)) };
    }
  }
  return out;
}

/** 캘린더 앱에 담거나 구독하는 ICS. 종일 일정으로 적어서 시간대가 달라도 날짜가 밀리지 않는다 */
export function toIcs({ events, checked }: SchoolCalendar): string {
  const esc = (s: string) => s.replace(/([\\;,])/g, "\\$1");
  const num = (d: string) => d.replace(/-/g, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//naksan-nav-next//school calendar//KO",
    "X-WR-CALNAME:한성대 학사일정",
    "REFRESH-INTERVAL;VALUE=DURATION:P1D",
    ...events.flatMap((e) => [
      "BEGIN:VEVENT",
      `UID:schedule-39-${e.id}@hansung.ac.kr`,
      `DTSTAMP:${num(checked)}T000000Z`,
      `DTSTART;VALUE=DATE:${num(e.from)}`,
      `DTEND;VALUE=DATE:${num(addDays(e.to, 1))}`,
      `SUMMARY:${esc(e.title)}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

const monthNo = (e: CalEvent) => Number(e.from.slice(0, 4)) * 12 + Number(e.from.slice(5, 7));
const perMonth = (list: CalEvent[]) => list.reduce((acc, e) => acc.set(monthNo(e), (acc.get(monthNo(e)) ?? 0) + 1), new Map<number, number>());
/**
 * 새 파일이 다루는 달인지. 한 해치 파일로 다른 해를 지우지 않으려고 본다. 지금 자료의 절반 이상이 담긴 달과 그 사이의 달만 다룬 것으로 친다.
 * 다른 해의 일정이 하나 섞여 있어도 그 달을 비우지 않는다.
 */
function coveredBy(old: CalEvent[], fresh: CalEvent[]): (e: CalEvent) => boolean {
  const was = perMonth(old);
  const full = [...perMonth(fresh)].filter(([m, n]) => n * 2 >= (was.get(m) ?? 0)).map(([m]) => m).sort((a, b) => a - b);
  return (e) => full.some((m, i) => monthNo(e) === m || (monthNo(e) > m && monthNo(e) < (full[i + 1] ?? m) && full[i + 1]! - m <= 3));
}

/** 새로 받은 일정이 지금 것과 무엇이 다른지. 새 파일이 다루는 기간 안에서만 견준다 */
export function mergeEvents(old: CalEvent[], fresh: CalEvent[]): { events: CalEvent[]; added: CalEvent[]; changed: CalEvent[]; gone: CalEvent[] } {
  const covered = coveredBy(old, fresh);
  const have = new Map(old.map((e) => [e.id, e]));
  const next = new Map(fresh.map((e) => [e.id, e]));
  const gone = old.filter((e) => !next.has(e.id) && covered(e));
  const out = new Set(gone.map((e) => e.id));
  return {
    events: [...old.filter((e) => !next.has(e.id) && !out.has(e.id)), ...fresh].sort(byDate),
    added: fresh.filter((e) => !have.has(e.id)),
    changed: fresh.filter((e) => {
      const was = have.get(e.id);
      return !!was && (was.from !== e.from || was.to !== e.to || was.title !== e.title);
    }),
    gone,
  };
}

/** 일정이 어느 학기의 것인지 (calIndex와 같은 반 학기 번호). 겨울방학의 마무리 일정은 앞 해 2학기에 든다 */
export function termOfEvent({ from, title }: CalEvent): number {
  const year = Number(from.slice(0, 4));
  const month = Number(from.slice(5, 7));
  const late = month <= 2 && /계절학기|졸업예정자|학위수여식/.test(title);
  // 여름의 계절학기와 졸업 마무리는 1학기, 8월의 신청은 2학기다
  const summer = (month === 7 && !/트랙변경/.test(title)) || (month === 8 && /학위수여식/.test(title));
  if (late) return year * 2 - 1;
  return year * 2 + (month <= 6 || summer ? 0 : 1);
}

/** mine: 내 계획에 걸린 일정 · all: 다니는 학생 모두 · other: 나와 상관없는 일정 */
export type Reach = "mine" | "all" | "other";
export interface MyEvent extends CalEvent {
  reach: Reach;
  /** mine이면 까닭 */
  why?: string;
}

/** 그 일정이 이 학생에게 어떤 것인지. tracks는 정한 트랙의 수(0~2)다. 계획에 없는 때(졸업 뒤, 입학 전)의 일정은 other다 */
export function reachOf(view: PlanView, entryYear: number, tracks: number, e: CalEvent): { reach: Reach; why?: string } {
  const term = termOfEvent(e);
  const cals = Array.from({ length: Math.max(view.termCount, view.gradAt + 1) }, (_, i) => view.calOf(i).year * 2 + view.calOf(i).term - 1);
  const at = cals.indexOf(term);
  const first = cals[0]!;
  const last = cals[view.gradAt] ?? cals[cals.length - 1]!;
  const mine = (why: string) => ({ reach: "mine" as const, why });
  const other = { reach: "other" as const };
  const t = e.title;
  if (/시무식|종무식|학사협의회|수업평가|개시일$|재입학|전과|수업일수/.test(t)) return other;
  /** 휴학 중인 학기 */
  const away = (n: number) => n > first && n < last && !cals.includes(n);
  if (/휴·?복학/.test(t)) return away(term) && !away(term - 1) ? mine("휴학 시작") : at > 0 && away(term - 1) ? mine("복학") : other;
  if (at < 0 || at > view.gradAt) return other;
  if (/조기졸업/.test(t)) return view.early && at === EARLY_AT ? mine("조기졸업 계획") : entryYear <= 2014 ? mine("14학번 이전") : other;
  if (/졸업예정자|학위수여식/.test(t)) return at !== view.gradAt || (view.early && /유예/.test(t)) ? other : mine(/수여식/.test(t) ? "졸업" : "마지막 학기");
  if (/초과학기/.test(t)) return at >= REGULAR ? mine("초과학기") : other;
  if (/계절학기/.test(t)) return view.plans[at]?.season ? mine("계절학기 계획") : other;
  if (/신입생, 편입생 수강신청|^입학식/.test(t)) return at === 0 ? mine("입학 학기") : other;
  const grade = /(\d)학년 수강신청/.exec(t);
  if (grade) return Number(grade[1]) === Math.min(4, Math.floor(at / 2) + 1) && !(at === 0 && term % 2 === 0) ? mine(`${view.labelOf(at)} 신청`) : other;
  // 입학하는 학기에는 1차 정정이 끝난 뒤에 처음 신청하고 그 앞의 방학은 없다
  if (/수강신청\(1차\) 정정|방학 종료/.test(t) && at === 0) return other;
  // 신입생은 1학년 2학기에 처음 신청한다 (학사운영팀 「트랙선택 안내」 2026-04-30)
  if (/트랙선택/.test(t)) return tracks > 1 || at === 0 ? other : mine(tracks === 0 ? "트랙 미정" : "제2트랙 미선택");
  if (/다전공|트랙변경|졸업/.test(t)) return other;
  return { reach: "all" };
}
export const myEvents = (view: PlanView, entryYear: number, tracks: number, events: CalEvent[]): MyEvent[] => events.map((e) => ({ ...e, ...reachOf(view, entryYear, tracks, e) }));

/** 그 학기의 일정 가운데 이름이 맞는 첫 일정. 학교가 아직 내지 않은 해면 없다 */
export const eventIn = (events: CalEvent[], cal: { year: number; term: 1 | 2 }, name: RegExp) => events.find((e) => name.test(e.title) && termOfEvent(e) === cal.year * 2 + cal.term - 1);

const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
/** 3월 29일 ~ 4월 3일 */
export const rangeText = ({ from, to }: Pick<CalEvent, "from" | "to">) => (from === to ? md(from) : from.slice(0, 7) === to.slice(0, 7) ? `${md(from)} ~ ${Number(to.slice(8, 10))}일` : `${md(from)} ~ ${md(to)}`);
/** 진행 중 · 오늘 · D-3 */
export function whenText({ from, to }: Pick<CalEvent, "from" | "to">, today: string): string {
  const left = daysBetween(today, from);
  if (left > 0) return `D-${left}`;
  if (today > to) return "지남";
  if (from === to) return "오늘";
  return today === to ? "오늘까지" : "진행 중";
}
