// 화면들이 같이 쓰는 부품. 모양은 styles/app.css에 있다. 그래프는 ui/charts.tsx, 아이콘은 ui/icons.tsx.
import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { catOf, type RequirementItem } from "../lib/chartData";
import type { Progress, RequirementStatus, TrackProgress } from "../lib/requirements";
import type { Category, Course, Student } from "../types";
import { Icon, type IconName } from "./icons";

/* ───────── 이름표 ───────── */

/** 이수구분 이름표 (채움). short면 두 글자로 줄인다 (필교·선교·전기·전필·전선·일선) */
export function CatTag({ category, short }: { category: Category; short?: boolean }) {
  const cat = catOf(category);
  return (
    <span className={`tag tag--${cat.key} cat`} title={short ? category : undefined}>
      {short ? cat.short : category}
    </span>
  );
}

/** 과목이 어느 쪽에 세어지는지. "제1트랙 전공필수", "필수교양", "선택필수교양 · 분야" */
export function countsAs(c: Course): string {
  if (c.trackSlot) return `제${c.trackSlot}트랙 ${c.category}`;
  if (c.category === "선택필수교양" && c.group) return `선택필수교양 · ${c.group}`;
  return c.category;
}

/* ───────── 판 ───────── */

/**
 * 판. 흰 바탕에 1px 줄을 두른 구역이다.
 * icon은 쪽에서 가장 먼저 읽을 판에만 준다. 곁에 놓이는 작은 판은 level="sub"로 제목을 한 단계 줄이고 아이콘을 빼서 판마다 구실이 다르게 보이게 한다.
 * 한 열로 쌓이는 폭(899px 이하)에서는 곁이라는 구분이 없어지므로 sub 판의 제목도 같은 크기가 된다.
 * meta는 제목 줄 오른쪽의 작은 글 (기준, 학기), aside는 제목 줄 오른쪽의 버튼이나 숫자다. 한 줄에 들어가지 않으면 제목 아래 줄의 왼쪽에 놓인다.
 */
export function Panel({
  title,
  icon,
  meta,
  aside,
  level = "main",
  accent,
  className = "",
  children,
}: {
  title?: ReactNode;
  icon?: IconName;
  meta?: ReactNode;
  aside?: ReactNode;
  level?: "main" | "sub";
  accent?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className={`panel ${level === "sub" ? "panel--sub" : ""} ${accent ? "panel--accent" : ""} ${className}`} aria-labelledby={title ? id : undefined}>
      {(title || aside || meta) && (
        <header className="panel__hd">
          {title && (
            <h2 id={id}>
              {icon && <Icon name={icon} />}
              {title}
            </h2>
          )}
          {meta && <span className="panel__meta">{meta}</span>}
          {aside && <div className="panel__aside">{aside}</div>}
        </header>
      )}
      <div className="panel__body">{children}</div>
    </section>
  );
}

/** 옛 이름. Panel과 같은 판을 그린다. sub는 제목 옆의 작은 글이다. 새 화면에서는 Panel을 쓴다 */
export function Card({
  title,
  sub,
  aside,
  accent,
  className = "",
  children,
}: {
  title?: ReactNode;
  sub?: ReactNode;
  aside?: ReactNode;
  accent?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Panel title={title} meta={sub} aside={aside} accent={accent} className={`card ${className}`}>
      {children}
    </Panel>
  );
}

/** 테두리 상자. 판 안에서 묶음을 나눌 때 쓴다. */
export function Box({ title, sub, aside, className = "", children }: { title?: ReactNode; sub?: ReactNode; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`box ${className}`}>
      {(title || aside) && (
        <header className="box__head">
          {title && <h3>{title}</h3>}
          {sub && <small>{sub}</small>}
          {aside && <div className="box__aside">{aside}</div>}
        </header>
      )}
      <div className="box__body">{children}</div>
    </section>
  );
}

/** 쪽 제목 줄의 오른쪽 자리(틀이 비워 둔 곳)의 id */
export const PAGE_SLOT = "pg-slot";

/** 쪽 제목 줄에 그 화면의 숫자(.pg__fact)와 버튼 묶음(.pg__acts)을 놓는다. 화면 안 어디에서 불러도 제목 줄에 그려진다 */
export function PageTools({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(PAGE_SLOT)), []);
  return slot ? createPortal(children, slot) : null;
}

/** 화면 폭이 720px보다 좁은지. 핸드폰에서 지난 학기를 접어 둘 때 쓴다 */
export function useNarrow(): boolean {
  const query = "(max-width: 719px)";
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const on = () => setNarrow(media.matches);
    media.addEventListener("change", on);
    return () => media.removeEventListener("change", on);
  }, []);
  return narrow;
}

/* ───────── 버튼 ───────── */

/**
 * 버튼 세 단계: pri(주, 쪽에 하나), soft(옅은), line(테두리, 기본).
 * href를 주면 링크로 그린다. 글 없이 아이콘만 두면 label을 꼭 준다.
 */
export function Button({
  variant = "line",
  size = "md",
  icon,
  block,
  href,
  label,
  className = "",
  children,
  onClick,
  disabled,
  expanded,
  controls,
}: {
  variant?: "pri" | "soft" | "line";
  size?: "md" | "sm";
  icon?: IconName;
  block?: boolean;
  href?: string;
  /** 읽어 주는 이름. 아이콘만 있을 때 */
  label?: string;
  className?: string;
  children?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  /** 펼치고 접는 버튼이면 지금 펼쳤는지 */
  expanded?: boolean;
  controls?: string;
}) {
  const cls = ["btn", variant !== "line" && `btn--${variant}`, size === "sm" && "btn--sm", block && "btn--block", !children && "btn--icon", className].filter(Boolean).join(" ");
  const body = (
    <>
      {icon && <Icon name={icon} />}
      {children}
    </>
  );
  if (href)
    return (
      <a className={cls} href={href} aria-label={label} onClick={onClick}>
        {body}
      </a>
    );
  return (
    <button type="button" className={cls} aria-label={label} aria-expanded={expanded} aria-controls={controls} disabled={disabled} onClick={onClick}>
      {body}
    </button>
  );
}

/* ───────── 표 ───────── */

/** 이름-값 표. 왼쪽 칸이 머리다. */
export function InfoTable({ caption, rows }: { caption: string; rows: { label: ReactNode; value: ReactNode }[] }) {
  return (
    <table className="table table--info">
      <caption className="sr">{caption}</caption>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <th scope="row">{r.label}</th>
            <td>{r.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * 요건 표의 한 줄. note는 이름 뒤에 작게 붙는 말이다.
 * group이 같은 줄이 이어지면 한 묶음으로 보고 묶음 머리 줄을 하나 둔다 (groupNote는 묶음 이름 옆의 말, 트랙 이름).
 */
export type ReqRow = { label: ReactNode; note?: ReactNode; sub?: boolean; need: number; now: number; plan?: number; unit?: string; group?: string; groupNote?: ReactNode };

/**
 * 졸업요건 표. 기준, 취득, 계획 포함, 판정을 한 줄에 둔다.
 * 판정은 세 가지다: 취득으로 이미 채웠으면 체크와 「충족」, 계획을 다 들어야 채워지면 「계획 충족」(옅은 파랑 줄), 계획으로도 모자라면 「N학점 부족」(옅은 분홍 줄).
 * 모든 줄이 부족이면 (과목을 담지 않은 새 학생) 분홍 바탕을 빼고 판정 칸의 빨간 글자만 둔다.
 * 묶음 머리 줄(제1트랙, 교양)은 아래 줄들의 머리라서 scope가 rowgroup이다.
 */
export function ReqTable({ caption, rows, nowLabel = "취득", planLabel = "계획 포함" }: { caption: string; rows: ReqRow[]; nowLabel?: string; planLabel?: string }) {
  const groups: { label?: string; note?: ReactNode; rows: ReqRow[] }[] = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if (last && last.label === r.group) last.rows.push(r);
    else groups.push({ label: r.group, note: r.groupNote, rows: [r] });
  }
  // 좁은 화면에서는 「계획 포함」을 두 줄로 접어 구분 칸을 넓힌다.
  const [planHead, ...planRest] = planLabel.split(" ");
  // 모든 줄이 부족이면 분홍 바탕이 표를 덮어 강조가 뜻을 잃는다. 그때는 바탕을 빼고 판정 칸의 빨간 글자만 둔다.
  const allLack = rows.length > 1 && rows.every((r) => (r.plan ?? r.now) < r.need);
  return (
    <div className="table-wrap">
      <table className={`tbl req ${allLack ? "req--all-lack" : ""}`}>
        <caption className="sr">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">구분</th>
            <th scope="col" className="n">
              기준
            </th>
            <th scope="col" className="n">
              {nowLabel}
            </th>
            <th scope="col" className="n">
              {planHead}
              {planRest.length > 0 && (
                <>
                  <br className="only-n" /> {planRest.join(" ")}
                </>
              )}
            </th>
            <th scope="col" className="n">
              판정
            </th>
          </tr>
        </thead>
        {groups.map((g, gi) => (
          <tbody key={gi}>
            {g.label && (
              <tr className="grp">
                <th colSpan={5} scope="rowgroup">
                  {g.label}
                  {g.note && <span>{g.note}</span>}
                </th>
              </tr>
            )}
            {g.rows.map((r, i) => {
              const end = r.plan ?? r.now;
              const unit = r.unit ?? "학점";
              const short = Math.max(0, r.need - end);
              const met = r.now >= r.need;
              const cls = [short > 0 && "is-lack", short === 0 && !met && "is-plan", r.sub && "sub"].filter(Boolean).join(" ");
              return (
                <tr key={i} className={cls || undefined}>
                  <th scope="row">
                    {r.label}
                    {r.note && <small> {r.note}</small>}
                  </th>
                  {/* 좁은 화면에서는 「학점」을 빼서 구분 칸에 자리를 낸다 (취득과 계획 포함 칸도 숫자만 적는다). 「개」는 남긴다 */}
                  <td className="n">
                    {r.need}
                    {unit === "학점" ? <span className="only-w">{unit}</span> : unit}
                  </td>
                  <td className="n">{r.now}</td>
                  <td className="n">{end}</td>
                  {short > 0 ? (
                    <td className="n v-lack">
                      {short}
                      {unit} 부족
                    </td>
                  ) : met ? (
                    <td className="n v-ok">
                      <Icon name="check" />
                      충족
                    </td>
                  ) : (
                    <td className="n v-plan">계획 충족</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}

/** lib/chartData의 requirementItems를 요건 표의 줄로 바꾼다. 그래프(Meters)와 표가 같은 값을 쓴다 */
export function reqRows(items: RequirementItem[], groupNote?: (item: RequirementItem) => ReactNode): ReqRow[] {
  return items.map((it) => ({
    label: it.label,
    sub: it.sub,
    need: it.need,
    now: it.have,
    plan: it.total,
    unit: it.unit,
    group: it.groupLabel,
    groupNote: groupNote ? groupNote(it) : it.groupNote,
  }));
}

/**
 * 졸업요건 표의 줄. 학업 현황과 학업계획이 같은 줄을 같은 순서와 같은 이름으로 보인다.
 * 취득은 now(지금 학기까지), 계획 포함은 plan(계획을 다 들었을 때)이다. 선택필수교양은 기준이 0이면 줄을 두지 않는다.
 * 스토어의 값으로 그릴 때는 reqRows(requirementItems(app))가 같은 줄을 준다.
 */
export function graduationRows(student: Student, now: RequirementStatus, plan: RequirementStatus): ReqRow[] {
  const row = (label: ReactNode, n: Progress, p: Progress, more?: Partial<ReqRow>): ReqRow => ({ label, need: p.need, now: n.have, plan: p.have, ...more });
  const track = (slot: 1 | 2, name: string, n: TrackProgress, p: TrackProgress): ReqRow[] => {
    const group = { group: `제${slot}트랙`, groupNote: name };
    return [
      row("전공 합계", n.total, p.total, group),
      row("전공기초", n.basic, p.basic, { ...group, sub: true }),
      row("전공필수", n.required, p.required, { ...group, sub: true }),
    ];
  };
  const liberal = { group: "교양" };
  return [
    row("졸업학점", now.totalCredits, plan.totalCredits),
    ...track(1, student.track1.track.name, now.track1, plan.track1),
    ...(student.track2 && now.track2 && plan.track2 ? track(2, student.track2.track.name, now.track2, plan.track2) : []),
    row("필수교양", now.liberalBasicTotal, plan.liberalBasicTotal, liberal),
    ...(plan.areaCredits.need > 0 ? [row("선택필수교양 학점", now.areaCredits, plan.areaCredits, liberal)] : []),
    ...(plan.areaCount.need > 0 ? [row("선택필수교양 분야 수", now.areaCount, plan.areaCount, { ...liberal, unit: "개" })] : []),
  ];
}

/* ───────── 요약, 고르기 ───────── */

/** 요약 줄의 한 칸. <div className="stats"> 안에 나란히 넣는다. 큰 숫자 타일로 쓰지 않는다 */
export function Stat({ label, value, unit, sub }: { label: ReactNode; value: ReactNode; unit?: string; sub?: ReactNode }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <b>
        {value}
        {unit && <small>{unit}</small>}
      </b>
      {sub && <em>{sub}</em>}
    </div>
  );
}

/** 둘 중 하나 고르기 */
export function Seg<T extends string | number | boolean>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** 탭. 고른 칸만 파란 글과 밑줄이다. 같은 자리의 내용을 바꿔 보일 때 쓴다 */
export function Tabs<T extends string | number>({
  label,
  value,
  options,
  onChange,
  className = "",
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div className={`tabs ${className}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ───────── 안내, 판정, 빈 상태 ───────── */

/** 해요체 어미와 그 합니다체. 자료에 실제로 있는 어미만 둔다 */
const FORMAL: [RegExp, string][] = [
  [/이에요(?=[.!?]|$)/g, "입니다"],
  [/예요(?=[.!?]|$)/g, "입니다"],
  [/달라요(?=[.!?]|$)/g, "다릅니다"],
  [/져요(?=[.!?]|$)/g, "집니다"],
  [/돼요(?=[.!?]|$)/g, "됩니다"],
  [/있어요(?=[.!?]|$)/g, "있습니다"],
  [/없어요(?=[.!?]|$)/g, "없습니다"],
  [/해요(?=[.!?]|$)/g, "합니다"],
];

/**
 * 자료(src/lib)에 해요체로 적힌 안내 문장을 합니다체로 바꾼다. 화면에 보일 때만 바꾸고 자료는 그대로 둔다.
 * 문장 끝의 어미만 바꾸며 표에 없는 어미는 그대로 둔다.
 */
export const formal = (text: string) => FORMAL.reduce((acc, [from, to]) => acc.replace(from, to), text);

/** 「※」 안내 한 줄. 합니다체 한 문장으로 쓴다 */
export function Note({ children }: { children: ReactNode }) {
  return <p className="note">※ {children}</p>;
}

/** 「※」 안내 여러 줄. 쪽의 맨 아래에 모아 둔다 */
export function Notes({ items }: { items: ReactNode[] }) {
  return (
    <ul className="note-list">
      {items.map((item, i) => (
        <li key={i}>※ {item}</li>
      ))}
    </ul>
  );
}

/** 옛 알림 줄. 같은 「※」 문법으로 그린다. warn이면 ※가 빨갛다. 새 화면에서는 Note를 쓴다 */
export function Notice({ warn, children }: { warn?: boolean; children: ReactNode }) {
  return <p className={`notice ${warn ? "notice--warn" : ""}`}>{children}</p>;
}

/**
 * 판정. 작은 이름 아래에 판정 한 줄을 크게 둔다 (「미충족 5건」「충족」).
 * tone이 bad면 빨강과 주의 아이콘, 아니면 파랑과 체크다. 색과 함께 글과 아이콘이 뜻을 말한다.
 * sub는 판정 아래 한 줄, facts는 이름-값 몇 줄, children은 버튼이다.
 */
export function Judge({
  label,
  tone,
  title,
  sub,
  facts,
  children,
}: {
  label: string;
  tone: "ok" | "bad";
  title: ReactNode;
  sub?: ReactNode;
  facts?: { label: string; value: ReactNode }[];
  children?: ReactNode;
}) {
  return (
    <div className={`judge judge--${tone}`}>
      <span className="judge__label">{label}</span>
      <strong className="judge__title">
        <Icon name={tone === "bad" ? "alert" : "check"} />
        {title}
      </strong>
      {sub && <span className="judge__sub">{sub}</span>}
      {facts && facts.length > 0 && (
        <dl className="judge__facts">
          {facts.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children && <div className="judge__acts">{children}</div>}
    </div>
  );
}

export type Tone = "ok" | "warn" | "bad";

/** 옛 결론 띠. 이름표의 글이 판정을 말한다 (색만으로 전하지 않는다). 새 화면에서는 Judge를 쓴다 */
export function Verdict({ tone, tag, title, children }: { tone: Tone; tag: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className={`verdict ${tone === "ok" ? "" : `verdict--${tone}`}`} role="status">
      <span className="verdict__tag">{tag}</span>
      <b>{title}</b>
      {children}
    </div>
  );
}

/** 빈 상태. 제목은 명사형으로 쓰고 다음에 할 일을 버튼으로 둔다 */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children}
    </div>
  );
}

/* ───────── 학년 열 보드, 학기 칸, 과목 줄 ───────── */

/** 학년 열 보드. 안에 YearCol을 학년 수만큼 넣는다. 넓으면 네 열, 중간이면 두 열, 좁으면 한 열이다 */
export function Board({ children }: { children: ReactNode }) {
  return <div className="board">{children}</div>;
}

/** 학년 열. 머리에 학년 이름, 「34 / 36학점」, 구성 막대(charts의 YearBar)를 두고 아래에 SemBox를 쌓는다 */
export function YearCol({ title, credits, cap, bar, children }: { title: string; credits: number; cap: number; bar?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section className="yr" aria-labelledby={id}>
      <div className="yr__hd">
        <div className="yr__top">
          <h3 id={id}>{title}</h3>
          <span className="yr__num">
            <b>{credits}</b> / {cap}학점
          </span>
        </div>
        {bar}
      </div>
      {children}
    </section>
  );
}

/**
 * 학기 칸. 혼자 놓이면 테두리 상자이고 YearCol 안에서는 윗줄만 있는 칸이다.
 * name은 「3-1」, badge는 이름 옆의 상태 (「수강 중」 칩이나 「이수」 글), credit은 오른쪽의 「16 / 18」, when은 달력 학기, agg는 이수구분별 과목 수 한 줄이다.
 * tone이 now면 머리가 옅은 파랑이다. foldable이면 머리에 접는 버튼이 생긴다 (핸드폰에서 지난 학기를 접어 둘 때 defaultOpen={false}).
 */
export function SemBox({
  name,
  when,
  credit,
  badge,
  agg,
  tone,
  foot,
  foldable,
  defaultOpen = true,
  as: Tag = "h3",
  className = "",
  children,
}: {
  name: ReactNode;
  when?: ReactNode;
  credit?: ReactNode;
  badge?: ReactNode;
  agg?: ReactNode;
  tone?: "now" | "extra";
  foot?: ReactNode;
  foldable?: boolean;
  defaultOpen?: boolean;
  as?: "h3" | "h4";
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  const shown = !foldable || open;
  return (
    <section className={`sem ${tone ? `sem--${tone}` : ""} ${className}`}>
      <header className="sem__head">
        <Tag className="sem__name">
          {name}
          {badge && <span className="sr">, </span>}
          {badge}
        </Tag>
        {foldable ? (
          <span className="sem__right">
            {credit && <span className="sem__credit">{credit}</span>}
            <button type="button" className="sem__fold" aria-expanded={open} aria-controls={id} aria-label={open ? "과목 접기" : "과목 펼치기"} onClick={() => setOpen(!open)}>
              <Icon name="down" />
            </button>
          </span>
        ) : (
          credit && <span className="sem__credit">{credit}</span>
        )}
        {when && <span className="sem__when">{when}</span>}
        {agg && <span className="sem__agg">{agg}</span>}
      </header>
      {foldable ? (
        <div id={id} hidden={!open}>
          {children}
        </div>
      ) : (
        children
      )}
      {shown && foot && <div className="sem__foot">{foot}</div>}
    </section>
  );
}

/** 과목 한 줄. <ul className="sem__list"> 안에 넣는다. badges는 이름 뒤의 작은 글이나 이름표, sub는 둘째 줄의 작은 글, actions는 그 아래 버튼 줄이다. */
export function CourseRow({
  category,
  name,
  credits,
  badges,
  sub,
  actions,
}: {
  category: Category;
  name: ReactNode;
  credits: number;
  badges?: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <li className="crs">
      <CatTag category={category} short />
      <span className="crs__name">
        {name}
        {badges}
      </span>
      <span className="crs__credit">{credits}학점</span>
      {sub && <span className="crs__sub">{sub}</span>}
      {actions && <div className="crs__actions">{actions}</div>}
    </li>
  );
}
