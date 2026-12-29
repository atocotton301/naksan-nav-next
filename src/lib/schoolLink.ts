// 학교 시스템과 잇는 곳. 학교가 주소를 주면 SCHOOL에 적기만 하면 된다. 비어 있으면 학생이 옮겨 적거나 붙여 넣는다.
// 자료 모양과 서버가 지킬 것은 README의 「학교 시스템과 잇기」, 예시는 server/school에 있다.
//
// 받은 자료는 이 기기에서만 쓴다. 다른 곳으로 보내지 않고 공유 주소와 커뮤니티 글에도 담지 않는다.
import { isDay } from "./days";
import { FAILS, GRADES } from "./pasteImport";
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

/** 한 해 안의 순서대로. 숫자를 글자로 준 "1"과 "2"도 받는다 */
const TERMS = new Map<string, { term: RecordTerm; name: string; order: number }>([
  ["1", { term: 1, name: "1학기", order: 1 }],
  ["summer", { term: "summer", name: "여름학기", order: 2 }],
  ["2", { term: 2, name: "2학기", order: 3 }],
  ["winter", { term: "winter", name: "겨울학기", order: 4 }],
]);
/** 성적 글자를 표에서 읽는 글자로 맞춘다. 모르는 글자면 null이고 그 과목은 읽지 못한 것으로 센다 */
function gradeOf(v: unknown): string | undefined | null {
  if (v === undefined || v === null || v === "") return undefined;
  const g = typeof v === "string" ? v.trim().toUpperCase() : "";
  if (/^(N|NON-?PASS)$/.test(g)) return "NP";
  if (g === "PASS") return "P";
  return GRADES.has(g) ? g : null;
}

export function readRecords(raw: string): SchoolRecords | { why: string } {
  const v = json(raw);
  const bad = { why: "종합정보시스템에서 받은 자료를 읽지 못했습니다." };
  if (!isObj(v) || v.version !== 1 || !Array.isArray(v.courses)) return bad;
  const courses = v.courses.slice(0, 300).flatMap((c): RecordCourse[] => {
    if (!isObj(c)) return [];
    const name = text(c.name, 60);
    const credits = num(c.credits, 18);
    const year = num(c.year, 2099);
    const term = TERMS.get(String(c.term))?.term;
    const grade = gradeOf(c.grade);
    if (!name || credits === undefined || !year || year < 2000 || !Number.isInteger(year) || !term || grade === null) return [];
    return [{ year, term, name, credits, code: text(c.code, 12), category: text(c.category, 20), grade }];
  });
  if (v.courses.length === 0) return { why: "가져올 이수 내역이 없습니다." };
  // 한 과목이라도 버려지면 학점이 모자라게 보인다. 조용히 넘기지 않는다
  if (courses.length !== v.courses.length) return { why: `이수 내역 ${v.courses.length}개 가운데 ${v.courses.length - courses.length}개를 읽지 못했습니다. 학교 자료의 모양을 확인해야 합니다.` };
  return {
    courses,
    gpa: num(v.gpa, 4.5),
    // 내역에 F가 있으면 학교가 준 값이 달라도 있는 것으로 본다
    failed: courses.some((c) => FAILS.has(c.grade ?? "")) || (typeof v.failed === "boolean" ? v.failed : undefined),
    admission: text(v.admission, 20),
  };
}

/** 이수 내역을 「지난 학기 담기」가 읽는 표로 바꾼다. 과목 맞추기와 재수강, F 빼기, 학기 고르기를 붙여 넣은 표와 똑같이 거친다 */
export function recordsTable({ courses }: SchoolRecords): string {
  const order = (c: RecordCourse) => c.year * 10 + TERMS.get(String(c.term))!.order;
  const terms = new Map<number, RecordCourse[]>();
  for (const c of [...courses].sort((a, b) => order(a) - order(b))) terms.set(order(c), [...(terms.get(order(c)) ?? []), c]);
  return [...terms.values()]
    .flatMap((list) => [`${list[0]!.year}년 ${TERMS.get(String(list[0]!.term))!.name}`, "과목코드\t교과목명\t이수구분\t학점\t성적", ...list.map((c) => [c.code ?? "", c.name, c.category ?? "", c.credits, c.grade ?? ""].join("\t")), ""])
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
/** 신입학인지. 조기졸업은 신입학한 학생만 신청한다 */
export const isFreshman = (admission: string) => /신입/.test(admission);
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

/** 첫 화면에 나란히 있는 여섯 이름 */
const LABELS = { term: "이번 ?학기 ?취득", carried: "지난 ?학기 ?이월", next: "다음 ?학기 ?이월", expired: "소멸", total: "전체 ?누적", recognized: "졸업 ?인정" };
type Label = keyof typeof LABELS;
/** 날짜와 시각의 숫자는 포인트가 아니다 */
const RE_DATE = /20\d\d ?[-./년] ?\d{1,2} ?[-./월] ?\d{1,2} ?일?|\d{1,2}:\d\d(?::\d\d)?/g;
const RE_TOKEN = new RegExp(`${Object.entries(LABELS).map(([key, re]) => `(?<${key}>${re})`).join("|")}|비교과|포인트|(?<num>\\d+(?:[,.]\\d+)*)(?<unit> ?점)?|[: ]|(?<other>.)`, "g");

/**
 * 스마트자기관리시스템 첫 화면을 복사한 글에서 포인트를 읽는다. 화면에는 「760점 / 졸업 인정 / 비교과 포인트」처럼 숫자가 이름 앞에 온다.
 * 이름과 숫자가 하나씩 번갈아 이어진 곳만 믿는다. 숫자로 시작해 이름으로 끝나면 숫자가 앞이고 그 반대면 뒤다.
 * 짝이 뚜렷하지 않으면(이름끼리 이어진 표, 「540 / 1,000점」, 「1,000점 이상」) null이고 학생이 직접 적는다.
 */
export function readPointsText(raw: string): Points | null {
  const s = clean(raw.slice(0, 50000)).replace(/\s+/g, " ").replace(RE_DATE, "·");
  const runs: (Label | number)[][] = [[]];
  // 학교 화면의 포인트에는 모두 「점」이 붙는다. 붙은 숫자가 있으면 붙지 않은 숫자(메뉴의 건수 따위)는 끊는 자리로 본다
  const marked = /\d ?점/.test(s);
  for (const m of s.matchAll(RE_TOKEN)) {
    const g = m.groups!;
    const key = (Object.keys(LABELS) as Label[]).find((k) => g[k]);
    const before = s.slice(Math.max(0, m.index! - 6), m.index);
    const after = s.slice(m.index! + m[0].length, m.index! + m[0].length + 6);
    if (key) runs[runs.length - 1]!.push(key);
    else if (g.num) {
      const n = /^(\d{1,3}(,\d{3})+|\d+)$/.test(g.num) ? num(Number(g.num.replace(/,/g, "")), POINTS_MAX) : undefined;
      // 「1학기」의 1, 「800점 이상」의 800, 「540 / 800」은 가진 포인트가 아니다
      if (n === undefined || (marked && !g.unit) || /^[가-힣A-Za-z%]/.test(after) || /^ ?(\/|이상|이하|미만|초과|필요|부족|기준|만점|남)/.test(after) || /(\/|기준|최소|최대|목표|필요)[ :]*$/.test(before)) runs.push([]);
      else runs[runs.length - 1]!.push(n);
    } else if (g.other) runs.push([]);
  }
  const found = runs.flatMap((run): Points[] => {
    const at = run.indexOf("recognized");
    const front = typeof run[0] === "number";
    if (at < 0 || run.length % 2 || run.some((x, i) => (typeof x === "number") !== (i % 2 === 0) === front)) return [];
    const of = (key: Label) => {
      const i = run.indexOf(key);
      return i < 0 ? undefined : (run[front ? i - 1 : i + 1] as number);
    };
    return [{ recognized: of("recognized")!, total: of("total"), term: of("term") }];
  });
  // 두 곳에서 다른 값을 읽었으면 어느 쪽이 맞는지 알 수 없다
  return found.length > 0 && found.every((p) => p.recognized === found[0]!.recognized) ? found[0]! : null;
}
