// 로드맵 화면의 영역별 표. 가로가 학기, 세로가 영역(교양, 제1트랙, 제2트랙, 일반선택)이고 과목 하나가 막대 하나다.
// 이수와 수강 중은 채운 막대, 계획은 옅은 바탕에 점선 막대다. 좁은 화면에서는 영역 이름을 왼쪽에 붙여 두고 학기를 옆으로 넘긴다.
import { useEffect, useRef } from "react";
import type { Road } from "../lib/roadmapData";
import { TERM_STATE_LABEL } from "../lib/chartData";
import { CourseName } from "../ui/words";

export function RoadLanes({ road }: { road: Road }) {
  const { stops, areas, marks } = road;
  const box = useRef<HTMLDivElement>(null);
  const now = stops.findIndex((s) => s.state === "now");

  // 옆으로 넘기는 폭이면 지금 학기의 앞 학기부터 보이게 맞춘다.
  useEffect(() => {
    const el = box.current;
    const cell = el?.querySelector<HTMLElement>(`[data-term="${Math.max(0, now - 1)}"]`);
    const label = el?.querySelector<HTMLElement>("[data-label]");
    if (!el || !cell || !label || el.scrollWidth <= el.clientWidth) return;
    el.scrollLeft = cell.offsetLeft - label.offsetWidth;
  }, [now, stops.length]);

  const colClass = (i: number) => (i === now ? "is-now" : i > now ? "is-left" : "");
  const years = Array.from({ length: Math.ceil(stops.length / 2) }, (_, c) => stops.slice(c * 2, c * 2 + 2));

  return (
    <div ref={box} className="rl-box" tabIndex={0} role="region" aria-label="영역별 로드맵 표">
      <table className="rl" style={{ "--rl-n": stops.length } as React.CSSProperties}>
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
              <th key={c} className={`rl-year rl-year--${Math.min(c, 4)}`} colSpan={two.length} scope="colgroup">
                {two[0]?.extra ? "초과학기" : `${c + 1}학년`}
              </th>
            ))}
          </tr>
          <tr>
            {stops.map((s) => (
              <th key={s.index} data-term={s.index} className={`rl-term ${colClass(s.index)}`} scope="col">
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
                      {a.note && <small>{a.note}</small>}
                    </span>
                  </th>
                )}
                <th className="rl-s" scope="row">
                  {l.label}
                  <small className={l.need !== undefined && l.total < l.need ? "is-lack" : ""}>
                    {l.total}
                    {l.need !== undefined && ` / ${l.need}`}
                  </small>
                </th>
                {stops.map((s) => (
                  <td key={s.index} className={colClass(s.index)}>
                    {l.cells[s.index]!.length > 0 && (
                      <ul>
                        {l.cells[s.index]!.map((b) => (
                          <li key={b.id} className={`rl-bar ${s.state === "plan" ? "is-plan" : ""}`}>
                            <CourseName name={b.name} />
                            {b.id.startsWith("free") && ` ${b.credits}`}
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
