// 로드맵 화면의 길 그림. 입학에서 졸업까지 학기마다 한 지점을 놓고 구불구불한 길로 잇는다.
// 넓은 화면은 왼쪽에서 오른쪽으로 간다: 학년이 한 칸이고 길 위에 1학기, 길 아래에 2학기 과목이 놓인다.
// 좁은 화면은 위에서 아래로 간다: 길이 왼쪽에 있고 과목이 오른쪽에 놓인다.
// 지나온 길과 지금 학기까지는 남색, 남은 길은 옅은 색이다. 길은 장식이고 같은 내용이 학기 목록(ol)에 글자로 있다.
import { Fragment, useLayoutEffect, useRef, useState } from "react";
import type { Road, RoadStop } from "../lib/roadmapData";
import { TERM_STATE_LABEL } from "../lib/chartData";
import { Icon } from "../ui/icons";

/** 이 폭부터 길을 가로로 놓는다 (길이 놓인 칸의 폭) */
const WIDE = 820;

interface Pt {
  x: number;
  y: number;
}

/** 두 지점 사이의 길. 가로 길이면 옆으로 나가 내려가고(또는 올라가고) 다시 옆으로, 세로 길이면 아래로 나가 옆으로 꺾고 다시 아래로 간다 */
function bend(a: Pt, b: Pt, across: boolean): string {
  if (across) {
    const m = (a.x + b.x) / 2;
    const s = Math.sign(b.y - a.y);
    if (s === 0) return `H${b.x}`;
    const r = Math.min(30, Math.abs(b.y - a.y) / 2, (b.x - a.x) / 2);
    const [f1, f2] = s > 0 ? [1, 0] : [0, 1];
    return `H${m - r}A${r} ${r} 0 0 ${f1} ${m} ${a.y + s * r}V${b.y - s * r}A${r} ${r} 0 0 ${f2} ${m + r} ${b.y}H${b.x}`;
  }
  const m = (a.y + b.y) / 2;
  const s = Math.sign(b.x - a.x);
  if (s === 0) return `V${b.y}`;
  const r = Math.min(22, Math.abs(b.x - a.x) / 2, (b.y - a.y) / 2);
  const [f1, f2] = s > 0 ? [0, 1] : [1, 0];
  return `V${m - r}A${r} ${r} 0 0 ${f1} ${a.x + s * r} ${m}H${b.x - s * r}A${r} ${r} 0 0 ${f2} ${b.x} ${m + r}V${b.y}`;
}

/** 길 한 벌: 남은 길을 끝까지 깔고 그 위에 지나온 길을 지금 학기까지 덮는다 */
function RoadLines({ start, pts, end, now, across, width }: { start: Pt; pts: Pt[]; end: Pt; now: number; across: boolean; width: number }) {
  const path = (list: Pt[]) => list.reduce((d, p, i) => (i === 0 ? `M${p.x} ${p.y}` : d + bend(list[i - 1]!, p, across)), "");
  const all = path([start, ...pts, end]);
  const past = path([start, ...pts.slice(0, now + 1)]);
  return (
    <>
      <path className="rd-line rd-line--left" d={all} strokeWidth={width} />
      <path className="rd-line rd-line--past" d={past} strokeWidth={width} />
      <path className="rd-dash" d={all} />
    </>
  );
}

function Pin({ p, stop }: { p: Pt; stop: RoadStop }) {
  const kind = stop.state === "done" ? "done" : stop.state === "now" ? "now" : "left";
  return (
    <g className={`rd-pin is-${kind}`}>
      {kind === "now" && <circle className="rd-pin__ring" cx={p.x} cy={p.y} r="25" />}
      <circle cx={p.x} cy={p.y} r="19" />
      <text x={p.x} y={p.y + 4.5} textAnchor="middle">
        {stop.tiny}
      </text>
    </g>
  );
}

/** 학기 한 칸. 길 옆에 놓이는 과목 목록 */
function StopCard({ stop }: { stop: RoadStop }) {
  const grade = stop.extra ? stop.label : `${Math.floor(stop.index / 2) + 1}학년 ${(stop.index % 2) + 1}학기`;
  return (
    <div className={`rd-card is-${stop.state}`}>
      <div className="rd-card__hd">
        <b>{grade}</b>
        <span className="rd-card__state">{TERM_STATE_LABEL[stop.state]}</span>
        <span className="rd-card__cr">
          <b>{stop.total}</b>학점
        </span>
      </div>
      {stop.groups.length > 0 ? (
        <ul className="rd-card__list">
          {stop.groups.map((g) => (
            <li key={g.area} className={`rd-g rd-g--${g.area}`}>
              <span className="rd-g__name">{g.label}</span>
              <span className="rd-g__items">
                {g.bars.map((b, i) => (
                  <Fragment key={b.id}>
                    {i > 0 && <span className="rd-dot"> · </span>}
                    {b.name}
                    {b.id.startsWith("free") ? ` ${b.credits}학점` : ""}
                  </Fragment>
                ))}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rd-card__none">{stop.state === "done" ? "이수 과목 없음" : "배정 과목 없음"}</p>
      )}
      {stop.marks.length > 0 && (
        <ul className="rd-card__marks">
          {stop.marks.map((m) => (
            <li key={m.key}>
              <Icon name="check" />
              {m.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const sameTops = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);

export function RoadPath({ road, entry }: { road: Road; entry: string }) {
  const { stops, grad, split } = road;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // 세로 길의 지점 높이는 과목 수에 따라 달라서 놓인 뒤에 잰다. 마지막 값은 졸업 지점이다.
  const [tops, setTops] = useState<number[]>([]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      setWidth(Math.floor(el.getBoundingClientRect().width));
      const next = [...el.querySelectorAll<HTMLElement>("[data-stop]")].map((li) => li.offsetTop);
      setTops((prev) => (sameTops(prev, next) ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [stops, width]);

  const across = width >= WIDE;
  const now = Math.max(
    0,
    stops.findIndex((s) => s.state === "now"),
  );
  const goal = grad ? (
    <>
      <span>졸업 예정</span>
      <b>{grad}</b>
    </>
  ) : (
    <>
      <span>졸업 기준 {split.need}학점</span>
      <b className="is-lack">{split.lack > 0 ? `${split.lack}학점 부족` : `미충족 ${road.lackCount}건`}</b>
    </>
  );

  if (across) {
    const cols = Math.ceil(stops.length / 2);
    const colW = width / cols;
    const H = 176;
    const [yT, yB] = [46, 130];
    const pts = stops.map((s) => ({ x: Math.round(colW * (Math.floor(s.index / 2) + (s.index % 2 ? 0.7 : 0.25))), y: s.index % 2 ? yB : yT }));
    const last = pts[pts.length - 1]!;
    const end = { x: width - 26, y: last.y };
    return (
      <div ref={box} className="rd rd--wide" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {Array.from({ length: cols }, (_, c) => {
          const two = stops.slice(c * 2, c * 2 + 2);
          return (
            <div key={c} className={`rd-year rd-year--${Math.min(c, 4)}`} style={{ gridColumn: c + 1, gridRow: 1 }}>
              <b>{two[0]?.extra ? "초과학기" : `${c + 1}학년`}</b>
              <span>{two.reduce((acc, t) => acc + t.total, 0)}학점</span>
            </div>
          );
        })}
        <svg className="rd-svg" style={{ gridRow: 3 }} width={width} height={H} viewBox={`0 0 ${width} ${H}`} aria-hidden="true" focusable="false">
          {pts.map((p, i) => (
            <path key={i} className={`rd-stem ${i <= now ? "is-past" : ""}`} d={i % 2 ? `M${p.x} ${p.y}V${H}` : `M${p.x} 0V${p.y}`} />
          ))}
          <RoadLines start={{ x: 0, y: yT }} pts={pts} end={end} now={now} across width={30} />
          {pts.map((p, i) => (
            <Fragment key={i}>
              <Pin p={p} stop={stops[i]!} />
              <text className="rd-sum" x={p.x} y={i % 2 ? p.y - 32 : p.y + 42} textAnchor="middle">
                누적 {stops[i]!.cumulative}
              </text>
            </Fragment>
          ))}
          <text className="rd-end" x="2" y="18">
            입학
          </text>
          <g className={`rd-goal ${grad ? "is-on" : ""}`} transform={`translate(${end.x} ${end.y})`}>
            <circle r="24" />
            <path transform="translate(-12 -12)" d="M3 3H12.382C12.7607 3 13.107 3.214 13.2764 3.55279L14 5H20C20.5523 5 21 5.44772 21 6V17C21 17.5523 20.5523 18 20 18H13.618C13.2393 18 12.893 17.786 12.7236 17.4472L12 16H5V22H3V3Z" />
          </g>
        </svg>
        <ol className="rd-stops">
          {stops.map((s) => (
            <li key={s.index} data-stop style={{ gridColumn: Math.floor(s.index / 2) + 1, gridRow: s.index % 2 ? 4 : 2 }}>
              <StopCard stop={s} />
            </li>
          ))}
        </ol>
        <p className="rd-finish" style={{ gridRow: 5 }}>
          {goal}
        </p>
      </div>
    );
  }

  // 세로 길. 지점이 왼쪽과 오른쪽을 오가며 내려간다.
  const [xl, xr] = [24, 66];
  const pts = stops.map((_, i) => ({ x: i % 2 ? xl : xr, y: (tops[i] ?? 0) + 25 }));
  const goalTop = tops[stops.length];
  const end = { x: pts.length % 2 ? xl : xr, y: (goalTop ?? 0) + 25 };
  const ready = width > 0 && goalTop !== undefined;
  return (
    <div ref={box} className="rd rd--tall">
      {ready && (
        <svg className="rd-svg" width="96" height={end.y + 28} viewBox={`0 0 96 ${end.y + 28}`} aria-hidden="true" focusable="false">
          {[...pts, end].map((p, i) => (
            <path key={i} className={`rd-stem ${i <= now ? "is-past" : ""}`} d={`M${p.x} ${p.y}H96`} />
          ))}
          <RoadLines start={{ x: pts[0]!.x, y: 0 }} pts={pts} end={end} now={now} across={false} width={28} />
          {pts.map((p, i) => (
            <Pin key={i} p={p} stop={stops[i]!} />
          ))}
          <g className={`rd-goal ${grad ? "is-on" : ""}`} transform={`translate(${end.x} ${end.y})`}>
            <circle r="22" />
            <path transform="translate(-11 -11) scale(0.92)" d="M3 3H12.382C12.7607 3 13.107 3.214 13.2764 3.55279L14 5H20C20.5523 5 21 5.44772 21 6V17C21 17.5523 20.5523 18 20 18H13.618C13.2393 18 12.893 17.786 12.7236 17.4472L12 16H5V22H3V3Z" />
          </g>
        </svg>
      )}
      <p className="rd-start">{entry} 입학</p>
      <ol className="rd-stops">
        {stops.map((s) => (
          <li key={s.index} data-stop>
            <StopCard stop={s} />
          </li>
        ))}
      </ol>
      <p className="rd-finish" data-stop>
        {goal}
      </p>
    </div>
  );
}
