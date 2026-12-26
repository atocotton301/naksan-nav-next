// 학업계획 화면의 작은 조각들: 졸업학점 고리 그래프, 공용 아이콘 묶음에 없는 선 아이콘, 과목을 놓을 수 있는지 미리 알려 주는 값.
import { barParts, type CreditSplit } from "../lib/chartData";
import type { App } from "../state/store";
import type { Course } from "../types";
import { Hatch, r1, useUid } from "../ui/draw";

/* ───────── 졸업학점 고리 ───────── */

const RING = { size: 148, r: 65, sw: 16 };

/**
 * 졸업학점 고리. 기준 가운데 이수 / 수강 중 / 계획을 얼마나 놓았는지 보인다. 색과 빗금은 게이지(charts의 Gauge)와 같다.
 * 가운데는 배정한 비율이다. 내려서 적는다 (한 학점이라도 모자라면 100%가 되지 않게). 학점은 곁의 큰 숫자와 요약 칸이 말한다.
 */
export function Ring({ split }: { split: CreditSplit }) {
  const hatch = useUid();
  const need = Math.max(1, split.need);
  const p = barParts(split);
  const len = 2 * Math.PI * RING.r;
  // 긴 조각부터 겹쳐 그린다. 조각의 둥근 끝이 값보다 길어지지 않게 끝의 반지름만큼 안쪽에서 시작하고 끝낸다.
  const cap = RING.sw / 2;
  const layers = [
    { kind: "plan" as const, value: p.plan, end: p.done + p.now + p.plan },
    { kind: "now" as const, value: p.now, end: p.done + p.now },
    { kind: "done" as const, value: p.done, end: p.done },
  ].filter((it) => it.value > 0);
  const text = `졸업학점 ${split.need}학점 가운데 배정 ${split.total}학점. 이수 ${split.done}학점, 수강 중 ${split.now}학점, 계획 ${split.plan}학점, 미배정 ${split.lack}학점.`;
  const base = { cx: RING.size / 2, cy: RING.size / 2, r: RING.r, fill: "none" } as const;
  return (
    <div className="rm-ring">
      <svg viewBox={`0 0 ${RING.size} ${RING.size}`} role="img" aria-label={text}>
        <defs>
          <Hatch id={hatch} cls="st-plan" />
        </defs>
        <circle {...base} strokeWidth={RING.sw} className="sk-rest" />
        <g transform={`rotate(-90 ${RING.size / 2} ${RING.size / 2})`}>
          {layers.map((it) => {
            const dash =
              it.end >= need ? {} : { strokeLinecap: "round" as const, strokeDasharray: `${r1(Math.max(0.1, (it.end / need) * len - cap * 2))} ${r1(len * 2)}`, strokeDashoffset: -cap };
            return (
              <g key={it.kind}>
                {/* 조각 사이의 흰 틈 */}
                <circle {...base} {...dash} strokeWidth={RING.sw + 4} className="rm-ring__gap" />
                <circle {...base} {...dash} strokeWidth={RING.sw} className={it.kind === "plan" ? undefined : `sk-${it.kind}`} stroke={it.kind === "plan" ? `url(#${hatch})` : undefined} />
              </g>
            );
          })}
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

/* ───────── 과목을 놓을 수 있는지 ───────── */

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
