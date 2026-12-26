// 트랙 비교의 그림. 트랙 이름표, 비교표 칸 안의 요건 막대, 트랙별 누적 학점 선.
// 숫자는 compare-data의 BarGroup과 LineData 그대로다. 표가 같은 값을 읽는다.
// 트랙의 색은 cp-s0(지금, 파랑)과 cp-s1·cp-s2(후보, 보라)가 --cp로 정하고 그림과 이름표는 그 값만 쓴다. 계획분은 공용 그래프의 약속대로 빗금과 점선으로 그린다.
import { Fragment } from "react";
import { Hatch, r1, textWidth, useUid, useWidth } from "../ui/draw";
import { stateOf, type BarRow, type LineData, type Series, type TermName } from "./compare-data";

/* ───────── 트랙 이름 ───────── */

/** 「지금」「후보 1」 이름표. 표, 보드, 그래프 옆에서 늘 같은 색이다 */
export function Role({ series }: { series: Series }) {
  return <span className={`cp-role cp-s${series.slot}`}>{series.role}</span>;
}

/** 이름이 칸보다 길 때 줄을 바꿀 자리. 낱말 가운데(소프트웨|어)가 끊기지 않게 한다 */
const BREAK = /(소프트웨어|크리에이티브|크리에이션|애널리틱스|애니메이션|큐레이션|디렉션|매니지먼트|엔터테인먼트|비즈니스|벤처창업|컨설팅|콘텐츠|데이터|디자인|시스템|정보|문화교육|교통계획|가상현실|\(계약학과\))/;

export function TrackName({ name }: { name: string }) {
  return (
    <>
      {name.split(BREAK).map((part, i) => (
        <Fragment key={i}>
          {i > 0 && BREAK.test(part) && <wbr />}
          {part}
        </Fragment>
      ))}
    </>
  );
}

/* ───────── 요건 막대 ───────── */

/**
 * 비교표의 한 칸에 들어가는 막대. 채운 부분은 이수, 빗금은 지금 학기부터의 계획, 회색은 기준까지 모자란 만큼이다.
 * 같은 요건의 막대는 max를 같이 써서 옆 트랙과 길이로 견줄 수 있다. 숫자는 표의 칸에 글로 있어서 그림은 읽어 주지 않는다.
 */
export function ReqBar({ row, need, max }: { row: BarRow; need: number; max: number }) {
  const uid = useUid();
  const pct = (v: number) => `${r1((v / Math.max(1, max)) * 100)}%`;
  return (
    <svg className={`cp-bar cp-s${row.series.slot}`} width="100%" height="10" aria-hidden="true" focusable="false">
      <defs>
        <Hatch id={uid} cls="cp-f" />
      </defs>
      <rect width={pct(need)} height="100%" className="st-rest" />
      {row.now > 0 && <rect width={pct(row.now)} height="100%" className="cp-f" />}
      {row.end > row.now && <rect x={pct(row.now)} width={pct(row.end - row.now)} height="100%" fill={`url(#${uid})`} />}
      {[...new Set([row.now, row.end])].map((v) => (v > 0 && v < max ? <line key={v} x1={pct(v)} x2={pct(v)} y1="0" y2="100%" className="bar__gap" /> : null))}
    </svg>
  );
}

/** 막대 채움 설명. 두 트랙의 색이 달라서 채움만 회색으로 보인다 */
export function FillKey({ planFrom }: { planFrom: string }) {
  const uid = useUid();
  return (
    <ul className="key cp-key" aria-label="막대 채움">
      <li>
        <svg className="sw" width="20" height="8" aria-hidden="true" focusable="false">
          <rect width="20" height="8" className="cp-f" />
        </svg>
        이수
      </li>
      <li>
        <svg className="sw" width="20" height="8" aria-hidden="true" focusable="false">
          <defs>
            <Hatch id={uid} cls="cp-f" />
          </defs>
          <rect width="20" height="8" fill={`url(#${uid})`} />
        </svg>
        수강 중·계획 ({planFrom}부터)
      </li>
      <li>
        <svg className="sw" width="20" height="8" aria-hidden="true" focusable="false">
          <rect width="20" height="8" className="st-rest" />
        </svg>
        부족
      </li>
    </ul>
  );
}

/* ───────── 트랙별 누적 학점 선 ───────── */

/** 겹친 선이 다 보이도록 먼저 그리는 선을 굵게 한다 (선 수 → 굵기) */
const WIDTHS: Record<number, number[]> = { 1: [2], 2: [4.5, 2], 3: [6, 3.5, 1.5] };
const RADII: Record<number, number[]> = { 1: [4.5], 2: [6, 3.5], 3: [7.5, 5, 2.5] };

function LinesSvg({ lines, terms, need, start, width }: { lines: LineData[]; terms: TermName[]; need: number; start: number; width: number }) {
  const n = Math.max(1, terms.length);
  const yTop = Math.max(need, 1, ...lines.map((l) => l.total));
  const w = Math.max(280, Math.floor(width));
  const narrow = w < 440;
  const digits = String(Math.round(yTop)).length;
  const left = (narrow ? 12 : 20) + 8 * digits;
  const right = w - (narrow ? 4 : 8);
  // 같은 자리에서 끝나는 선은 트랙 이름을 묶어 글 하나로 적는다.
  const ends = new Map<string, LineData[]>();
  for (const l of lines) {
    const key = `${l.values.length - 1}:${l.total}`;
    ends.set(key, [...(ends.get(key) ?? []), l]);
  }
  const endText = (list: LineData[]) => (lines.length > 1 ? `${list.map((l) => l.series.role).join("·")} ${list[0]!.total}` : String(list[0]!.total));
  const refText = `졸업 기준 ${need}학점`;
  // 선이 끝나는 자리가 여럿이면 끝의 글을 점 위에 층층이 적는다. 폭이 좁아 기준선 위의 글과 한 줄에 못 들어가도 한 층을 더 쓴다. 그만큼 위를 비운다.
  const tight = [...ends.values()].some((list) => textWidth(endText(list)) + textWidth(refText) + 16 > right - left);
  const top = 24 + 16 * (Math.max(1, ends.size) + (tight ? 1 : 0));
  const base = (narrow ? 208 : 232) + (top - 40);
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

  // 숫자: 이수의 마지막 점과 선마다 마지막 점.
  type Mark = { x: number; y: number; text: string; bold: boolean };
  const marks: Mark[] = [];
  const firstLine = drawn[0];
  if (firstLine && start > 0 && firstLine.pts[start - 1]) {
    const p = firstLine.pts[start - 1]!;
    marks.push({ x: p.x, y: p.y, text: String(p.v), bold: false });
  }
  for (const list of ends.values()) marks.push({ x: cx(list[0]!.last), y: y(list[0]!.total), text: endText(list), bold: true });
  // 기준선 위의 글 「졸업 기준 N학점」이 차지한 자리. 숫자가 이 글과 겹치지 않게 먼저 넣어 둔다.
  const taken0 = [{ tx: left + 2 + textWidth(refText) / 2, ty: y(need) - 7, text: refText }];
  const boxes: (Mark & { tx: number; ty: number })[] = [];
  for (const m of [...marks].reverse()) {
    const tw = textWidth(m.text) + 6;
    const within = (x: number) => Math.min(Math.max(x, left + tw / 2), right - tw / 2);
    // 점 위에 적는다. 다른 글이나 기준선과 겹치면 숫자만 있는 짧은 글은 점의 오른쪽 아래에, 긴 글은 한 층씩 올려 적는다 (왼쪽에서 올라오는 선을 가리지 않게).
    const tries = (tw < 40 ? [-13, 24, -29, -45] : [-13, -29, -45, 24]).map((dy) => ({ tx: within(dy > 0 ? m.x + tw / 2 - 8 : m.x), ty: m.y + dy })).filter((t) => t.ty >= 14);
    // 기준선을 글자로 가리는 자리도 거른다 (글자는 놓인 줄에서 위로 11px, 아래로 3px을 차지한다).
    const crosses = (t: { ty: number }) => y(need) > t.ty - 11 && y(need) < t.ty + 3;
    const at = tries.find((t) => !crosses(t) && ![...taken0, ...boxes].some((b) => Math.abs(b.tx - t.tx) < (textWidth(b.text) + 6 + tw) / 2 && Math.abs(b.ty - t.ty) < 15));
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
      {/* 글을 한 덩어리로 넣는다. 조각으로 나뉘면 뒤 조각의 흰 테두리가 앞 숫자를 덮는다 */}
      <text x={left + 2} y={r1(y(need) - 7)} className="c-ref c-num c-halo">
        {refText}
      </text>
      {drawn.map((d) => (
        <g key={d.l.series.id} className={`cp-k cp-s${d.l.series.slot}`}>
          {d.planned && <path d={d.planned} className="cp-line cp-line--plan" strokeWidth={d.width} />}
          {d.taken && <path d={d.taken} className="cp-line" strokeWidth={d.takenWidth} />}
        </g>
      ))}
      {drawn.map((d) => (
        <g key={d.l.series.id} className={`cp-k cp-s${d.l.series.slot}`}>
          {d.dots.map((p) => (
            <circle key={p.i} cx={r1(p.x)} cy={r1(p.y)} r={p.plan ? Math.max(2, d.r - 1) : d.takenR} className={p.plan ? "cp-pt--plan" : "cp-pt--done cp-f"}>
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
    <figure className="chart">
      <div ref={ref} className="chart__plot">
        {width > 0 && <LinesSvg lines={lines} terms={terms} need={need} start={start} width={width} />}
      </div>
    </figure>
  );
}
