// 로드맵 화면의 이수체계도. 입학에서 나온 줄기(교양과 일반선택)에서 제1트랙과 제2트랙이 갈라지고 졸업에서 다시 만난다.
// 트랙은 그 트랙의 첫 전공 과목을 듣는 학기 바로 앞에서 갈라진다. 트랙이 하나면 가지도 하나다.
// 넓은 화면은 왼쪽에서 오른쪽으로, 좁은 화면은 위에서 아래로 흐른다. 선은 놓인 상자의 자리를 재서 그리고, 같은 내용이 상자에 글자로 있다.
import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { AreaKey, Road, RoadBar, RoadStop } from "../lib/roadmapData";
import { TERM_STATE_LABEL } from "../lib/chartData";
import { Icon } from "../ui/icons";

/** 이 폭부터 왼쪽에서 오른쪽으로 놓는다 (그림이 놓인 칸의 폭) */
const WIDE = 1000;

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

interface Pt {
  x: number;
  y: number;
}
/** 꺾이는 곳을 둥글린 꺾은선 */
function poly(pts: Pt[], r: number): string {
  return pts.reduce((d, p, i) => {
    if (i === 0) return `M${p.x} ${p.y}`;
    const [a, b] = [pts[i - 1]!, pts[i + 1]];
    if (!b) return `${d}L${p.x} ${p.y}`;
    const toward = (q: Pt) => {
      const len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const k = Math.min(r, len / 2) / len;
      return `${p.x + (q.x - p.x) * k} ${p.y + (q.y - p.y) * k}`;
    };
    return `${d}L${toward(a)}Q${p.x} ${p.y} ${toward(b)}`;
  }, "");
}

/** 재어 둔 자리. main은 학기가 흐르는 방향, cross는 줄이 늘어선 방향이다 */
interface Places {
  w: number;
  h: number;
  /** 학기 사이의 틈. gaps[i]는 i번째 학기 앞, 마지막 값은 끝 학기 뒤 */
  gaps: number[];
  lanes: number[];
  start: number;
  end: number;
}

function Lines({ lanes, places, now, across }: { lanes: Lane[]; places: Places; now: number; across: boolean }) {
  const { gaps, start, end } = places;
  const n = gaps.length - 1;
  const at = (main: number, cross: number): Pt => (across ? { x: main, y: cross } : { x: cross, y: main });
  const mid = places.lanes[lanes.findIndex((l) => l.key === "trunk")]!;
  const forks = new Set<number>();
  const branch = lanes.flatMap((l, i) => {
    if (l.key === "trunk") return [];
    const first = l.cells.findIndex((c) => c.length > 0);
    // 아직 전공을 담지 않았으면 다음 학기에서 갈라지는 것으로 그린다
    const from = first < 0 ? Math.min(now + 1, n - 1) : first;
    forks.add(from);
    const c = places.lanes[i]!;
    const [a, z] = [gaps[from]!, gaps[n]!];
    const past = from <= now ? poly([at(a, mid), at(a, c), at(gaps[now + 1]!, c)], 10) : null;
    return [{ key: l.key, all: poly([at(a, mid), at(a, c), at(z, c), at(z, mid)], 10), past }];
  });
  return (
    <svg className="rf-svg" width={places.w} height={places.h} viewBox={`0 0 ${places.w} ${places.h}`} aria-hidden="true" focusable="false">
      <path className="rf-line rf-line--trunk is-left" d={poly([at(start, mid), at(end, mid)], 0)} />
      {branch.map((b) => (
        <path key={b.key} className={`rf-line rf-line--${b.key} is-left`} d={b.all} />
      ))}
      <path className="rf-line rf-line--trunk" d={poly([at(start, mid), at(gaps[now + 1]!, mid)], 0)} />
      {branch.map((b) => b.past && <path key={b.key} className={`rf-line rf-line--${b.key}`} d={b.past} />)}
      {[...forks, n].map((i) => {
        const p = at(gaps[i]!, mid);
        return <circle key={i} className={`rf-fork ${i <= now ? "" : "is-left"}`} cx={p.x} cy={p.y} r="6" />;
      })}
    </svg>
  );
}

/** 붙여 쓴 긴 과목 이름이 말 중간에서 끊기지 않게 줄을 바꿔도 되는 자리를 넣는다. 「안드로이드/프로그래밍」 */
const WORDS = /(?<=[가-힣A-Za-z]{2})(?=프로그래밍|소프트웨어|네트워크|시스템|디자인|커뮤니케이션|데이터|마케팅|매니지먼트|애니메이션|포트폴리오|스튜디오|워크숍|세미나|엔지니어링|기초|설계|실습|개론|공학|응용|기법|기반|콘셉트|트랙)/;
export function CourseName({ name }: { name: string }) {
  return (
    <>
      {name.split(WORDS).map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {part}
        </Fragment>
      ))}
    </>
  );
}

const planned = (s: RoadStop) => s.state === "plan";
const longName = (s: RoadStop) => (s.extra ? s.label : `${Math.floor(s.index / 2) + 1}학년 ${(s.index % 2) + 1}학기`);

/** 한 학기, 한 줄에 놓인 상자들과 충족 표시 */
function Cell({ lane, stop, showNone }: { lane: Lane; stop: RoadStop; showNone: boolean }) {
  const boxes = lane.cells[stop.index]!;
  const met = lane.met.get(stop.index);
  return (
    <>
      {boxes.map((b) => (
        <div key={b.area} className={`rf-box rd-g--${b.area} ${planned(stop) ? "is-plan" : ""}`}>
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
    </>
  );
}

function LaneName({ lane }: { lane: Lane }) {
  return (
    <>
      <b className={`rd-g--${lane.key === "trunk" ? "trunk" : lane.key}`}>{lane.name}</b>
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
  const { stops, grad, split } = road;
  const lanes = lanesOf(road);
  const n = stops.length;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [places, setPlaces] = useState<Places | null>(null);
  const across = width >= WIDE;
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      setWidth(w);
      const wide = w >= WIDE;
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
      // 틈은 앞 학기 칸의 끝과 다음 학기 칸의 처음 사이 한가운데다. 세로일 때는 다음 학기 이름 줄 바로 위다.
      const half = wide ? 8 : 11;
      const next: Places = {
        w,
        h: el.offsetHeight,
        gaps: [...terms.map(([a]) => a - half), wide ? terms[terms.length - 1]![1] + half : span(last, false)[0] - half],
        lanes: laneEls.map((e) => center(e, !wide)),
        start,
        end,
      };
      setPlaces((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [road, across]);

  // 지나온 곳의 끝. 졸업한 로드맵은 「지금」이 없어서 마지막 학기까지 지나온 것이다
  const now = stops.reduce((acc, s) => (s.state === "plan" ? acc : s.index), 0);
  const none = (l: Lane, s: RoadStop) => l.key === "trunk" && s.total === 0;
  const start = (
    <p className="rf-end is-on" data-start>
      입학
    </p>
  );
  const end = (
    <div className={`rf-end ${grad ? "is-on" : ""}`} data-end>
      졸업
      <span className={`rf-goal ${grad ? "" : "is-lack"}`}>{grad ?? (split.lack > 0 ? `${split.lack}학점 부족` : `미충족 ${road.lackCount}건`)}</span>
    </div>
  );
  const lines = places && places.gaps.length === n + 1 && places.lanes.length === lanes.length && <Lines lanes={lanes} places={places} now={now} across={across} />;

  if (across) {
    const years = Array.from({ length: Math.ceil(n / 2) }, (_, c) => stops.slice(c * 2, c * 2 + 2));
    return (
      <div ref={box} className="rf rf--wide" style={{ gridTemplateColumns: `46px repeat(${n}, minmax(0, 1fr)) 72px` }}>
        <i className="rf-now" style={{ gridColumn: now + 2, gridRow: `2 / ${lanes.length * 2 + 4}` }} aria-hidden="true" />
        {lines}
        {years.map((two, c) => (
          <p key={c} className={`rf-year rd-year--${Math.min(c, 4)}`} style={{ gridColumn: `${c * 2 + 2} / span ${two.length}`, gridRow: 1 }}>
            {two[0]?.extra ? "초과학기" : `${c + 1}학년`}
          </p>
        ))}
        {stops.map((s) => (
          <p key={s.index} data-term className={`rf-term ${s.state === "now" ? "is-now" : ""}`} style={{ gridColumn: s.index + 2, gridRow: 2 }}>
            <b>{s.short}</b> {TERM_STATE_LABEL[s.state]}
          </p>
        ))}
        {lanes.map((l, i) => (
          <section key={l.key} className="rf-lane" aria-label={l.name}>
            <p className={`rf-name${l.key === "t2" ? " is-low" : ""}`} style={{ gridRow: i * 2 + 3 }}>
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

  const rows: ReactNode[] = stops.map((s) => (
    <li key={s.index} className={`rf-row ${s.state === "now" ? "is-now" : ""}`}>
      <p className="rf-term" data-term>
        <b>{longName(s)}</b> {TERM_STATE_LABEL[s.state]}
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
  ));
  return (
    <div ref={box} className="rf rf--tall" style={{ "--rf-n": lanes.length } as React.CSSProperties}>
      {lines}
      <div className="rf-heads">
        {lanes.map((l) => (
          <p key={l.key} data-lane className="rf-name">
            <LaneName lane={l} />
          </p>
        ))}
      </div>
      <div className="rf-at" style={{ gridColumn: lanes.findIndex((l) => l.key === "trunk") + 1 }}>
        {start}
      </div>
      <ol className="rf-rows">{rows}</ol>
      <div className="rf-at" style={{ gridColumn: lanes.findIndex((l) => l.key === "trunk") + 1 }}>
        {end}
      </div>
    </div>
  );
}
