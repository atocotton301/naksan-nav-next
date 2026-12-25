// 지난 학기에 들은 과목을 글로 붙여 넣어 한 번에 담는다.
// 종합정보시스템의 성적 조회나 수강 내역 표를 복사해 붙여 넣으면 줄마다 과목을 찾아 교육과정 과목과 맞춘다.
//
// 맞추는 방법은 세 가지뿐이고 비슷한 이름으로 짐작하지 않는다.
// 1) 과목코드가 같다.
// 2) 과목 이름이 띄어쓰기와 괄호를 빼고 완전히 같다.
// 3) 필수교양만: 이름 끝의 단계(Ⅰ~Ⅳ)와 빗금을 빼고 같다. 교육과정 자료가 단계별 과목을 한 과목으로 다루기 때문이다 (data/curriculum.ts withRealSections).
// 못 맞춘 줄은 그대로 돌려주고 화면이 학생에게 보여 준다. 담기 전에 학생이 줄마다 확인한다.
//
// 이 기기 안에서만 읽는다. 붙여 넣은 글을 어디에도 보내지 않는다.
import { normName } from "../data/hansung";
import type { Course } from "../types";

export interface PasteCal {
  year: number;
  term: 1 | 2;
}

export interface PasteRow {
  /** 붙여 넣은 글의 몇째 줄인지 (1부터) */
  line: number;
  raw: string;
  course: Course;
  /** code: 과목코드로 맞춤 · name: 이름이 같음 · level: 필수교양의 단계만 다름 */
  how: "code" | "name" | "level";
  /** 줄에서 읽은 성적 글자 */
  grade?: string;
  /** 기본으로 담지 않는 까닭. fail: 성적이 F·NP·U로 보임 · repeat: 같은 과목이 뒤에 또 나옴(재수강) */
  off?: "fail" | "repeat";
}

export interface PasteGroup {
  /** 이 묶음의 학기. 글에서 학기를 읽지 못했으면 null */
  cal: PasteCal | null;
  /** 이 학기에 합친 계절학기 이름 ("2024년 여름학기") */
  seasons: string[];
  rows: PasteRow[];
}

export interface PasteLine {
  line: number;
  raw: string;
}

export interface PasteResult {
  /** 학기 순서대로. 학기를 모르는 묶음은 맨 뒤 */
  groups: PasteGroup[];
  /** 과목 줄로 보이는데 교육과정에서 찾지 못한 줄 */
  unmatched: PasteLine[];
  /** 과목 줄이 아니라고 보고 넘긴 줄 (머리글, 합계, 빈 칸 등) */
  ignored: PasteLine[];
}

const calIndex = (c: PasteCal) => c.year * 2 + (c.term - 1);

// 2024학년도 1학기, 2024년 2학기, 2024-1학기, 2024학년도 제1학기
const RE_TERM = /(20\d{2})\s*(?:학년도|년도|년)?\s*[-./]?\s*(?:제\s*)?([12])\s*학기/;
// 2024학년도 여름학기, 2024 하계 계절학기, 2024년 겨울계절학기
const RE_SEASON = /(20\d{2})\s*(?:학년도|년도|년)?\s*[-./]?\s*(여름|하계|겨울|동계)\s*(?:계절)?\s*(?:학기|수업)/;
// 2024-1, 2024/2. 날짜(2024-1-15, 2024-12)와 헷갈리지 않게 뒤에 숫자나 구분 기호가 오면 뺀다.
const RE_SHORT = /(?:^|[^\d])(20\d{2})\s*[-/]\s*([12])(?![\d\-/.])/;
// 줄 맨 앞의 "2024 1 ..." (연도와 학기가 칸으로 나뉜 표)
const RE_COLS = /^(20\d{2})\s+([12])\s/;

/** 줄에서 학기를 읽는다. 계절학기는 바로 앞 정규 학기에 합친다 (여름 → 1학기, 겨울 → 2학기). */
function readCal(text: string): { cal: PasteCal; season?: string } | null {
  const season = RE_SEASON.exec(text);
  if (season) {
    const year = Number(season[1]);
    const summer = season[2] === "여름" || season[2] === "하계";
    return { cal: { year, term: summer ? 1 : 2 }, season: `${year}년 ${summer ? "여름" : "겨울"}학기` };
  }
  const m = RE_TERM.exec(text) ?? RE_SHORT.exec(text) ?? RE_COLS.exec(text);
  return m ? { cal: { year: Number(m[1]), term: Number(m[2]) as 1 | 2 } } : null;
}

// 과목코드: 영문자로 시작하는 일곱 자 (V020024, CTH0025, P01A146 꼴)
const RE_CODE = /^[A-Z][A-Z0-9]{6}$/;
const GRADES = new Set(["A+", "A0", "A", "B+", "B0", "B", "C+", "C0", "C", "D+", "D0", "D", "F", "P", "NP", "S", "U"]);
const FAILS = new Set(["F", "NP", "U"]);
/** 과목 이름이 아닌 칸에 흔히 나오는 낱말. 이름 옆에 이런 칸이 있어도 이름의 일부로 보지 않는다 */
const COLUMN_WORDS = new Set(
  [
    "전공기초",
    "전공필수",
    "전공선택",
    "전기",
    "전필",
    "전선",
    "필수교양",
    "선택필수교양",
    "교양필수",
    "교양선택",
    "일반교양",
    "일반선택",
    "교필",
    "교선",
    "필교",
    "선교",
    "선필교",
    "일선",
    "자선",
    "자유선택",
    "재수강",
    "주간",
    "야간",
    "주",
    "야",
    "합",
    "이수",
    "취득",
    "인정",
    "학점",
    "성적",
    "등급",
    "평점",
  ].map(normName),
);

const isNumber = (t: string) => /^[\d.,]+$/.test(t);
/** 과목 이름의 일부일 수 있는 낱말인지. 숫자·성적·과목코드·칸 이름은 아니다 */
function nameLike(token: string): boolean {
  if (!token || isNumber(token) || GRADES.has(token) || RE_CODE.test(token)) return false;
  if (COLUMN_WORDS.has(normName(token))) return false;
  if (readCal(token) || /^(20\d{2})(?:학년도|년도|년)?$/.test(token) || /^[12]학기$/.test(token)) return false;
  // 분반(A, B, 01)처럼 한두 글자 영문·숫자는 이름으로 보지 않는다
  if (/^[A-Za-z0-9]{1,2}$/.test(token)) return false;
  return /[가-힣A-Za-z]/.test(token);
}

/** 필수교양의 단계 표기와 빗금을 뺀 이름 */
const looseKey = (name: string) =>
  normName(name)
    .replace(/[/,]/g, "")
    .replace(/[ⅠⅡⅢⅣ]+$/, "");

interface Index {
  byCode: Map<string, Course>;
  byName: Map<string, Course>;
  byLoose: Map<string, Course>;
}

/** 같은 코드나 이름의 과목이 여럿이면 제1트랙, 제2트랙, 그 밖의 순서로 고른다. 일반선택으로 남은 이전 트랙 과목(gen:)은 맨 뒤다. */
function buildIndex(courses: Course[]): Index {
  const rank = (c: Course) => (c.id.startsWith("gen:") ? 3 : c.trackSlot === 1 ? 0 : c.trackSlot === 2 ? 1 : 2);
  const sorted = [...courses].filter((c) => c.credits > 0 && !c.id.startsWith("free:")).sort((a, b) => rank(a) - rank(b));
  const byCode = new Map<string, Course>();
  const byName = new Map<string, Course>();
  const byLoose = new Map<string, Course>();
  for (const c of sorted) {
    if (c.code && !byCode.has(c.code)) byCode.set(c.code, c);
    const key = normName(c.name);
    if (key && !byName.has(key)) byName.set(key, c);
    if (c.category === "필수교양") {
      const loose = looseKey(c.name);
      if (loose && !byLoose.has(loose)) byLoose.set(loose, c);
    }
  }
  return { byCode, byName, byLoose };
}

type Found = { course: Course; how: PasteRow["how"] };

/** 칸 하나가 과목 이름과 같은지 */
function byCell(cell: string, index: Index): Found | null {
  const exact = index.byName.get(normName(cell));
  if (exact) return { course: exact, how: "name" };
  const loose = index.byLoose.get(looseKey(cell));
  return loose ? { course: loose, how: "level" } : null;
}

/** 줄에서 과목 하나를 찾는다 */
function findCourse(raw: string, index: Index): Found | null {
  const tokens = raw.split(/\s+/).filter(Boolean);
  for (const t of tokens) {
    const hit = RE_CODE.test(t) ? index.byCode.get(t) : undefined;
    if (hit) return { course: hit, how: "code" };
  }
  // 탭으로 나뉜 표는 칸 하나가 통째로 과목 이름이어야 한다.
  if (raw.includes("\t")) {
    for (const cell of raw.split("\t")) {
      const hit = cell.trim() ? byCell(cell, index) : null;
      if (hit) return hit;
    }
    return null;
  }
  // 띄어쓰기로만 나뉜 글은 이어진 낱말 묶음이 과목 이름과 같아야 하고, 그 앞뒤 낱말이 이름의 일부일 수 없어야 한다.
  // ("고급 자료구조"에서 "자료구조"만 떼어 맞추지 않는다.)
  let best: (Found & { size: number }) | null = null;
  for (let i = 0; i < tokens.length; i++) {
    if (i > 0 && nameLike(tokens[i - 1]!)) continue;
    for (let j = i; j < tokens.length && j < i + 12; j++) {
      if (j + 1 < tokens.length && nameLike(tokens[j + 1]!)) continue;
      const span = tokens.slice(i, j + 1).join(" ");
      const hit = byCell(span, index);
      const size = normName(span).length;
      if (hit && (!best || size > best.size)) best = { ...hit, size };
    }
  }
  return best ? { course: best.course, how: best.how } : null;
}

/** 줄의 마지막 성적 글자. 분반(A, B)과 헷갈릴 수 있어서 맨 뒤의 것을 쓴다 */
function readGrade(raw: string): string | undefined {
  const tokens = raw.split(/\s+/).filter(Boolean);
  for (let i = tokens.length - 1; i >= 0; i--) if (GRADES.has(tokens[i]!)) return tokens[i]!;
  return undefined;
}

const HEADER_WORDS = /교과목명|과목명|과목코드|학수번호|이수구분|신청학점|취득학점|평점평균|평균평점|합계|총계|누계|석차/;

/** 과목 줄처럼 보이는지. 과목코드나 성적이나 학점 숫자가 있으면 과목 줄로 본다 */
function looksLikeCourse(raw: string): boolean {
  if (HEADER_WORDS.test(raw)) return false;
  const tokens = raw.split(/\s+/).filter(Boolean);
  if (tokens.length < 2 || !tokens.some(nameLike)) return false;
  return tokens.some((t) => RE_CODE.test(t) || (GRADES.has(t) && t.length > 1) || /^[1-6](?:\.0)?$/.test(t));
}

export function parsePaste(text: string, courses: Course[]): PasteResult {
  const index = buildIndex(courses);
  const groups = new Map<number | "none", PasteGroup>();
  const groupOf = (cal: PasteCal | null) => {
    const key = cal ? calIndex(cal) : "none";
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { cal, seasons: [], rows: [] }));
    return g;
  };
  const unmatched: PasteLine[] = [];
  const ignored: PasteLine[] = [];
  let current: { cal: PasteCal; season?: string } | null = null;

  text.split(/\r?\n/).forEach((source, i) => {
    const raw = source.replace(/\u00a0/g, " ").trim();
    if (!raw) return;
    const line = i + 1;
    const here = readCal(raw);
    const found = findCourse(raw, index);
    if (here) current = here;
    if (!found) {
      if (!here && looksLikeCourse(raw)) unmatched.push({ line, raw });
      else if (!here) ignored.push({ line, raw });
      return;
    }
    const g = groupOf(current?.cal ?? null);
    if (current?.season && !g.seasons.includes(current.season)) g.seasons.push(current.season);
    const grade = readGrade(raw);
    g.rows.push({ line, raw, course: found.course, how: found.how, grade, off: grade && FAILS.has(grade) ? "fail" : undefined });
  });

  const ordered = [...groups.values()].sort((a, b) => (a.cal ? calIndex(a.cal) : Infinity) - (b.cal ? calIndex(b.cal) : Infinity));
  // 같은 과목이 여러 번 나오면(재수강) 통과한 것 가운데 맨 뒤의 것만 담는다.
  const last = new Map<string, PasteRow>();
  for (const g of ordered) for (const r of g.rows) if (!r.off) last.set(normName(r.course.name), r);
  for (const g of ordered) for (const r of g.rows) if (!r.off && last.get(normName(r.course.name)) !== r) r.off = "repeat";

  return { groups: ordered, unmatched, ignored };
}

/** 담을 학기를 아직 정하지 못했다 (학생이 고른다) */
export const TARGET_ASK = -1;
/** 이 묶음은 담지 않는다 */
export const TARGET_SKIP = -2;

/**
 * 학기 묶음을 재학 학기 번호(0 = 1-1)에 맞춘다. 지금 학기(current)보다 뒤로는 놓지 않는다.
 * - 글이 지난 학기를 다 덮으면(묶음 수가 지난 학기 수와 같거나 지금 학기까지 하나 더) 글에 나온 순서대로 1-1부터 놓는다.
 *   휴학한 학기는 글에 없으니 저절로 건너뛴다.
 * - 일부 학기만 있으면 연도와 학기가 같은 재학 학기에 놓는다 (calOf가 재학 학기의 연도와 학기를 준다).
 * - 어느 쪽으로도 정하지 못한 묶음과 학기를 모르는 묶음은 TARGET_ASK (학생이 고른다). 짐작으로 놓지 않는다.
 */
export function defaultTargets(groups: PasteGroup[], current: number, calOf?: (semester: number) => PasteCal): number[] {
  const dated = groups.filter((g) => g.cal).length;
  const whole = dated >= current && dated <= current + 1;
  if (whole || !calOf) {
    let next = 0;
    return groups.map((g) => {
      if (!g.cal) return TARGET_ASK;
      const i = next++;
      return i <= current ? i : TARGET_ASK;
    });
  }
  return groups.map((g) => {
    if (!g.cal) return TARGET_ASK;
    for (let i = 0; i <= current; i++) {
      const cal = calOf(i);
      if (cal.year === g.cal.year && cal.term === g.cal.term) return i;
    }
    return TARGET_ASK;
  });
}
