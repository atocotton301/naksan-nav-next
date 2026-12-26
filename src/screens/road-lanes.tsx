// 로드맵 화면의 영역별 표. 가로가 학기, 세로가 영역(교양, 제1트랙, 제2트랙, 일반선택)이고 과목 하나가 막대 하나다.
// 이수는 옅은 막대, 수강 중은 진한 막대, 계획은 흰 바탕에 점선 막대다.
// 여덟 학기가 들어가지 않는 폭에서는 같은 내용을 영역마다 묶은 목록으로 보여 준다. 초과학기 때문에 표가 넘치면 영역 이름을 왼쪽에 붙여 두고 학기를 옆으로 넘긴다. 인쇄는 늘 표다 (road.css).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Road, RoadBar, RoadStop } from "../lib/roadmapData";
import { TERM_STATE_LABEL } from "../lib/chartData";
import { Icon } from "../ui/icons";
import { CourseName } from "../ui/words";

export function RoadLanes({ road }: { road: Road }) {
  return (
    <>
      <LaneTable road={road} />
      <LaneList road={road} />
    </>
  );
}

function BarName({ bar }: { bar: RoadBar }) {
  return (
    <>
      <CourseName name={bar.name} />
      {bar.id.startsWith("free") && ` ${bar.credits}`}
    </>
  );
}

/** 줄 이름 아래에 적는 학점. 기준이 있으면 같이 적는다 */
const credits = (l: { total: number; need?: number }) => `${l.total}${l.need !== undefined ? ` / ${l.need}` : ""}`;
const lacks = (l: { total: number; need?: number }) => l.need !== undefined && l.total < l.need;

function LaneTable({ road }: { road: Road }) {
  const { stops, areas, marks } = road;
  const box = useRef<HTMLDivElement>(null);
  const now = stops.findIndex((s) => s.state === "now");
  /** 옆으로 넘기는 폭인지, 오른쪽에 더 있는지 */
  const [slide, setSlide] = useState("");
  const look = () => {
    const el = box.current;
    if (!el) return;
    const left = el.scrollWidth - el.clientWidth;
    setSlide(left <= 0 ? "" : el.scrollLeft < left - 1 ? "is-slide is-more" : "is-slide");
  };
  useLayoutEffect(() => {
    const observer = new ResizeObserver(look);
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  // 옆으로 넘기는 폭이면 지금 학기의 앞 학기부터 보이게 맞춘다.
  useEffect(() => {
    const el = box.current;
    const cell = el?.querySelector<HTMLElement>(`[data-term="${Math.max(0, now - 1)}"]`);
    const label = el?.querySelector<HTMLElement>("[data-label]");
    if (!el || !cell || !label || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = cell.offsetLeft - label.offsetWidth;
  }, [now, stops.length]);

  const colClass = (i: number) => (i === now ? "is-now" : undefined);
  const years = Array.from({ length: Math.ceil(stops.length / 2) }, (_, c) => stops.slice(c * 2, c * 2 + 2));

  return (
    <div ref={box} className={`rl-box ${slide}`} onScroll={look} tabIndex={0} role="region" aria-label="영역별 로드맵 표">
      <table className={`rl ${stops.length > 8 ? "rl--long" : ""}`} style={{ "--rl-n": stops.length } as React.CSSProperties}>
        <caption className="sr">학기별로 영역마다 놓인 과목</caption>
        <colgroup>
          <col className="rl-c1" />
          <col className="rl-c2" />
          {stops.map((s) => (
            <col key={s.index} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th className="rl-corner" colSpan={2} rowSpan={2} scope="col" data-label>
              영역
            </th>
            {years.map((two, c) => (
              <th key={c} className="rl-year" colSpan={two.length} scope="colgroup">
                {two[0]?.extra ? "초과학기" : `${c + 1}학년`}
              </th>
            ))}
          </tr>
          <tr>
            {stops.map((s) => (
              <th key={s.index} data-term={s.index} className={`rl-term ${colClass(s.index) ?? ""}`} scope="col">
                {s.short}
                <small>{TERM_STATE_LABEL[s.state]}</small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="rl-marks">
            <th className="rl-g rl-g--mark" colSpan={2} scope="row">
              충족 시점
            </th>
            {stops.map((s) => (
              <td key={s.index} className={colClass(s.index)}>
                <ul>
                  {marks
                    .filter((m) => m.semester === s.index)
                    .map((m) => (
                      <li key={m.key} className={s.state === "plan" ? "is-plan" : ""}>
                        <i aria-hidden="true" />
                        {m.label.replace(" 충족", "")}
                      </li>
                    ))}
                </ul>
              </td>
            ))}
          </tr>
        </tbody>
        {areas.map((a) => (
          <tbody key={a.key} className={`rl-a rl-a--${a.key}`}>
            {a.lanes.map((l, i) => (
              <tr key={l.key}>
                {i === 0 && (
                  <th className="rl-g" rowSpan={a.lanes.length} scope="rowgroup">
                    <span>
                      {a.label}
                      {a.note && (
                        <small>
                          <CourseName name={a.note} />
                        </small>
                      )}
                    </span>
                  </th>
                )}
                <th className="rl-s" scope="row">
                  {l.label}
                  <small className={lacks(l) ? "is-lack" : ""}>{credits(l)}</small>
                </th>
                {stops.map((s) => (
                  <td key={s.index} className={colClass(s.index)}>
                    {l.cells[s.index]!.length > 0 && (
                      <ul>
                        {l.cells[s.index]!.map((b) => (
                          <li key={b.id} className={`rl-bar is-${s.state}`}>
                            <BarName bar={b} />
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
        <tfoot>
          <tr>
            <th className="rl-g rl-g--sum" colSpan={2} scope="row">
              학기 학점
              <small>누적</small>
            </th>
            {stops.map((s) => (
              <td key={s.index} className={colClass(s.index)}>
                <b>{s.total}</b>
                <small>{s.cumulative}</small>
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** 좁은 화면의 영역별 목록. 옆으로 넘기지 않고 읽게 표의 줄을 위에서 아래로 쌓고, 표의 열(학기)은 과목 옆에 적는다 */
function LaneList({ road }: { road: Road }) {
  const { stops, areas, marks } = road;
  /** 요건이 채워지는 학기 */
  const met = (key: string) => {
    const at = marks.find((m) => m.key === key)?.semester;
    return at === undefined ? null : (
      <span className="rl-met">
        <Icon name="check" />
        {stops[at]!.short} 충족
      </span>
    );
  };
  // 줄마다 붙는 요건의 이름 (lib/roadmapData의 findMarks)
  const markOf: Record<string, string> = { "liberal-basic": "liberal", "area-credits": "area" };
  const barsOf = (cells: RoadBar[][]) => cells.flatMap((bars, i) => bars.map((bar): [RoadBar, RoadStop] => [bar, stops[i]!]));

  return (
    <div className="rl-list">
      {areas.map((a) => (
        <section key={a.key} className={`rl-sec rl-a--${a.key}`} aria-label={a.label}>
          <h3>
            {a.label}
            {a.note && (
              <small>
                <CourseName name={a.note} />
              </small>
            )}
          </h3>
          {met(a.key)}
          <ul className="rl-rows">
            {a.lanes.map((l) => (
              <li key={l.key}>
                <p>
                  {l.label}
                  {markOf[l.key] && met(markOf[l.key]!)}
                  <span className={`rl-cr ${lacks(l) ? "is-lack" : ""}`}>{credits(l)}학점</span>
                </p>
                {l.total > 0 && (
                  <ul className="rl-chips">
                    {barsOf(l.cells).map(([b, s]) => (
                      <li key={b.id} className={`rl-bar is-${s.state}`}>
                        <span>
                          <BarName bar={b} />
                        </span>
                        <small>{s.short}</small>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section className="rl-sec" aria-label="학기 학점">
        <h3>
          학기 학점 <small>누적</small>
        </h3>
        {met("total")}
        <ul className="rl-terms">
          {stops.map((s) => (
            <li key={s.index} className={s.state === "now" ? "is-now" : ""}>
              <span>{s.short}</span>
              <b>{s.total}</b>
              <small>{s.cumulative}</small>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
