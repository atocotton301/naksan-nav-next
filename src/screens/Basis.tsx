// 계산 근거. 어떤 규칙과 자료로 계산하는지를 구역마다 카드 하나에 적는다. 이름과 뜻은 옅은 줄로 나눈 두 칸 목록이고 덧붙이는 말은 회색 상자에 모은다.
// 다른 화면에서 뺀 풀이(용어와 판정, 자동 설계와 트랙 비교의 전제)가 여기에 모여 있다.
// 숫자는 손으로 적지 않고 계산에 쓰는 코드(lib/requirements.ts, data/*, state/store.tsx)에서 읽는다. 학생 정보를 넣기 전에도 볼 수 있다.
import "./basis.css";
import { useMemo, type ReactNode } from "react";
import { APTITUDE } from "../data/aptitude";
import { CALENDAR_SOURCE } from "../data/calendar";
import { majorCourses, takesFreeEntry } from "../data/curriculum";
import { ACADEMIC_OFFICE, OFFICIAL_LINKS } from "../data/hansung";
import { JS_COLLECTED_AT } from "../data/jongjeongsi";
import { majorOf, REQ, type RequirementSpec, specFor, withRequirement } from "../lib/requirements";
import { HAS_SERVER } from "../lib/talkServer";
import { RULES } from "../lib/termRules";
import { MAX_EXTRA, REGULAR, TRACKS, useRoot } from "../state/store";
import { Swatch, TableView, type SwatchKind } from "../ui/charts";
import { useWidth } from "../ui/draw";
import { Icon } from "../ui/icons";
import { PageTools, Panel } from "../ui/kit";

/* ───────── 학번별 졸업요건 ───────── */

/** 요건 버전마다 대표 입학년도 하나 (새 학번부터). specFor가 학번 앞 두 자리로 버전을 고른다 */
const VERSION_YEARS = [2024, 2023, 2018, 2016, 2015, 2009, 2005];
const SPECS = VERSION_YEARS.map((year) => specFor(year));

const basicSum = (spec: RequirementSpec) => spec.liberalBasic.reduce((acc, r) => acc + r.need, 0);

interface Part {
  key: string;
  name: string;
  value: number;
  /** 조각의 색 (basis.css의 bs-seg--*). 이수구분은 범례의 색 칸(app.css의 dot--*)과 같은 이름이다 */
  tone: string;
}

/**
 * 졸업학점이 어떤 기준으로 이루어지는지. 교양, 전공, 그 밖의 순서로 쌓는다 (이수구분 색과 같은 순서).
 * 「그 밖의 학점」은 졸업학점에서 전공과 교양의 기준을 뺀 값이다. 어느 과목으로 채워도 된다.
 */
export function specParts(spec: RequirementSpec): Part[] {
  const basic = basicSum(spec);
  // 18학번 이전은 선택필수교양 기준이 없고 필수교양 밖의 교양을 어느 과목으로든 채운다
  const area = spec.liberalOpen ? spec.liberalAreaCredits.min : Math.max(0, spec.liberalTotal - basic);
  const major = spec.major.total;
  // 심화전공은 전공이 하나다
  const second = spec.solo ? 0 : majorOf(2, spec).total;
  return [
    { key: "pg", name: "필수교양", value: basic, tone: "pg" },
    { key: "sg", name: spec.liberalOpen ? "선택필수교양" : "그 밖의 교양", value: area, tone: "sg" },
    { key: "m1", name: spec.solo ? "전공" : "제1트랙 전공", value: major, tone: "jp" },
    { key: "m2", name: spec.minor ? "제2트랙 부전공" : "제2트랙 전공", value: second, tone: "jp" },
    { key: "rest", name: "그 밖의 학점", value: Math.max(0, spec.totalCredits - basic - area - major - second), tone: "is" },
  ];
}

/** 쌓은 가로 막대 하나. 조각마다 모서리를 둥글리고 사이를 띄운다. max보다 짧으면 오른쪽이 빈다. values면 조각 안에 값을 적는다 */
export function SegBar({ parts, max, label, values = false }: { parts: Part[]; max: number; label: string; values?: boolean }) {
  return (
    <span className="bs-bar" role="img" aria-label={label}>
      {parts
        .filter((p) => p.value > 0)
        .map((p) => (
          <i key={p.key} className={`bs-seg--${p.tone}`} style={{ width: `${Math.round((p.value / Math.max(1, max)) * 1000) / 10}%` }} title={`${p.name} ${p.value}`}>
            {values && p.value}
          </i>
        ))}
    </span>
  );
}

/** 표의 머리에 쓰는 짧은 이름. 「24학번 이후」 → 「24 이후」 */
const shortVersion = (version: string) => version.replace("학번", "");

/**
 * 학번별 졸업요건. 학번 묶음마다 졸업학점의 구성을 막대 하나로 그리고 같은 숫자를 표로 둔다. 적용되는 묶음만 진한 색이고 나머지는 옅은 색이다.
 * mine은 그 학생에게 적용되는 요건이다. 심화전공처럼 학번의 기준과 다르면 그 줄은 학생의 숫자로 그린다.
 * table이 fold면 표를 「표로 보기」로 접어 둔다. compact는 좁은 자리에 놓을 때 준다 (이름을 막대 위로 올리고 표의 머리를 줄인다).
 */
export function SpecBars({ mine, table = "open", compact = false }: { mine?: RequirementSpec | null; table?: "open" | "fold"; compact?: boolean }) {
  const specs = SPECS.map((s) => (s.version === mine?.version ? mine : s));
  const max = Math.max(...specs.map((s) => s.totalCredits));
  const legend = specParts(mine ?? specs[0]!);
  // 폰에서는 일곱 기준이 한 표에 들어가지 않는다. 내 기준과 최근 기준 둘만 남긴다. 나머지의 합계는 위의 막대에 있다
  const near = [...new Set([...(specs.includes(mine!) ? [mine!] : []), ...specs])].slice(0, 3);
  const cls = (spec: RequirementSpec, more = "") => `${more} ${spec === mine ? "is-mine" : ""} ${near.includes(spec) ? "" : "is-far"}`.replace(/\s+/g, " ").trim() || undefined;
  const rows: { label: ReactNode; sub?: boolean; pick: (spec: RequirementSpec) => ReactNode }[] = [
    { label: "졸업학점", pick: (s) => s.totalCredits },
    { label: "전공 합계 (트랙마다)", pick: (s) => (s.solo ? `${s.solo.replace("전공", "")} ${s.major.total}`.trim() : s.minor ? `${s.major.total}+${s.minor.total}` : s.major.total) },
    { label: "전공기초", sub: true, pick: (s) => (s.minor?.basic ? `${s.major.basic}+${s.minor.basic}` : s.major.basic || "-") },
    { label: "전공필수", sub: true, pick: (s) => (s.minor?.required ? `${s.major.required}+${s.minor.required}` : s.major.required || "-") },
    { label: "교양 합계", pick: (s) => s.liberalTotal || "-" },
    { label: "필수교양", sub: true, pick: (s) => basicSum(s) || "-" },
    { label: "선택필수교양 학점", sub: true, pick: (s) => s.liberalAreaCredits.min || "-" },
    { label: "선택필수교양 분야\u00A0수", sub: true, pick: (s) => (s.liberalAreaMin ? `${s.liberalAreaMin}개` : "-") },
    { label: "그 밖의 학점", pick: (s) => specParts(s).find((p) => p.key === "rest")!.value },
    { label: "학기당 신청 한도", pick: (s) => s.baseCreditsPerSemester },
  ];
  const tableEl = (
    <div className="table-wrap">
      <table className="tbl bs-spec__tbl">
        <caption className="sr">학번별 졸업요건 기준. 단위는 학점이고 분야 수만 개</caption>
        <thead>
          <tr>
            <th scope="col">구분</th>
            {specs.map((s) => (
              <th key={s.version} scope="col" className={cls(s, "n")}>
                {compact ? (
                  <span aria-label={s.version}>{shortVersion(s.version)}</span>
                ) : (
                  <>
                    <span className="only-w">{s.version}</span>
                    <span className="only-n" aria-label={s.version}>
                      {shortVersion(s.version)}
                    </span>
                  </>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={r.sub ? "sub" : undefined}>
              <th scope="row">{r.label}</th>
              {specs.map((s) => (
                <td key={s.version} className={cls(s, "n")}>
                  {r.pick(s)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <div className={compact ? "bs-spec bs-spec--stack" : "bs-spec"}>
      <ul className="key" aria-label="막대 색">
        {legend
          .filter((p) => p.key !== "m2")
          .map((p) => (
            <li key={p.key}>
              <span className={`dot dot--${p.tone}`} />
              {p.key === "sg" && !mine ? "선택필수교양 (18학번 이전은 그 밖의 교양)" : p.key !== "m1" ? p.name : mine?.solo ? (mine.solo === "전공" ? "전공" : `전공 (${mine.solo})`) : mine?.minor ? "전공, 부전공" : "전공 (제1트랙, 제2트랙)"}
              {mine && <b>{p.key === "m1" && !mine.solo ? `${p.value} + ${majorOf(2, mine).total}` : p.value}</b>}
            </li>
          ))}
      </ul>
      <div className="bs-spec__rows" role="list">
        {specs.map((spec) => {
          const parts = specParts(spec);
          const text = `${spec.version} 졸업학점 ${spec.totalCredits}학점. ${parts.map((p) => `${p.name} ${p.value}학점`).join(", ")}.`;
          return (
            <div key={spec.version} role="listitem" className={cls(spec, "bs-spec__row")}>
              <span className="bs-spec__name">
                {spec.version}
                {spec === mine && <span className="chip-now">적용</span>}
                {spec === mine && spec.note && <small>따로 정한 기준</small>}
              </span>
              <span className="bs-spec__num">
                <b>{spec.totalCredits}</b>학점
              </span>
              <SegBar parts={parts} max={max} label={text} values />
            </div>
          );
        })}
      </div>
      {table === "fold" ? <TableView>{tableEl}</TableView> : tableEl}
    </div>
  );
}

/* ───────── 자동 설계 계산 순서 그림 ───────── */

const FLOW_TEXT = `자동 설계 계산 순서. 설계 조건(졸업요건, 이수 과목, 개설 학기, 권장 학년, 학기당 한도, 관심 분야)을 넣어 정수계획으로 풀고 교과 졸업요건을 판정한다. 모두 충족이면 학기별 계획을 낸다. 미충족이면 원인을 구분해 학기 부족일 때 초과학기를 1학기씩 최대 ${MAX_EXTRA}학기까지 더해 다시 풀고 그 밖의 경우에는 부족 요건과 원인을 표시한다.`;

/**
 * 자동 설계가 계산하는 순서 (lib/autoPlan.ts의 planToGraduate).
 * 회색 칸은 처리, 옅은 파랑 칸은 판정이다. 끝나는 두 칸은 바탕이 같고 제목의 색(파랑, 빨강)으로 가른다. 오른쪽 줄은 초과학기를 더해 다시 푸는 길이다.
 */
function PlanFlow() {
  const [ref, width] = useWidth();
  // 짝수 폭으로 맞춰 칸의 가장자리가 픽셀에 놓이게 한다
  const W = Math.floor(Math.max(272, Math.min(520, width)) / 2) * 2;
  // 오른쪽 칸과 틈. 320px 화면에서는 글이 겨우 들어가는 폭까지 줄인다
  const GUT = W < 290 ? 94 : 112;
  const bw = W - GUT;
  const half = (bw - 12) / 2;
  const cx = bw / 2;
  const cxD = half / 2;
  const cxE = bw - half / 2;
  const A = { y: 1, h: 92 };
  const B = { y: 119, h: 58 };
  const C = { y: 203, h: 44 };
  const D = { y: 291, h: 58 };
  const F = { y: 393, h: 58 };
  const G = { x: bw + 12, w: GUT - 14, y: 199, h: 70 };
  const rail = G.x + G.w / 2;
  const H = F.y + F.h + 2;
  const midB = B.y + B.h / 2;
  const midE = D.y + D.h / 2;
  const down = (x: number, y1: number, y2: number) => (
    <>
      <path d={`M${x} ${y1}V${y2 - 6}`} className="bs-flow__line" />
      <path d={`M${x - 4.5} ${y2 - 7}L${x} ${y2}L${x + 4.5} ${y2 - 7}Z`} className="bs-flow__head" />
    </>
  );
  return (
    <figure className="bs-flow">
      <figcaption>계산 순서</figcaption>
      <p className="lead">자동 설계가 과목을 정하는 순서입니다. 위에서 아래로 읽습니다.</p>
      <div ref={ref}>
        {width > 0 && (
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={FLOW_TEXT}>
            <g transform="translate(0 0.5)">
            {/* 설계 조건 */}
            <rect x="0.5" y={A.y} width={bw - 1} height={A.h} rx="14" className="bs-flow__box" />
            <text x={cx} y={A.y + 25} textAnchor="middle" className="bs-flow__t">
              설계 조건
            </text>
            {["졸업요건 · 이수 과목", "개설 학기 · 권장 학년", "학기당 한도 · 관심 분야"].map((line, i) => (
              <text key={line} x={cx} y={A.y + 46 + i * 18} textAnchor="middle" className="bs-flow__s">
                {line}
              </text>
            ))}
            {down(cx, A.y + A.h, B.y)}

            {/* 정수계획 풀이 */}
            <rect x="0.5" y={B.y} width={bw - 1} height={B.h} rx="14" className="bs-flow__box" />
            <text x={cx} y={B.y + 25} textAnchor="middle" className="bs-flow__t">
              정수계획 풀이
            </text>
            <text x={cx} y={B.y + 45} textAnchor="middle" className="bs-flow__s">
              비용이 가장 낮은 배치 선택
            </text>
            {down(cx, B.y + B.h, C.y)}

            {/* 판정 */}
            <rect x="0.5" y={C.y} width={bw - 1} height={C.h} rx="14" className="bs-flow__if" />
            <text x={cx} y={C.y + 27} textAnchor="middle" className="bs-flow__t">
              교과 졸업요건 판정
            </text>
            {down(cxD, C.y + C.h, D.y)}
            <text x={cxD + 9} y={C.y + C.h + 26} className="bs-flow__l">
              모두 충족
            </text>
            {down(cxE, C.y + C.h, D.y)}
            <text x={cxE + 9} y={C.y + C.h + 26} className="bs-flow__l">
              미충족
            </text>

            {/* 결과: 학기별 계획 */}
            <rect x="0.5" y={D.y} width={half - 1} height={D.h} rx="14" className="bs-flow__if" />
            <text x={cxD} y={D.y + 25} textAnchor="middle" className="bs-flow__t bs-flow__t--ok">
              학기별 계획
            </text>
            <text x={cxD} y={D.y + 45} textAnchor="middle" className="bs-flow__s">
              자유 선택 배분
            </text>

            {/* 원인 구분 */}
            <rect x={bw - half + 0.5} y={D.y} width={half - 1} height={D.h} rx="14" className="bs-flow__if" />
            <text x={cxE} y={D.y + 25} textAnchor="middle" className="bs-flow__t">
              원인 구분
            </text>
            <text x={cxE} y={D.y + 45} textAnchor="middle" className="bs-flow__s">
              부족 요건마다
            </text>
            {down(cxE, D.y + D.h, F.y)}
            <text x={cxE - 9} y={D.y + D.h + 26} textAnchor="end" className="bs-flow__l">
              그 밖의 경우
            </text>

            {/* 다시 푸는 길: 원인 구분 → 초과학기 추가 → 정수계획 풀이 */}
            <path d={`M${bw} ${midE}H${rail}V${G.y + G.h}`} className="bs-flow__line" />
            <rect x={G.x + 0.5} y={G.y} width={G.w - 1} height={G.h} rx="14" className="bs-flow__box" />
            {["학기 부족이면", "초과학기 추가", `(최대 ${MAX_EXTRA}학기)`].map((line, i) => (
              <text key={line} x={rail} y={G.y + 22 + i * 18} textAnchor="middle" className={i === 1 ? "bs-flow__s bs-flow__b" : "bs-flow__s"}>
                {line}
              </text>
            ))}
            <path d={`M${rail} ${G.y}V${midB}H${bw + 7}`} className="bs-flow__line" />
            <path d={`M${bw + 8} ${midB - 4.5}L${bw + 1} ${midB}L${bw + 8} ${midB + 4.5}Z`} className="bs-flow__head" />

            {/* 결과: 부족 요건과 원인 */}
            <rect x="0.5" y={F.y} width={W - 1} height={F.h} rx="14" className="bs-flow__box" />
            <text x={W / 2} y={F.y + 25} textAnchor="middle" className="bs-flow__t bs-flow__t--bad">
              부족 요건과 원인 표시
            </text>
            <text x={W / 2} y={F.y + 45} textAnchor="middle" className="bs-flow__s">
              자료 부족 · 과목 겹침 · 학기 부족
            </text>
            </g>
          </svg>
        )}
      </div>
    </figure>
  );
}

/* ───────── 과목 자료 ───────── */

/** 트랙마다 전공 과목이 실제 개설 자료인지 예시인지 센다 */
function coverage() {
  const rows = TRACKS.map((ref) => {
    const list = majorCourses(ref, 1);
    return { name: ref.track.name, total: list.length, sample: list.filter((c) => c.source === "sample").length };
  });
  return {
    all: rows.length,
    real: rows.filter((r) => r.sample === 0),
    partial: rows.filter((r) => r.sample > 0 && r.sample < r.total),
    sample: rows.filter((r) => r.total > 0 && r.sample === r.total),
  };
}

function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="bs-out" href={href} target="_blank" rel="noreferrer">
      {children}
      <Icon name="external" />
      <span className="sr">새 창</span>
    </a>
  );
}

/* ───────── 쪽 ───────── */

const SECTIONS = [
  { id: "principle", title: "계산 원칙" },
  { id: "req", title: "졸업요건" },
  { id: "rules", title: "학기 규정" },
  { id: "terms", title: "용어와 판정" },
  { id: "auto", title: "자동 설계" },
  { id: "track", title: "트랙 비교" },
  { id: "assume", title: "가정" },
  { id: "data", title: "과목 자료" },
  { id: "left", title: "미반영 항목" },
  { id: "ask", title: "문의처" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];
const titleOf = (id: SectionId) => SECTIONS.find((s) => s.id === id)!.title;

/** 구역 하나. 목차에서 누르면 이 자리로 온다 (주소의 #은 화면 이름으로 쓰고 있어서 쓰지 않는다) */
function Section({ id, meta, children }: { id: SectionId; meta?: ReactNode; children: ReactNode }) {
  return (
    <div id={`bs-${id}`} className="bs-sec" tabIndex={-1}>
      <Panel title={titleOf(id)} meta={meta}>
        {children}
      </Panel>
    </div>
  );
}

interface GridProps {
  caption: string;
  head: string[];
  /** 줄마다 칸의 배열. rowHead번째 칸이 줄의 머리다 */
  rows: ReactNode[][];
  className?: string;
  rowHead?: number;
  /** 숫자 칸 (오른쪽 맞춤) */
  nums?: number[];
  /** 좁은 화면에서 줄마다 세로로 쌓는다. labels면 칸 앞에 머리글을 붙인다 */
  stack?: boolean;
  labels?: boolean;
}

/**
 * 표. 좁은 화면에서 쌓이는 표는 칸의 display가 바뀌어도 표로 읽히도록 role을 따로 적는다.
 */
function Grid({ caption, head, rows, className = "", rowHead = 0, nums = [], stack = false, labels = true }: GridProps) {
  return (
    <div className="table-wrap">
      <table className={`tbl ${stack ? "bs-stack" : ""} ${className}`.replace(/\s+/g, " ").trim()} role="table">
        <caption className="sr">{caption}</caption>
        <thead role="rowgroup">
          <tr role="row">
            {head.map((h, i) => (
              <th key={h} scope="col" role="columnheader" className={nums.includes(i) ? "n" : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {rows.map((cells, r) => (
            <tr key={r} role="row">
              {cells.map((cell, i) =>
                i === rowHead ? (
                  <th key={i} scope="row" role="rowheader">
                    {cell}
                  </th>
                ) : (
                  <td key={i} role="cell" className={nums.includes(i) ? "n" : undefined} data-label={stack && labels ? head[i] : undefined}>
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const state = (kind: SwatchKind, name: string) => (
  <span className="bs-state">
    <Swatch kind={kind} />
    {name}
  </span>
);

/** 자료 상태의 색 칸. 막대와 같은 채움이다 */
const CoverMark = ({ kind }: { kind: "real" | "partial" | "sample" }) => <i className={`dot bs-seg--${kind}`} />;

/** 이름과 뜻의 목록. 구역에 덧붙이는 말을 회색 상자 하나에 모은다. 좁은 화면에서는 뜻이 이름 아래로 내려간다 */
function Defs({ items }: { items: [name: ReactNode, text: ReactNode][] }) {
  return (
    <dl className="box bs-dl">
      {items.map(([name, text], i) => (
        <div key={i}>
          <dt>{name}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Basis() {
  const { app } = useRoot();
  // 심화전공, 융합전공Ⅱ, 편입, 따로 정한 단과대학 기준까지 그 학생에게 적용되는 요건
  const mine = useMemo(() => (app ? withRequirement(app.student, () => structuredClone(REQ), takesFreeEntry(app.student)) : null), [app?.student]); // eslint-disable-line react-hooks/exhaustive-deps
  const cover = useMemo(coverage, []);
  const cap = (mine ?? SPECS[0]!).baseCreditsPerSemester;
  // 「학기당 학점」을 줄여 설계할 때의 한도. 계산하는 코드(store의 planInput)에서 읽는다. 학생 정보가 없으면 수를 적지 않는다
  const lightCap = useMemo(() => (app ? app.planInput(app.saved.current, { light: true, keepStart: false }).capOf(app.saved.current) : null), [app]);
  const caps = lightCap !== null && lightCap < cap ? `${cap}학점 또는 ${lightCap}학점` : `${cap}학점 또는 그보다 적게`;
  const offices = app ? [app.student.track1, app.student.track2].flatMap((r) => r ?? []) : [];

  const jump = (id: SectionId) => {
    const el = document.getElementById(`bs-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: "start" });
    el.focus({ preventScroll: true });
  };

  const coverParts: Part[] = [
    { key: "real", name: "실제 자료", value: cover.real.length, tone: "real" },
    { key: "partial", name: "일부 예시", value: cover.partial.length, tone: "partial" },
    { key: "sample", name: "예시", value: cover.sample.length, tone: "sample" },
  ];

  return (
    <div className="bs">
      <PageTools>
        <p className="pg__fact">
          개설 과목 수집 <b>{JS_COLLECTED_AT}</b>
          <span>2026학년도 1·2학기</span>
        </p>
      </PageTools>

      <nav className="bs-toc" aria-label="계산 근거 목차">
        <b className="bs-toc__hd">목차</b>
        <ul>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => jump(s.id)}>
                {s.title}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="bs-body">
        <Section id="principle">
          <Grid
            caption="계산 원칙"
            head={["구분", "내용"]}
            className="bs-def"
            stack
            labels={false}
            rows={[
              ["근거 자료", "학칙과 2026학년도 개설 과목. 추천 점수와 졸업생 통계는 사용하지 않음"],
              ["계산 위치", "이 기기의 브라우저. 계산에 쓰는 정보를 서버로 보내지 않음"],
              ...(HAS_SERVER ? [["커뮤니티", "올린 글, 답글, 공감과 함께 적은 별명, 학번 두 자리, 트랙, 첨부한 로드맵, 모집 내용(대회 이름, 링크, 마감일, 인원, 역할), 붙인 포트폴리오 한 건, 내 글인지 알아보는 기기 열쇠의 해시만 서버에 저장. 도배를 막으려고 접속 주소를 알아볼 수 없게 바꿔 보관하고, 한 시간이 지난 기록은 다음에 누가 올릴 때 삭제"]] : []),
              ["언어모델", "언어모델(AI 챗봇)을 호출하지 않음"],
              ["가정", "자료가 없어 정해 둔 것은 「가정」 구역에 모두 기재"],
              ["결과의 효력", "참고용. 확정은 학사운영팀과 트랙 사무실에서 확인"],
            ]}
          />
        </Section>

        <Section id="req" meta={mine ? `적용 기준 ${mine.version}` : undefined}>
          <p className="lead">졸업에 필요한 학점을 영역으로 나눈 막대입니다. 입학한 해마다 기준이 달라 학번별로 한 줄씩 있습니다.{mine && " 「적용」이 내 기준입니다."}</p>
          <SpecBars mine={mine} />
          <div>
            <h3 className="h3">필수교양 그룹</h3>
            <div className="table-wrap">
              <table className="tbl bs-groups bs-stack" role="table">
                <caption className="sr">학번별 필수교양 그룹과 기준 학점</caption>
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col" role="columnheader">
                      학번
                    </th>
                    <th scope="col" role="columnheader">
                      그룹별 기준 학점
                    </th>
                    <th scope="col" role="columnheader" className="n">
                      합계
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {SPECS.map((spec) => (
                    <tr key={spec.version} role="row" className={spec.version === mine?.version ? "is-now" : undefined}>
                      <th scope="row" role="rowheader">
                        {spec.version}
                      </th>
                      <td role="cell">
                        <ul className="bs-inline">
                          {spec.liberalBasic.map((r) => (
                            <li key={r.group}>
                              {r.label} {r.need}
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td role="cell" className="n">
                        {basicSum(spec)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <Defs
            items={[
              [
                "출처",
                <>
                  2026-2 「수강신청 안내 및 학업이수가이드」, 종합정보시스템 「개인별 교육과정 이수 현황 조회」. 졸업 안내는 <Out href={OFFICIAL_LINKS.graduation}>한성대학교 홈페이지 「졸업 및 학위」</Out>
                </>,
              ],
              ["제1트랙 미정", "학부로 입학한 1학년은 전공 기준을 미정으로 두고 교양과 졸업학점만 계산. 담아 둔 과목은 제1트랙을 정하면 그 트랙의 교육과정으로 다시 계산"],
              ["심화전공", "학과나 전공으로 입학한 학생은 제2트랙 없이 전공 78학점(전공기초 3, 전공필수 15)으로 계산. 창의융합대학 학과는 전공필수 21"],
              ["융합전공Ⅰ과 Ⅱ", "학과나 전공 학생이 제2트랙을 선택하면 이수 방식을 고름. Ⅰ은 두 곳에 39학점씩. Ⅱ는 본 전공 57학점(전공기초 3, 전공필수 15)과 부전공 21학점(전공기초 3, 전공필수 12). 부전공 지정과목은 자료가 없어 해당 사무실 확인이 필요"],
              ["제2트랙", `선택하면 두 트랙에 같은 전공 기준을 각각 적용. 선택 전에는 제2트랙 전공 ${SPECS[0]!.major.total}학점을 미충족으로 계산`],
              ["없어진 교양필수", "19~23학번이 2023학년도까지 이수한 디자인씽킹, 삶과 꿈, 상상력이노베이터, 글로벌 시민의식, 사회봉사는 학업이수가이드가 정한 선택필수교양 분야의 학점으로 계산. 그 밖의 옛 교양필수는 졸업학점에만 포함"],
              ["선택필수교양 분야", SPECS[0]!.liberalAreas.join(", ")],
              ["학기당 신청 한도", `한 학기에 ${cap}학점까지 배정. 성적우수나 이월로 늘어난 학기는 학업계획에서 학기마다 한도를 바꾸거나 자동 설계에서 학기당 21학점을 선택해 계산. 앱은 성적을 확인하지 않으므로 직전 학기 15학점 이상, 평점 4.0 이상, F 없음은 학기마다 직접 확인`],
              ["교양 합계", "19학번부터는 전공이 아닌 과목을 모두 세므로 일반선택으로도 채움. 18학번 이전은 필수교양, 선택필수교양, 일반교양만 셈"],
              ["18학번 이전 필수교양", "없어진 과목은 이수가이드가 정한 과목으로 대신 계산 (19~22쪽). 두 묶음을 대신할 수 있는 과목은 모자란 한 묶음에만 셈"],
              ["16학번 이전 전공", "전공기초와 전공필수를 나누지 않고 전공 합계만 계산"],
              ["글로벌인재대학", "24학번부터 한국어트랙 교양 기준(필수교양 13, 한국어 집중 과목 9)을 적용. 그 전 학번과 영어트랙은 기준표가 없거나 달라 학사운영팀 확인이 필요"],
              ["미래플러스대학", "수강신청 책자의 미래플러스 교양안내대로 대학 자체 교양 15학점(24학번부터) 또는 18학점을 적용. 18학번 이전은 학사운영팀 확인이 필요"],
              ["일반편입", "전적 대학에서 인정받은 학점(3학년 편입 65, 15학번 이전 70)을 편입하기 전 학기에 넣어 계산. 전공이나 교양으로 인정받은 과목은 그 학기에 직접 입력"],
              ["학사편입", "본교에서 전공 39학점을 넣어 65학점 이상(15학번 이전 70학점)으로 계산. 교양 기준은 없고 트랙은 하나만 골라도 됨"],
              ["계산하지 않는 요건", "비교과 포인트, 트랙별 졸업요건(졸업작품 등)"],
            ]}
          />
        </Section>

        <Section id="rules" meta="2026-12-31 확인">
          <Grid
            caption="학기 일정에 걸리는 학교 규정과 근거"
            head={["규정", "내용", "근거"]}
            className="bs-rules"
            stack
            labels={false}
            rows={RULES.map((rule) => [rule.topic, rule.text, <Out href={rule.url}>{rule.source}</Out>])}
          />
          <Defs
            items={[
              ["규정에 걸리는 일정", "저장은 막지 않고 학기 일정에 알림으로 표시. 예외 허가는 학교에서 확인"],
              ["성적과 이월", "앱이 성적으로 한도를 정하지 않으며 늘릴 수 있는지는 학생이 판단"],
              ["교환학생 학기", "본교 과목을 배정하지 않고 인정 예정 학점만 계산. 과목별 인정은 학교 승인에 따름"],
              [
                "학사일정",
                <>
                  <Out href={CALENDAR_SOURCE.url}>한성대학교 홈페이지 「학부학사일정」</Out>의 ICS 파일을 {CALENDAR_SOURCE.checked}에 옮김. 내 일정은 학기, 휴학, 계절학기, 조기졸업 계획에 걸린 일정과 모든 재학생의 일정
                </>,
              ],
              ["인정 예정 학점", "교환학생과 학점교류에서 받을 것으로 잡아 둔 학점. 일반선택으로 세며 전공이나 교양으로 인정받은 과목은 직접 입력"],
            ]}
          />
        </Section>

        <Section id="terms">
          <Grid
            caption="화면에 쓰는 용어와 판정의 뜻"
            head={["용어", "뜻"]}
            className="bs-def"
            stack
            labels={false}
            rows={[
              [state("done", "이수"), "지금 학기 전까지의 학기에 담은 과목과 자유 선택 학점"],
              [state("now", "수강 중"), "지금 학기에 담은 과목과 자유 선택 학점"],
              [state("plan", "계획"), "지금 학기 뒤의 학기에 담은 과목과 자유 선택 학점"],
              ["취득", "이수 + 수강 중. 지금 학기의 과목을 이수한 것으로 보고 계산"],
              ["계획 포함", "취득 + 계획. 학업계획의 과목을 모두 이수했을 때의 값"],
              ["충족", "취득이 기준 이상"],
              ["계획 충족", "취득은 기준 미만이고 계획 포함이 기준 이상"],
              ["부족 (미충족)", "계획 포함이 기준 미만. 부족 학점 = 기준 − 계획 포함"],
              ["교과 졸업요건 판정", "미충족 요건이 없으면 충족 또는 계획 충족. 비교과 포인트와 트랙별 졸업요건은 판정에서 제외"],
              ["졸업 예정", `교과 졸업요건을 채운 계획의 마지막 학기를 마친 뒤의 학위수여 달. 요건을 일찍 채워도 ${REGULAR}학기 등록이 기준이며 조기졸업 계획은 7학기. 1학기는 그해 8월, 2학기는 다음 해 2월`],
              ["조기졸업 계획", "4-1을 마지막 학기로 계산. 계절학기 횟수와 교과 요건만 확인하고 평점, F 여부, 신입학 여부는 학생이 확인하고 종합정보시스템에서 가져온 자료가 있으면 그 값으로 확인. 미래플러스대학의 6학기 졸업은 계산하지 않음"],
              ["자유 선택", "과목을 정하지 않고 잡아 둔 일반선택 학점. 졸업학점에 포함"],
              ["인정 구분", "과목이 세어지는 요건. 제1트랙 전공필수, 선택필수교양 · 분야 등"],
              ["예시 과목", "개설 자료가 없는 트랙에 넣은 가상의 과목. 「예시」 이름표로 표시"],
              ["초과학기", `정규 ${REGULAR}학기 뒤의 학기. 최대 ${MAX_EXTRA}학기`],
            ]}
          />
        </Section>

        <Section id="auto">
          <div className="bs-auto">
            <PlanFlow />
            <Grid
              caption="자동 설계 계산 순서와 내용"
              head={["순서", "단계", "내용"]}
              className="bs-steps"
              rowHead={1}
              stack
              labels={false}
              rows={(
                [
                  ["설계 조건", `졸업요건, 이수 과목, 시작 학기부터 남은 정규 학기, 학기당 한도(${caps}), 개설 학기, 권장 학년, 관심 분야`],
                  ["정수계획 풀이", "조건을 모두 지키는 배치를 정수계획 문제로 풀이. 풀이 엔진은 공개 소프트웨어 HiGHS"],
                  ["배치 기준", "요건에 필요한 과목만 배정. 권장 학년에 가까운 학기 우선. 요건이 같은 과목 가운데 관심 분야 과목 우선 (요건 충족에는 영향 없음)"],
                  ["요건 판정", "교과 졸업요건을 모두 채우면 학기별 계획 확정. 졸업학점에 모자라는 학점은 자유 선택으로 가벼운 학기부터 배분"],
                  ["초과학기", `정규 ${REGULAR}학기(조기졸업은 7학기) 안에 채우지 못하고 원인에 학기 부족이 있으면 1학기씩 더해 다시 풀이. 최대 ${MAX_EXTRA}학기`],
                  ["부족 표시", "채우지 못한 요건마다 부족 학점과 원인 표시"],
                ] as const
              ).map(([name, text], i) => [<span key="n">{i + 1}</span>, name, text])}
            />
          </div>
          <div>
            <h3 className="h3">부족 원인</h3>
            <Grid
              caption="자동 설계가 구분하는 부족 원인"
              head={["원인", "뜻"]}
              className="bs-def"
              stack
              labels={false}
              rows={[
                ["자료 부족", "2026학년도 개설 과목 자료만으로는 기준을 채울 수 없음. 졸업이 불가능하다는 뜻은 아님"],
                ["과목 겹침", "두 트랙이 같은 과목을 요구. 한 과목은 한 트랙에만 인정"],
                ["학기 부족", "남은 학기와 학기당 한도 안에 모두 배정할 수 없음"],
              ]}
            />
          </div>
          <Defs
            items={[
              ["설계 범위", "시작 학기부터 남은 정규 학기. 앞 학기는 바꾸지 않음"],
              ["시작 학기의 과목", "담아 둔 과목을 그대로 두거나 다시 배정하도록 선택"],
              ["학기당 학점", `${caps} 가운데 선택`],
              ["제2트랙 미선택", "제1트랙과 교양만 계산"],
              ["인정 트랙 변경", "이미 이수한 과목의 인정 트랙은 바꾸지 않고는 요건을 채울 수 없을 때만 바꿔 계산. 실제로는 정해진 기간에 종합정보시스템에서 신청"],
              ["학업계획 반영", "반영 전의 설계는 「내 정보」의 저장한 설계에 자동 저장"],
            ]}
          />
        </Section>

        <Section id="track" meta="학사운영팀 공지 2건">
          <div>
            <h3 className="h3">제2트랙 변경 규칙</h3>
            <Grid
              caption="제2트랙 변경 규칙과 근거"
              head={["규칙", "근거"]}
              className="bs-def bs-def--wide"
              stack
              rows={[
                [
                  "두 트랙이 서로 인정하는 전공과목은 새 트랙 전공으로 자동 인정",
                  <>
                    「트랙제 소속 학생의 트랙변경에 따른 학점인정 전공과목 전공 인정 신청 안내」{" "}
                    <small>학사운영팀 2026-09-10 · 유의사항 6</small>
                  </>,
                ],
                [
                  "인정되지 않은 이전 트랙 전공과목은 일반선택으로 변경",
                  <>
                    같은 공지{" "}
                    <small>유의사항 4</small>
                  </>,
                ],
                [
                  "같은 과목을 제1트랙과 제2트랙에서 함께 인정받을 수 없음",
                  <>
                    같은 공지{" "}
                    <small>유의사항 5</small>
                  </>,
                ],
                [
                  "서로 인정하는 과목은 성적 확정 뒤에도 신청 기간에 인정 트랙 변경 가능",
                  <>
                    「선택 트랙 간 상호(제1트랙⇄제2트랙) 전공과목 변경신청 시행 안내」{" "}
                    <small>학사운영팀 2026-10-13</small>
                  </>,
                ],
              ]}
            />
          </div>
          <div>
            <h3 className="h3">비교 계산의 전제</h3>
            <Defs
              items={[
                ["상호 인정 과목", "새 트랙 교육과정에 이름이 같은 과목이 있으면 상호 인정 과목으로 계산. 상호 인정 과목 목록 자료가 없어 둔 가정이며 실제 인정 여부는 신청 결과에 따름"],
                ["일반선택으로 바뀐 과목", "졸업학점에는 포함"],
                ["학점인정프로그램", "현장실습, 교환학생 등으로 받은 전공학점은 별도 신청 필요"],
                ["과목 배치", "후보 트랙의 계획은 지금 트랙의 계획과 같은 학기에 과목을 두고 꼭 달라지는 과목만 변경"],
                ["다른 트랙 찾기", "이미 이수한 과목이 많이 인정되는 순서이며 추천 순서가 아님. 판정은 남은 정규 학기 기준이고 초과학기 수는 비교에 넣은 뒤 계산"],
                ["트랙 변경 반영", "앱 안의 설계만 변경. 실제 변경은 정해진 기간에 종합정보시스템에서 신청. 변경 전의 설계는 「내 정보」의 저장한 설계에 자동 저장"],
                ["공지 원문", <Out href={OFFICIAL_LINKS.notices}>한성대학교 홈페이지 「공지사항」</Out>],
              ]}
            />
          </div>
        </Section>

        <Section id="assume">
          <Grid
            caption="자료가 없어 정해 둔 가정과 까닭"
            head={["가정", "까닭"]}
            className="bs-def bs-def--wide"
            stack
            rows={[
              ["앞으로도 2026학년도와 같은 학기에 과목 개설", "이후 학년도의 개설 계획 자료 없음"],
              ["권장 학년보다 앞선 학기에는 배정하지 않음", "선수과목 자료가 없어 수강 순서를 권장 학년으로 대신함"],
              ["두 트랙 교육과정에 이름이 같은 과목은 상호 인정 과목", "상호 인정 과목 목록 자료 없음"],
              ["두 트랙에 모두 있는 과목은 한 트랙에만 인정", "중복 인정 불가 (학사운영팀 2026-09-10 공지)"],
              ["일반선택은 과목을 정하지 않고 자유 선택 학점으로 계산", "졸업학점에 필요한 학점만 알리고 과목은 학생이 선택"],
              ["휴학을 넣지 않으면 입학년도 1학기부터 한 학기씩 이어짐", "이미 쉰 학기는 「내 정보」의 다닌 학기에서 빼고 앞으로의 휴학은 학업계획의 「학기 일정」에서 추가. 한 학기만 쉬면 엇학기로 계산"],
              ["지난 학기의 과목은 개설 학기를 확인하지 않음", "이미 이수한 기록이라 다시 판정하지 않음"],
            ]}
          />
        </Section>

        <Section id="data" meta={`${JS_COLLECTED_AT} 수집`}>
          <Grid
            caption="과목 자료와 출처, 쓰는 곳"
            head={["자료", "출처", "쓰는 곳"]}
            className="bs-data"
            stack
            rows={[
              [
                "2026-1·2학기 개설 과목",
                <>
                  종합정보시스템 「시간표 및 수업계획서조회」{" "}
                  <small>{JS_COLLECTED_AT} 수집</small>
                </>,
                "트랙 전공 과목과 교양 과목. 가장 먼저 사용",
              ],
              [
                "성적 PDF",
                <>
                  종합정보시스템 「성적조회(누적)」 <small>학생이 저장한 파일</small>
                </>,
                "지난 학기 과목과 다닌 학기, 시작 화면의 트랙 짐작. 이 기기에서만 읽고 파일과 성적은 저장하지 않음",
              ],
              ["2026-1·2학기 분반", "종합정보시스템 「시간표 및 수업계획서조회」와 수강신청 책자의 「강의시간 안내」", "시간표 짜기. 담당교수는 넣지 않음"],
              ["졸업 후 진로 준비", <>정부와 공공기관, 기업, 대학, 시험 주관사 홈페이지 <small>2026-12-30 확인</small></>, "로드맵의 졸업 후 5년. 항목마다 원문 주소를 붙임"],
              ["학교 공통 과목", "종합정보시스템 「교육과정조회」의 단과대학구분없음, IPP, 일학습병행", "상상설계 진로와 현장실습 같은 과목의 검색과 성적표 읽기"],
              ["2026-2학기 교육과정", "종합정보시스템 「교육과정조회」", "개설 과목 자료가 없는 트랙의 2학기 전공 과목"],
              [
                "2026-2 수강신청 책자",
                <>
                  「2026-2 수강신청책자 강의정보」{" "}
                  <small>2026-09-04 판</small>
                </>,
                "위 두 자료에 없는 트랙의 2학기 전공 과목",
              ],
              [
                "AI응용학과 교육과정",
                <>
                  <Out href={OFFICIAL_LINKS.curriculumAI}>AI응용학과 「교육과정소개」</Out>{" "}
                  <small>2026-11 확인</small>
                </>,
                "AI응용학과 전공 과목",
              ],
              [
                "단과대학 · 학부 · 트랙",
                <>
                  한성대학교 홈페이지 단과대학 · 학과 안내{" "}
                  <small>2026-11 기준</small>
                </>,
                "트랙 선택 목록",
              ],
              [
                "트랙 개편",
                <>
                  <Out href="https://learn.hansung.ac.kr/mod/ubboard/article.php?id=281886&bwid=535125">「2026학년도 학사구조개편 결과 안내」</Out>{" "}
                  <small>기획조정처 2026-08-13</small>
                </>,
                "이름이 바뀌거나 모집을 멈추는 트랙의 안내",
              ],
              [
                "직업적성검사",
                <>
                  <Out href={APTITUDE.infoUrl}>고용24 「{APTITUDE.name}」 검사 안내</Out>{" "}
                  <small>{APTITUDE.asOf} 확인</small>
                </>,
                "트랙을 고르는 화면의 안내와 링크. 검사 결과는 받지 않고 계산에도 쓰지 않음",
              ],
            ]}
          />

          <div className="bs-cover">
            <h3 className="h3">트랙별 자료 상태</h3>
            <div className="bs-cover__bar">
              <SegBar
                parts={coverParts}
                max={cover.all}
                label={`트랙 ${cover.all}개 가운데 실제 자료 ${cover.real.length}개, 일부 예시 ${cover.partial.length}개, 예시 ${cover.sample.length}개`}
              />
              <span className="bs-cover__num">
                <b>{cover.all}</b>개
              </span>
            </div>
            <div className="table-wrap">
              <table className="tbl bs-cover__tbl">
                <caption className="sr">트랙별 전공 과목 자료 상태</caption>
                <thead>
                  <tr>
                    <th scope="col">상태</th>
                    <th scope="col" className="n">
                      트랙 수
                    </th>
                    <th scope="col">뜻</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">
                      <span className="bs-state">
                        <CoverMark kind="real" />
                        실제 자료
                      </span>
                    </th>
                    <td className="n">{cover.real.length}개</td>
                    <td>전공 과목이 모두 위 자료에서 온 트랙</td>
                  </tr>
                  <tr>
                    <th scope="row">
                      <span className="bs-state">
                        <CoverMark kind="partial" />
                        일부 예시
                      </span>
                    </th>
                    <td className="n">{cover.partial.length}개</td>
                    <td>한 학기 자료만 있어 나머지 학기를 예시 과목으로 채운 트랙</td>
                  </tr>
                  <tr>
                    <th scope="row">
                      <span className="bs-state">
                        <CoverMark kind="sample" />
                        예시
                      </span>
                    </th>
                    <td className="n">{cover.sample.length}개</td>
                    <td>자료가 없어 예시 과목만 있는 트랙</td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">합계</th>
                    <td className="n">{cover.all}개</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
          <Defs
            items={[
              ...(cover.partial.length > 0 ? [["일부 예시", cover.partial.map((r) => r.name).join(", ")] as [string, string]] : []),
              ...(cover.sample.length > 0 ? [["예시", cover.sample.map((r) => r.name).join(", ")] as [string, string]] : []),
              ["예시 과목", "실제 과목이 아니며 화면에 「예시」 이름표로 표시"],
              ["담당 교수", "이름을 표시하지 않음"],
            ]}
          />
        </Section>

        <Section id="left">
          <ul className="bs-left">
            <li>비교과 포인트 (적은 값을 기준과 견줄 뿐 교과 판정에 넣지 않음)</li>
            <li>트랙별 졸업요건 (졸업작품 등)</li>
            <li>선수과목과 과목별 수강 제한</li>
            <li>부전공 지정과목, 따로 더 하는 부전공과 제3트랙</li>
            <li>편입생이 과목마다 인정받은 이수구분 (직접 입력한 대로 계산)</li>
            <li>계절학기에 실제로 열리는 과목</li>
            <li>평점으로 정해지는 신청 한도와 조기졸업 자격</li>
            <li>시간표 겹침 (요일과 교시)</li>
          </ul>
        </Section>

        <Section id="ask">
          <Grid
            caption="문의처와 연락처"
            head={["문의처", "연락처", "확인할 내용"]}
            className="bs-ask"
            stack
            rows={[
              [ACADEMIC_OFFICE.name, <span className="num">{ACADEMIC_OFFICE.phone}</span>, "졸업요건 충족 여부의 확정, 트랙 변경 신청"],
              ...offices.map((ref, i) => [
                <>
                  {ref.track.name} 사무실{" "}
                  <small>
                    제{i + 1}트랙 · {ref.track.room}
                  </small>
                </>,
                <span className="num">{ref.track.phone}</span>,
                "전공 과목의 개설과 상호 인정 과목",
              ]),
              ["트랙 사무실", <Out href={OFFICIAL_LINKS.contacts}>한성대학교 홈페이지 「트랙별 연락처」</Out>, "트랙별 사무실 위치와 전화번호"],
            ]}
          />
        </Section>
      </div>
    </div>
  );
}
