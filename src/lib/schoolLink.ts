// 학교 시스템과 잇는 곳. 학교가 주소를 주면 SCHOOL에 적기만 하면 된다. 비어 있으면 학생이 옮겨 적거나 붙여 넣는다.
// 자료 모양과 서버가 지킬 것은 README의 「학교 시스템과 잇기」, 예시는 server/school에 있다.
//
// 받은 자료는 이 기기에서만 쓴다. 다른 곳으로 보내지 않고 공유 주소와 커뮤니티 글에도 담지 않는다.
import { isDay } from "./days";
import { clean, isObj, line } from "./text";

/** 학교가 여는 주소. calendar는 ICS, records와 activities는 JSON이다. 앱을 학교 서버에 두면 /api/records처럼 적어도 된다 */
export const SCHOOL = {
  /** 학사일정 */
  calendar: (import.meta.env?.VITE_SCHOOL_CALENDAR as string | undefined) ?? "",
  /** 종합정보시스템의 이수 내역 */
  records: (import.meta.env?.VITE_SCHOOL_RECORDS as string | undefined) ?? "",
  /** 스마트자기관리시스템의 비교과 */
  activities: (import.meta.env?.VITE_SCHOOL_ACTIVITIES as string | undefined) ?? "",
};
export const SYSTEMS = {
  records: { name: "종합정보시스템", url: "https://info.hansung.ac.kr/" },
  activities: { name: "스마트자기관리시스템", url: "https://hsportal.hansung.ac.kr/" },
  calendar: { name: "학교 홈페이지", url: "https://www.hansung.ac.kr/hansung/6096/subview.do" },
};

/** 학교 주소를 부른다. 로그인은 학교가 한다: 학교 쿠키를 함께 보내고 401이면 로그인하고 오라고 알린다 */
export async function getSchool(what: keyof typeof SCHOOL): Promise<{ text: string } | { why: string; login?: boolean }> {
  const { name } = SYSTEMS[what];
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 12000);
  try {
    const res = await fetch(SCHOOL[what], { credentials: what === "calendar" ? "omit" : "include", signal: stop.signal, cache: "no-store" });
    if (res.status === 401 || res.status === 403) return { why: `${name}에 로그인한 뒤 다시 가져옵니다.`, login: true };
    if (!res.ok) return { why: `${name}에서 자료를 받지 못했습니다. 잠시 뒤 다시 시도할 수 있습니다.` };
    return { text: await res.text() };
  } catch {
    return { why: typeof navigator !== "undefined" && navigator.onLine === false ? "인터넷에 연결되어 있지 않습니다." : `${name}에서 답이 없습니다. 잠시 뒤 다시 시도할 수 있습니다.` };
  } finally {
    clearTimeout(timer);
  }
}

const num = (v: unknown, max: number): number | undefined => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? v : undefined);
const text = (v: unknown, max: number): string | undefined => (typeof v === "string" && line(v, max)) || undefined;
const json = (raw: string): unknown => {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
};

/* ───────── 종합정보시스템: 이수 내역 ───────── */

/** 계절학기는 summer, winter로 적는다 */
export type RecordTerm = 1 | 2 | "summer" | "winter";
export interface RecordCourse {
  year: number;
  term: RecordTerm;
  code?: string;
  name: string;
  /** 필수교양, 전공필수처럼 학교가 쓰는 이수구분 그대로 */
  category?: string;
  credits: number;
  /** A+, P, F */
  grade?: string;
}
export interface SchoolRecords {
  courses: RecordCourse[];
  /** 전체 평점평균 (4.5 만점) */
  gpa?: number;
  /** F나 Non-pass를 받은 적이 있는지. 재수강한 F도 들어간다 */
  failed?: boolean;
  /** 신입학, 일반편입처럼 학교가 쓰는 입학 구분 */
  admission?: string;
}

const TERM_NAME: Record<string, string> = { 1: "1학기", 2: "2학기", summer: "여름학기", winter: "겨울학기" };
const FAIL = /^(F|FA|NP|N|U)$/i;

export function readRecords(raw: string): SchoolRecords | { why: string } {
  const v = json(raw);
  const bad = { why: "종합정보시스템에서 받은 자료를 읽지 못했습니다." };
  if (!isObj(v) || v.version !== 1 || !Array.isArray(v.courses)) return bad;
  const courses = v.courses.slice(0, 300).flatMap((c): RecordCourse[] => {
    if (!isObj(c)) return [];
    const name = text(c.name, 60);
    const credits = num(c.credits, 18);
    const year = num(c.year, 2099);
    if (!name || credits === undefined || !year || year < 2000 || !(String(c.term) in TERM_NAME)) return [];
    return [{ year, term: c.term as RecordTerm, name, credits, code: text(c.code, 12), category: text(c.category, 20), grade: text(c.grade, 4) }];
  });
  if (courses.length === 0) return { why: "가져올 이수 내역이 없습니다." };
  // 한 과목이라도 버려지면 학점이 모자라게 보인다. 조용히 넘기지 않는다
  if (courses.length !== v.courses.length) return { why: `이수 내역 ${v.courses.length}개 가운데 ${v.courses.length - courses.length}개를 읽지 못했습니다. 학교 자료의 모양을 확인해야 합니다.` };
  return {
    courses,
    gpa: num(v.gpa, 4.5),
    failed: typeof v.failed === "boolean" ? v.failed : courses.some((c) => FAIL.test(c.grade ?? "")) || undefined,
    admission: text(v.admission, 20),
  };
}

/** 이수 내역을 「지난 학기 담기」가 읽는 표로 바꾼다. 과목 맞추기와 재수강, F 빼기, 학기 고르기를 붙여 넣은 표와 똑같이 거친다 */
export function recordsTable({ courses }: SchoolRecords): string {
  const order = (c: RecordCourse) => c.year * 10 + (c.term === 1 ? 1 : c.term === "summer" ? 2 : c.term === 2 ? 3 : 4);
  const terms = new Map<number, RecordCourse[]>();
  for (const c of [...courses].sort((a, b) => order(a) - order(b))) terms.set(order(c), [...(terms.get(order(c)) ?? []), c]);
  return [...terms.values()]
    .flatMap((list) => [`${list[0]!.year}년 ${TERM_NAME[String(list[0]!.term)]}`, "과목코드\t교과목명\t이수구분\t학점\t성적", ...list.map((c) => [c.code ?? "", c.name, c.category ?? "", c.credits, c.grade ?? ""].join("\t")), ""])
    .join("\n")
    .trim();
}

/* ───────── 스마트자기관리시스템: 비교과 ───────── */

/** 스마트자기관리시스템 첫 화면의 여섯 값 가운데 졸업에 쓰는 것과 참고할 것 */
export interface Points {
  /** 졸업 인정 비교과 포인트 */
  recognized: number;
  /** 전체 누적 포인트 */
  total?: number;
  /** 이번 학기 취득 */
  term?: number;
}
export interface Activity {
  title: string;
  org?: string;
  /** 2026-11 */
  month?: string;
  points?: number;
  /** 핵심역량 이름 */
  skill?: string;
}
export interface SchoolActivities {
  points: Points;
  items: Activity[];
}
export const POINTS_MAX = 99999;

export function readActivities(raw: string): SchoolActivities | { why: string } {
  const v = json(raw);
  const bad = { why: "스마트자기관리시스템에서 받은 자료를 읽지 못했습니다." };
  if (!isObj(v) || v.version !== 1 || !isObj(v.points)) return bad;
  const recognized = num(v.points.recognized, POINTS_MAX);
  if (recognized === undefined) return bad;
  const items = (Array.isArray(v.items) ? v.items.slice(0, 500) : []).flatMap((x): Activity[] => {
    if (!isObj(x)) return [];
    const title = text(x.title, 40);
    if (!title) return [];
    const date = typeof x.date === "string" && /^20\d\d-(0[1-9]|1[0-2])(-\d\d)?$/.test(x.date) ? x.date.slice(0, 7) : undefined;
    return [{ title, org: text(x.org, 30), month: date, points: num(x.points, POINTS_MAX), skill: text(x.skill, 12) }];
  });
  return { points: { recognized, total: num(v.points.total, POINTS_MAX), term: num(v.points.term, POINTS_MAX) }, items };
}

/* ───────── 이 기기에 남기는 것 ───────── */

/** 이수 내역과 함께 받은 것 가운데 조기졸업 조건을 확인할 때 쓰는 값 */
export type StudyRecord = Pick<SchoolRecords, "gpa" | "failed" | "admission">;
/** at은 옮긴 날 */
export interface SchoolKept {
  points?: Points & { at: string };
  record?: StudyRecord & { at: string };
}
/** 저장된 값은 손으로 고칠 수 있어서 모양을 확인하고 읽는다 */
export function cleanRecord(v: unknown): SchoolKept | undefined {
  if (!isObj(v)) return undefined;
  const { points: p, record: r } = v;
  const recognized = isObj(p) ? num(p.recognized, POINTS_MAX) : undefined;
  return {
    points: isObj(p) && recognized !== undefined && isDay(p.at) ? { recognized, total: num(p.total, POINTS_MAX), term: num(p.term, POINTS_MAX), at: p.at } : undefined,
    record: isObj(r) && isDay(r.at) ? { gpa: num(r.gpa, 4.5), failed: typeof r.failed === "boolean" ? r.failed : undefined, admission: text(r.admission, 20), at: r.at } : undefined,
  };
}

/* ───────── 복사한 글에서 비교과 포인트 읽기 ───────── */

/** 첫 화면에 나란히 있는 여섯 이름. 숫자가 이름의 앞에 오는지 뒤에 오는지 가리는 데 쓴다 */
const LABELS = { term: "이번 ?학기 ?취득", carried: "지난 ?학기 ?이월", next: "다음 ?학기 ?이월", expired: "소멸", total: "전체 ?누적", recognized: "졸업 ?인정" };

/**
 * 스마트자기관리시스템 첫 화면을 복사한 글에서 포인트를 읽는다. 화면에는 「760점 / 졸업 인정 / 비교과 포인트」처럼 숫자가 이름 앞에 온다.
 * 이름과 숫자가 번갈아 나와서 어느 숫자가 어느 이름의 것인지는 맨 처음 나온 이름 앞에 숫자가 있는지로 정한다.
 */
export function readPointsText(raw: string): Points | null {
  const s = clean(raw.slice(0, 50000)).replace(/\s+/g, " ");
  const any = new RegExp(Object.values(LABELS).join("|")).exec(s);
  if (!any) return null;
  const lead = /\d ?점? ?$/.test(s.slice(0, any.index));
  const find = (label: string) => {
    const hit = new RegExp(lead ? `(\\d[\\d,]*) ?점? ?(?:${label})` : `(?:${label}) ?(?:비교과 ?)?(?:포인트)? ?:? ?(\\d[\\d,]*)`).exec(s);
    return hit ? num(Number(hit[1]!.replace(/,/g, "")), POINTS_MAX) : undefined;
  };
  const recognized = find(LABELS.recognized);
  return recognized === undefined ? null : { recognized, total: find(LABELS.total), term: find(LABELS.term) };
}
