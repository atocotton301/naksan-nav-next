// 지난 학기에 들은 과목을 글로 붙여 넣어 한 번에 담는다.
// 종합정보시스템의 성적이나 수강 내역 표를 복사해 붙여 넣으면 줄마다 과목을 찾아 교육과정 과목과 맞춘다.
//
// 맞추는 방법은 세 가지뿐이고 비슷한 이름으로 짐작하지 않는다.
// 1) 과목코드가 같다.
// 2) 과목 이름이 띄어쓰기와 괄호를 빼고 완전히 같다.
// 3) 필수교양만: 이름 끝의 단계(Ⅰ~Ⅳ)와 빗금을 빼고 같다. 교육과정 자료가 단계별 과목을 한 과목으로 다루기 때문이다 (data/curriculum.ts의 withOffer).
// 한 줄에 과목이 여럿이면(두 단 표, 줄바꿈이 사라진 글) 과목마다 나눠 읽는다. 어느 학기인지, 어디서 나눌지 알 수 없으면 짐작하지 않고 학생에게 보인다.
// 「성적조회(현학기)」의 표는 읽기 전에 한 과목이 한 줄인 표로 바꾸고 담당교수와 전화, 이메일을 버린다 (tidyPaste).
// 못 맞춘 줄은 이름, 학점, 이수구분을 읽어 「직접 입력」 과목의 첫 값으로 돌려준다. 줄에 적혀 있지 않아 짐작한 칸은 guess에 적는다. 담기 전에 학생이 줄마다 확인한다.
//
// 이 기기 안에서만 읽는다. 붙여 넣은 글을 어디에도 보내지 않는다.
import { FREE_ENTRY_COURSE } from "../data/curriculum";
import { normName } from "../data/hansung";
import { retiredArea } from "../data/retired";
import type { OwnCourse } from "../state/store";
import type { Category, Course } from "../types";
import { lastWent } from "./attended";
import type { PlanView } from "./planView";
import { basicGroupOf, GENERAL_LIBERAL, KOREAN_AREA, REQ } from "./requirements";
import { idsOf, isFilled, isOwn, seasonName, type SemesterPlan } from "./termPlan";

export interface PasteCal {
  year: number;
  term: 1 | 2;
}

/** 글에서 읽은 학기. 달력(2025년 1학기)이나 학년(1학년 2학기)으로 적혀 있다 */
export interface PasteTerm {
  /** 계절학기면 바로 앞 정규 학기다 (여름 → 1학기, 겨울 → 2학기) */
  cal?: PasteCal;
  /** 재학 학기 번호 (0 = 1-1) */
  at?: number;
  /** 그 학기 뒤 방학의 계절학기 */
  season: boolean;
}

/** 이수구분과 그것이 세어지는 자리 */
export type Kind = Pick<OwnCourse, "category" | "trackSlot" | "group">;

/** 직접 입력 과목으로 담을 때의 첫 값 */
export interface Draft {
  name: string;
  credits: number | null;
  /** 어디에 세어지는지 다 정해지지 않으면 null */
  kind: Kind | null;
  /** 줄에서 읽은 이수구분. 트랙이나 분야까지는 정하지 못했어도 남긴다 */
  category: Category | null;
  /** 없어진 교양필수라서 배분이수로 인정된 분야 (data/retired) */
  retired?: string;
  /** 줄에 분명히 적혀 있지 않아 짐작한 칸 */
  guess: ("name" | "credits" | "kind")[];
}

export interface PasteRow {
  /** 붙여 넣은 글의 몇째 줄인지 (1부터). 한 줄에서 나온 둘째 과목부터는 소수를 더해 서로 다르게 한다 */
  line: number;
  raw: string;
  /** 교육과정에서 찾은 과목. 없으면 직접 입력으로만 담는다 */
  course: Course | null;
  /** code: 과목코드로 맞춤 · name: 이름이 같음 · level: 필수교양의 단계만 다름 */
  how?: "code" | "name" | "level";
  draft: Draft;
  /** 줄의 학점이나 이수구분이 교육과정과 다르다 (해마다 바뀐다) */
  /** place는 세는 트랙이나 분야가 다른 것이다 */
  differs: ("credits" | "category" | "place")[];
  /** 교육과정 과목 대신 줄에 적힌 대로 담는다. 받은 학점은 줄이 맞으므로 학점이 다르면 처음부터 켠다 */
  own: boolean;
  /** 줄에서 읽은 성적 글자 */
  grade?: string;
  /** 재수강. 이름 앞에 (R)이 있거나 표의 앞 학기에 같은 과목이 있다 */
  again?: boolean;
  /** 기본으로 담지 않는 까닭. fail: 성적이 F·NP·U · drop: 철회나 포기 · repeat: 같은 과목이 뒤에 또 나옴(재수강) */
  off?: "fail" | "drop" | "repeat";
}

export interface PasteGroup {
  /** 글에서 학기를 읽지 못했으면 null */
  term: PasteTerm | null;
  /** 여러 학기가 나란히 적혀 있어 이 가운데 어느 학기인지 정하지 못했다. 과목마다 따로 묶어 학생이 고른다 */
  either?: PasteTerm[];
  rows: PasteRow[];
}

export interface PasteResult {
  /** 학기 순서대로. 학기를 모르는 묶음은 맨 뒤 */
  groups: PasteGroup[];
  /** 과목 줄이 아니라고 보고 넘긴 줄 (머리글, 합계 등). missed면 과목이 더 있어 보이는데 나누어 읽지 못한 글이다 */
  ignored: { line: number; raw: string; missed?: boolean }[];
}

export function termName(term: PasteTerm | null): string {
  if (!term) return "학기를 읽지 못한 과목";
  const half = (term.cal?.term ?? ((term.at ?? 0) % 2) + 1) as 1 | 2;
  const name = term.season ? seasonName(half) : `${half}학기`;
  return term.cal ? `${term.cal.year}년 ${name}` : `${Math.floor(term.at! / 2) + 1}학년 ${name}`;
}
export const groupName = ({ term, either }: PasteGroup) => (either ? either.map(termName).join(" 또는 ") : termName(term));

/* ───────── 학기 읽기 ───────── */

const SUMMER = /여름|하계/;
// 2024학년도 1학기, 2024년 2학기, 2024-1학기, 2024학년도 제1학기
const RE_TERM = /(20\d{2})\s*(?:학년도|년도|년)?\s*[-./]?\s*(?:제\s*)?([12])\s*학기/;
// 2024학년도 여름학기, 2024 하계 계절학기, 2024년 겨울계절
const RE_SEASON = /(20\d{2})\s*(?:학년도|년도|년)?\s*[-./]?\s*(여름|하계|겨울|동계)\s*(?:계절\s*(?:학기|수업)?|학기|수업)/;
// 2024-1, 2024/2. 날짜(2024-1-15, 2024-12)와 헷갈리지 않게 뒤에 숫자나 구분 기호가 오면 뺀다
const RE_SHORT = /(?:^|[^\d])(20\d{2})\s*[-/]\s*([12])(?![\d\-/.])/;
// 줄 맨 앞의 "2024 1 ..." (연도와 학기가 칸으로 나뉜 표. 그 앞에 줄 번호가 있기도 하다)
const RE_COLS = /^(?:\d{1,3}\s+)?(20\d{2})(?:학년도|년도|년)?\s+([12]|여름|하계|겨울|동계)(?:\s|$)/;
// 한 줄이 통째로 "1학년 2학기", "2학년 여름학기", "1-2"
const RE_GRADE = /^([1-6])\s*학년\s*(?:제\s*)?(?:([12])\s*학기|(여름|하계|겨울|동계)\s*(?:계절\s*)?(?:학기|수업)?)$/;
const RE_GRADE_SHORT = /^([1-4])-([12])$/;
// 연도 줄 아래에 학기 줄이 따로 있는 글: "2024학년도" 다음 줄에 "1학기"
const RE_YEAR = /^(20\d{2})\s*(?:학년도|년도|년)$/;
const RE_HALF = /^(?:(?:제\s*)?[12]\s*학기|(?:여름|하계|겨울|동계)\s*(?:계절\s*)?(?:학기|수업))$/;

/** 줄에서 학기를 읽는다. rest는 학기를 뺀 나머지 글이다. 표의 칸 수가 달라지지 않게 탭은 남긴다 */
function readTerm(text: string): { term: PasteTerm; rest: string } | null {
  const m = RE_SEASON.exec(text) ?? RE_TERM.exec(text) ?? RE_SHORT.exec(text) ?? RE_COLS.exec(text);
  if (!m) return null;
  const half = m[2]!;
  const season = !/\d/.test(half);
  const term = season ? (SUMMER.test(half) ? 1 : 2) : (Number(half) as 1 | 2);
  return { term: { cal: { year: Number(m[1]), term }, season }, rest: text.replace(m[0], m[0].replace(/[^\t]/g, "") || " ") };
}

function readGrade(text: string): PasteTerm | null {
  const m = RE_GRADE.exec(text) ?? RE_GRADE_SHORT.exec(text);
  if (!m) return null;
  const second = m[2] ? m[2] === "2" : !SUMMER.test(m[3]!);
  return { at: (Number(m[1]) - 1) * 2 + (second ? 1 : 0), season: !m[2] };
}

/** 줄에 적힌 학기를 앞에서부터 모두 */
function readTerms(text: string): { term: PasteTerm; at: number; end: number }[] {
  const hits: { term: PasteTerm; at: number; end: number }[] = [];
  for (const re of [RE_SEASON, RE_TERM, RE_SHORT])
    for (const m of text.matchAll(new RegExp(re.source, "g"))) {
      const at = m.index!;
      const end = at + m[0].length;
      if (!hits.some((h) => at < h.end && h.at < end)) hits.push({ term: readTerm(m[0])!.term, at, end });
    }
  return hits.sort((a, b) => a.at - b.at);
}

// 나란히 적힌 학기 하나. 뒤의 것은 연도나 학년이 빠져 있기도 하다 ("2025학년도 1학기 2학기")
const RE_SIDE = /^(20\d{2}\s*(?:학년도|년도|년)?|[1-6]\s*학년)?\s*[-./]?\s*((?:제\s*)?[12]\s*학기|(?:여름|하계|겨울|동계)\s*(?:계절\s*)?(?:학기|수업)|(?:여름|하계|겨울|동계)(?=\s|$))/;
const RE_SIDE_SHORT = /^(?:20\d{2}\s*[-/]\s*[12]|[1-4]-[12])(?![\d\-/.])/;
const RE_SIDE_BASE = /^(?:20\d{2}\s*(?:학년도|년도|년)|[1-6]\s*학년)/;
/** 두 학기 사이에 있으면 나란한 학기가 아니라 기간이다 */
const RANGE = /[~∼〜–—-]|부터/;

/** 학기만 둘 이상 적힌 머리 줄. 다른 글이 섞였으면 null이다. 연도를 모르는 학기는 null로 둔다 */
function readSides(text: string, year: string): { terms: (PasteTerm | null)[]; range: boolean } | null {
  const terms: (PasteTerm | null)[] = [];
  let base = year;
  let bases = 0;
  let range = false;
  for (let left = text; left; ) {
    const gap = /^[^0-9A-Za-z가-힣]+/.exec(left)?.[0] ?? "";
    if (terms.length && RANGE.test(gap)) range = true;
    left = left.slice(gap.length);
    if (!left) break;
    const side = RE_SIDE.exec(left);
    const m = side ?? RE_SIDE_SHORT.exec(left) ?? RE_SIDE_BASE.exec(left);
    if (!m) return null;
    const word = side ? side[2]! : m[0];
    if (side?.[1]) base = side[1];
    if (side) terms.push(base.includes("학년") && !/^20/.test(base) ? readGrade(`${base} ${word}`) : base ? (readTerm(`${base} ${word}`)?.term ?? null) : null);
    else if (RE_SIDE_BASE.test(word)) {
      base = word;
      bases += 1;
    } else terms.push(readGrade(word) ?? readTerm(word)?.term ?? null);
    left = left.slice(m[0].length);
  }
  return terms.length > 1 || bases > 1 ? { terms, range } : null;
}

const orderOf = (t: PasteTerm | null) => (!t ? Infinity : t.cal ? (t.cal.year * 2 + t.cal.term) * 2 + Number(t.season) : 1e6 + t.at! * 2 + Number(t.season));

/* ───────── 칸 읽기 ───────── */

// 과목코드: 영문자로 시작하는 일곱 자 (V020024, CTH0025, P01A146 꼴)
export const RE_CODE = /^[A-Z][A-Z0-9]{6}$/;
export const GRADES = new Set(["A+", "A0", "A", "B+", "B0", "B", "C+", "C0", "C", "D+", "D0", "D", "F", "FA", "P", "NP", "N", "S", "U", "W"]);
/** FA는 출석이 모자란 낙제, N은 Non-pass, W는 철회다 */
export const FAILS = new Set(["F", "FA", "NP", "N", "U"]);
/** 분반이나 이름의 끝 글자이기도 한 성적. 학점 뒤에 올 때만 성적으로 본다 */
const WEAK = /^[ABCDNPSW]$/;
/** 낱말 뒤에 붙은 재수강 표시와 풀이를 뗀다: F*, F(재), NP(불합격) */
const bareOf = (token: string) =>
  token
    .replace(/[*†※,.;:]+$/, "")
    .replace(/\s*[([][^()[\]]*[)\]]?$/, "")
    .replace(/[*†※,.;:]+$/, "");
/** 성적 글자. 소문자 한 글자는 이름에도 나오므로 낙제인 f와 u만 읽는다 */
export function gradeOf(token: string): string | undefined {
  const bare = bareOf(token.trim());
  if (bare === "불합격" || /^non-?pass$/i.test(bare)) return "NP";
  if (bare === "낙제") return "F";
  if (bare === "합격" || /^pass$/i.test(bare)) return "P";
  const grade = bare.toUpperCase();
  return GRADES.has(grade) && (bare === grade || grade.length > 1 || FAILS.has(grade)) ? grade : undefined;
}
const isSure = (grade: string | undefined) => !!grade && !WEAK.test(grade);
const DROPPED = /수강\s*철회|수강\s*포기|학점\s*포기/;
const RE_DROP = /^(?:수강|학점)?(?:철회|포기)$/;
/** 직접 입력 과목 하나의 학점. 한 학기를 통째로 인정받은 과목까지 적을 수 있다 */
export const CREDITS_MAX = 18;

/** 줄에 적힌 이수구분. 「교양선택」은 선택필수교양인지 일반교양인지 알 수 없어서 넣지 않는다 */
export const KIND_WORDS = new Map<string, Category>([
  ...["필수교양", "교양필수", "교필", "필교"].map((w): [string, Category] => [w, "필수교양"]),
  ...["선택필수교양", "선필교", "선교"].map((w): [string, Category] => [w, "선택필수교양"]),
  ...["전공기초", "전기"].map((w): [string, Category] => [w, "전공기초"]),
  ...["전공필수", "전필"].map((w): [string, Category] => [w, "전공필수"]),
  ...["전공선택", "전선"].map((w): [string, Category] => [w, "전공선택"]),
  ...["일반선택", "일선", "자유선택", "자선", "일반교양", "일교", "자율교양"].map((w): [string, Category] => [w, "일반선택"]),
]);
const isGeneral = (word: string) => /^(?:일반교양|일교|자율교양)$/.test(normName(word));
/** 종합정보시스템의 교양 과목군 이름과 졸업요건의 분야 이름 */
const AREA_WORDS: Record<string, string> = {
  예술과체육: "예술과 스포츠",
  인문학: "인문학적 상상력",
  사회과학: "사회과학적 상상력",
  자연과학및정보기술: "과학기술 상상력",
  융합교양: "융합적 상상력",
  한국어집중과목군: KOREAN_AREA,
};
/** 이름이 바뀐 옛 필수교양이 어느 묶음인지. 이름에 든 낱말로 짐작한다 */
const BASIC_HINTS: [RegExp, string][] = [
  [/사고와표현/, "사고와표현"],
  [/코딩|AI와SW|소프트웨어의이해/, "코딩"],
  [/독해|작문/, "영어독해작문"],
  [/청취|회화/, "영어청취회화"],
  [/이마기난스|AI\+X전공탐색/, "이마기난스"],
];
/** 과목 이름이 아닌 칸에 흔히 나오는 낱말. 이름 옆에 이런 칸이 있어도 이름의 일부로 보지 않는다 */
const COLUMN_WORDS = new Set(["교양선택", "교선", "재수강", "주간", "야간", "주", "야", "합", "이수", "취득", "인정", "학점", "성적", "등급", "평점"]);

const cellsOf = (raw: string) => raw.split("\t").map((c) => c.trim());
const areaOf = (cell: string) => REQ.liberalAreas.find((a) => normName(a) === normName(cell)) ?? AREA_WORDS[normName(cell)];

/** 과목 이름의 일부일 수 있는 낱말인지. 숫자·성적·과목코드·칸 이름은 아니다 */
function nameLike(token: string): boolean {
  const key = normName(token);
  if (!key || /^[\d.,]+(?:학점)?$/.test(key) || GRADES.has(token) || isSure(gradeOf(token)) || RE_CODE.test(token) || KIND_WORDS.has(key) || COLUMN_WORDS.has(key)) return false;
  if (RE_YEAR.test(token) || /^20\d{2}$/.test(token) || RE_HALF.test(token) || readTerm(token)) return false;
  // 분반(A, 01)처럼 한두 글자 영문·숫자는 이름으로 보지 않는다. 두 글자 영문(AI, IT)은 이름의 앞머리로 흔하다
  if (/^[A-Za-z0-9]{1,2}$/.test(token)) return /^[A-Z]{2}$/.test(token);
  return /[가-힣A-Za-zⅠ-Ⅻ]/.test(token);
}

/** 현학기 표를 고쳐 쓴 표와 누적 성적 PDF로 만든 표의 머리 줄 */
export const NOW_HEAD = "과목코드\t교과목명\t이수구분\t학점\t성적";
export const SHEET_HEAD = "이수구분\t교과목명\t학점\t성적\t분야\t트랙";

interface Columns {
  /** 이 묶음이 시작하는 칸. 두 단 표가 아니면 0 */
  from: number;
  size: number;
  kind: number;
  name: number;
  credits: number;
  grade: number;
  year: number;
  term: number;
  code: number;
  /** 앱이 만든 표의 머리 줄인지. now: 현학기 표를 고쳐 쓴 것(NOW_HEAD)과 학교에서 받은 이수 내역 · sheet: 누적 성적 PDF. 칸마다 무엇인지 정해져 있어 그 칸만 읽는다 */
  made?: "now" | "sheet";
}
/** 표의 머리 줄이면 어느 칸이 무엇인지. 같은 머리가 되풀이되는 두 단 표는 단마다 하나씩이다 */
function readHeader(raw: string): Columns[] | null {
  if (!raw.includes("\t")) return null;
  const all = cellsOf(raw).map(normName);
  const read = (from: number, to: number): Columns => {
    const cells = all.slice(from, to);
    const at = (re: RegExp) => cells.findIndex((c) => re.test(c));
    return {
      from,
      size: cells.length,
      kind: at(/^이수구분$/),
      name: at(/^(?:교과목명?|과목명?|강좌명)$/),
      credits: at(/^(?:신청|이수|취득)?학점$/),
      grade: at(/^(?:취득)?(?:성적|등급)$/),
      year: at(/^(?:이수)?(?:학년도|년도|연도)$/),
      term: at(/^학기$/),
      code: at(/^과목코드$/),
      ...(raw === NOW_HEAD ? { made: "now" as const } : raw === SHEET_HEAD ? { made: "sheet" as const } : {}),
    };
  };
  const whole = read(0, all.length);
  if (whole.name < 0) return null;
  const times = (cell: string) => all.filter((c) => c === cell).length;
  const first = all.find((c) => c && times(c) === times(all[whole.name]!));
  const starts = all.flatMap((c, i) => (c === first ? [i] : []));
  const blocks = starts.map((from, i) => read(i ? from : 0, starts[i + 1] ?? all.length));
  return blocks.length > 1 && blocks.every((c) => c.name >= 0) ? blocks : [whole];
}

/* ───────── 재수강 표시 ───────── */

/** 이름 앞의 (R), (r), （R）. 이름 안이나 끝의 괄호는 이름의 일부라 건드리지 않는다 */
const RE_AGAIN = /^\s*(?:[([（［]\s*(?:[RrＲｒ]|재수강)\s*[)\]）］]|[Ⓡⓡ®])\s*(?=[가-힣A-Za-zⅠ-Ⅻ\d])/;
/** 이름에서 재수강 표시를 뗀다 */
export function splitAgain(text: string): { name: string; again: boolean } {
  const m = RE_AGAIN.exec(text);
  const name = m ? text.slice(m[0].length) : text;
  return m && /[가-힣A-Za-z]/.test(name) ? { name, again: true } : { name: text, again: false };
}

/** 띄어쓰기로만 나뉜 글에서 따로 떨어진 (R)을 뒤의 이름에 붙인다. 성적 옆의 풀이처럼 다음 과목과 나뉘지 않게 한다 */
function glueAgain(raw: string): string {
  if (raw.includes("\t") || !/[([]\s*[Rr]\s*[)\]]/.test(raw)) return raw;
  const parts = raw.replace(/([([])\s*([Rr])\s*([)\]])/g, "$1$2$3").split(/(\s+)/);
  parts.forEach((p, i) => {
    if (/^[([][Rr][)\]]$/.test(p) && nameLike(parts[i + 2] ?? "") && !nameLike(parts[i - 2] ?? "")) parts[i + 1] = "";
  });
  return parts.join("");
}

/** 과목 줄에서 재수강 표시를 뗀다. 이름이 시작하는 자리의 것만 본다 */
function takeAgain(rest: string): { rest: string; again: boolean } {
  const tabbed = rest.includes("\t");
  const parts = tabbed ? rest.split("\t") : rest.split(/(\s+)/);
  const at = parts.findIndex((p, i) => splitAgain(p).again && (tabbed || !nameLike(parts[i - 2] ?? "")));
  if (at < 0) return { rest, again: false };
  parts[at] = splitAgain(parts[at]!).name;
  return { rest: parts.join(tabbed ? "\t" : ""), again: true };
}

/* ───────── 과목 찾기 ───────── */

/** 필수교양의 단계 표기와 빗금을 뺀 이름 */
const looseKey = (name: string) =>
  normName(name)
    .replace(/[/,]/g, "")
    .replace(/[ⅠⅡⅢⅣ]+$/, "");

interface Index {
  byCode: Map<string, Course[]>;
  byName: Map<string, Course[]>;
  byLoose: Map<string, Course[]>;
  /** 과목코드 앞 네 자리가 트랙마다 몇 번 나오는지 */
  prefix: Map<string, [number, number]>;
  /** 정한 트랙의 수 (0~2) */
  tracks: number;
  entryYear: number;
  /** 한성 이마기난스 대신 AI+X 전공탐색을 듣는 학생인지 (상상력인재학부 25학번부터) */
  swapped: boolean;
}

/** 같은 코드나 이름의 과목이 여럿이면 제1트랙, 제2트랙, 그 밖의 순서로 놓는다. 일반선택으로 남은 이전 트랙 과목(gen:)은 맨 뒤다. 직접 적은 과목은 담은 학기를 비우면 사라지므로 찾지 않는다 */
function buildIndex(courses: Course[], entryYear: number): Index {
  const tracks = courses.some((c) => c.trackSlot === 2) ? 2 : courses.some((c) => c.trackSlot === 1 && !c.forTracks) ? 1 : 0;
  const rank = (c: Course) => (c.id.startsWith("gen:") ? 3 : c.trackSlot === 1 ? 0 : c.trackSlot === 2 ? 1 : 2);
  const sorted = courses.filter((c) => c.credits > 0 && !c.id.startsWith("free:") && !isOwn(c.id)).sort((a, b) => rank(a) - rank(b));
  const index: Index = { byCode: new Map(), byName: new Map(), byLoose: new Map(), prefix: new Map(), tracks, entryYear, swapped: courses.some((c) => c.id === FREE_ENTRY_COURSE.id) };
  const add = (map: Map<string, Course[]>, key: string, c: Course) => key && map.set(key, [...(map.get(key) ?? []), c]);
  for (const c of sorted) {
    if (c.code) add(index.byCode, c.code, c);
    add(index.byName, normName(c.name), c);
    if (c.category === "필수교양") add(index.byLoose, looseKey(c.name), c);
    if (c.code && c.trackSlot) {
      const n = index.prefix.get(c.code.slice(0, 4)) ?? [0, 0];
      n[c.trackSlot - 1]! += 1;
      index.prefix.set(c.code.slice(0, 4), n);
    }
  }
  return index;
}

interface Found {
  list: Course[];
  how: NonNullable<PasteRow["how"]>;
  /** 줄에 적힌 이름. 과목코드로 찾았으면 없다 */
  name?: string;
}

/** 칸 하나가 과목 이름과 같은지. 이름 뒤에 붙은 분반 「(A)」는 떼고도 본다 */
function byCell(cell: string, index: Index): Found | null {
  for (const name of new Set([cell, cell.replace(/\s*[([][A-Z0-9]{1,2}[)\]]$/, "")])) {
    const exact = index.byName.get(normName(name));
    if (exact) return { list: exact, how: "name", name };
    const loose = index.byLoose.get(looseKey(name));
    if (loose) return { list: loose, how: "level", name };
  }
  return null;
}

/** 줄에서 과목 하나를 찾는다 */
function findCourse(raw: string, tokens: string[], index: Index): Found | null {
  for (const t of tokens) {
    const hit = RE_CODE.test(t) ? index.byCode.get(t) : undefined;
    if (hit) return { list: hit, how: "code" };
  }
  // 탭으로 나뉜 표는 칸 하나가 통째로 과목 이름이어야 한다.
  if (raw.includes("\t")) {
    for (const cell of cellsOf(raw)) {
      const hit = cell ? byCell(cell, index) : null;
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
  return best;
}

/* ───────── 줄에 적힌 대로 읽기 ───────── */

const asCredits = (cell: string | undefined): number | null => {
  const n = Number(cell?.replace(/학점$/, "") || NaN);
  return Number.isInteger(n) && n >= 1 && n <= CREDITS_MAX ? n : null;
};

/** 학점으로 볼 수 있는 숫자인지. 01 같은 분반은 아니다 */
const isCredits = (token: string) => /^\d{1,2}(?:\.0+)?(?:학점)?$/.test(token) && !/^0\d/.test(token) && asCredits(token) !== null;
const isHead = (token: string) => RE_CODE.test(token) || nameLike(token);

/** 성적이 몇째 낱말인지. 맨 뒤의 것을 본다. 없으면 -1 */
function gradeIndex(tokens: string[]): number {
  const head = tokens.findIndex(isHead);
  for (let i = tokens.length - 1; i >= 0; i--) {
    const grade = gradeOf(tokens[i]!);
    if (grade && (isSure(grade) || tokens.slice(head + 1, i).some(isCredits))) return i;
  }
  return -1;
}

interface Read {
  /** 표의 이수구분 칸에 적힌 글 */
  kind?: string;
  name: string;
  credits: number | null;
  category: Category | null;
  area?: string;
  /** 이수구분이 일반교양이나 자율교양인지. 앱의 이수구분은 일반선택이다 */
  liberal?: boolean;
  /** 표의 트랙 칸에 적힌 트랙 */
  slot?: 1 | 2;
  /** 들은 해 */
  year?: number;
  code?: string;
  grade?: string;
  guess: ("name" | "credits")[];
}

/** 앱이 만든 표의 과목 줄. 칸마다 무엇인지 정해져 있어서 짐작하지 않고 그 칸만 읽는다 */
function readExact(raw: string, cols: Columns): Read {
  const cells = cellsOf(raw);
  const kind = cells[cols.kind] ?? "";
  const rest = cells.slice(cols.name + 1);
  const slot = rest.map((c) => /^제([12])트랙$/.exec(c)?.[1]).find(Boolean);
  return { kind, name: cells[cols.name]!, credits: asCredits(cells[cols.credits]), category: KIND_WORDS.get(normName(kind)) ?? null, area: rest.map(areaOf).find(Boolean), ...(isGeneral(kind) && { liberal: true }), ...(slot && { slot: Number(slot) as 1 | 2 }), ...(cells[cols.code] && { code: cells[cols.code] }), grade: gradeOf(cells[cols.grade] ?? ""), guess: [] };
}

function readLine(raw: string, tokens: string[], cols: Columns | null): Read {
  const cells = raw.includes("\t") ? cellsOf(raw) : null;
  const fit = cells && cols && cells.length === cols.size ? { cells, cols } : null;
  const guess: Read["guess"] = [];

  // 성적은 머리 줄이 가리키는 칸이나 맨 뒤의 것이다
  let gradeAt = gradeIndex(tokens);
  // 학점 없이 이름과 성적만 있는 표
  if (gradeAt < 0 && cells && !tokens.some(isCredits) && gradeOf(cells[cells.length - 1]!)) gradeAt = tokens.length - 1;
  const grade = (fit && fit.cols.grade >= 0 && gradeOf(fit.cells[fit.cols.grade]!)) || (gradeAt >= 0 ? gradeOf(tokens[gradeAt]!) : undefined);

  // 학점은 성적 바로 앞의 숫자다. 숫자가 여럿이면 (학년, 분반) 짐작이다
  let credits = fit && fit.cols.credits >= 0 ? asCredits(fit.cells[fit.cols.credits]) : null;
  if (credits === null) {
    const numbers = (gradeAt >= 0 ? tokens.slice(0, gradeAt) : tokens).filter(isCredits).map(asCredits);
    credits = (gradeAt >= 0 ? numbers[numbers.length - 1] : numbers[0]) ?? null;
    if (numbers.length > 1) guess.push("credits");
  }

  const code = tokens.find((t) => RE_CODE.test(t));
  const parts = cells ?? tokens;
  const from = code ? parts.indexOf(code) + 1 : 0;
  let name = "";
  if (fit) name = fit.cells[fit.cols.name]!;
  else if (cells) {
    // 과목코드 다음 칸이나 첫 번째 글 칸이 이름이다. 뒤의 글 칸은 교수 이름일 수 있다
    const texts = cells.filter((c, i) => i >= from && nameLike(c) && !areaOf(c));
    name = texts[0] ?? "";
    if (!code && texts.length > 1) guess.push("name");
  } else {
    let i = from;
    while (i < tokens.length && !nameLike(tokens[i]!)) i++;
    let j = i;
    while (j < tokens.length && nameLike(tokens[j]!)) j++;
    name = tokens.slice(i, j).join(" ");
  }

  const category = parts.reduce<Category | null>((hit, p) => hit ?? KIND_WORDS.get(normName(p)) ?? null, null);
  const liberal = parts.some(isGeneral);
  const area = cells ? cells.map(areaOf).find(Boolean) : REQ.liberalAreas.find((a) => normName(raw).includes(normName(a)));
  const slot = cells?.map((c) => /^(?:현재\s*[:：]\s*)?제\s*([12])\s*트랙$/.exec(c)?.[1]).find(Boolean);
  return { name, credits, category, area, ...(liberal && { liberal }), ...(slot && { slot: Number(slot) as 1 | 2 }), code, grade, guess };
}

/** 이수구분이 어디에 세어지는지까지 정한다. sure가 아니면 짐작이다 */
function settle(read: Read, index: Index): { kind: Kind | null; sure: boolean; retired?: string } {
  const { category } = read;
  // 이수구분이 없어도 이름으로 알 수 있는 필수교양은 미리 골라 둔다
  if (!category) {
    const group = basicGroupOf(read.name);
    return { kind: group ? { category: "필수교양", group } : null, sure: false };
  }
  // 트랙을 정하지 않았거나 표에 적힌 제2트랙을 고르지 않았으면 전공으로 셀 곳이 없다
  if (category.startsWith("전공") && index.tracks < (read.slot ?? 1)) return { kind: { category: "일반선택" }, sure: false };
  if (category.startsWith("전공") && read.slot) return { kind: { category, trackSlot: read.slot }, sure: true };
  if (category.startsWith("전공")) {
    // 어느 트랙인지는 표에 없다. 과목코드 앞자리가 제2트랙에 훨씬 많으면 제2트랙으로 본다
    const [one, two] = index.prefix.get(read.code?.slice(0, 4) ?? "") ?? [0, 0];
    return { kind: { category, trackSlot: two > one * 2 ? 2 : 1 }, sure: index.tracks < 2 };
  }
  if (category === "선택필수교양") return { kind: read.area ? { category, group: read.area } : null, sure: true };
  if (category === "필수교양") {
    // 대신 듣는 과목이 따로 있어서 한성 이마기난스는 일반교양으로 인정된다 (학업이수가이드 14쪽)
    if (index.swapped && normName(read.name).includes("이마기난스")) return { kind: { category: "일반선택" }, sure: true };
    const group = BASIC_HINTS.find(([re, g]) => re.test(normName(read.name)) && REQ.liberalBasic.some((b) => b.group === g))?.[1] ?? basicGroupOf(read.name);
    if (group) return { kind: { category, group }, sure: false };
    const retired = retiredArea(read.name, index.entryYear, read.year);
    if (retired) return { kind: { category: "선택필수교양", group: retired }, sure: true, retired };
    // 지금 요건에 없는 교양필수다. 구분과 학점대로 두고 졸업학점에만 센다
    return { kind: { category }, sure: false };
  }
  // 18학번 이전은 교양 합계에 일반교양까지만 센다
  if (category === "일반선택" && read.liberal && !REQ.liberalOpen) return { kind: { category, group: GENERAL_LIBERAL }, sure: true };
  return { kind: { category }, sure: true };
}

/** 표 위의 학생 정보 줄 */
const STUDENT_WORDS = /^(?:성명|이름|학번|소속|학적|학년|지도교수|조회)/;
const HEADER_WORDS = /교과목명|과목명|과목코드|학수번호|이수구분|신청학점|취득학점|이수학점|졸업학점|평점평균|평균평점|합계|소계|총계|누계|석차/;

/** 과목 줄처럼 보이는지. 과목코드나 성적이나 학점 숫자가 있으면 과목 줄로 본다 */
function looksLikeCourse(raw: string, tokens: string[]): boolean {
  if (HEADER_WORDS.test(raw) || STUDENT_WORDS.test(raw.trim()) || tokens.length < 2 || !tokens.some(nameLike)) return false;
  return tokens.some((t) => RE_CODE.test(t) || (isSure(gradeOf(t)) && !/^[FU]$/i.test(t)) || /^[1-9](?:\.0)?(?:학점)?$/.test(t)) || (tokens.some((t) => KIND_WORDS.has(normName(t))) && tokens.some(isCredits));
}

/* ───────── 한 줄에 과목이 여럿일 때 ───────── */

const tokensOf = (text: string) => text.split(/\s+/).filter(Boolean);

interface Piece {
  text: string;
  graded: boolean;
  /** 교육과정에 있고 학점이나 성적도 있다 */
  known: boolean;
  /** 교육과정에 있거나 학점이 적힌 과목처럼 보인다 */
  likely: boolean;
}

/** 학점이나 성적이 나온 뒤에 다시 이름이 시작되는 곳마다 끊는다 */
function piecesOf(raw: string, index: Index): Piece[] {
  const out: Piece[] = [];
  let from = 0;
  let back = -1;
  let seen: string[] = [];
  let ended = false;
  let graded = false;
  const close = (to: number) => {
    const text = raw.slice(from, to);
    const { rest } = takeAgain(readTerm(text)?.rest ?? text);
    const tokens = tokensOf(rest);
    const found = !!findCourse(rest, tokens, index);
    const sized = tokens.some((t) => RE_CODE.test(t) || isCredits(t));
    out.push({ text, graded, known: found && (graded || sized), likely: found || (sized && looksLikeCourse(rest, tokens)) });
    from = to;
    back = -1;
    ended = graded = false;
  };
  for (const m of raw.matchAll(/\S+/g)) {
    const t = m[0];
    const at = m.index!;
    const grade = gradeOf(t);
    const head = seen.findIndex(isHead);
    const ends = head >= 0 && (isSure(grade) || RE_DROP.test(bareOf(t)) || (!!grade && !graded && seen.slice(head + 1).some(isCredits)));
    if (ends) ended = graded = true;
    // 성적 옆의 (재수강) 같은 풀이는 다음 과목의 이름이 아니다
    else if (ended && isHead(t) && !/^[([][^)\]]*[)\]]$/.test(t)) {
      const to = back >= 0 ? back : at;
      close(to);
      seen = tokensOf(raw.slice(to, at));
    }
    // 이름 앞에 온 다음 과목의 학기, 이수구분, 한 글자(C 언어)는 다음 과목에 붙인다
    else if (ended && back < 0 && (/^20\d{2}(?!\d)/.test(t) || (graded && !!grade) || (KIND_WORDS.has(normName(t)) && seen.some((x) => KIND_WORDS.has(normName(x)))))) back = at;
    else if (head >= 0 && isCredits(t)) ended = true;
    seen.push(t);
  }
  close(raw.length);
  return out;
}

/** 한 줄을 과목마다 나눈다. missed는 과목이 더 있어 보이는데 나누지 못한 글이다. 머리 줄과 칸이 맞는 줄(fit)은 한 과목이 원칙이라 분명할 때만 나눈다 */
function splitLine(raw: string, index: Index, fit: boolean): { rows: string[]; missed: string[] } {
  const all = piecesOf(raw, index);
  if (all.length < 2) return { rows: [raw], missed: [] };
  if (fit) return { rows: all.every((p) => p.known && p.graded) ? all.map((p) => p.text) : [raw], missed: [] };
  // 성적이 이름보다 앞에 오는 줄은 어느 과목의 성적인지 알 수 없다
  const tokens = tokensOf(raw);
  const lead = tokens.findIndex((t) => isSure(gradeOf(t)));
  if (lead >= 0 && lead < tokens.findIndex(isHead) && all.some((p) => p.graded)) return { rows: [], missed: [raw] };

  const rows: string[] = [];
  const missed: string[] = [];
  let unit: Piece[] = [];
  const flush = () => {
    const known = unit.filter((p) => p.known);
    const last = unit[unit.length - 1];
    const tail = rows.length > 0 && !last?.graded;
    // 성적 하나에 이름이 여럿이면 모두 교육과정에 있을 때만 나눈다. 아니면 교수 이름 같은 칸일 수 있어 전처럼 한 줄로 읽고 나머지는 알린다
    const split = known.length > 1 || tail;
    if (split) rows.push(...known.map((p) => p.text));
    else if (unit.length) rows.push(unit.map((p) => p.text).join(""));
    const read = split ? known : [known[0] ?? unit[0]];
    missed.push(...unit.filter((p) => p.likely && !read.includes(p)).map((p) => p.text));
    unit = [];
  };
  for (const p of all) {
    unit.push(p);
    if (p.graded) flush();
  }
  flush();
  return { rows: rows.length > 1 ? rows : [raw], missed };
}

/** 두 학기가 나란한 표에서 한쪽만 채운 줄이 왼쪽(0)인지 오른쪽(1)인지. 빈칸이 지워져 알 수 없으면 -1 */
function sideOf(raw: string): number {
  const cells = cellsOf(raw);
  const used = cells.flatMap((c, i) => (c ? [i] : []));
  const half = cells.length / 2;
  return cells.length < 2 ? -1 : used[used.length - 1]! < half ? 0 : used[0]! >= half ? 1 : -1;
}

/* ───────── 글 전체 ───────── */

// NFKC는 Ⅰ, Ⅱ까지 바꿔 단계를 맞추지 못하게 하므로 쓰지 않는다
const plainText = (text: string) =>
  text
    .replace(/[\uff01-\uff5e]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[\u00a0\u2000-\u200a\u202f\u3000]/g, " ")
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, "");

/* ───────── 현학기 성적 표 ───────── */

// 「성적조회(현학기) 및 이의신청」의 표는 No, 과목코드, 교과목명, 분반, 이수, 학점, 담당교수, 연구실전화, E_MAIL, 성적, 성적이의의 열한 칸이다.
// 복사하면 브라우저에 따라 탭, 띄어쓰기, 칸마다 줄바꿈 가운데 어느 꼴로든 나온다. 과목코드에서 시작해 이수구분과 학점이 이어진 곳을 찾아 모두 NOW_HEAD의 표로 고쳐 쓴다.

const RE_NOW = /현학기|이의\s*신청|성적\s*이의|연구실\s*전화|E\s*[_-]?\s*MAIL|이메일/i;
const RE_MAIL = /[^\s@,;<>()]+@[^\s@,;<>()]+/;
const RE_PHONE = /\(?0\d{1,2}\)?\s*[-.)]\s*\d{3,4}\s*[-.]\s*\d{4}/;
const hasContact = (text: string) => RE_MAIL.test(text) || RE_PHONE.test(text);
/** 표의 머리 칸 */
const HEAD_CELL = /^(?:no\.?|번호|순번|연번|과목코드|학수번호|교?과목명|강좌명|분반|이수|이수구분|구분|학점|(?:담당)?교수명?|연구실전화|전화|전화번호|e[_-]?mail|이메일|성적|등급|성적이의|이의신청|비고)$/i;
const PEOPLE_CELL = /^(?:담당)?교수(?:명|님)?$|전화|mail|이메일|연락처/i;
const TOTALS = /신청학점|취득학점|이수학점|졸업학점|평점평균|평균평점|합계|소계|총계|누계|석차/;
const isCourseCode = (t: string) => RE_CODE.test(t) && /\d/.test(t);
const isNumber = (t: string) => /^\d{1,3}\.?$/.test(t);
/** 분반. 숫자나 영문 한두 글자다 */
const isSection = (t: string) => /^[A-Z0-9]{1,3}$/.test(t);
const isSize = (t: string | undefined) => /^\d{1,2}(?:\.\d)?(?:학점)?$/.test(t ?? "");
/** 성적 뒤의 이의신청 단추 */
const isPress = (t: string) => /^(?:성적)?(?:이의)?신청(?:하기)?$|^이의$|^[-–]$/.test(t);

/** 이수구분이 몇째 칸인지. 바로 뒤가 학점이다. 바로 앞이 분반인 곳을 먼저 본다. 없으면 -1 */
function kindIndex(cells: string[]): number {
  const known = cells.flatMap((t, k) => (k > 0 && KIND_WORDS.has(normName(t)) && isSize(cells[k + 1]) ? [k] : []));
  if (known.length) return known.find((k) => k > 1 && isSection(cells[k - 1]!)) ?? known[known.length - 1]!;
  return cells.findIndex((t, k) => k > 1 && /^[가-힣]{2,5}$/.test(t) && isSection(cells[k - 1]!) && isSize(cells[k + 1]));
}

/** 학점 뒤의 칸(담당교수, 전화, 이메일, 성적, 성적이의)에서 성적만 꺼낸다. loose면 띄어쓰기로만 나뉘어 교수 이름과 섞일 수 있다 */
function gradeAmong(rest: string[], loose: boolean): string {
  if (DROPPED.test(rest.join(" ")) || rest.some((t) => RE_DROP.test(t))) return "수강철회";
  const from = rest.map(hasContact).lastIndexOf(true) + 1;
  const tail = rest.slice(from).filter((t) => !isPress(t) && !/^[([].*[)\]]$/.test(t));
  if (from || !loose) return tail.find((t) => gradeOf(t)) ?? "";
  const last = tail[tail.length - 1] ?? "";
  // 연락처가 없으면 영문 이름의 끝 글자를 성적으로 읽을 수 있다
  return isSure(gradeOf(last)) || (gradeOf(last) && !/[A-Za-z]/.test(tail[tail.length - 2] ?? "")) ? last : "";
}

/** 과목코드 뒤의 칸으로 NOW_HEAD의 한 줄을 만든다 */
function nowRow(code: string, cells: string[], loose: boolean): string {
  const at = kindIndex(cells);
  const write = (name: string[], kind: string, credits: string, rest: string[]) => [code, name.join(" "), kind, credits, gradeAmong(rest, loose)].join("\t");
  if (at >= 0) return write(cells.slice(0, at > 1 && isSection(cells[at - 1]!) ? at - 1 : at), cells[at]!, cells[at + 1]!, cells.slice(at + 2));
  // 이수 칸이 비어 있으면 이름 뒤에 분반과 학점이 잇따른다. 하나뿐이면 어느 것인지 알 수 없어 학점을 비운다
  let end = Math.min(1, cells.length);
  if (loose) while (end < cells.length && nameLike(cells[end]!)) end += 1;
  let to = end;
  while (to < cells.length && isSection(cells[to]!)) to += 1;
  return to - end > 1 ? write(cells.slice(0, to - 2), "", isSize(cells[to - 1]) ? cells[to - 1]! : "", cells.slice(to)) : write(cells.slice(0, end), "", "", cells.slice(to));
}

/** 표의 머리 줄인지 */
const isHeadLine = (raw: string) => /과목코드|과목명|강좌명/.test(normName(raw)) && /학점|성적/.test(raw) && !/[A-Z]{1,3}\d{4}/.test(raw);

/**
 * 붙여 넣은 글에서 현학기 성적 표를 찾아 한 과목이 한 줄인 표로 고친다. 다른 글은 그대로 둔다.
 * 담당교수와 전화, 이메일은 여기서 버린다. 화면은 붙여 넣은 글 대신 이 글을 보이고 들고 있는다
 */
export function tidyPaste(text: string): string {
  const plain = plainText(text);
  const lines = plain.split(/\r?\n/);
  /** 줄을 칸으로 나눈다. 탭이 없으면 과목코드가 있는 줄만 낱말로 나누고 나머지는 줄 하나가 칸 하나다 */
  const cellsIn = (raw: string, words = false) => {
    if (raw.includes("\t")) return cellsOf(raw).filter(Boolean);
    const tokens = tokensOf(raw);
    return words || tokens.some(isCourseCode) ? tokens : tokens.length ? [raw.trim()] : [];
  };
  const isLone = (raw: string) => {
    const cells = cellsIn(raw);
    return cells.length > 0 && isCourseCode(cells[cells.length - 1]!) && cells.slice(0, -1).every(isNumber);
  };
  const marked = lines.some((l) => RE_NOW.test(l));
  const contact = lines.some(hasContact);
  /** 과목코드가 줄 하나를 차지하는지. 칸마다 줄이 바뀐 표다 */
  const stacked = lines.some(isLone);
  if (!marked && !contact && !stacked && !lines.some((l) => l.includes("\t") && readHeader(l) && cellsOf(l).some((c) => PEOPLE_CELL.test(normName(c))))) return text;

  // 머리 없이 표만 복사했으면 글 전체가 현학기 표다. 다른 표의 머리 줄이 나오면 거기서 끝난다
  let zone = !marked && contact;
  const zones = lines.map((l) => {
    const now = RE_NOW.test(l) || (isHeadLine(l) && /교수/.test(l));
    return (zone = now || (zone && !isHeadLine(l)));
  });
  const next = (i: number) => {
    let j = i + 1;
    while (j < lines.length && !lines[j]!.trim()) j += 1;
    return j;
  };
  const startsRow = (i: number) => i < lines.length && cellsIn(lines[i]!).some(isCourseCode);
  const isTerm = (raw: string) => {
    const bare = raw.replace(/^[^0-9가-힣]+|[^0-9가-힣]+$/g, "");
    return RE_YEAR.test(bare) || RE_HALF.test(bare) || RE_GRADE.test(bare) || !!readTerm(bare);
  };
  /** 과목의 칸이 끝나는 줄인지: 다음 과목, 학기, 합계, 머리 줄 */
  const stops = (i: number) => startsRow(i) || (isNumber(lines[i]!.trim()) && startsRow(next(i))) || isTerm(lines[i]!) || TOTALS.test(lines[i]!) || isHeadLine(lines[i]!);

  const out: string[] = [];
  /** 마지막으로 쓴 머리 줄이 NOW_HEAD인지 */
  let headed = false;
  const put = (row: string) => {
    if (!headed) out.push(NOW_HEAD);
    headed = true;
    out.push(row);
  };
  /** 과목코드가 없는 표에서 버릴 칸 */
  let hide: { size: number; at: number[] } | null = null;

  for (let i = 0; i < lines.length; ) {
    const raw = lines[i]!;
    const cells = cellsIn(raw);
    const first = cells.findIndex(isCourseCode);
    if (first >= 0 && (zones[i] || hasContact(raw) || isLone(raw))) {
      const loose = !raw.includes("\t");
      const lead = cells.slice(0, first);
      if (lead.length && isNumber(lead[lead.length - 1]!)) lead.pop();
      if (lead.length) out.push(lead.join("\t"));
      let j = next(i);
      const starts = cells.flatMap((c, k) => (isCourseCode(c) ? [k] : []));
      starts.forEach((from, n) => {
        const to = starts[n + 1] ?? cells.length;
        const body = cells.slice(from + 1, to > from + 1 && starts[n + 1] !== undefined && isNumber(cells[to - 1]!) ? to - 1 : to);
        if (starts[n + 1] === undefined) {
          const same = kindIndex(body) >= 0;
          const words = loose && body.length > 0;
          // 칸마다 줄이 바뀐 표는 이수구분과 학점이 나올 때까지 아래 줄을 잇는다. 과목 이름은 「합계」 같은 글자가 있어도 잇는다
          for (; !same && j < lines.length && kindIndex(body) < 0 && body.length < 24 && !(body.length ? stops(j) : startsRow(j)); j = next(j)) body.push(...cellsIn(lines[j]!, words));
          // 그 뒤로는 담당교수, 전화, 이메일, 성적, 이의신청이다. 빈 칸은 빠져 있기도 하다
          const at = kindIndex(body);
          for (; at >= 0 && j < lines.length && !stops(j); j = next(j)) {
            const more = cellsIn(lines[j]!, words);
            const rest = body.slice(at + 2);
            const done = gradeAmong(rest, false) !== "";
            const tail = more.every((t) => isPress(t) || (!done && (hasContact(t) || !!gradeOf(t))));
            if (!tail && (same || done || rest.length >= 5)) break;
            body.push(...more);
          }
        }
        put(nowRow(cells[from]!, body, loose && body.length > 0 && from + 1 < to));
      });
      i = j;
      continue;
    }
    i += 1;
    if (raw.trim() === NOW_HEAD) {
      headed = true;
      out.push(NOW_HEAD);
      continue;
    }
    if (isHeadLine(raw)) {
      headed = false;
      const all = cellsOf(raw);
      const at = raw.includes("\t") ? all.flatMap((c, k) => (PEOPLE_CELL.test(normName(c)) ? [k] : [])) : [];
      hide = at.length ? { size: all.length, at } : null;
      // 과목코드가 있는 현학기 표는 첫 과목 앞에 새 머리 줄을 쓴다
      if (zones[i - 1] && normName(raw).includes("과목코드")) continue;
      out.push(hide ? all.filter((_, k) => !at.includes(k)).join("\t") : raw);
      continue;
    }
    if (hide && cellsOf(raw).length === hide.size) {
      out.push(cellsOf(raw).filter((_, k) => !hide!.at.includes(k)).join("\t"));
      continue;
    }
    if ((zones[i - 1] || stacked) && cells.length && cells.every((c) => HEAD_CELL.test(normName(c)) || isPress(c))) continue;
    // 표 아래의 성적 등급 풀이는 과목이 아니다
    if (zones[i - 1] && /^\s*※/.test(raw)) continue;
    if (cells.length === 1 && isNumber(cells[0]!) && startsRow(next(i - 1)) && isLone(lines[next(i - 1)]!)) continue;
    if (!hasContact(raw)) {
      out.push(raw);
      continue;
    }
    // 과목코드 없이 복사한 줄. 이수구분과 학점도 못 찾으면 연락처와 그 앞의 이름만 지운다
    const words = cellsIn(raw, true);
    const body = isNumber(words[0] ?? "") ? words.slice(1) : words;
    if (kindIndex(body) >= 0) put(nowRow("", body, !raw.includes("\t")));
    else {
      const at = body.findIndex(hasContact);
      if (at === 0 && /^(?:[가-힣]{2,4}|[A-Za-z .,'-]{2,40})$/.test(out[out.length - 1]?.trim() ?? "")) out.pop();
      const kept = body.filter((t, k) => !hasContact(t) && k !== at - 1).join(raw.includes("\t") ? "\t" : " ");
      if (kept.trim()) out.push(kept);
    }
  }
  const done = out.join("\n");
  return done === lines.join("\n") ? text : done;
}

/** entryYear는 없어진 교양필수의 인정 분야를 고를 때만 쓴다. official은 학교가 내준 성적표 파일에서 만든 표인지다. 참이면 표의 트랙과 분야를 교육과정보다 먼저 믿는다 */
export function parsePaste(text: string, courses: Course[], entryYear = 0, official = false): PasteResult {
  const index = buildIndex(courses, entryYear);
  const groups = new Map<number, PasteGroup>();
  const ignored: PasteResult["ignored"] = [];
  let term: PasteTerm | null = null;
  let year = "";
  let blocks: Columns[] = [];
  /** 나란히 적힌 학기들. 비어 있으면 term 하나다 */
  let sides: (PasteTerm | null)[] = [];
  /** sides의 순서를 믿을 수 있는지 */
  let sure = true;
  /** 과목 없이 이어서 나온 학기 줄들 */
  let idle: PasteTerm[] = [];
  const setTerm = (next: PasteTerm | null) => {
    term = next;
    sides = [];
    if (next) idle.push(next);
  };
  const setSides = (terms: (PasteTerm | null)[], range: boolean) => {
    const apart = terms.filter((t, i) => !t || !i || orderOf(t) !== orderOf(terms[i - 1]!));
    setTerm(!range && apart.length === 1 ? apart[0]! : null);
    if (range || apart.length < 2) return;
    sides = apart;
    sure = true;
    idle = [];
  };

  /** 학교가 내준 성적표의 줄인지. 교육과정과 다르면 표를 따른다. 뒤에 이어 붙인 현학기 표는 아니다 */
  const sealed = () => official && (!blocks.length || blocks[0]!.made === "sheet");

  plainText(tidyPaste(text)).split(/\r?\n/).forEach((source, i) => {
    const raw = glueAgain(source.replace(/^ +| +$/g, ""));
    if (!raw.trim()) return;
    const line = i + 1;
    // 앱이 만든 표의 과목 줄은 이름에 학기나 「합계」 같은 글자가 있어도 과목이다
    const table = !sides.length && blocks.length === 1 && (blocks[0]!.made === "now" || (sealed() && term && blocks[0]!.kind >= 0)) ? blocks[0]! : null;
    if (table && isExact(raw, table)) {
      const at = orderOf(term);
      const group = groups.get(at) ?? { term, rows: [] };
      groups.set(at, group);
      idle = [];
      const { rest, again } = takeAgain(raw);
      const cells = cellsOf(rest);
      const byCode = index.byCode.get(cells[table.code] ?? "");
      const found: Found | null = byCode ? { list: byCode, how: "code" } : byCell(cells[table.name]!, index);
      group.rows.push(readRow({ line, raw, rest, tokens: tokensOf(rest), cols: table, found, index, year: term?.cal?.year, exact: true, sealed: sealed(), again }));
      return;
    }
    // 학기만 적힌 줄. 앞뒤의 괄호와 글머리 기호는 떼고 본다
    const bare = raw.replace(/^[^0-9가-힣]+|[^0-9가-힣]+$/g, "");
    if (RE_YEAR.test(bare)) {
      year = bare;
      setTerm(null);
      return;
    }
    if (RE_HALF.test(bare)) {
      setTerm(readTerm(`${year} ${bare}`)?.term ?? null);
      return;
    }
    const byGrade = readGrade(bare);
    if (byGrade) {
      setTerm(byGrade);
      return;
    }
    const beside = readSides(bare, year);
    if (beside) {
      if (!beside.terms.length) year = "";
      setSides(beside.terms, beside.range);
      if (beside.range || !beside.terms.length) ignored.push({ line, raw });
      return;
    }
    const header = readHeader(raw);
    if (header) {
      blocks = header;
      ignored.push({ line, raw });
      return;
    }

    const size = cellsOf(raw).length;
    const columns = blocks.length > 1 && size === blocks[blocks.length - 1]!.from + blocks[blocks.length - 1]!.size;
    const { rows, missed } = columns ? { rows: blocks.map((c) => cellsOf(raw).slice(c.from, c.from + c.size).join("\t")), missed: [] } : splitLine(raw, index, !sides.length && blocks.length === 1 && size === blocks[0]!.size);
    const read = rows.map((own, at) => {
      const cols = columns ? blocks[at]! : blocks.length === 1 ? blocks[0]! : null;
      // 연도와 학기가 떨어진 칸에 있는 표는 머리 줄이 가리키는 칸을 읽는다
      const cells = cellsOf(own);
      const apart = cols && cols.year >= 0 && cols.term >= 0 && cells.length === cols.size ? readTerm(`${cells[cols.year]} ${cells[cols.term]}`) : null;
      const here = apart ?? readTerm(own);
      const { rest, again } = takeAgain(apart ? own : (here?.rest ?? own));
      const tokens = tokensOf(rest);
      const found = findCourse(rest, tokens, index);
      return { own, at, cols, here, rest, again, tokens, found, ok: !!found || looksLikeCourse(rest, tokens) };
    });
    const good = read.filter((x) => x.ok);
    for (const own of missed) ignored.push({ line, raw: own.trim(), missed: true });
    if (!good.length) {
      if (missed.length) return;
      const terms = readTerms(raw);
      if (terms.length > 1) {
        const range = RANGE.test(raw.slice(terms[0]!.end, terms[1]!.at));
        setSides(terms.map((t) => t.term), range);
        if (range) ignored.push({ line, raw });
      } else if (read[0]?.here) setTerm(read[0].here.term);
      else ignored.push({ line, raw });
      return;
    }
    for (const x of read) if (!x.ok && x.own.trim()) ignored.push({ line, raw: x.own.trim() });
    // 학기 줄 둘이 붙어 나오고 한 줄에 과목이 여럿이면 두 단 표의 머리가 위아래로 풀린 것일 수 있다
    if (good.length > 1 && idle.length > 1 && !sides.length) {
      sides = idle;
      sure = false;
    }
    idle = [];
    good.forEach((x, n) => {
      let to: PasteTerm | null = x.here ? x.here.term : term;
      let either: PasteTerm[] | undefined;
      if (x.here) term = to;
      else if (sides.length) {
        const beside = !sure || missed.length ? -1 : columns ? (blocks.length === sides.length ? x.at : -1) : good.length === sides.length ? n : good.length === 1 && sides.length === 2 ? sideOf(raw) : -1;
        to = sides[beside] ?? null;
        const known = sides.filter((t) => t !== null);
        if (!to && known.length === sides.length) either = known;
      }
      const id = line + n / 1000;
      // 나란한 학기 가운데 하나를 고를 과목은 저마다 다른 학기일 수 있어 따로 묶는다
      const key = !to && sides.length && !x.here ? 1e9 + id : orderOf(to);
      const group = groups.get(key) ?? { term: to, ...(either && { either }), rows: [] };
      groups.set(key, group);
      group.rows.push(readRow({ line: id, raw: good.length > 1 || columns ? x.own.trim() : raw, rest: x.rest, tokens: x.tokens, cols: x.cols, found: x.found, index, year: to?.cal?.year, sealed: sealed(), again: x.again }));
    });
  });

  const ordered = [...groups].sort(([a], [b]) => (a === b ? 0 : a - b)).map(([, g]) => g);
  settleRepeats(ordered);
  return { groups: ordered, ignored };
}

/** 머리 줄과 칸 수가 같고 이름과 학점 칸이 채워진 줄인지. 과목코드가 있으면 학점은 비어 있어도 된다 */
const isExact = (raw: string, cols: Columns) => {
  const cells = raw.includes("\t") ? cellsOf(raw) : [];
  return cells.length === cols.size && !!cells[cols.name] && (/^\d{1,3}(\.\d+)?$/.test(cells[cols.credits] ?? "") || RE_CODE.test(cells[cols.code] ?? ""));
};

interface Source {
  line: number;
  raw: string;
  /** 학기와 재수강 표시를 뺀 글 */
  rest: string;
  tokens: string[];
  cols: Columns | null;
  found: Found | null;
  index: Index;
  year?: number;
  /** 앱이 만든 표의 줄인지 (isExact) */
  exact?: boolean;
  /** 학교가 내준 누적 성적표의 줄인지 */
  sealed: boolean;
  again: boolean;
}
/** 내 전공이나 교양이 아닌 구분 */
const OTHER_KIND = /^(?:부전|복전|연전|연계|융합|교직)/;

function readRow({ line, raw, rest, tokens, cols, found, index, year, exact, sealed, again }: Source): PasteRow {
  const read = { ...(exact ? readExact(rest, cols!) : readLine(rest, tokens, cols)), ...(year && { year }) };
  // 부전공이나 교직처럼 앱이 모르는 구분이 적혀 있으면 이름이 같아도 내 트랙의 전공으로 세지 않고 학생이 고르게 한다
  const strange = !!read.kind && !read.category && (sealed || OTHER_KIND.test(read.kind));
  // 트랙마다 이수구분이 다른 과목은 줄에 적힌 이수구분과 같은 쪽을 고른다
  const same = found?.list.filter((c) => c.category === read.category) ?? [];
  const hit = found && (same.find((c) => c.trackSlot === read.slot) ?? same[0] ?? found.list[0]!);
  const off = DROPPED.test(raw) || read.grade === "W" ? "drop" : read.grade && FAILS.has(read.grade) ? "fail" : undefined;
  const base = { line, raw, grade: read.grade, ...(again && { again }), off } as const;
  const settled = settle(read, index);

  if (!hit) {
    const guess: Draft["guess"] = [...read.guess, ...(settled.kind && !settled.sure ? (["kind"] as const) : [])];
    return { ...base, course: null, draft: { name: read.name, credits: read.credits, kind: settled.kind, category: read.category, ...(settled.retired && { retired: settled.retired }), guess }, differs: [], own: true };
  }

  const own: Kind = { category: hit.category, ...(hit.trackSlot && { trackSlot: hit.trackSlot }), ...(hit.group && { group: hit.group }) };
  const credits = read.guess.includes("credits") ? null : read.credits;
  // 개설 자료가 없어 채워 둔 예시 과목은 학점과 이수구분이 지어낸 값이다. 이름만 믿고 직접 입력으로 담는다
  if (hit.source === "sample") {
    const kind = strange || (read.category && (sealed || read.category !== hit.category)) ? settled.kind : own;
    const guess: Draft["guess"] = [...(credits ? [] : (["credits"] as const)), ...(!kind || (read.category && settled.sure) ? [] : (["kind"] as const))];
    return { ...base, course: null, draft: { name: hit.name, credits: credits ?? hit.credits, kind, category: read.category, guess }, differs: [], own: true };
  }
  const differs: PasteRow["differs"] = [...(credits && credits !== hit.credits ? (["credits"] as const) : []), ...(read.category && read.category !== hit.category ? (["category"] as const) : [])];
  // 성적표에는 어느 트랙과 어느 분야로 세었는지까지 적혀 있다
  if (sealed && !differs.includes("category") && ((read.slot && hit.trackSlot && read.slot !== hit.trackSlot) || (read.area && hit.group !== read.area))) differs.push("place");
  // 트랙은 그대로 두고 이수구분만 줄을 따른다 (전공필수 ↔ 전공선택)
  const kind = strange || differs.includes("place")
    ? settled.kind
    : !differs.includes("category")
      ? own
      : hit.trackSlot && read.category!.startsWith("전공") && (!read.slot || read.slot === hit.trackSlot)
        ? { ...own, category: read.category! }
        : settled.kind;
  return {
    ...base,
    course: hit,
    how: found!.how,
    draft: { name: found!.how === "level" ? found!.name! : hit.name, credits: credits ?? hit.credits, kind, category: read.category, guess: sealed && kind === settled.kind && !settled.sure ? ["kind"] : [] },
    differs,
    own: strange || differs.includes("credits") || (sealed && differs.length > 0),
  };
}

/** 같은 과목이 여러 번 나오면(재수강) 맨 뒤의 것만 담는다. 성적은 재수강한 최종 성적(F 포함)으로만 인정된다 (학업이수가이드 11쪽). 철회한 것은 듣지 않은 것이다 */
function settleRepeats(groups: PasteGroup[]) {
  const rows = groups.flatMap((g) => g.rows).filter((r) => r.off !== "drop" && r.draft.name);
  // 같은 학기에 이름이 같은 줄이 둘이면 재수강이 아니라 이름을 덜 읽은 것이다. 그 학기에서는 통과한 줄을 앞세운다
  const last = new Map(groups.flatMap((g) => [...g.rows].filter((r) => r.off !== "drop" && r.draft.name).sort((a, b) => Number(!a.off) - Number(!b.off)).map((r): [string, PasteRow] => [normName(r.draft.name), r])));
  const used = new Set<string>();
  for (const r of rows) {
    if (last.get(normName(r.draft.name)) !== r) r.off ??= "repeat";
    else if (r.off) continue;
    // 단계만 다른 필수교양(영어 Ⅰ, Ⅱ)을 둘 다 들었으면 뒤의 것은 줄의 이름대로 담는다. 교육과정에는 한 과목뿐이다
    else if (r.course && used.has(r.course.id)) r.own = true;
    else if (r.course) used.add(r.course.id);
  }
  // 앞 학기에도 있던 과목이면 (R)이 없어도 재수강이다
  const before = new Set<string>();
  for (const g of groups) {
    const keys = g.rows.flatMap((r) => (r.off !== "drop" && r.draft.name ? [normName(r.draft.name)] : []));
    for (const r of g.rows) if (r.off !== "drop" && before.has(normName(r.draft.name))) r.again = true;
    keys.forEach((k) => before.add(k));
  }
}

/* ───────── 담을 학기 ───────── */

/** 담을 학기를 아직 정하지 못했다 (학생이 고른다) */
export const TARGET_ASK = -1;
/** 이 묶음은 담지 않는다 */
export const TARGET_SKIP = -2;

/** 학기 묶음을 달력이 같은 재학 학기(0 = 1-1)에 맞춘다. 같은 학기가 없거나 지금 학기보다 뒤면 정하지 않는다. 짐작으로 놓지 않는다 */
export function defaultTargets(groups: PasteGroup[], current: number, calOf: (semester: number) => PasteCal): number[] {
  return groups.map(({ term }) => {
    if (!term) return TARGET_ASK;
    for (let i = 0; i <= current; i++) {
      const cal = calOf(i);
      if (term.cal ? cal.year === term.cal.year && cal.term === term.cal.term : i === term.at) return i;
    }
    return TARGET_ASK;
  });
}

/** 글에 나온 정규 학기를 1-1부터 순서대로 놓는다. 휴학한 학기는 글에 없으니 저절로 건너뛴다. 계절학기는 앞 정규 학기를 따라간다 */
export function targetsInOrder(groups: PasteGroup[], current: number): number[] {
  let at = -1;
  return groups.map(({ term }) => {
    if (!term) return TARGET_ASK;
    if (!term.season) at += 1;
    return at < 0 || at > current ? TARGET_ASK : at;
  });
}

/* ───────── 담기 ───────── */

/** 자리의 차례. 계절학기는 그 정규 학기 바로 뒤다 */
export const spotOf = (semester: number, season = false) => semester * 2 + Number(season);

/** 담겨 있는 자리를 과목 이름마다 */
export function spotsOf(plans: SemesterPlan[], nameOf: (id: string) => string): Map<string, number[]> {
  const spots = new Map<string, number[]>();
  plans.forEach((p, i) => {
    for (const [ids, season] of [[p.courseIds, false], [p.season?.courseIds ?? [], true]] as const) for (const id of ids) spots.set(normName(nameOf(id)), [...(spots.get(normName(nameOf(id))) ?? []), spotOf(i, season)]);
  });
  return spots;
}

/**
 * 이미 담겨 있는 과목(at)을 표의 학기(to)에 담으려 할 때 할 일.
 * again: 앞 학기의 것을 빼고 뒤 학기에 담는다. 재수강하면 최종 성적만 인정되므로 학점도 한 번만 센다 (2026-2 학업이수가이드 11쪽)
 * keep: 같은 자리에 있거나 더 뒤의 지난 학기에 있어 그대로 둔다 · pull: 아직 듣지 않은 계획에서 옮겨 온다
 */
export function clashOf(at: number[], to: number, current: number): "again" | "keep" | "pull" | null {
  if (!at.length) return null;
  if (at.some((s) => s === to || (s > to && s < spotOf(current)))) return "keep";
  return at.some((s) => s < to) ? "again" : "pull";
}

export interface PlaceEntry {
  semester: number;
  season?: boolean;
  courses: Course[];
}
/** 여러 학기의 과목을 한 번에 담은 계획. 이미 담긴 과목은 clashOf대로 옮기거나 건너뛴다. added는 담은 과목, gone은 옮기면서 없어진 직접 입력 과목의 id다 */
export function placeAll(plans: SemesterPlan[], entries: PlaceEntry[], nameOf: (id: string) => string, current: number): { plans: SemesterPlan[]; added: Course[]; gone: string[] } {
  const added = new Map<string, Course>();
  const names = new Map(entries.flatMap((e) => e.courses.map((c): [string, string] => [c.id, c.name])));
  const nameNow = (id: string) => names.get(id) ?? nameOf(id);
  let next = plans;
  for (const { semester, season, courses } of entries) {
    if (!next[semester]) continue;
    for (const c of courses) {
      const key = normName(c.name);
      if (!key || clashOf(spotsOf(next, nameNow).get(key) ?? [], spotOf(semester, season), current) === "keep") continue;
      const others = (ids: string[]) => ids.filter((id) => normName(nameNow(id)) !== key);
      next = next.map((p, i) => {
        const left: SemesterPlan = idsOf(p).some((id) => normName(nameNow(id)) === key) ? { ...p, courseIds: others(p.courseIds), season: p.season && { ...p.season, courseIds: others(p.season.courseIds) } } : p;
        if (i !== semester) return left;
        return season ? { ...left, season: { free: left.season?.free ?? 0, courseIds: [...(left.season?.courseIds ?? []), c.id] } } : { ...left, courseIds: [...left.courseIds, c.id] };
      });
      added.set(key, c);
    }
  }
  const used = new Set(next.flatMap(idsOf));
  return { plans: next, added: [...added.values()], gone: plans.flatMap(idsOf).filter((id) => isOwn(id) && !used.has(id)) };
}

/* ───────── 비어 있는 최근 학기 ───────── */

/**
 * 지난 학기 가운데 바로 앞 학기가 비어 있으면 비어 있는 지난 학기들. 성적 정정기간에는 막 끝난 학기가 누적 성적표에 없어서 빠뜨리기 쉽다.
 * 지난 학기가 통째로 비었으면 빈 배열이다 (ui/PastHint가 따로 알린다). 휴학은 학기 칸이 없고 교환학생 학기는 isFilled가 채운 것으로 보아 나오지 않는다. 편입하기 전 학기도 뺀다
 */
export function recentGaps({ plans, current, calOf, student }: Pick<PlanView, "plans" | "current" | "calOf" | "student">, now: number, filled = (i: number) => isFilled(plans[i])): number[] {
  // 초과학기에 다니면 4-2도 지난 학기다. 그 뒤의 학기는 4-2에 함께 담는다
  const last = Math.min(lastWent(plans, calOf, current, now) - 1, current);
  const past = Array.from({ length: Math.max(0, last + 1) }, (_, i) => i);
  const gaps = past.filter((i) => calOf(i).year >= student.entryYear && !filled(i));
  return gaps.includes(last) && past.some(filled) ? gaps : [];
}

/* ───────── 직접 입력의 이수구분 ───────── */

export const kindKey = (k: Kind) => `${k.category}/${k.trackSlot ?? ""}/${k.group ?? ""}`;

/** 고를 수 있는 이수구분. 어디에 세어지는지까지 한 번에 고른다. tracks는 정한 트랙의 수(0~2)다 */
export function kindChoices(tracks: number): { name: string; kinds: { key: string; label: string; kind: Kind }[] }[] {
  const of = (label: string, kind: Kind) => ({ key: kindKey(kind), label, kind });
  const majors = (trackSlot: 1 | 2) => (["전공기초", "전공필수", "전공선택"] as const).map((category) => of(`제${trackSlot}트랙 ${category}`, { category, trackSlot }));
  return [
    ...(tracks > 0 ? [{ name: "제1트랙", kinds: majors(1) }] : []),
    ...(tracks > 1 ? [{ name: "제2트랙", kinds: majors(2) }] : []),
    { name: "필수교양", kinds: [...REQ.liberalBasic.map((b) => of(b.label, { category: "필수교양", group: b.group })), of("그 밖의 교양필수 (졸업학점만)", { category: "필수교양" })] },
    { name: "선택필수교양", kinds: REQ.liberalAreas.map((group) => of(group, { category: "선택필수교양", group })) },
    { name: "그 밖", kinds: [...(REQ.liberalOpen ? [] : [of("일반교양", { category: "일반선택", group: GENERAL_LIBERAL })]), of("일반선택", { category: "일반선택" })] },
  ];
}
