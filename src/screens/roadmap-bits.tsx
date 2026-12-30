// 학업계획 화면의 작은 조각들: 졸업학점 고리 그래프, 공용 아이콘 묶음에 없는 선 아이콘, 신청 한도 고르기, 과목을 놓을 수 있는지 미리 알려 주는 값.
import { barParts, type CreditSplit } from "../lib/chartData";
import { capChoices, capNote } from "../lib/termRules";
import { isAbroad, isOwn, SEASON_MAX } from "../lib/termPlan";
import type { App } from "../state/store";
import type { Category, Course } from "../types";
import { r1 } from "../ui/draw";
import { Icon } from "../ui/icons";

/* ───────── 졸업학점 고리 ───────── */

const RING = { size: 148, r: 65, sw: 16 };

/**
 * 졸업학점 고리. 기준 가운데 이수 / 수강 중 / 계획을 얼마나 놓았는지 보인다. 색과 각진 끝, 조각 사이의 틈은 게이지(charts의 Gauge)와 같다.
 * 가운데는 배정한 비율이다. 내려서 적는다 (한 학점이라도 모자라면 100%가 되지 않게). 학점은 곁의 큰 숫자와 요약 칸이 말한다.
 */
export function Ring({ split }: { split: CreditSplit }) {
  const need = Math.max(1, split.need);
  const p = barParts(split);
  const len = 2 * Math.PI * RING.r;
  const parts = (["done", "now", "plan", "rest"] as const).filter((kind) => p[kind] > 0);
  // 조각 사이의 틈. 조각이 하나면 고리를 끊지 않는다
  const gap = parts.length > 1 ? 3 : 0;
  let at = 0;
  const arcs = parts.map((kind) => {
    const from = at;
    at += (p[kind] / need) * len;
    return { kind, from: r1(from + gap / 2), size: r1(Math.max(1, at - from - gap)) };
  });
  const text = `졸업학점 ${split.need}학점 가운데 배정 ${split.total}학점. 이수 ${split.done}학점, 수강 중 ${split.now}학점, 계획 ${split.plan}학점, 미배정 ${split.lack}학점.`;
  const base = { cx: RING.size / 2, cy: RING.size / 2, r: RING.r, fill: "none" } as const;
  return (
    <div className="rm-ring">
      <svg viewBox={`0 0 ${RING.size} ${RING.size}`} role="img" aria-label={text}>
        <g transform={`rotate(-90 ${RING.size / 2} ${RING.size / 2})`}>
          {arcs.map((it) => (
            <circle
              key={it.kind}
              {...base}
              strokeWidth={RING.sw}
              strokeDasharray={`${it.size} ${r1(len * 2)}`}
              strokeDashoffset={-it.from}
              className={`sk-${it.kind}`}
            />
          ))}
        </g>
      </svg>
      <p className="rm-ring__mid" aria-hidden="true">
        <b>{Math.floor((split.total / need) * 100)}%</b>
        <span>배정</span>
      </p>
    </div>
  );
}

/* ───────── 아이콘 ───────── */

/** 공용 아이콘(ui/icons.tsx)에 없는 것만 둔다. 출처는 같은 Remix Icon 4의 line 아이콘이다 (Apache License 2.0) */
const GLYPHS = {
  /** 빼기 (subtract-line) */
  minus: "M5 11V13H19V11H5Z",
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

/** 과목 담기 창에서 이수구분을 늘어놓는 순서. 전공이 먼저다 */
export const PICK_ORDER: Category[] = ["전공기초", "전공필수", "전공선택", "필수교양", "선택필수교양", "일반선택"];

/* ───────── 신청 한도 ───────── */

/** 신청 한도 고르기. 「18학점」 글자를 누르면 바꿀 수 있다. 학기 칸(수정)과 과목 담기 창이 같이 쓴다 */
export function CapPick({ app, semester }: { app: App; semester: number }) {
  const cap = app.capOf(semester);
  return (
    <span className="rm-sel rm-cap">
      <span aria-hidden="true">{cap}학점</span>
      <Icon name="down" />
      <select aria-label={`${app.labelOf(semester)} 신청 한도`} value={cap} onChange={(e) => app.setCap(semester, Number(e.target.value))}>
        {capChoices().map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    </span>
  );
}

/** 규정에서 가장 큰 한도와, 그 학기의 한도를 거기까지 늘릴 때 붙는 조건 */
export function topCap(app: App, semester: number): { cap: number; note: string | null } {
  const cap = Math.max(...capChoices().map((c) => c.value));
  return { cap, note: capNote({ ...app, plans: app.plans.map((p, i) => (i === semester ? { ...p, cap } : p)) }, semester) };
}

/* ───────── 과목을 놓을 수 있는지 ───────── */

/** 지금 학기부터는 개설 학기를 따진다. 그 학기에 열리지 않는 과목이면 true (스토어가 과목을 담을 때 보는 조건과 같다) */
export const offTerm = (app: App, semester: number, course: Course) =>
  semester >= app.saved.current && !!course.term && course.term !== app.calOf(semester).term;

/**
 * 그 학기(season이면 뒤의 계절학기)에 과목을 놓지 못하는 까닭. 화면에서 미리 알려 주는 데만 쓴다.
 * 판정은 스토어(addCourse, moveCourse)가 하고 여기 조건은 그것과 같다: 교환학생 학기이거나, 개설 학기가 다르거나, 그 학기의 한도를 넘는다. 계절학기는 한도만 본다.
 */
export function blockOf(app: App, semester: number, course: Course, season = false): "교환학생" | "미개설" | "한도 초과" | null {
  if (season) return app.creditsOf(semester) - app.loadOf(semester) + course.credits > SEASON_MAX ? "한도 초과" : null;
  if (semester >= app.saved.current && isAbroad(app.saved.plans[semester]) && !isOwn(course.id)) return "교환학생";
  if (offTerm(app, semester, course)) return "미개설";
  if (app.loadOf(semester) + course.credits > app.limitOf(semester)) return "한도 초과";
  return null;
}
