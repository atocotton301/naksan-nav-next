// 트랙 비교의 그림 둘. 요건별 묶음 막대(기준 / 지금 / 후보)와 트랙별 누적 학점 선.
// 숫자는 compare-data의 BarGroup과 LineData 그대로다. 표가 같은 값을 읽는다.
// 트랙은 한 파랑 계열의 명도 단계(남색, 파랑, 하늘)와 글자 이름으로 가르고, 계획분은 공용 그래프의 약속대로 빗금과 점선으로 그린다.
import { useId, useLayoutEffect, useRef, useState } from "react";
import { Swatch } from "../ui/charts";
import { stateOf, type BarGroup, type LineData, type Series, type TermName } from "./compare-data";

const useUid = () => `g${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
const r1 = (n: number) => Math.round(n * 10) / 10;
/** 13px 글자의 대략의 폭 (공용 그래프와 같은 셈) */
const textWidth = (s: string) => [...s].reduce((acc, ch) => acc + (/[\u3131-\uD7A3]/.test(ch) ? 13 : ch === " " ? 4 : 7.5), 0);

/** 놓인 칸의 폭. 그림의 1이 화면의 1px이 되게 폭을 재서 그린다 */
function useWidth(): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const on = () => setWidth(Math.floor(el.getBoundingClientRect().width));
    on();
    const observer = new ResizeObserver(on);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** 빗금 무늬. cls는 빗금의 색 */
function Hatch({ id, cls }: { id: string; cls: string }) {
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
      <rect className="st-paper" width="6" height="6" />
      <rect className={cls} width="3" height="6" />
    </pattern>
  );
}

/* ───────── 트랙 이름 줄 ───────── */

/** 색 칸, 「지금」「후보」, 트랙 이름, 소속. 막대와 선과 표가 같은 색과 이름을 쓴다 */
export function SeriesKey({ series, label = "비교하는 트랙" }: { series: Series[]; label?: string }) {
  return (
    <ul className="cp-series" aria-label={label}>
      {series.map((s) => (
        <li key={s.id}>
          <i className={`cp-dot cp-b${s.slot}`} aria-hidden="true" />
          <b>{s.role}</b>
          <span>{s.name}</span>
          <small>{s.unit}</small>
        </li>
      ))}
    </ul>
  );
}

/* ───────── 요건별 묶음 막대 ───────── */

/** 묶음 막대의 크기. 칸이 넓으면 옆의 표와 높이가 비슷해지게 막대를 키운다 */
const BAR_SIZE = {
  small: { title: 24, row: 20, bar: 12, gap: 10, axis: 24 },
  large: { title: 26, row: 26, bar: 16, gap: 16, axis: 24 },
};

function BarsSvg({ groups, width }: { groups: BarGroup[]; width: number }) {
  const uid = useUid();
  const w = Math.max(240, Math.min(640, width));
  const B = w < 360 ? BAR_SIZE.small : BAR_SIZE.large;
  const slots = [...new Set(groups.flatMap((g) => g.rows.map((r) => r.series.slot)))];
  const roles = ["기준", ...groups.flatMap((g) => g.rows.map((r) => r.series.role))];
  const lackOf = (need: number, end: number) => Math.max(0, need - end);
  const lackText = (need: number, end: number) => (lackOf(need, end) > 0 ? `${lackOf(need, end)}학점 부족` : "");
  const labW = Math.ceil(Math.max(...roles.map(textWidth))) + 10;
  const max = Math.max(1, ...groups.flatMap((g) => [g.need, ...g.rows.map((r) => r.end)]));
  // 막대 오른쪽에 값과 「N학점 부족」이 들어갈 자리를 남긴다. 막대마다 꼬리 글까지 그림 안에 들어오는 가장 넓은 눈금 폭을 고른다.
  const bars = groups.flatMap((g) => [
    { v: g.need, tail: textWidth(String(g.need)) },
    ...g.rows.map((r) => ({ v: r.end, tail: textWidth(String(r.end)) + (lackOf(g.need, r.end) > 0 ? 8 + textWidth(lackText(g.need, r.end)) : 0) })),
  ]);
  const x0 = labW;
  const room = w - x0 - 10;
  const plotW = Math.max(40, Math.min(room, ...bars.filter((b) => b.v > 0).map((b) => ((room - b.tail) * max) / b.v)));
  const x = (v: number) => x0 + (v / max) * plotW;

  let y = 0;
  const laid = groups.map((g) => {
    const top = y;
    const rows = [{ key: "need", role: "기준", slot: null as number | null, now: g.need, end: g.need }, ...g.rows.map((r) => ({ key: r.series.id, role: r.series.role, slot: r.series.slot as number | null, now: r.now, end: r.end }))];
    const at = rows.map((_, i) => top + B.title + i * B.row);
    y = top + B.title + rows.length * B.row + B.gap;
    return { g, top, rows, at };
  });
  const axisY = y - B.gap + 6;
  const h = axisY + B.axis;
  const step = max <= 12 ? 3 : max <= 60 ? 10 : 20;
  const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, k) => k * step);

  const label = `제2트랙 전공 요건 비교. ${groups
    .map((g) => `${g.label} 기준 ${g.need}학점: ${g.rows.map((r) => `${r.series.role} ${r.series.name} 계획 포함 ${r.end}학점 (이수 ${r.now}학점${lackOf(g.need, r.end) > 0 ? `, ${lackText(g.need, r.end)}` : ""})`).join(", ")}`)
    .join(". ")}.`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={label}>
      <defs>
        {slots.map((s) => (
          <Hatch key={s} id={`${uid}-${s}`} cls={`cp-f${s}`} />
        ))}
      </defs>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={r1(x(v))} x2={r1(x(v))} y1={B.title - 4} y2={axisY} className="c-grid" />
          <text x={r1(x(v))} y={axisY + 17} textAnchor="middle" className="c-t c-num">
            {v}
          </text>
        </g>
      ))}
      <text x={x0 - 8} y={axisY + 17} textAnchor="end" className="c-t">
        학점
      </text>
      {laid.map(({ g, top, rows, at }) => (
        <g key={g.key}>
          <text x={0} y={top + 15} className="c-v cp-gt">
            {g.label}
          </text>
          {rows.map((r, i) => {
            const yy = at[i]! + (B.row - B.bar) / 2;
            const mid = at[i]! + B.row / 2 + 4.5;
            const lack = r.slot === null ? "" : lackText(g.need, r.end);
            return (
              <g key={r.key}>
                <text x={x0 - 8} y={mid} textAnchor="end" className={r.slot === 0 ? "c-x c-b" : "c-x"}>
                  {r.role}
                </text>
                {r.slot === null ? (
                  <rect x={x0} y={yy} width={r1(x(r.end) - x0)} height={B.bar} className="cp-fneed" />
                ) : (
                  <>
                    {r.now > 0 && (
                      <rect x={x0} y={yy} width={r1(x(r.now) - x0)} height={B.bar} className={`cp-f${r.slot}`}>
                        <title>
                          {r.role} {g.label} 이수 {r.now}학점
                        </title>
                      </rect>
                    )}
                    {r.end > r.now && (
                      <rect x={r1(x(r.now))} y={yy} width={r1(x(r.end) - x(r.now))} height={B.bar} fill={`url(#${uid}-${r.slot})`}>
                        <title>
                          {r.role} {g.label} 계획 {r.end - r.now}학점
                        </title>
                      </rect>
                    )}
                    {r.now > 0 && r.end > r.now && <line x1={r1(x(r.now))} x2={r1(x(r.now))} y1={yy} y2={yy + B.bar} className="bar__gap" />}
                  </>
                )}
                <text x={r1(x(r.end) + 6)} y={mid} className={r.slot === null ? "c-x c-num" : "c-v c-num"}>
                  {r.end}
                  {lack && (
                    <tspan dx="8" className="c-bad">
                      {lack}
                    </tspan>
                  )}
                </text>
              </g>
            );
          })}
          <line x1={x0} x2={x0} y1={at[0]!} y2={at[at.length - 1]! + B.row} className="c-axis" />
        </g>
      ))}
    </svg>
  );
}

/**
 * 요건별 묶음 막대. 요건마다 기준, 지금 트랙, 후보 트랙의 막대를 나란히 둔다.
 * 트랙 막대의 채운 부분은 이수, 빗금은 지금 학기부터의 계획이고 막대 끝의 숫자는 계획 포함 학점이다. 기준에 못 미치면 부족한 학점을 빨간 글자로 붙인다.
 */
export function ReqBars({ groups, planFrom }: { groups: BarGroup[]; planFrom: string }) {
  const [ref, width] = useWidth();
  return (
    <figure className="chart cp-bars">
      <figcaption>제2트랙 전공 요건</figcaption>
      <div ref={ref} className="chart__plot">
        {width > 0 && <BarsSvg groups={groups} width={width} />}
      </div>
      <ul className="key" aria-label="막대 채움">
        <li>
          <Swatch kind="rest" />
          기준
        </li>
        <li>
          <Swatch kind="done" />
          이수
        </li>
        <li>
          <Swatch kind="plan" />
          수강 중·계획 ({planFrom}부터)
        </li>
      </ul>
    </figure>
  );
}

/* ───────── 트랙별 누적 학점 선 ───────── */

/** 겹친 선이 다 보이도록 먼저 그리는 선을 굵게 한다 (선 수 → 굵기) */
const WIDTHS: Record<number, number[]> = { 1: [2], 2: [4.5, 2], 3: [6.5, 4, 1.5] };
const RADII: Record<number, number[]> = { 1: [4.5], 2: [6, 3.5], 3: [7.5, 5, 2.5] };

function LinesSvg({ lines, terms, need, start, width }: { lines: LineData[]; terms: TermName[]; need: number; start: number; width: number }) {
  const n = Math.max(1, terms.length);
  const yTop = Math.max(need, 1, ...lines.map((l) => l.total));
  const w = Math.max(280, Math.min(720, Math.floor(width)));
  const narrow = w < 440;
  // 선이 끝나는 자리가 여럿이면 끝의 글을 점 위에 층층이 적는다. 그만큼 위를 비운다.
  const endRows = Math.max(1, new Set(lines.map((l) => `${l.values.length - 1}:${l.total}`)).size);
  const top = 24 + 16 * endRows;
  const base = (narrow ? 208 : 232) + (top - 40);
  const digits = String(Math.round(yTop)).length;
  const left = (narrow ? 12 : 20) + 8 * digits;
  const right = w - (narrow ? 4 : 8);
  const h = base + 58;
  const slot = (right - left) / n;
  const cx = (i: number) => left + slot * (i + 0.5);
  const y = (v: number) => base - (v / yTop) * (base - top);
  const step = yTop <= 60 ? 10 : yTop <= 160 ? 50 : 100;
  const ticks = Array.from({ length: Math.floor(yTop / step) }, (_, k) => (k + 1) * step).filter((v) => y(v) - y(need) > 14);
  const widths = WIDTHS[Math.min(3, lines.length)] ?? [2];
  const radii = RADII[Math.min(3, lines.length)] ?? [4.5];
  // 이수분은 트랙이 바뀌어도 학점이 같다. 같으면 선 하나로 그리고 갈라지는 계획분만 트랙마다 그린다.
  const shared = lines.length > 1 && lines.every((l) => l.values.slice(0, start).every((v, i) => v === lines[0]!.values[i]));

  // 가로축 이름: 칸에 들어가는 꼴을 고르고 그래도 붙으면 지금 학기를 기준으로 한 칸 걸러 적는다.
  const fits = (pick: (t: TermName) => string) => Math.max(0, ...terms.map((t) => textWidth(pick(t)))) + 4 <= slot;
  const short = (t: TermName) => t.short;
  const tiny = (t: TermName) => t.tiny;
  const name = !narrow && fits(short) ? short : tiny;
  const every = fits(name) ? 1 : 2;
  const from = Math.min(Math.max(0, start), n - 1);

  const drawn = lines.map((l, k) => {
    const pts = l.values.map((v, i) => ({ x: cx(i), y: y(v), v, i, plan: i >= start }));
    const path = (list: typeof pts) => list.map((p, i) => `${i ? "L" : "M"}${r1(p.x)} ${r1(p.y)}`).join("");
    // 이수분은 시작 학기 앞까지, 계획분은 그 마지막 점에서 이어 그린다.
    const taken = pts.slice(0, start);
    const planned = pts.slice(Math.max(0, start - 1));
    const once = shared && k > 0;
    return {
      l,
      pts,
      dots: once ? pts.slice(start) : pts,
      taken: taken.length > 1 && !once ? path(taken) : "",
      planned: planned.length > 1 ? path(planned) : "",
      width: widths[k] ?? 2,
      takenWidth: shared ? 2.5 : (widths[k] ?? 2),
      r: radii[k] ?? 4,
      takenR: shared ? 4.5 : (radii[k] ?? 4),
    };
  });

  // 숫자: 이수의 마지막 점과 선마다 마지막 점. 같은 자리의 끝은 트랙 이름을 묶어 한 번만 적는다.
  type Mark = { x: number; y: number; text: string; bold: boolean };
  const marks: Mark[] = [];
  const firstLine = drawn[0];
  if (firstLine && start > 0 && firstLine.pts[start - 1]) {
    const p = firstLine.pts[start - 1]!;
    marks.push({ x: p.x, y: p.y, text: String(p.v), bold: false });
  }
  const ends = new Map<string, { x: number; y: number; v: number; roles: string[] }>();
  for (const d of drawn) {
    const p = d.pts[d.pts.length - 1];
    if (!p) continue;
    const key = `${p.i}:${p.v}`;
    const hit = ends.get(key);
    if (hit) hit.roles.push(d.l.series.role);
    else ends.set(key, { x: p.x, y: p.y, v: p.v, roles: [d.l.series.role] });
  }
  for (const e of ends.values()) marks.push({ x: e.x, y: e.y, text: lines.length > 1 ? `${e.roles.join("·")} ${e.v}` : String(e.v), bold: true });
  // 기준선 위의 글 「졸업 기준 N학점」이 차지한 자리. 숫자가 이 글과 겹치지 않게 먼저 넣어 둔다.
  const refText = `졸업 기준 ${need}학점`;
  const taken0 = [{ tx: left + 2 + textWidth(refText) / 2, ty: y(need) - 7, text: refText }];
  const boxes: (Mark & { tx: number; ty: number })[] = [];
  for (const m of [...marks].reverse()) {
    const tw = textWidth(m.text) + 6;
    const within = (x: number) => Math.min(Math.max(x, left + tw / 2), right - tw / 2);
    // 점 위에 적는다. 다른 글과 겹치면 한 층씩 올리고 그림 밖으로 나가면 점의 오른쪽 아래에 적는다 (왼쪽에서 올라오는 선을 가리지 않게).
    const tries = [-13, -29, -45, 24].map((dy) => ({ tx: within(dy > 0 ? m.x + tw / 2 - 8 : m.x), ty: m.y + dy })).filter((t) => t.ty >= 14);
    const at = tries.find((t) => ![...taken0, ...boxes].some((b) => Math.abs(b.tx - t.tx) < (textWidth(b.text) + 6 + tw) / 2 && Math.abs(b.ty - t.ty) < 15));
    if (at) boxes.push({ ...m, ...at });
  }

  // 가로축 아래 묶음: 이수 / 수강 중 / 계획 학기. 칸이 좁아 글이 붙으면 옆으로 민다.
  const spans: { from: number; to: number }[] = [
    { from: 0, to: Math.min(start, n) },
    { from: start, to: Math.min(start + 1, n) },
    { from: start + 1, to: n },
  ].filter((b) => b.to > b.from);
  const brackets = spans.map((b) => {
    const text = stateOf(b.from, start);
    const x0 = left + slot * b.from + 4;
    const x1 = left + slot * b.to - 4;
    return { text, x0, x1, half: textWidth(text) / 2, tx: (x0 + x1) / 2 };
  });
  let edge = 2;
  for (const b of brackets) {
    b.tx = Math.max(b.tx, edge + b.half);
    edge = b.tx + b.half + 8;
  }
  edge = w - 2;
  for (const b of [...brackets].reverse()) {
    b.tx = Math.min(b.tx, edge - b.half);
    edge = b.tx - b.half - 8;
  }

  const label = `트랙별 누적 학점. ${lines
    .map((l) => `${l.series.role} ${l.series.name}: ${l.values.map((v, i) => `${terms[i]?.label ?? i}까지 ${v}학점`).join(", ")}. ${l.end}`)
    .join(". ")}. 졸업 기준 ${need}학점.`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      {start < n && <rect x={r1(left + slot * Math.max(0, start))} y={top - 16} width={r1(right - (left + slot * Math.max(0, start)))} height={base - top + 16} className="c-zone" />}
      <text x={left - 7} y={base + 4.5} textAnchor="end" className="c-t c-num">
        0
      </text>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={left} y1={r1(y(v))} x2={right} y2={r1(y(v))} className="c-grid" />
          <text x={left - 7} y={r1(y(v) + 4.5)} textAnchor="end" className="c-t c-num">
            {v}
          </text>
        </g>
      ))}
      <text x={Math.max(left - 7, 24)} y={top - 22} textAnchor="end" className="c-t">
        학점
      </text>
      <line x1={left} y1={base} x2={right} y2={base} className="c-axis" />
      {terms.map((t, i) =>
        (i - from) % every === 0 ? (
          <text key={t.index} x={r1(cx(i))} y={base + 18} textAnchor="middle" className={`c-x c-num ${i === start ? "c-b" : ""}`}>
            {name(t)}
          </text>
        ) : null,
      )}
      <line x1={left} y1={r1(y(need))} x2={right} y2={r1(y(need))} className="c-refline" />
      <text x={left - 7} y={r1(y(need) + 4.5)} textAnchor="end" className="c-t c-num c-b">
        {need}
      </text>
      <text x={left + 2} y={r1(y(need) - 7)} className="c-ref c-num c-halo">
        졸업 기준 {need}학점
      </text>
      {drawn.map((d) => (
        <g key={d.l.series.id} className={`cp-k${d.l.series.slot}`}>
          {d.planned && <path d={d.planned} className="cp-line cp-line--plan" strokeWidth={d.width} />}
          {d.taken && <path d={d.taken} className="cp-line" strokeWidth={d.takenWidth} />}
        </g>
      ))}
      {drawn.map((d) => (
        <g key={d.l.series.id} className={`cp-k${d.l.series.slot}`}>
          {d.dots.map((p) => (
            <circle key={p.i} cx={r1(p.x)} cy={r1(p.y)} r={p.plan ? Math.max(2, d.r - 1) : d.takenR} className={p.plan ? "cp-pt--plan" : `cp-pt--done cp-f${d.l.series.slot}`}>
              <title>
                {shared && !p.plan ? "" : `${d.l.series.role} `}
                {terms[p.i]?.label ?? ""}까지 {p.v}학점 {stateOf(p.i, start)}
              </title>
            </circle>
          ))}
        </g>
      ))}
      {boxes.map((b, i) => (
        <text key={i} x={r1(b.tx)} y={r1(b.ty)} textAnchor="middle" className={`c-v c-num c-halo ${b.bold ? "c-b" : ""}`}>
          {b.text}
        </text>
      ))}
      {brackets.map((b) => (
        <g key={b.text}>
          <path d={`M${r1(b.x0)} ${base + 27}V${base + 32}H${r1(b.x1)}V${base + 27}`} className="c-axis" />
          <text x={r1(b.tx)} y={base + 49} textAnchor="middle" className="c-x">
            {b.text}
          </text>
        </g>
      ))}
    </svg>
  );
}

/**
 * 트랙별 누적 학점 선. 트랙마다 학기까지의 누적 학점을 잇고 졸업 기준을 점선으로 긋는다.
 * 이수분은 실선과 채운 점(트랙마다 학점이 같으면 선 하나), 지금 학기부터는 점선과 속이 빈 점이다. 선이 끝나는 학기가 그 트랙 계획의 마지막 학기다.
 */
export function TrackLines({ lines, terms, need, start }: { lines: LineData[]; terms: TermName[]; need: number; start: number }) {
  const [ref, width] = useWidth();
  return (
    <figure className="chart cp-lines">
      <div ref={ref} className="chart__plot">
        {width > 0 && <LinesSvg lines={lines} terms={terms} need={need} start={start} width={width} />}
      </div>
    </figure>
  );
}
