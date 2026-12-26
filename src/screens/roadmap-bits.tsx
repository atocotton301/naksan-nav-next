// 학업계획 화면의 작은 조각들: 공용 아이콘 묶음에 없는 선 아이콘, 스토어가 돌려준 안내 문장의 말씨, 과목을 놓을 수 있는지 미리 알려 주는 값.
import type { App } from "../state/store";
import type { Course } from "../types";
import { formal } from "../ui/kit";

/** 공용 아이콘(ui/icons.tsx)에 없는 것만 둔다. 출처는 같은 Remix Icon 4의 line 아이콘이다 (Apache License 2.0) */
const GLYPHS = {
  /** 빼기 (subtract-line) */
  minus: "M5 11V13H19V11H5Z",
  /** 닫기 (close-line) */
  close:
    "M11.9997 10.5865L16.9495 5.63672L18.3637 7.05093L13.4139 12.0007L18.3637 16.9504L16.9495 18.3646L11.9997 13.4149L7.04996 18.3646L5.63574 16.9504L10.5855 12.0007L5.63574 7.05093L7.04996 5.63672L11.9997 10.5865Z",
  /** 찾기 (search-line) */
  search:
    "M18.031 16.6168L22.3137 20.8995L20.8995 22.3137L16.6168 18.031C15.0769 19.263 13.124 20 11 20C6.032 20 2 15.968 2 11C2 6.032 6.032 2 11 2C15.968 2 20 6.032 20 11C20 13.124 19.263 15.0769 18.031 16.6168ZM16.0247 15.8748C17.2475 14.6146 18 12.8956 18 11C18 7.1325 14.8675 4 11 4C7.1325 4 4 7.1325 4 11C4 14.8675 7.1325 18 11 18C12.8956 18 14.6146 17.2475 15.8748 16.0247L16.0247 15.8748Z",
} as const;

/** 선 아이콘. 모양은 공용 Icon과 같다 (CSS의 .i). 글 없이 혼자 쓰는 자리는 버튼의 aria-label이 이름을 말한다 */
export function Glyph({ name }: { name: keyof typeof GLYPHS }) {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={GLYPHS[name]} />
    </svg>
  );
}

/** 글자에 받침이 있는지. 한글 음절과 숫자(읽는 소리)만 보고 나머지는 모른다(null) */
function hasFinal(ch: string): boolean | null {
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  if (ch >= "0" && ch <= "9") return "013678".includes(ch);
  return null;
}
const topic = (ch: string) => {
  const final = hasFinal(ch);
  return final === null ? null : final ? "은" : "는";
};

/**
 * 스토어가 해요체로 돌려준 까닭(과목을 담거나 옮기지 못한 까닭)을 합니다체로 바꾼다. 공용 formal()에 없는 어미 둘을 더한다.
 * 조사도 앞 글자의 받침에 맞춘다: 「데이터베이스은(는)」 → 「데이터베이스는」, 「1-2은 18학점까지」 → 「1-2는 18학점까지」.
 */
export const polite = (text: string) =>
  formal(text)
    .replace(/열려요(?=[.!?]|$)/g, "열립니다")
    .replace(/못했어요(?=[.!?]|$)/g, "못했습니다")
    .replace(/(.)은\(는\)/g, (all, ch: string) => (topic(ch) ? ch + topic(ch) : all))
    .replace(/(.)은(?= \d+학점까지)/g, (all, ch: string) => (topic(ch) ? ch + topic(ch) : all));

/** 지금 학기부터는 개설 학기를 따진다. 그 학기에 열리지 않는 과목이면 true (스토어가 과목을 담을 때 보는 조건과 같다) */
export const offTerm = (app: App, semester: number, course: Course) =>
  semester >= app.saved.current && !!course.term && course.term !== app.calOf(semester).term;

/**
 * 그 학기에 과목을 놓지 못하는 까닭. 화면에서 미리 알려 주는 데만 쓴다.
 * 판정은 스토어(addCourse, moveCourse)가 하고 여기 조건은 그것과 같다: 개설 학기가 다르거나 학기당 한도를 넘는다.
 */
export function blockOf(app: App, semester: number, course: Course): "미개설" | "한도 초과" | null {
  if (offTerm(app, semester, course)) return "미개설";
  if (app.creditsOf(semester) + course.credits > app.capOf(semester)) return "한도 초과";
  return null;
}
