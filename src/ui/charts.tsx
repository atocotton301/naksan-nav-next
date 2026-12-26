// 그래프 부품. 모두 인라인 SVG이고 자료는 props로만 받는다. 자료를 만드는 함수는 lib/chartData.ts 한곳에 있다 (표와 그래프가 같은 값을 쓴다).
// 색과 글자는 styles/app.css의 「그래프」 대목에 있다. 상태는 이수(남색) / 수강 중(하늘) / 계획(빗금) / 빈 자리(옅은 회청색)로 나눈다.
// 계획분은 색이 아니라 빗금이라서 흑백 인쇄에서도 갈린다. 그래프마다 role="img"와 숫자가 든 aria-label이 있고 같은 숫자를 표로도 보인다 (TableView).
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { barParts, CATS, catTotals, TERM_STATE_LABEL, stateTotals, type CatKey, type CreditSplit, type RequirementItem, type TermDatum, type TermState, type YearDatum } from "../lib/chartData";
import { Icon } from "./icons";

/** url(#…)에 쓸 수 있는 id */
const useUid = () => `g${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
const r1 = (n: number) => Math.round(n * 10) / 10;
/** 13px 글자의 대략의 폭. 글이 서로 겹치지 않게 놓을 때 쓴다 */
const textWidth = (s: string) => [...s].reduce((acc, ch) => acc + (/[\u3131-\uD7A3]/.test(ch) ? 13 : ch === " " ? 4 : 7.5), 0);

/** 빗금 무늬. cls는 빗금의 색 (st-plan, cf-pg …) */
function Hatch({ id, cls }: { id: string; cls: string }) {
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
      <rect className="st-paper" width="6" height="6" />
      <rect className={cls} width="3" height="6" />
    </pattern>
  );
}

/* ───────── 색 칸과 범례 ───────── */

export type SwatchKind = "done" | "now" | "plan" | "rest";

/** 범례의 색 칸. 그래프와 같은 채움을 그린다 (계획은 빗금) */
export function Swatch({ kind }: { kind: SwatchKind }) {
  const id = useUid();
  return (
    <svg className="sw" width="12" height="12" aria-hidden="true" focusable="false">
      {kind === "plan" ? (
        <>
          <defs>
            <Hatch id={id} cls="st-plan" />
          </defs>
          <rect width="12" height="12" fill={`url(#${id})`} />
        </>
      ) : (
        <rect width="12" height="12" className={`st-${kind}`} />
      )}
    </svg>
  );
}

/** 이수 / 수강 중 / 계획 / 부족의 색 설명 줄. split을 주면 학점을 함께 적는다 (게이지와 요건 막대가 같이 쓴다) */
export function StateKey({ split, rest = "부족", label = "막대 색" }: { split?: CreditSplit; rest?: string | false; label?: string }) {
  const items: { kind: SwatchKind; name: string; value?: number }[] = [
    { kind: "done", name: "이수", value: split?.done },
    { kind: "now", name: "수강 중", value: split?.now },
    { kind: "plan", name: "계획", value: split?.plan },
    ...(rest ? [{ kind: "rest" as const, name: rest, value: split?.lack }] : []),
  ];
  return (
    <ul className="key" aria-label={label}>
      {items.map((it) => (
        <li key={it.kind}>
          <Swatch kind={it.kind} />
          {it.name}
          {it.value !== undefined && <b>{it.value}</b>}
        </li>
      ))}
    </ul>
  );
}

/** 이수구분 범례: 이름표, 이름, 학점. 쌓은 막대 아래에 둔다. hatch면 「빗금 계획」 한 칸을 덧붙인다 */
export function CatLegend({ totals, hatch }: { totals: Record<CatKey, number>; hatch?: boolean }) {
  const sum = CATS.reduce((acc, c) => acc + totals[c.key], 0);
  return (
    <ul className="legend" aria-label="이수구분별 학점">
      {CATS.map((c) => (
        <li key={c.key}>
          <span className={`tag tag--${c.key}`}>{c.short}</span>
          {c.category} <b>{totals[c.key]}</b>
        </li>
      ))}
      {hatch && (
        <li>
          <Swatch kind="plan" />
          빗금은 계획
        </li>
      )}
      <li className="legend__sum">
        합계 <b>{sum}</b>
      </li>
    </ul>
  );
}

/* ───────── 반원 게이지 ───────── */

const G = { w: 300, h: 146, cx: 150, cy: 132, r: 104, sw: 22 };

/**
 * 반원 게이지. 기준 가운데 이수 / 수강 중 / 계획 / 부족이 얼마인지 한눈에 보인다.
 * 가운데 숫자는 취득(이수 + 수강 중)이다. 아래의 색 설명 줄에 네 값을 숫자로 적는다 (showKey={false}면 뺀다).
 */
export function Gauge({ split, name = "졸업학점", unit = "학점", showKey = true }: { split: CreditSplit; name?: string; unit?: string; showKey?: boolean }) {
  const hatch = useUid();
  const need = Math.max(1, split.need);
  const p = barParts(split);
  const parts: { kind: SwatchKind; value: number }[] = [
    { kind: "done", value: p.done },
    { kind: "now", value: p.now },
    { kind: "plan", value: p.plan },
    { kind: "rest", value: p.rest },
  ];
  // 왼쪽 끝이 0도, 오른쪽 끝이 180도. 조각 사이에 흰 틈을 둔다.
  const GAP = 1.4;
  const point = (deg: number) => {
    const rad = Math.PI * (1 - deg / 180);
    return `${r1(G.cx + G.r * Math.cos(rad))} ${r1(G.cy - G.r * Math.sin(rad))}`;
  };
  let acc = 0;
  const arcs = parts.flatMap((part) => {
    const from = (acc / need) * 180;
    acc += part.value;
    const to = (acc / need) * 180;
    if (part.value <= 0) return [];
    const a = from > 0 ? from + GAP / 2 : from;
    const b = Math.max(a + 0.4, to < 180 ? to - GAP / 2 : to);
    return [{ ...part, d: `M${point(a)}A${G.r} ${G.r} 0 0 1 ${point(b)}` }];
  });
  const text = `${name} ${split.need}${unit} 가운데 취득 ${split.have}${unit}. 이수 ${split.done}${unit}, 수강 중 ${split.now}${unit}, 계획 ${split.plan}${unit}, 부족 ${split.lack}${unit}.`;
  const title: Record<SwatchKind, string> = {
    done: `이수 ${split.done}${unit}`,
    now: `수강 중 ${split.now}${unit}`,
    plan: `계획 ${split.plan}${unit}`,
    rest: `부족 ${split.lack}${unit}`,
  };
  return (
    <figure className="gauge">
      <div className="gauge__dial">
        <svg viewBox={`0 0 ${G.w} ${G.h}`} role="img" aria-label={text}>
          <defs>
            <Hatch id={hatch} cls="st-plan" />
          </defs>
          {arcs.map((arc) => (
            <path key={arc.kind} d={arc.d} fill="none" strokeWidth={G.sw} className={arc.kind === "plan" ? undefined : `sk-${arc.kind}`} stroke={arc.kind === "plan" ? `url(#${hatch})` : undefined}>
              <title>{title[arc.kind]}</title>
            </path>
          ))}
        </svg>
        <p className="gauge__center" aria-hidden="true">
          <span>취득</span>
          <b className="num">{split.have}</b>
          <em className="num">
            / {split.need}
            {unit}
          </em>
        </p>
      </div>
      {showKey && <StateKey split={split} label={`${name} 나눔`} />}
    </figure>
  );
}

/* ───────── 가로 막대 ───────── */

type BarSeg = { key: string; value: number; cls?: string; hatch?: string };

/** 가로 막대 하나. 폭은 놓인 칸을 다 채우고 높이는 CSS의 .bar가 정한다. 조각 끝마다 흰 틈을 둔다 */
function Bar({ segs, max, label }: { segs: BarSeg[]; max: number; label: string }) {
  const uid = useUid();
  const total = Math.max(1, max);
  const pct = (v: number) => `${r1((v / total) * 100)}%`;
  const hatches = [...new Set(segs.flatMap((s) => (s.hatch && s.value > 0 ? [s.hatch] : [])))];
  let acc = 0;
  const drawn = segs
    .filter((s) => s.value > 0)
    .map((s) => {
      const from = acc;
      acc += s.value;
      return { ...s, from, to: acc };
    });
  return (
    <svg className="bar" width="100%" height="8" role="img" aria-label={label} focusable="false">
      {hatches.length > 0 && (
        <defs>
          {hatches.map((h) => (
            <Hatch key={h} id={`${uid}-${h}`} cls={h} />
          ))}
        </defs>
      )}
      <rect width="100%" height="100%" className="st-rest" />
      {drawn.map((s) => (
        <rect key={s.key} x={pct(s.from)} width={pct(s.value)} height="100%" className={s.hatch ? undefined : s.cls} fill={s.hatch ? `url(#${uid}-${s.hatch})` : undefined} />
      ))}
      {drawn.map((s) => (s.to < total ? <line key={s.key} x1={pct(s.to)} x2={pct(s.to)} y1="0" y2="100%" className="bar__gap" /> : null))}
    </svg>
  );
}

/** 기준 가운데 이수 / 수강 중 / 계획을 나눈 막대 하나 */
export function SplitBar({ split, label }: { split: CreditSplit; label: string }) {
  const p = barParts(split);
  return (
    <Bar
      max={split.need}
      label={label}
      segs={[
        { key: "done", value: p.done, cls: "st-done" },
        { key: "now", value: p.now, cls: "st-now" },
        { key: "plan", value: p.plan, hatch: "st-plan" },
      ]}
    />
  );
}

/** 한도 가운데 얼마를 채웠는지 보이는 막대 (이번 학기 신청 학점). state가 plan이면 빗금이다 */
export function LoadBar({ value, max, label, state = "now" }: { value: number; max: number; label: string; state?: TermState }) {
  return <Bar max={Math.max(max, value)} label={label} segs={[state === "plan" ? { key: "v", value, hatch: "st-plan" } : { key: "v", value, cls: `st-${state}` }]} />;
}

/**
 * 요건 막대 줄. 요건마다 이름, 막대, 「취득 / 기준」, 충족 표시를 한 줄에 둔다.
 * 계획 학점이 있으면 취득 옆에 「+N」을 적는다. 색 설명은 StateKey를 곁에 둔다 (게이지와 같이 쓰면 게이지의 것 하나로 된다).
 */
export function Meters({ items }: { items: RequirementItem[] }) {
  return (
    <div className="meters" role="list">
      {items.map((it) => {
        const isTrack = it.group === "track1" || it.group === "track2";
        const name = it.sub || !isTrack ? it.label : `${it.groupLabel} 전공`;
        const tail = it.unit === "개" ? "개" : "";
        const text = `${it.fullLabel} ${it.need}${it.unit} 가운데 이수 ${it.done}, 수강 중 ${it.now}, 계획 ${it.plan}${it.lack > 0 ? `, 부족 ${it.lack}` : ""}`;
        return (
          <div key={it.key} className={`meter ${it.sub ? "meter--sub" : ""}`} role="listitem">
            <span className="meter__name">
              {name}
              {!it.sub && isTrack && it.groupNote && <small>{it.groupNote}</small>}
            </span>
            <SplitBar split={it} label={text} />
            <span className="meter__num">
              <b>{it.have}</b>
              {it.plan > 0 && <i>+{it.plan}</i>} / {it.need}
              {tail}
            </span>
            {it.verdict === "met" ? <Icon name="check" label="충족" className="meter__ok" /> : <span />}
          </div>
        );
      })}
    </div>
  );
}

/** 학년 구성 막대 하나. 이수구분별로 쌓고 계획 학점은 같은 색의 빗금으로 그린다. 기준은 그 학년 학기들의 한도 합이다 */
export function YearBar({ year }: { year: YearDatum }) {
  const segs: BarSeg[] = CATS.flatMap((c) => [
    { key: `${c.key}-t`, value: year.credits[c.key] - year.planned[c.key], cls: `cf-${c.key}` },
    { key: `${c.key}-p`, value: year.planned[c.key], hatch: `cf-${c.key}` },
  ]);
  const parts = CATS.filter((c) => year.credits[c.key] > 0).map((c) => `${c.category} ${year.credits[c.key]}`);
  const planned = CATS.reduce((acc, c) => acc + year.planned[c.key], 0);
  const label = `${year.title} ${year.total}학점. 한도 ${year.cap}학점.${parts.length ? ` ${parts.join(", ")}.` : ""}${planned > 0 ? ` 이 가운데 계획 ${planned}학점.` : ""}`;
  return <Bar max={Math.max(year.cap, year.total)} label={label} segs={segs} />;
}

/** 학년 구성 막대 줄. 학년마다 이름, 막대, 「34 / 36학점」 */
export function YearBars({ years }: { years: YearDatum[] }) {
  return (
    <div className="yrbars" role="list">
      {years.map((y) => (
        <div key={y.key} className="yrbar" role="listitem">
          <span className="yrbar__name">{y.title}</span>
          <YearBar year={y} />
          <span className="yrbar__num">
            <b>{y.total}</b> / {y.cap}학점
          </span>
        </div>
      ))}
    </div>
  );
}

/* ───────── 축이 있는 그래프 ───────── */

interface Geo {
  w: number;
  left: number;
  right: number;
  /** 기준선이 놓이는 높이 (그 위에 기준선 이름을 적는다) */
  top: number;
  base: number;
  h: number;
  narrow: boolean;
}
/**
 * 그림의 크기를 놓인 칸의 폭에 맞춘다. 그림의 1이 화면의 1px이라서 글자가 어느 폭에서나 13px이다 (늘리거나 줄여서 맞추지 않는다).
 * 칸이 좁으면 (440px 미만) 여백과 높이를 줄이고 학기 이름을 짧게 쓴다.
 */
const geo = (width: number, baseWide: number, below: number, top: number): Geo => {
  const w = Math.max(280, Math.min(720, Math.floor(width)));
  const narrow = w < 440;
  const base = narrow ? baseWide - 24 : baseWide;
  // 세로축 숫자의 자릿수만큼 왼쪽을 비운다 (굵은 기준 숫자가 잘리지 않게).
  const digits = String(Math.round(top)).length;
  return { w, left: (narrow ? 12 : 20) + 8 * digits, right: w - (narrow ? 4 : 8), top: 40, base, h: base + below, narrow };
};

/** 세로축 이름 「학점」의 오른쪽 끝. 눈금 숫자와 오른쪽을 맞추되 왼쪽이 그림 밖으로 나가지 않게 한다 (좁은 그림에서 글자가 잘리지 않게) */
const unitX = (g: Geo) => Math.max(g.left - 7, 24);

/** 놓인 칸의 폭. 처음 그리기 전에 재고 폭이 바뀌면 다시 잰다 */
function useWidth(): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // 내림한다: 그림이 칸보다 넓어지면 줄어들어 글자가 13px보다 작아진다.
    const on = () => setWidth(Math.floor(el.getBoundingClientRect().width));
    on();
    const observer = new ResizeObserver(on);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function axisOf(terms: TermDatum[], g: Geo) {
  const n = Math.max(1, terms.length);
  const slot = (g.right - g.left) / n;
  const cx = (i: number) => g.left + slot * (i + 0.5);
  const firstPlan = terms.findIndex((t) => t.state === "plan");
  return { n, slot, cx, firstPlan };
}

/**
 * 가로축: 바닥 줄과 학기 이름.
 * 이름이 칸에 들어가는 꼴을 고른다: 넓으면 「초과1」, 좁으면 「초1」, 그래도 서로 붙으면 지금 학기를 기준으로 한 칸 걸러 적는다 (초과학기가 많은 핸드폰 화면).
 */
function TermAxis({ terms, g }: { terms: TermDatum[]; g: Geo }) {
  const { slot, cx } = axisOf(terms, g);
  const fits = (pick: (t: TermDatum) => string) => Math.max(0, ...terms.map((t) => textWidth(pick(t)))) + 4 <= slot;
  const short = (t: TermDatum) => t.short;
  const tiny = (t: TermDatum) => t.tiny;
  const name = !g.narrow && fits(short) ? short : tiny;
  const every = fits(name) ? 1 : 2;
  const from = Math.max(
    0,
    terms.findIndex((t) => t.state === "now"),
  );
  return (
    <>
      <line x1={g.left} y1={g.base} x2={g.right} y2={g.base} className="c-axis" />
      {terms.map((t, i) =>
        (i - from) % every === 0 ? (
          <text key={t.index} x={r1(cx(i))} y={g.base + 18} textAnchor="middle" className={`c-x c-num ${t.state === "now" ? "c-b" : ""}`}>
            {name(t)}
          </text>
        ) : null,
      )}
    </>
  );
}

function PlanZone({ terms, g }: { terms: TermDatum[]; g: Geo }) {
  const { slot, firstPlan } = axisOf(terms, g);
  if (firstPlan < 0) return null;
  const x = g.left + slot * firstPlan;
  return <rect x={r1(x)} y={g.top - 16} width={r1(g.right - x)} height={g.base - g.top + 16} className="c-zone" />;
}

/** 가로축 아래의 묶음 표시: 이수 / 수강 중 / 계획 학기와 그 학점 합. 글이 서로 겹치지 않게 옆으로 민다 */
function StateBrackets({ terms, g, y }: { terms: TermDatum[]; g: Geo; y: number }) {
  const { slot } = axisOf(terms, g);
  const sums = stateTotals(terms);
  const groups = (["done", "now", "plan"] as TermState[]).flatMap((state) => {
    const idx = terms.flatMap((t, i) => (t.state === state ? [i] : []));
    if (idx.length === 0) return [];
    const x0 = g.left + slot * idx[0]! + 4;
    const x1 = g.left + slot * (idx[idx.length - 1]! + 1) - 4;
    return [{ state, x0, x1, text: `${TERM_STATE_LABEL[state]} ${sums[state]}` }];
  });
  // 왼쪽에서 한 번, 오른쪽에서 한 번 밀어 글이 그림 안에 있고 서로 8px 넘게 떨어지게 한다.
  const xs = groups.map((gr) => (gr.x0 + gr.x1) / 2);
  let edge = 2;
  groups.forEach((gr, i) => {
    const half = textWidth(gr.text) / 2;
    xs[i] = Math.max(xs[i]!, edge + half);
    edge = xs[i]! + half + 8;
  });
  edge = g.w - 2;
  for (let i = groups.length - 1; i >= 0; i--) {
    const half = textWidth(groups[i]!.text) / 2;
    xs[i] = Math.min(xs[i]!, edge - half);
    edge = xs[i]! - half - 8;
  }
  return (
    <>
      {groups.map((gr, i) => (
        <g key={gr.state}>
          <path d={`M${r1(gr.x0)} ${y}V${y + 5}H${r1(gr.x1)}V${y}`} className="c-axis" />
          <text x={r1(xs[i]!)} y={y + 22} textAnchor="middle" className={`c-x c-num ${gr.state === "now" ? "c-b" : ""}`}>
            {gr.text}
          </text>
        </g>
      ))}
    </>
  );
}

/** 위가 둥근 막대 조각 */
const roundTop = (x: number, y: number, w: number, h: number) => {
  const q = Math.min(4, h, w / 2);
  return `M${r1(x)} ${r1(y + h)}V${r1(y + q)}Q${r1(x)} ${r1(y)} ${r1(x + q)} ${r1(y)}H${r1(x + w - q)}Q${r1(x + w)} ${r1(y)} ${r1(x + w)} ${r1(y + q)}V${r1(y + h)}Z`;
};

function BarsSvg({ terms, width }: { terms: TermDatum[]; width: number }) {
  const uid = useUid();
  const cap = Math.max(1, ...terms.map((t) => t.cap));
  const most = Math.max(cap, ...terms.map((t) => t.total));
  const g = geo(width, 214, 76, most);
  const { slot, cx } = axisOf(terms, g);
  // 한도선이 그림의 맨 위다. 한도를 넘긴 학기가 있을 때만 그 위로 자리를 낸다.
  const yMax = most > cap ? Math.ceil(most / 3) * 3 : cap;
  const y = (v: number) => g.base - (v / yMax) * (g.base - g.top);
  const step = cap <= 12 ? 3 : 6;
  const ticks = Array.from({ length: Math.floor((cap - 1) / step) }, (_, k) => (k + 1) * step);
  const bw = Math.max(10, Math.min(24, Math.round(slot * 0.56)));
  const label = `학기별 학점. ${terms.map((t) => `${t.label} ${t.total}학점 ${TERM_STATE_LABEL[t.state]}`).join(", ")}. 학기당 한도 ${cap}학점.`;
  return (
    <svg viewBox={`0 0 ${g.w} ${g.h}`} role="img" aria-label={label}>
      <defs>
        {CATS.map((c) => (
          <Hatch key={c.key} id={`${uid}-${c.key}`} cls={`cf-${c.key}`} />
        ))}
      </defs>
      <PlanZone terms={terms} g={g} />
      <text x={g.left - 7} y={g.base + 4.5} textAnchor="end" className="c-t c-num">
        0
      </text>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={g.left} y1={r1(y(v))} x2={g.right} y2={r1(y(v))} className="c-grid" />
          <text x={g.left - 7} y={r1(y(v) + 4.5)} textAnchor="end" className="c-t c-num">
            {v}
          </text>
        </g>
      ))}
      <text x={g.left - 7} y={r1(y(cap) + 4.5)} textAnchor="end" className="c-t c-num c-b">
        {cap}
      </text>
      <text x={unitX(g)} y={g.top - 22} textAnchor="end" className="c-t">
        학점
      </text>
      {terms.map((t, i) => {
        const segs = CATS.filter((c) => t.credits[c.key] > 0);
        const x = cx(i) - bw / 2;
        let acc = 0;
        return segs.map((c, k) => {
          const v = t.credits[c.key];
          const y0 = y(acc);
          acc += v;
          const top = y(acc) + (k === segs.length - 1 ? 0 : 1);
          const h = Math.max(1, y0 - (k === 0 ? 0 : 1) - top);
          const plan = t.state === "plan";
          const paint = plan ? { fill: `url(#${uid}-${c.key})`, className: `cs-${c.key}`, strokeWidth: 1 } : { className: `cf-${c.key}` };
          const tip = `${t.label} ${c.category} ${v}학점 ${TERM_STATE_LABEL[t.state]}`;
          return k === segs.length - 1 ? (
            <path key={`${t.index}-${c.key}`} d={roundTop(x, top, bw, h)} {...paint}>
              <title>{tip}</title>
            </path>
          ) : (
            <rect key={`${t.index}-${c.key}`} x={r1(x)} y={r1(top)} width={bw} height={r1(h)} {...paint}>
              <title>{tip}</title>
            </rect>
          );
        });
      })}
      <TermAxis terms={terms} g={g} />
      <line x1={g.left} y1={r1(y(cap))} x2={g.right} y2={r1(y(cap))} className="c-refline" />
      <text x={g.right - 2} y={r1(y(cap) - 7)} textAnchor="end" className="c-ref c-num c-halo">
        한도 {cap}학점
      </text>
      {/* 학기 합계는 막대 위가 아니라 학기 이름 아래에 적는다. 막대 위에 적으면 한도선 위에 놓여 한도를 넘은 것처럼 읽힌다. */}
      {terms.map((t, i) => (
        <text key={t.index} x={r1(cx(i))} y={g.base + 36} textAnchor="middle" className={`c-num ${t.total > t.cap ? "c-bad" : t.total === 0 ? "c-z" : t.state === "now" ? "c-v c-b" : "c-v"}`}>
          {t.total}
        </text>
      ))}
      <StateBrackets terms={terms} g={g} y={g.base + 45} />
    </svg>
  );
}

/**
 * 학기별 쌓은 막대. 학기마다 이수구분별 학점을 쌓고 학기당 한도를 점선으로 긋는다.
 * 이수와 수강 중은 채운 막대, 계획은 같은 색의 빗금 막대다. 학기 수는 초과학기만큼 늘어난다.
 * 아래에 CatLegend(이수구분 색)와 TableView(SemesterTable)를 함께 둔다.
 */
export function SemesterBars({ terms, caption }: { terms: TermDatum[]; caption?: ReactNode }) {
  const [ref, width] = useWidth();
  return (
    <figure className="chart">
      {caption && <figcaption>{caption}</figcaption>}
      <div ref={ref} className="chart__plot">
        {width > 0 && <BarsSvg terms={terms} width={width} />}
      </div>
    </figure>
  );
}

function LineSvg({ terms, need, width }: { terms: TermDatum[]; need: number; width: number }) {
  const n = terms.length;
  const last = terms[n - 1]?.cumulative ?? 0;
  const yTop = Math.max(need, last, 1);
  const g = geo(width, 232, 58, yTop);
  const { cx } = axisOf(terms, g);
  const y = (v: number) => g.base - (v / yTop) * (g.base - g.top);
  const step = yTop <= 60 ? 10 : yTop <= 160 ? 50 : 100;
  const ticks = Array.from({ length: Math.floor(yTop / step) }, (_, k) => (k + 1) * step).filter((v) => y(v) - y(need) > 14);
  const lack = Math.max(0, need - last);
  const nowAt = Math.max(
    0,
    terms.reduce((acc, t, i) => (t.state === "plan" ? acc : i), -1),
  );
  const pts = terms.map((t, i) => ({ x: cx(i), y: y(t.cumulative), v: t.cumulative, plan: i > nowAt, now: i === nowAt, label: t.label }));
  const taken = pts.slice(0, nowAt + 1);
  const planned = pts.slice(nowAt);
  const path = (list: typeof pts) => list.map((p, i) => `${i ? "L" : "M"}${r1(p.x)} ${r1(p.y)}`).join("");

  // 값이 바뀐 점에만 숫자를 적는다. 지금 학기와 마지막 점을 먼저 놓고 나머지는 겹치지 않을 때만 놓는다.
  const changed = pts.flatMap((p, i) => (i === 0 || p.v !== pts[i - 1]!.v || p.now ? [i] : []));
  const order = [...changed].sort((a, b) => Number(pts[b]!.now) - Number(pts[a]!.now) || Number(b === n - 1) - Number(a === n - 1) || a - b);
  const boxes: { i: number; x: number; y: number; w: number }[] = [];
  for (const i of order) {
    const p = pts[i]!;
    const w = textWidth(String(p.v)) + 6;
    // 기준선 가까이에서는 숫자를 점 아래에 적는다 (기준선 위의 글과 겹치지 않게).
    const ly = p.y - 24 < g.top + 4 ? p.y + 21 : p.y - 11;
    const hit = boxes.some((b) => Math.abs(b.x - p.x) < (b.w + w) / 2 && Math.abs(b.y - ly) < 14);
    if (!hit) boxes.push({ i, x: p.x, y: ly, w });
  }
  const label = `누적 학점. ${terms.map((t) => `${t.label}까지 ${t.cumulative}학점`).join(", ")}. 졸업 기준 ${need}학점${lack > 0 ? `까지 ${lack}학점 부족` : " 충족"}.`;
  return (
    <svg viewBox={`0 0 ${g.w} ${g.h}`} role="img" aria-label={label}>
      <PlanZone terms={terms} g={g} />
      <text x={g.left - 7} y={g.base + 4.5} textAnchor="end" className="c-t c-num">
        0
      </text>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={g.left} y1={r1(y(v))} x2={g.right} y2={r1(y(v))} className="c-grid" />
          <text x={g.left - 7} y={r1(y(v) + 4.5)} textAnchor="end" className="c-t c-num">
            {v}
          </text>
        </g>
      ))}
      <text x={unitX(g)} y={g.top - 22} textAnchor="end" className="c-t">
        학점
      </text>
      {taken.length > 1 && <path d={`${path(taken)}V${g.base}H${r1(taken[0]!.x)}Z`} className="c-area" />}
      <TermAxis terms={terms} g={g} />
      <line x1={g.left} y1={r1(y(need))} x2={g.right} y2={r1(y(need))} className="c-refline" />
      <text x={g.left - 7} y={r1(y(need) + 4.5)} textAnchor="end" className="c-t c-num c-b">
        {need}
      </text>
      <text x={g.left + 2} y={r1(y(need) - 7)} className="c-ref c-num c-halo">
        졸업 기준 {need}학점
      </text>
      {lack > 0 && (
        <text x={g.right - 2} y={r1(y(need) - 7)} textAnchor="end" className="c-bad c-num c-halo">
          {lack}학점 부족
        </text>
      )}
      {/* 계획분은 점선과 속이 빈 점으로 그린다 */}
      {planned.length > 1 && <path d={path(planned)} className="c-line c-line--plan" />}
      {taken.length > 1 && <path d={path(taken)} className="c-line" />}
      {pts.map((p, i) => (
        <circle key={i} cx={r1(p.x)} cy={r1(p.y)} r={p.plan ? 4 : p.now ? 5.5 : 4.5} className={p.plan ? "c-pt--plan" : "c-pt"}>
          <title>
            {p.label}까지 {p.v}학점{p.plan ? " 계획" : ""}
          </title>
        </circle>
      ))}
      {boxes.map((b) => (
        <text key={b.i} x={r1(b.x)} y={r1(b.y)} textAnchor="middle" className={`c-v c-num c-halo ${pts[b.i]!.now ? "c-b" : ""}`}>
          {pts[b.i]!.v}
        </text>
      ))}
      <StateBrackets terms={terms} g={g} y={g.base + 27} />
    </svg>
  );
}

/**
 * 누적 학점 선. 학기마다 그 학기까지의 학점을 잇고 졸업 기준을 점선으로 긋는다.
 * 취득분(이수와 수강 중)은 실선과 채운 점, 계획분은 점선과 속이 빈 점이다. 기준에 못 미치면 기준선 오른쪽 끝에 부족한 학점을 적는다.
 */
export function CumulativeLine({ terms, need, caption }: { terms: TermDatum[]; need: number; caption?: ReactNode }) {
  const [ref, width] = useWidth();
  return (
    <figure className="chart">
      {caption && <figcaption>{caption}</figcaption>}
      <div ref={ref} className="chart__plot">
        {width > 0 && <LineSvg terms={terms} need={need} width={width} />}
      </div>
    </figure>
  );
}

/* ───────── 표로 보기 ───────── */

/** 「표로 보기」. 그래프와 같은 숫자를 표로 펼친다. 인쇄할 때는 늘 펼쳐서 찍는다 */
export function TableView({ label = "표로 보기", children }: { label?: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="tv">
      <button type="button" className="tv__btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {label}
        <Icon name="down" />
      </button>
      <div id={id} className="tv__body" hidden={!open}>
        {children}
      </div>
    </div>
  );
}

/** 학기별 이수구분 학점과 누적 학점 표. SemesterBars와 CumulativeLine의 숫자 그대로다 */
export function SemesterTable({ terms, caption = "학기별 이수구분 학점과 누적 학점" }: { terms: TermDatum[]; caption?: string }) {
  const totals = catTotals(terms);
  const sum = terms.reduce((acc, t) => acc + t.total, 0);
  return (
    <div className="table-wrap">
      <table className="tbl">
        <caption className="sr">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">학기</th>
            {CATS.map((c) => (
              <th key={c.key} scope="col" title={c.category}>
                {c.short}
              </th>
            ))}
            <th scope="col">합계</th>
            <th scope="col">누적</th>
          </tr>
        </thead>
        <tbody>
          {terms.map((t) => (
            <tr key={t.index} className={t.state === "now" ? "is-now" : undefined}>
              <th scope="row">
                {t.short} <small>{TERM_STATE_LABEL[t.state]}</small>
              </th>
              {CATS.map((c) =>
                t.credits[c.key] > 0 ? (
                  <td key={c.key}>{t.credits[c.key]}</td>
                ) : (
                  <td key={c.key} className="z">
                    –
                  </td>
                ),
              )}
              <td>
                <b>{t.total}</b>
              </td>
              <td>{t.cumulative}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">합계</th>
            {CATS.map((c) => (
              <td key={c.key}>{totals[c.key]}</td>
            ))}
            <td>{sum}</td>
            <td>{sum}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
