// 로드맵 비교의 그림. 나는 파랑, 상대는 보라이고 같은 과목은 두 색이 겹친 색이다. 모든 그림이 같이 쓰고 이름과 숫자를 함께 적는다.
// 목록의 작은 그래프만 영역 색(.pr-g)을 쓴다. 트랙 색은 로드맵과 같고 교양과 일반선택은 한 단계 옅다.
import { useId, useLayoutEffect, useRef, useState } from "react";
import { TERM_STATE_LABEL, type TermState } from "../lib/chartData";
import { AREA_LABEL, type AreaKey, type Road } from "../lib/roadmapData";
import { Icon } from "../ui/icons";
import { CourseName } from "../ui/words";
import { scheduleOf, shortTerm, type AreaRow, type AreaSide, type LineSide } from "./peers-data";

const r1 = (n: number) => Math.round(n * 10) / 10;

/** 놓인 칸의 폭. 그림의 1이 화면의 1px이 되게 해서 글자가 늘 13px이다 */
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

/* ───────── 목록의 작은 그래프 ───────── */

/** 학기마다 영역별 학점을 쌓은 막대. 이수는 옅은 칸, 지금 학기만 진한 칸이고 계획은 영역을 나누지 않은 회색 칸이다. 휴학은 막대 사이의 점선, 교환학생은 비행기로 보인다 */
export function TermStack({ road }: { road: Road }) {
  const max = Math.max(18, ...road.stops.map((s) => s.total));
  const tall = (credits: number) => ({ height: `${(credits / max) * 100}%` });
  const plan = road.stops.find((s) => s.state === "plan" && s.total > 0);
  const events = scheduleOf(road);
  const label = `학기별 학점. ${road.stops.map((s) => `${s.short} ${s.total}`).join(", ")}. ${plan ? `${plan.short}부터 계획. ` : ""}${events.length ? `${events.map((e) => e.text).join(", ")}. ` : ""}영역별 합계 ${road.areas.map((a) => `${a.label} ${a.have}`).join(", ")}학점.`;
  const years = Array.from({ length: Math.ceil(road.stops.length / 2) }, (_, y) => road.stops.slice(y * 2, y * 2 + 2));
  return (
    <div className="pr-stack" role="img" aria-label={label}>
      {years.map((two, y) => (
        <div key={y} className="pr-stack__yr">
          <div className="pr-stack__bars">
            {two.map((s) => (
              <span key={s.index} className={`pr-stack__bar ${s.rest ? "is-rest" : ""}`}>
                {s.away?.kind === "exchange" && <Icon name="plane" />}
                {s.state === "plan"
                  ? s.total > 0 && <i className="is-plan" style={tall(s.total)} />
                  : s.groups.map((g) => <i key={g.area} className={`pr-g--${g.area} is-${s.state}`} style={tall(g.bars.reduce((acc, b) => acc + b.credits, 0))} />)}
              </span>
            ))}
          </div>
          <small>{two[0]?.extra ? "초과" : `${y + 1}학년`}</small>
        </div>
      ))}
    </div>
  );
}

/** 작은 그래프의 색 설명. 색은 영역이고 진하기는 학기의 상태다 */
export function StackKey({ areas = [], states }: { areas?: AreaKey[]; states: TermState[] }) {
  return (
    <ul className="pr-key">
      {areas.map((a) => (
        <li key={a} className={`pr-g--${a}`}>
          <i className="is-dot" aria-hidden="true" />
          {AREA_LABEL[a]}
        </li>
      ))}
      {states.map((s) => (
        <li key={s} className="pr-g--t1">
          <i className={`is-${s}`} aria-hidden="true" />
          {TERM_STATE_LABEL[s]}
        </li>
      ))}
    </ul>
  );
}

/** 영역별 학점 합계 한 줄. dots면 영역의 색 점을 붙여 작은 그래프의 색 설명을 겸한다 */
export function AreaTotals({ road, dots }: { road: Road; dots?: boolean }) {
  return (
    <p className="pr-tot">
      {road.areas.map((a) => (
        <span key={a.key} className={`pr-g--${a.key}`}>
          {dots && <i aria-hidden="true" />}
          {AREA_LABEL[a.key]} <b>{a.have}</b>
        </span>
      ))}
    </p>
  );
}

/* ───────── 겹친 두 원 ───────── */

/** 두 원이 겹치는 넓이 */
function lens(a: number, b: number, d: number): number {
  if (d >= a + b) return 0;
  if (d <= Math.abs(a - b)) return Math.PI * Math.min(a, b) ** 2;
  const p = Math.acos((d * d + a * a - b * b) / (2 * d * a));
  const q = Math.acos((d * d + b * b - a * a) / (2 * d * b));
  return a * a * (p - Math.sin(2 * p) / 2) + b * b * (q - Math.sin(2 * q) / 2);
}

/** 원의 넓이와 겹친 넓이가 과목 수에 비례한다 */
export function Overlap({ mine, both, theirs }: { mine: number; both: number; theirs: number }) {
  const [ref, width] = useWidth();
  const id = `v${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const label = `나만 담은 과목 ${mine}개, 같은 과목 ${both}개, 상대만 담은 과목 ${theirs}개`;
  const [a, b] = [Math.sqrt((mine + both) / Math.PI), Math.sqrt((theirs + both) / Math.PI)];
  // 겹친 넓이가 같은 과목 수가 되는 거리를 찾는다. 겹치는 것이 없으면 조금 띄운다
  let [lo, hi] = [Math.abs(a - b), a + b];
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    if (lens(a, b, m) > both) lo = m;
    else hi = m;
  }
  const d = both === 0 ? (a + b) * 1.04 : mine === 0 || theirs === 0 ? Math.abs(a - b) : (lo + hi) / 2;
  const [x0, x1] = [Math.min(-a, d - b), Math.max(a, d + b)];
  const w = Math.min(width, 440);
  const h = Math.min(220, Math.round(w * 0.6));
  const k = Math.min((w - 4) / Math.max(0.1, x1 - x0), (h - 4) / Math.max(0.1, 2 * Math.max(a, b)));
  const at = (x: number) => w / 2 + (x - (x0 + x1) / 2) * k;
  const [ca, cb, cy] = [r1(at(0)), r1(at(d)), h / 2];
  const parts = [
    { key: "me", name: "나만", n: mine, from: at(-a), to: both ? at(d - b) : at(a) },
    { key: "both", name: "같은 과목", n: both, from: Math.max(at(-a), at(d - b)), to: Math.min(at(a), at(d + b)) },
    { key: "you", name: "상대만", n: theirs, from: both ? at(a) : at(d - b), to: at(d + b) },
  ].filter((p) => p.n > 0);
  return (
    <div ref={ref} className="pr-venn" role="img" aria-label={label}>
      {width > 0 && mine + both + theirs > 0 && (
        <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" focusable="false">
          <defs>
            <clipPath id={id}>
              <circle cx={ca} cy={cy} r={r1(a * k)} />
            </clipPath>
          </defs>
          <circle className="pr-f--me" cx={ca} cy={cy} r={r1(a * k)} />
          <circle className="pr-f--you" cx={cb} cy={cy} r={r1(b * k)} />
          <circle className="pr-f--both" cx={cb} cy={cy} r={r1(b * k)} clipPath={`url(#${id})`} />
          {parts.map((p) => {
            const room = p.to - p.from;
            const named = room >= p.name.length * 13 + 10;
            if (room < 30) return null;
            return (
              <g key={p.key} textAnchor="middle" transform={`translate(${r1((p.from + p.to) / 2)} ${cy})`}>
                <text className="pr-venn__n" y={named ? 4 : 10}>
                  {p.n}
                </text>
                {named && (
                  <text className="pr-venn__t" y="25">
                    {p.name}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

/* ───────── 영역별 짝 막대 ───────── */

/** 트랙 순서가 서로 반대라 상대의 다른 트랙과 짝지었을 때 그 트랙이 몇째인지 */
const swapped = (r: AreaRow) => (r.theirs?.slot && r.key !== `t${r.theirs.slot}` ? `제${r.theirs.slot}트랙` : "");
const trackText = (r: AreaRow): string[] => {
  const [m, t] = [r.mine?.track, r.theirs?.track];
  if (!m && !t) return [];
  if (m === t) return swapped(r) ? [m!, `상대는 ${swapped(r)}`] : [m!];
  return [`나 ${m ?? "미선택"}`, `상대 ${t ?? "미선택"}${swapped(r) ? ` (${swapped(r)})` : ""}`];
};
const sideText = (s: AreaSide | null) => (s ? `${s.track ? `${s.track} ` : ""}${s.have}${s.need !== undefined ? ` / 기준 ${s.need}` : ""}학점` : "없음");

export function AreaPairs({ rows }: { rows: AreaRow[] }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.mine, r.theirs]).flatMap((s) => (s ? [s.have, s.need ?? 0] : [])));
  const at = (v: number) => `${(v / max) * 100}%`;
  const bar = (who: "me" | "you", s: AreaSide | null) => (
    <div className="pr-ab" aria-hidden="true">
      <span className="pr-ab__who">{who === "me" ? "나" : "상대"}</span>
      <span className="pr-ab__line">
        {s?.need !== undefined && <i className="pr-ab__rail" style={{ width: at(s.need) }} />}
        {s && s.have > 0 && <i className={`pr-ab__bar pr-b--${who}`} style={{ width: at(s.have) }} />}
        {s?.need !== undefined && <i className="pr-ab__need" style={{ left: at(s.need) }} />}
      </span>
      <span className={`pr-ab__v ${s?.need !== undefined && s.have < s.need ? "is-lack" : ""}`}>
        {s ? (
          <>
            <b>{s.have}</b>
            {s.need !== undefined && ` / ${s.need}`}
          </>
        ) : (
          "없음"
        )}
      </span>
    </div>
  );
  return (
    <ul className="pr-areas">
      {rows.map((r) => {
        const names = trackText(r);
        return (
          <li key={r.key}>
            <p className="pr-areas__name">
              <b>{r.label}</b>
              {names.map((n) => (
                <span key={n}>
                  <CourseName name={n} />
                </span>
              ))}
            </p>
            <div role="img" aria-label={`${r.label}. 나 ${sideText(r.mine)}, 상대 ${sideText(r.theirs)}`}>
              {bar("me", r.mine)}
              {bar("you", r.theirs)}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* ───────── 누적 학점 두 선 ───────── */

function LinesSvg({ mine, theirs, count, width }: { mine: LineSide; theirs: LineSide; count: number; width: number }) {
  const w = Math.max(230, Math.min(720, width));
  // 폭이 넓을수록 높게 그려 곁의 영역별 학점과 높이를 맞춘다
  const [left, right, top, base] = [44, w - 4, 34, Math.round(Math.max(200, Math.min(350, w * 0.78)))];
  const yTop = Math.max(mine.need, theirs.need, ...mine.values, ...theirs.values, 1);
  const slot = (right - left) / count;
  const x = (i: number) => r1(left + slot * (i + 0.5));
  const y = (v: number) => r1(base - (v / yTop) * (base - top));
  // 세 자리 숫자가 서로 붙으면 끝 학기를 기준으로 한 칸 걸러 적는다
  const every = slot >= 28 ? 1 : 2;
  const shown = (i: number) => (count - 1 - i) % every === 0;
  const path = (values: number[], from: number, to: number) =>
    values
      .slice(from, to + 1)
      .map((v, k) => `${k ? "L" : "M"}${x(from + k)} ${y(v)}`)
      .join("");
  const line = (who: "me" | "you", s: LineSide) => (
    <g className={`pr-l--${who}`}>
      {/* 휴학이 낀 자리. 두 사람이 같은 때 쉬었으면 조금 비켜 긋는다 */}
      {s.rests.map((i) => {
        const at = r1(left + slot * i + (who === "me" ? -2 : 2));
        return <line key={i} className="pr-lines__rest" x1={at} x2={at} y1={y(yTop)} y2={base} />;
      })}
      <path d={path(s.values, 0, s.now)} />
      {s.values.length - 1 > s.now && <path className="is-plan" d={path(s.values, s.now, s.values.length - 1)} />}
      {s.values.map((v, i) => (
        <circle key={i} className={i > s.now ? "is-plan" : undefined} cx={x(i)} cy={y(v)} r={who === "you" ? 6 : 4.5} />
      ))}
    </g>
  );
  const sameNeed = mine.need === theirs.need;
  const ticks = [50, 100].filter((v) => yTop - v > 14);
  const words = (name: string, s: LineSide) =>
    `${name} ${s.values.map((v, i) => `${shortTerm(i)} ${v}`).join(", ")}. ${s.rests.length ? `${s.rests.map((i) => `${shortTerm(i)} 앞`).join(", ")}에 휴학. ` : ""}졸업 기준 ${s.need}학점.`;
  const row = (who: "me" | "you", s: LineSide, yAt: number) => (
    <g className={`pr-l--${who}`}>
      <circle className="pr-lines__sw" cx="4.5" cy={yAt - 4.5} r="4.5" />
      <text className="c-x" x="14" y={yAt}>
        {who === "me" ? "나" : "상대"}
      </text>
      {Array.from({ length: count }, (_, i) =>
        shown(i) ? (
          <text key={i} className={`c-num ${s.values[i] === undefined ? "c-z" : i === s.now ? "c-v c-b" : "c-v"}`} x={x(i)} y={yAt} textAnchor="middle">
            {s.values[i] ?? "–"}
          </text>
        ) : null,
      )}
    </g>
  );
  return (
    <svg width={w} height={base + 74} viewBox={`0 0 ${w} ${base + 74}`} role="img" aria-label={`학기별 누적 학점. ${words("나", mine)} ${words("상대", theirs)}`}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={left} x2={right} y1={y(v)} y2={y(v)} className="c-grid" />
          <text x={left - 7} y={y(v) + 4.5} textAnchor="end" className="c-t c-num">
            {v}
          </text>
        </g>
      ))}
      <line x1={left} x2={right} y1={base} y2={base} className="c-axis" />
      {[...new Set([mine.need, theirs.need])].map((v) => (
        <line key={v} x1={left} x2={right} y1={y(v)} y2={y(v)} className="c-refline" />
      ))}
      {sameNeed ? (
        <text x={left + 2} y={y(mine.need) - 8} className="c-ref c-num">
          졸업 기준 {mine.need}학점
        </text>
      ) : (
        <text x={left + 2} y={y(yTop) - 8} className="c-ref c-num">
          졸업 기준 나 {mine.need} · 상대 {theirs.need}학점
        </text>
      )}
      {/* 상대 선은 굵고 옅게 깔고 내 선은 가늘게 얹는다. 두 선이 겹쳐도 둘 다 보인다 */}
      {line("you", theirs)}
      {line("me", mine)}
      {Array.from({ length: count }, (_, i) =>
        shown(i) ? (
          <text key={i} x={x(i)} y={base + 19} textAnchor="middle" className="c-t c-num">
            {i < 8 ? shortTerm(i) : `초${i - 7}`}
          </text>
        ) : null,
      )}
      {row("me", mine, base + 43)}
      {row("you", theirs, base + 65)}
    </svg>
  );
}

/** 학기마다 쌓인 학점 두 선. 아래 두 줄이 같은 숫자를 적은 표이고 색 설명을 겸한다. 계획은 점선이다 */
export function PairLines({ mine, theirs, count }: { mine: LineSide; theirs: LineSide; count: number }) {
  const [ref, width] = useWidth();
  return (
    <div ref={ref} className="pr-lines">
      {width > 0 && <LinesSvg mine={mine} theirs={theirs} count={count} width={width} />}
    </div>
  );
}
