// 로드맵 비교의 그림. 나는 파랑, 상대는 보라이고 이름과 숫자를 함께 적는다.
// 목록의 작은 그래프만 영역 색(.pr-g)을 쓴다. 트랙 색은 로드맵과 같고 교양과 일반선택은 한 단계 옅다.
import { TERM_STATE_LABEL, type TermState } from "../lib/chartData";
import { AREA_LABEL, type AreaKey, type Road } from "../lib/roadmapData";
import { Icon } from "../ui/icons";
import { CourseName } from "../ui/words";
import { scheduleOf, type AreaRow, type AreaSide } from "./peers-data";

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

/* ───────── 영역별 짝 막대 ───────── */

const sideText = (s: AreaSide) => `${s.have}${s.need !== undefined ? ` / 기준 ${s.need}` : ""}학점`;

/** 영역마다 나와 상대의 막대 한 짝. 세로 금은 졸업요건 기준이다. 조건이 달라 견주지 않는 영역은 내 막대만 그린다 */
export function AreaPairs({ rows }: { rows: AreaRow[] }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.mine, r.theirs]).flatMap((s) => (s ? [s.have, s.need ?? 0] : [])));
  const at = (v: number) => `${(v / max) * 100}%`;
  const bar = (who: "me" | "you", s: AreaSide | null) => (
    <div className="pr-ab" aria-hidden="true">
      <span className="pr-ab__who">{who === "me" ? "나" : "상대"}</span>
      {s ? (
        <>
          <span className="pr-ab__line">
            {s.need !== undefined && <i className="pr-ab__rail" style={{ width: at(s.need) }} />}
            {s.have > 0 && <i className={`pr-ab__bar pr-b--${who}`} style={{ width: at(s.have) }} />}
            {s.need !== undefined && <i className="pr-ab__need" style={{ left: at(s.need) }} />}
          </span>
          <span className={`pr-ab__v ${s.need !== undefined && s.have < s.need ? "is-lack" : ""}`}>
            <b>{s.have}</b>
            {s.need !== undefined && ` / ${s.need}`}
          </span>
        </>
      ) : (
        <span className="pr-ab__skip">견주지 않음</span>
      )}
    </div>
  );
  return (
    <ul className="pr-areas">
      {rows.map((r) => (
        <li key={r.key}>
          <p className="pr-areas__name">
            <b>{r.label}</b>
            {r.track && (
              <span>
                <CourseName name={r.track} />
              </span>
            )}
          </p>
          <div role="img" aria-label={`${r.label}. 나 ${sideText(r.mine)}, 상대 ${r.theirs ? sideText(r.theirs) : "견주지 않음"}`}>
            {bar("me", r.mine)}
            {bar("you", r.theirs)}
          </div>
        </li>
      ))}
    </ul>
  );
}
