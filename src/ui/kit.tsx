// 화면들이 같이 쓰는 작은 부품. 모양은 styles/app.css에 있다.
import type { ReactNode } from "react";
import type { Category, Course } from "../types";

const CAT_CLASS: Record<Category, string> = {
  전공기초: "cat--basic",
  전공필수: "cat--required",
  전공선택: "cat--elective",
  필수교양: "cat--libreq",
  선택필수교양: "cat--libarea",
  일반선택: "",
};
const CAT_SHORT: Record<Category, string> = { 전공기초: "전기", 전공필수: "전필", 전공선택: "전선", 필수교양: "필교", 선택필수교양: "선교", 일반선택: "일선" };

/** 이수구분 이름표. short면 두 글자로 줄인다 (전기·전필·전선·필교·선교·일선) */
export function CatTag({ category, short }: { category: Category; short?: boolean }) {
  return (
    <span className={`cat ${CAT_CLASS[category]}`} title={short ? category : undefined}>
      {short ? CAT_SHORT[category] : category}
    </span>
  );
}

/** 과목이 어느 쪽에 세어지는지. "제1트랙 전공필수", "필수교양", "선택필수교양 · 분야" */
export function countsAs(c: Course): string {
  if (c.trackSlot) return `제${c.trackSlot}트랙 ${c.category}`;
  if (c.category === "선택필수교양" && c.group) return `선택필수교양 · ${c.group}`;
  return c.category;
}

/** 구역. 상자를 두르지 않고 제목과 검은 밑줄 아래에 내용을 둔다. accent면 옅은 파란 안내 띠가 된다. */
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
    <section className={`card ${accent ? "card--accent" : ""} ${className}`}>
      {(title || aside) && (
        <header className="card__head">
          {title && <h2>{title}</h2>}
          {sub && <small>{sub}</small>}
          {aside && <div className="card__aside">{aside}</div>}
        </header>
      )}
      <div className="card__body">{children}</div>
    </section>
  );
}

/** 테두리 상자. 머리띠는 표 머리처럼 회색이다. 구역 안에서 묶음을 나눌 때 쓴다. */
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

/** 이름-값 표. 왼쪽 칸이 회색 머리다. */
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

export type ReqRow = { label: ReactNode; sub?: boolean; need: number; now: number; plan?: number; unit?: string };

/** 졸업요건 표. 기준, 지금까지, 계획을 다 들었을 때, 판정(계획 기준)을 한 줄에 둔다. */
export function ReqTable({ caption, rows, nowLabel = "취득", planLabel = "계획 포함" }: { caption: string; rows: ReqRow[]; nowLabel?: string; planLabel?: string }) {
  return (
    <div className="table-wrap">
      <table className="table table--req">
        <caption className="sr">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">구분</th>
            <th scope="col" className="num">
              기준
            </th>
            <th scope="col" className="num">
              {nowLabel}
            </th>
            <th scope="col" className="num">
              {planLabel}
            </th>
            <th scope="col" className="num">
              판정
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const end = r.plan ?? r.now;
            const unit = r.unit ?? "학점";
            const short = Math.max(0, r.need - end);
            return (
              <tr key={i} className={r.sub ? "is-sub" : undefined}>
                <th scope="row">{r.label}</th>
                <td className="num">
                  {r.need}
                  {unit}
                </td>
                <td className="num">{r.now}</td>
                <td className="num">{end}</td>
                <td className="num">
                  {short === 0 ? (
                    <span className="req__ok">충족</span>
                  ) : (
                    <span className="req__short">
                      {short}
                      {unit} 부족
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const pct = (value: number, need: number) => `${Math.max(0, Math.min(100, need > 0 ? (value / need) * 100 : 100))}%`;

/** 요건 막대. now = 지금까지, plan = 계획을 다 들었을 때 (없으면 now만) */
export function Bar({ label, now, plan, need, unit = "학점" }: { label: ReactNode; now: number; plan?: number; need: number; unit?: string }) {
  const end = plan ?? now;
  const met = now >= need;
  return (
    <div className={`bar ${met ? "is-met" : ""}`}>
      <span className="bar__label">{label}</span>
      <span className="bar__num">
        {now}
        {end !== now && <small> → {end}</small>}
        <small>
          {" "}
          / {need}
          {unit}
        </small>
      </span>
      <div className="bar__track" aria-hidden="true">
        <i style={{ width: pct(now, need) }} />
        <i className="is-plan" style={{ width: pct(Math.min(end, need) - Math.min(now, need), need) }} />
      </div>
    </div>
  );
}

export function BarLegend() {
  return (
    <p className="legend">
      <span>
        <i /> 지금까지
      </span>
      <span>
        <i className="is-plan" /> 계획을 다 들으면
      </span>
    </p>
  );
}

/** 원형 게이지. 새 디자인에서는 쓰지 않는다 (표와 막대를 쓴다). 화면에서 다 빠지면 지운다. */
export function Donut({ value, max, label, sub, tone = "brand" }: { value: number; max: number; label: ReactNode; sub?: ReactNode; tone?: "brand" | "ok" | "warn" }) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const r = 42;
  const len = 2 * Math.PI * r;
  const color = tone === "ok" ? "var(--ok)" : tone === "warn" ? "var(--warn)" : "var(--brand)";
  return (
    <div className="donut">
      <svg viewBox="0 0 104 104" role="img" aria-label={`${Math.round(ratio * 100)}퍼센트`}>
        <circle cx="52" cy="52" r={r} fill="none" stroke="#e4e6ea" strokeWidth="8" />
        <circle cx="52" cy="52" r={r} fill="none" stroke={color} strokeWidth="8" strokeDasharray={`${len * ratio} ${len}`} transform="rotate(-90 52 52)" />
        <text x="52" y="54" textAnchor="middle" className="donut__value">
          {Math.round(ratio * 100)}
        </text>
        <text x="52" y="70" textAnchor="middle" className="donut__unit">
          %
        </text>
      </svg>
      <b>{label}</b>
      {sub && <small>{sub}</small>}
    </div>
  );
}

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

export type Tone = "ok" | "warn" | "bad";

/** 결론 띠. 이름표의 글이 판정을 말한다 (색만으로 전하지 않는다). */
export function Verdict({ tone, tag, title, children }: { tone: Tone; tag: string; title: ReactNode; children?: ReactNode }) {
  return (
    <div className={`verdict ${tone === "ok" ? "" : `verdict--${tone}`}`} role="status">
      <span className="verdict__tag">{tag}</span>
      <b>{title}</b>
      {children}
    </div>
  );
}

/** ※ 로 시작하는 알림 한 줄 */
export function Notice({ warn, children }: { warn?: boolean; children: ReactNode }) {
  return <p className={`notice ${warn ? "notice--warn" : ""}`}>{children}</p>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children}
    </div>
  );
}

/** 학기 상자. 학업계획과 자동 설계와 트랙 비교가 같은 모양을 쓴다. 머리띠는 표 머리처럼 회색이고 지금 학기는 파랑, 초과학기는 옅은 노랑이다. */
export function SemBox({
  name,
  when,
  credit,
  badge,
  tone,
  foot,
  as: Tag = "h3",
  className = "",
  children,
}: {
  name: ReactNode;
  when?: ReactNode;
  credit?: ReactNode;
  badge?: ReactNode;
  tone?: "now" | "extra";
  foot?: ReactNode;
  as?: "h3" | "h4";
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`sem ${tone ? `sem--${tone}` : ""} ${className}`}>
      <header className="sem__head">
        <Tag className="sem__name">
          {name}
          {badge}
        </Tag>
        {credit && <span className="sem__credit">{credit}</span>}
        {when && <span className="sem__when">{when}</span>}
      </header>
      {children}
      {foot && <div className="sem__foot">{foot}</div>}
    </section>
  );
}

/** 과목 한 줄. <ul className="sem__list"> 안에 넣는다. sub는 둘째 줄의 작은 글, actions는 그 아래 버튼 줄이다. */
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
