// 로드맵 화면의 이수체계도. 입학에서 나온 줄기(교양과 일반선택)에서 제1트랙과 제2트랙이 갈라지고 졸업에서 다시 만난다.
// 트랙은 그 트랙의 첫 전공 과목을 듣는 학기 바로 앞에서 갈라진다. 트랙이 하나면 가지도 하나다.
// 넓은 화면은 왼쪽에서 오른쪽으로, 좁은 화면은 위에서 아래로 흐른다. 선은 놓인 상자의 자리를 재서 그리고, 같은 내용이 상자에 글자로 있다.
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { AREA_LABEL, type AreaKey, type Road, type RoadBar, type RoadStop } from "../lib/roadmapData";
import { TERM_STATE_LABEL } from "../lib/chartData";
import { AWAY_LABEL, REST_LABEL, restText } from "../lib/termPlan";
import { Icon } from "../ui/icons";
import { usePrinting } from "../ui/kit";
import { CourseName } from "../ui/words";

/** 가로 그림에서 입학 칸과 졸업 칸의 폭 */
const ENDS = [46, 72] as const;
/** 가로로 놓을 때 한 학기 칸의 최소 폭. 이보다 좁으면 「커뮤니케이션」 같은 낱말이 중간에서 끊긴다 */
const MIN_COL = 84;

/** 그림이 놓인 칸의 폭과 학기 수로 방향과 상자 사이의 틈을 정한다. 칸이 모자라면 위에서 아래로 놓는다 */
function fit(w: number, n: number): { across: boolean; gap: number } {
  const col = (gap: number) => (w - ENDS[0] - ENDS[1] - gap * (n + 1)) / n;
  return { across: col(14) >= MIN_COL, gap: col(20) >= 100 ? 20 : 14 };
}

/** 가로 종이의 첫 쪽에서 그림이 들어가는 자리 (road.css의 zoom과 같은 값) */
const PAPER = { w: 1000, h: 560 };
/** 종이에 찍을 폭. 넓으면 낮아지고 좁으면 높아지므로 가장 크게 찍히는 폭을 재어 고른다 */
function paperWidth(el: HTMLElement, n: number): number {
  const min = ENDS[0] + ENDS[1] + 14 * (n + 1) + MIN_COL * n;
  const size = (w: number) => {
    el.style.setProperty("--rf-w", `${w}`);
    return Math.min(PAPER.w / w, PAPER.h / el.offsetHeight);
  };
  const best = Array.from({ length: 10 }, (_, i) => min + i * 50)
    .map((w) => ({ w, size: size(w) }))
    .reduce((a, b) => (b.size > a.size ? b : a)).w;
  el.style.setProperty("--rf-w", `${best}`);
  return best;
}

type LaneKey = "t1" | "trunk" | "t2";
interface Box {
  area: AreaKey;
  /** 줄기에서는 교양과 일반선택을 이름으로 가른다. 가지는 이름이 줄 이름과 같아서 비운다 */
  title?: string;
  bars: RoadBar[];
}
interface Lane {
  key: LaneKey;
  name: string;
  note?: string;
  have: number;
  need?: number;
  /** 학기마다 놓인 상자 */
  cells: Box[][];
  /** 이 줄의 요건이 채워지는 학기와 그때 붙이는 말 */
  met: Map<number, string>;
}

const STATES = ["done", "now", "plan"] as const;
/** 과목을 아직 담지 않은 계절학기는 이름만 적는다 */
const seasonText = (s: NonNullable<RoadStop["season"]>) => (s.credits > 0 ? `${s.name} ${s.credits}학점` : s.name);

/** 상자 색과 모양의 뜻. 이수체계도와 영역별 표가 같이 쓴다. 색은 영역이고 진하기와 테두리는 학기의 상태다 */
export function RoadKey({ road, marks }: { road: Road; marks?: boolean }) {
  return (
    <div className="rd-key">
      <ul aria-label="상자 색">
        {road.areas.map((a) => (
          <li key={a.key} className={`rd-g--${a.key}`}>
            <i aria-hidden="true" />
            {AREA_LABEL[a.key]}
          </li>
        ))}
      </ul>
      <ul aria-label="상자 모양">
        {STATES.filter((state) => road.stops.some((s) => s.state === state)).map((state) => (
          <li key={state}>
            <i className={`is-box is-${state}`} aria-hidden="true" />
            {TERM_STATE_LABEL[state]}
          </li>
        ))}
        {marks && (
          <li className="only-w">
            <i className="is-mark" aria-hidden="true" />
            졸업요건 충족
          </li>
        )}
      </ul>
    </div>
  );
}

/** 이수체계도를 읽는 법. 그 로드맵에 있는 선만 말한다 */
export const flowLead = (road: Road) => {
  const [a, b] = [road.areas.some((x) => x.key === "t1"), road.areas.some((x) => x.key === "t2")];
  return `입학부터 졸업까지 학기마다 듣는 과목입니다. ${a ? "파란 선은 제1트랙, " : ""}${b ? "보라 선은 제2트랙, " : ""}가운데 선은 교양과 일반선택입니다.`;
};

function lanesOf(road: Road): Lane[] {
  const n = road.stops.length;
  const area = (key: AreaKey) => road.areas.find((a) => a.key === key);
  const barsAt = (key: AreaKey, i: number): RoadBar[] => area(key)?.lanes.flatMap((l) => l.cells[i] ?? []) ?? [];
  const boxes = (keys: AreaKey[], named: boolean) =>
    Array.from({ length: n }, (_, i) =>
      keys.flatMap((key): Box[] => {
        const bars = barsAt(key, i);
        return bars.length ? [{ area: key, title: named ? area(key)?.label : undefined, bars }] : [];
      }),
    );
  const at = (key: string) => road.marks.find((m) => m.key === key)?.semester;
  const track = (key: "t1" | "t2"): Lane[] => {
    const a = area(key);
    if (!a) return [];
    const done = at(key);
    return [{ key, name: a.label, note: a.note, have: a.have, need: a.need, cells: boxes([key], false), met: new Map(done === undefined ? [] : [[done, "전공 충족"]]) }];
  };
  const [basic, field] = [at("liberal"), at("area")];
  const lib = basic === undefined || field === undefined ? undefined : Math.max(basic, field);
  const trunk: Lane = {
    key: "trunk",
    name: "교양 · 일반선택",
    have: (area("lib")?.have ?? 0) + (area("gen")?.have ?? 0),
    cells: boxes(["lib", "gen"], true),
    met: new Map(lib === undefined ? [] : [[lib, "교양 충족"]]),
  };
  return [...track("t1"), trunk, ...track("t2")];
}

/** 가지가 갈라지는 학기. 그 트랙의 첫 전공을 듣는 학기이고, 아직 전공을 담지 않았으면 다음 학기로 그린다 */
function forkOf(lane: Lane, now: number): number {
  const first = lane.cells.findIndex((c) => c.length > 0);
  return first < 0 ? Math.min(now + 1, lane.cells.length - 1) : first;
}

interface Pt {
  x: number;
  y: number;
}
/** 꺾이는 곳을 원호로 둥글린 꺾은선 */
function poly(pts: Pt[], r: number): string {
  return pts.reduce((d, p, i) => {
    if (i === 0) return `M${p.x} ${p.y}`;
    const [a, b] = [pts[i - 1]!, pts[i + 1]];
    if (!b) return `${d}L${p.x} ${p.y}`;
    /** 꺾이는 점에서 q 쪽으로 둥글기의 part만큼 간 곳 */
    const toward = (q: Pt, part = 1) => {
      const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const k = (Math.min(r, len / 2) / len) * part;
      return `${p.x + (q.x - p.x) * k} ${p.y + (q.y - p.y) * k}`;
    };
    // 0.448은 사분원에 맞는 조절점의 자리다
    return `${d}L${toward(a)}C${toward(a, 0.448)} ${toward(b, 0.448)} ${toward(b)}`;
  }, "");
}

/** 3px 선의 가장자리가 화면의 점에 맞아 흐려지지 않게 자리를 반 칸에 맞춘다 */
const snap = (v: number) => Math.floor(v) + 0.5;

/** 재어 둔 자리. main은 학기가 흐르는 방향, cross는 줄이 늘어선 방향이다 */
interface Places {
  w: number;
  h: number;
  /** 학기 사이의 틈. gaps[i]는 i번째 학기 앞, 마지막 값은 끝 학기 뒤 */
  gaps: number[];
  lanes: number[];
  start: number;
  end: number;
  /** 가로 그림의 줄 높이. 종이에서도 줄이 이 높이를 지켜야 선이 상자 가운데로 지난다 */
  rows: string;
}

/** over: 모든 학기를 마쳤다. 졸업까지 지나온 선으로 긋는다. turn: 갈라지고 만나는 모서리의 둥글기 */
function Lines({ lanes, places, now, over, across, turn }: { lanes: Lane[]; places: Places; now: number; over: boolean; across: boolean; turn: number }) {
  const { gaps, start, end } = places;
  const n = gaps.length - 1;
  const at = (main: number, cross: number): Pt => (across ? { x: main, y: cross } : { x: cross, y: main });
  const mid = places.lanes[lanes.findIndex((l) => l.key === "trunk")]!;
  const forks = new Set<number>();
  // 지나온 가지가 끝나는 곳. 마지막 학기까지 왔으면 둥근 모서리가 시작되는 앞에서 멈춘다
  const edge = gaps[now + 1]! - (now + 1 === n ? turn : 0);
  const branch = lanes.flatMap((l, i) => {
    if (l.key === "trunk") return [];
    const from = forkOf(l, now);
    forks.add(from);
    const c = places.lanes[i]!;
    const [a, z] = [gaps[from]!, gaps[n]!];
    const all = poly([at(a, mid), at(a, c), at(z, c), at(z, mid)], turn);
    const past = over ? all : from <= now ? poly([at(a, mid), at(a, c), at(edge, c)], turn) : null;
    return [{ key: l.key, all, past }];
  });
  return (
    <svg className="rf-svg" width={places.w} height={places.h} viewBox={`0 0 ${places.w} ${places.h}`} aria-hidden="true" focusable="false">
      <path className="rf-line rf-line--trunk is-left" d={poly([at(start, mid), at(end, mid)], 0)} />
      {branch.map((b) => (
        <path key={b.key} className={`rf-line rf-line--${b.key} is-left`} d={b.all} />
      ))}
      <path className="rf-line rf-line--trunk" d={poly([at(start, mid), at(over ? end : gaps[now + 1]!, mid)], 0)} />
      {branch.map((b) => b.past && <path key={b.key} className={`rf-line rf-line--${b.key}`} d={b.past} />)}
      {[...forks, n].map((i) => {
        const p = at(gaps[i]!, mid);
        return <circle key={i} className={`rf-fork ${over || i <= now ? "" : "is-left"}`} cx={p.x} cy={p.y} r="5" />;
      })}
    </svg>
  );
}

const longName = (s: RoadStop) => (s.extra ? s.label : `${Math.floor(s.index / 2) + 1}학년 ${(s.index % 2) + 1}학기`);

/** 쉬는 동안의 달력. 「2028-1 ~ 2028-2」 */
function restSpan(s: RoadStop, n: number): string {
  const back = s.year * 2 + s.term - 1;
  const [from, to] = [back - n, back - 1].map((x) => `${Math.floor(x / 2)}-${(x % 2) + 1}`);
  return n === 1 ? to! : `${from} ~ ${to}`;
}

/** 한 학기, 한 줄에 놓인 상자들과 충족 표시. 충족은 상자 바로 아래에 붙고 상자의 가운데(선의 자리)를 밀지 않는다 */
function Cell({ lane, stop, showNone }: { lane: Lane; stop: RoadStop; showNone: boolean }) {
  const boxes = lane.cells[stop.index]!;
  const met = lane.met.get(stop.index);
  return (
    <div className="rf-stack">
      {boxes.map((b) => (
        <div key={b.area} className={`rf-box rd-g--${b.area} is-${stop.state}`}>
          {b.title && <b>{b.title}</b>}
          <ul>
            {b.bars.map((c) => (
              <li key={c.id}>{c.id.startsWith("free") ? `${c.name} ${c.credits}학점` : <CourseName name={c.name} />}</li>
            ))}
          </ul>
        </div>
      ))}
      {showNone && <p className="rf-none">과목 없음</p>}
      {met && (
        <p className={`rf-met rd-g--${lane.key === "trunk" ? "lib" : lane.key}`}>
          <Icon name="check" />
          {met}
        </p>
      )}
    </div>
  );
}

/** 줄 이름. hidden이면 이름은 읽어 주기만 한다 (세로 그림은 이름을 위에 붙는 줄에 따로 둔다) */
function LaneName({ lane, hidden }: { lane: Lane; hidden?: boolean }) {
  return (
    <>
      <b className={hidden ? "sr" : `rd-g--${lane.key}`}>{lane.name}</b>
      {lane.note && (
        <span className="rf-track">
          <CourseName name={lane.note} />
        </span>
      )}
      <span className={`rf-cr ${lane.need !== undefined && lane.have < lane.need ? "is-lack" : ""}`}>
        {lane.have}
        {lane.need !== undefined && ` / ${lane.need}`}학점
      </span>
    </>
  );
}

export function RoadFlow({ road }: { road: Road }) {
  const { stops, grad, split, lackCount } = road;
  const lanes = lanesOf(road);
  const n = stops.length;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [places, setPlaces] = useState<Places | null>(null);
  // 종이에는 화면 폭과 상관없이 가로 그림을 찍고 줄 사이를 줄인다. 쪽을 나누기 전에 다시 재야 해서 화면에 잠깐 놓는다
  const paper = usePrinting();
  const { across, gap } = paper ? { across: true, gap: 14 } : fit(width, n);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      // 인쇄는 화면에서 잰 그림을 그대로 줄여 찍는다 (road.css)
      if (window.matchMedia("print").matches) return;
      const w = paper ? paperWidth(el, n) : Math.floor(el.getBoundingClientRect().width);
      setWidth(w);
      const { across: wide, gap: between } = paper ? { across, gap } : fit(w, n);
      const of = (sel: string) => [...el.querySelectorAll<HTMLElement>(sel)];
      const o = el.getBoundingClientRect();
      /** 그림 왼쪽 위에서 잰 처음과 끝. along이면 가로로 잰다 */
      const span = (e: HTMLElement, along: boolean): [number, number] => {
        const r = e.getBoundingClientRect();
        return along ? [r.left - o.left, r.right - o.left] : [r.top - o.top, r.bottom - o.top];
      };
      const center = (e: HTMLElement, along: boolean) => (span(e, along)[0] + span(e, along)[1]) / 2;
      const terms = of("[data-term]").map((e) => span(e, wide));
      const laneEls = of("[data-lane]");
      const [first, last] = [el.querySelector<HTMLElement>("[data-start]"), el.querySelector<HTMLElement>("[data-end]")];
      if (!terms.length || !first || !last || !laneEls.length) return;
      const start = center(first, wide);
      const end = center(last, wide);
      // 틈은 앞 학기 칸의 끝과 다음 학기 칸의 처음 사이 한가운데다. 세로일 때는 다음 학기 이름 줄 바로 위다 (road.css의 줄 사이 28px).
      const half = wide ? between / 2 : 14;
      const next: Places = {
        w,
        h: el.offsetHeight,
        gaps: [...terms.map(([a]) => a - half), wide ? terms[terms.length - 1]![1] + half : span(last, false)[0] - half].map(snap),
        lanes: laneEls.map((e) => snap(center(e, !wide))),
        start: snap(start),
        end: snap(end),
        rows: getComputedStyle(el).gridTemplateRows,
      };
      setPlaces((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // 글꼴이 늦게 뜨면 그림 크기는 그대로여도 상자의 자리가 달라질 수 있다
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [road, n, across, gap, paper]);

  // 지나온 곳의 끝. 졸업한 로드맵은 「지금」이 없어서 마지막 학기까지 지나온 것이다
  const now = stops.reduce((acc, s) => (s.state === "plan" ? acc : s.index), 0);
  const over = stops.every((s) => s.state === "done");
  const none = (l: Lane, s: RoadStop) => l.key === "trunk" && s.total === 0;
  /** 이름이 놓이는 칸. 위로 가는 가지는 줄기의 이름 자리를, 아래로 가는 가지는 제 이름 자리를 지난다. 이름은 가지의 왼쪽까지만 쓰고, 첫 학기부터 갈라지면 가지의 오른쪽에 둔다 */
  const nameSpan = (key: LaneKey): string => {
    const cut = lanes.find((l) => l.key === (key === "t2" ? "t2" : "t1"));
    if (!cut || (key === "t1" && !paper)) return "1 / -1";
    const from = forkOf(cut, now);
    return from === 0 ? "2 / -1" : `1 / ${from + 2}`;
  };
  const start = (
    <p className="rf-end is-on" data-start>
      입학
    </p>
  );
  const end = (
    <div className={`rf-end ${lackCount === 0 ? "is-on" : ""}`} data-end>
      졸업
      <span className={`rf-goal ${lackCount === 0 ? "" : "is-lack"}`}>{lackCount === 0 ? (grad ?? "요건 충족") : split.lack > 0 ? `${split.lack}학점 부족` : `미충족 ${lackCount}건`}</span>
    </div>
  );
  // 가로에서는 틈의 절반에서 꺾임이 끝나야 선이 상자에 곧게 들어간다
  const turn = across ? gap / 2 + 1 : 12;
  const lines = places && places.gaps.length === n + 1 && places.lanes.length === lanes.length && <Lines lanes={lanes} places={places} now={now} over={over} across={across} turn={turn} />;

  if (across) {
    const years = Array.from({ length: Math.ceil(n / 2) }, (_, c) => stops.slice(c * 2, c * 2 + 2));
    return (
      <div ref={box} className={`rf rf--wide ${gap < 20 ? "rf--tight" : ""} ${paper ? "rf--paper" : ""}`} style={{ gridTemplateColumns: `${ENDS[0]}px repeat(${n}, minmax(0, 1fr)) ${ENDS[1]}px`, columnGap: gap, "--rf-gap": `${gap}px`, "--rf-w": width, "--rf-h": places?.h, "--rf-rows": places?.rows } as CSSProperties}>
        {!over && <i className="rf-now" style={{ gridColumn: now + 2, gridRow: `2 / ${lanes.length * 2 + 4}` }} aria-hidden="true" />}
        {lines}
        {years.map((two, c) => (
          <p key={c} className="rf-year" style={{ gridColumn: `${c * 2 + 2} / span ${two.length}`, gridRow: 1 }}>
            {two[0]?.extra ? "초과학기" : `${c + 1}학년`}
          </p>
        ))}
        {stops.map((s) => (
          <p key={s.index} data-term className={`rf-term ${s.state === "now" ? "is-now" : ""}`} style={{ gridColumn: s.index + 2, gridRow: 2 }}>
            <b>{s.short}</b> {TERM_STATE_LABEL[s.state]}
            {s.rest && <small>{` ${s.rest.then ? "휴학" : REST_LABEL[s.rest.kind]} ${s.rest.n}개\u00A0학기\u00A0뒤`}</small>}
            {s.away && <small> {AWAY_LABEL[s.away.kind]}</small>}
            {s.season && <small> {seasonText(s.season)}</small>}
          </p>
        ))}
        {lanes.map((l, i) => (
          <section key={l.key} className="rf-lane" aria-label={l.name}>
            <i className="rf-rule" style={{ gridRow: i * 2 + 3 }} aria-hidden="true" />
            <p className="rf-name" style={{ gridColumn: nameSpan(l.key), gridRow: i * 2 + (paper && l.key !== "trunk" && forkOf(l, now) > 0 ? 4 : 3) }}>
              <LaneName lane={l} />
            </p>
            {l.key === "trunk" && (
              <div className="rf-at" style={{ gridColumn: 1, gridRow: i * 2 + 4 }}>
                {start}
              </div>
            )}
            {/* 줄의 한가운데를 재는 자리. 줄 높이는 과목이 가장 많은 학기가 정한다 */}
            <i data-lane style={{ gridColumn: 1, gridRow: i * 2 + 4 }} aria-hidden="true" />
            {stops.map((s) => (
              <div key={s.index} className="rf-cell" style={{ gridColumn: s.index + 2, gridRow: i * 2 + 4 }}>
                {(l.cells[s.index]!.length > 0 || none(l, s)) && <span className="sr">{longName(s)}</span>}
                <Cell lane={l} stop={s} showNone={none(l, s)} />
              </div>
            ))}
            {l.key === "trunk" && (
              <div className="rf-at" style={{ gridColumn: n + 2, gridRow: i * 2 + 4 }}>
                {end}
              </div>
            )}
          </section>
        ))}
        {stops.map((s) => (
          <p key={s.index} className="rf-sum" style={{ gridColumn: s.index + 2, gridRow: lanes.length * 2 + 3 }}>
            <b>{s.total}</b>학점 <span>누적 {s.cumulative}</span>
          </p>
        ))}
      </div>
    );
  }

  const trunkAt = { gridColumn: lanes.findIndex((l) => l.key === "trunk") + 1 };
  return (
    <div ref={box} className="rf rf--tall" style={{ "--rf-n": lanes.length } as CSSProperties}>
      {lines}
      {/* 길게 내려가도 어느 줄인지 보이게 이름 줄은 머리 아래에 붙어 있다 */}
      <div className="rf-heads" aria-hidden="true">
        {lanes.map((l) => (
          <b key={l.key} data-lane className={`rd-g--${l.key}`}>
            {l.name}
          </b>
        ))}
      </div>
      <div className="rf-subs">
        {lanes.map((l) => (
          <p key={l.key} className="rf-name">
            <LaneName lane={l} hidden />
          </p>
        ))}
      </div>
      <div className="rf-tip">
        <div className="rf-at" style={trunkAt}>
          {start}
        </div>
      </div>
      <ol className="rf-rows">
        {stops.map((s) => (
          <li key={s.index} className={`rf-row ${s.state === "now" ? "is-now" : ""}`}>
            {s.rest && (
              <p className="rf-rest">
                <Icon name="pause" />
                <b>{restText(s.rest)}</b>
                <span>{restSpan(s, s.rest.n)}</span>
              </p>
            )}
            <p className="rf-term" data-term>
              <b>{longName(s)}</b> {TERM_STATE_LABEL[s.state]}
              {s.away && ` · ${AWAY_LABEL[s.away.kind]}`}
              {s.season && ` · ${seasonText(s.season)}`}
              <span>
                <b>{s.total}</b>학점
              </span>
            </p>
            {lanes.map((l) => (
              <div key={l.key} className="rf-cell">
                <Cell lane={l} stop={s} showNone={none(l, s)} />
              </div>
            ))}
          </li>
        ))}
      </ol>
      <div className="rf-tip">
        <div className="rf-at" style={trunkAt}>
          {end}
        </div>
      </div>
    </div>
  );
}
