// 자동 설계의 요건 그림. 졸업학점은 폭을 다 쓰는 큰 막대 하나로(LeadFigure), 나머지 요건은 묶음(제1트랙, 제2트랙, 교양)마다 상자 하나에 줄로(ReqFigure) 그린다.
// 막대는 위의 굵은 것이 설계 뒤, 아래의 가는 것이 지금 계획이다. 둘이 같으면 가는 막대를 그리지 않는다 (숫자도 한 번만 적는다).
// 숫자는 lib/chartData의 CreditSplit과 RequirementItem 그대로다. 색은 공용 그래프의 약속을 따른다 (이수 진한 파랑, 수강 중 하늘, 계획 빗금, 빈 자리 옅은 회색).
import type { CreditSplit, RequirementItem } from "../lib/chartData";
import { Swatch } from "../ui/charts";
import { Hatch, r1, useUid } from "../ui/draw";
import { Icon } from "../ui/icons";
import type { ReqPair } from "./autoplan-data";

/* ───────── 막대 ───────── */

type Part = "done" | "now" | "plan" | "rest";

/** 두 막대의 값이 같은지 */
const sameSplit = (a: CreditSplit, b: CreditSplit) => a.done === b.done && a.now === b.now && a.plan === b.plan;

/**
 * 가로 막대 하나. 조각마다 모서리를 둥글리고 사이를 띄운다. 값이 0인 조각은 그리지 않는다.
 * max는 막대의 오른쪽 끝이다. 기준을 넘는 학점까지 그리려면 기준보다 큰 값을 준다.
 */
function SegBar({ split, max, label, thin }: { split: CreditSplit; max: number; label: string; thin?: boolean }) {
  const hatch = useUid();
  // 앞 조각부터 채우고 max를 넘는 만큼은 자른다 (숫자 칸에 다 적혀 있다)
  const ends: [Part, number][] = [
    ["done", split.done],
    ["now", split.done + split.now],
    ["plan", split.total],
    ["rest", max],
  ];
  let at = 0;
  const parts = ends.flatMap(([key, end]) => {
    const from = at;
    const to = Math.min(max, Math.max(from, end));
    at = to;
    return to > from ? [{ key, from, to }] : [];
  });
  const pct = (v: number) => r1((v / Math.max(1, max)) * 100);
  return (
    <span className={thin ? "au-bar au-bar--thin" : "au-bar"} role="img" aria-label={label}>
      {parts.map((p, i) => (
        <i key={p.key} className={`is-${p.key}`} style={{ left: `${pct(p.from)}%`, width: i < parts.length - 1 ? `calc(${r1(pct(p.to) - pct(p.from))}% - 2px)` : `${r1(100 - pct(p.from))}%` }}>
          {p.key === "plan" && (
            <svg width="100%" height="100%" aria-hidden="true" focusable="false">
              <defs>
                <Hatch id={hatch} cls="st-plan" />
              </defs>
              <rect width="100%" height="100%" fill={`url(#${hatch})`} />
            </svg>
          )}
        </i>
      ))}
    </span>
  );
}

const barLabel = (it: RequirementItem, when: "설계 뒤" | "지금 계획") =>
  `${it.fullLabel} ${when}: ${it.need}${it.unit} 가운데 이수 ${it.done}, 수강 중 ${it.now}, 계획 ${it.plan}${it.lack > 0 ? `, 부족 ${it.lack}` : ""}`;

/** 판정 글. 요건 표와 같은 말을 쓴다: 취득으로 채웠으면 「충족」, 계획을 다 들어야 채워지면 「계획 충족」, 모자라면 「N학점 부족」 */
function VerdictText({ item }: { item: RequirementItem }) {
  if (item.verdict === "lack")
    return (
      <span className="au-v v-lack">
        {item.lack}
        {item.unit} 부족
      </span>
    );
  if (item.verdict === "planned") return <span className="au-v v-plan">계획 충족</span>;
  return (
    <span className="au-v v-ok">
      <Icon name="check" />
      충족
    </span>
  );
}

/** 화면 낭독기가 읽는 숫자. 지금 계획은 저장된 학업계획을 다 들었을 때의 값이다 */
const readNums = (now: RequirementItem, after: RequirementItem) => `지금 계획 ${now.total}${after.unit}, 설계 뒤 ${after.total}${after.unit}, 기준 ${after.need}${after.unit}`;

/* ───────── 졸업학점 ───────── */

/**
 * 졸업학점. 「지금 계획 82 → 설계 뒤 130 / 130학점」을 크게 적고 그 아래에 막대를 둔다.
 * 막대 위의 글이 색 설명을 겸한다 (다른 요건의 막대도 같은 색이다). 기준을 넘는 학점도 자르지 않고 기준 자리에 금을 긋는다.
 */
export function LeadFigure({ pairs }: { pairs: ReqPair[] }) {
  const lead = pairs.find((p) => p.after.key === "total");
  if (!lead) return null;
  const { now, after } = lead;
  const same = sameSplit(now, after);
  const max = Math.max(after.need, after.total, now.total, 1);
  const needAt = r1((after.need / max) * 100);
  const marks: { key: Part; name: string; value: string; grow: number }[] = [
    { key: "done", name: "이수", value: `${after.done}`, grow: after.done },
    { key: "now", name: "수강 중", value: `${after.now}`, grow: after.now },
    { key: "plan", name: "계획", value: `+${after.plan}`, grow: after.plan },
    { key: "rest", name: "부족", value: `${after.lack}`, grow: after.lack },
  ];
  return (
    <div className="au-lead">
      <div className="au-lead__hd">
        <h3>{after.label}</h3>
        <p className="au-lead__num">
          <span className="sr">{readNums(now, after)}</span>
          <span aria-hidden="true">
            {now.total !== after.total && (
              <>
                <small>지금 계획</small> {now.total} <i>→</i>{" "}
              </>
            )}
            {/* 좁은 화면에서 줄이 바뀌면 설계 뒤의 숫자가 기준과 함께 내려간다 */}
            <span className="au-lead__now">
              {now.total !== after.total && <small>설계 뒤 </small>}
              <b>{after.total}</b> / {after.need}학점
            </span>
          </span>
        </p>
        <VerdictText item={after} />
      </div>
      <ul className="au-lead__key" aria-label="막대 색">
        {marks
          .filter((m) => m.grow > 0)
          .map((m) => (
            <li key={m.key} className={`is-${m.key}`} style={{ flexGrow: m.grow }}>
              <Swatch kind={m.key} />
              {m.name} <b>{m.value}</b>
            </li>
          ))}
      </ul>
      <div className="au-lead__bars">
        <SegBar split={after} max={max} label={barLabel(after, "설계 뒤")} />
        {!same && <SegBar split={now} max={max} label={barLabel(now, "지금 계획")} thin />}
        {max > after.need && <span className="au-lead__need" style={{ left: `${needAt}%` }} />}
      </div>
      <p className="au-lead__ft" style={{ width: `${needAt}%` }}>
        {!same && <span>지금 계획 {now.total}학점</span>}
        <span>졸업 기준 {after.need}학점</span>
      </p>
    </div>
  );
}

/* ───────── 요건 묶음 ───────── */

/**
 * 요건 그림. 묶음마다 상자 하나, 요건마다 이름, 「지금 계획 → 설계 뒤 / 기준」, 설계 뒤의 판정, 막대를 둔다.
 * 졸업학점은 LeadFigure가 따로 그린다. 같은 숫자의 표는 ReqCompareTable이다.
 */
export function ReqFigure({ pairs }: { pairs: ReqPair[] }) {
  const groups: { label?: string; note?: string; rows: ReqPair[] }[] = [];
  for (const p of pairs) {
    if (p.after.key === "total") continue;
    const last = groups[groups.length - 1];
    if (last && last.label === p.after.groupLabel) last.rows.push(p);
    else groups.push({ label: p.after.groupLabel, note: p.after.groupNote, rows: [p] });
  }
  const changed = pairs.some((p) => !sameSplit(p.now, p.after));
  return (
    <div className="au-fig">
      <div className="au-groups">
        {groups.map((g, gi) => (
          <section key={gi} className="box au-group">
            <h3>
              {g.label}
              {g.note && (
                <>
                  {" "}
                  <small>{g.note}</small>
                </>
              )}
            </h3>
            <div role="list">
              {g.rows.map(({ now, after }) => (
                <div key={after.key} className="au-row" role="listitem">
                  <span className="au-row__name">{after.label}</span>
                  <span className="au-row__num">
                    <span className="sr">{readNums(now, after)}</span>
                    <span aria-hidden="true">
                      {now.total !== after.total && (
                        <>
                          {now.total}
                          <i>→</i>
                        </>
                      )}
                      <b>{after.total}</b> / {after.need}
                      {after.unit === "개" && "개"}
                    </span>
                  </span>
                  <VerdictText item={after} />
                  <span className="au-row__bars">
                    <SegBar split={after} max={after.need} label={barLabel(after, "설계 뒤")} />
                    {!sameSplit(now, after) && <SegBar split={now} max={after.need} label={barLabel(now, "지금 계획")} thin />}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
      {changed && (
        <p className="au-fig__key">
          <span className="au-twobar" aria-hidden="true">
            <i />
            <i />
          </span>
          위 설계 뒤 · 아래 지금 계획
        </p>
      )}
    </div>
  );
}

/* ───────── 표로 보기 ───────── */

/**
 * 요건 그림과 같은 숫자의 표. 공용 요건 표(ReqTable)와 같은 꼴에 「지금 계획」 칸을 하나 더 둔다.
 * 지금 계획은 저장된 학업계획을 다 들었을 때의 값이다. 설계 뒤의 취득(이수와 수강 중)과 계획 포함은 이 설계를 담았을 때의 값이고 판정도 설계 뒤의 판정이다.
 */
export function ReqCompareTable({ pairs, caption }: { pairs: ReqPair[]; caption: string }) {
  const groups: { label?: string; note?: string; rows: ReqPair[] }[] = [];
  for (const p of pairs) {
    const last = groups[groups.length - 1];
    if (last && last.label === p.after.groupLabel) last.rows.push(p);
    else groups.push({ label: p.after.groupLabel, note: p.after.groupNote, rows: [p] });
  }
  // 모든 줄이 부족이면 분홍 바탕을 빼고 판정 칸의 빨간 글자만 둔다 (공용 요건 표와 같다).
  const allLack = pairs.length > 1 && pairs.every((p) => p.after.verdict === "lack");
  return (
    <div className="table-wrap">
      <table className={`tbl req au-cmp ${allLack ? "req--all-lack" : ""}`}>
        <caption className="sr">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" rowSpan={2}>
              구분
            </th>
            <th scope="col" rowSpan={2} className="n">
              기준
            </th>
            <th scope="col" rowSpan={2} className="n">
              지금
              <br className="only-n" /> 계획
            </th>
            <th scope="colgroup" colSpan={2} className="n au-cmp__grp">
              설계 뒤
            </th>
            <th scope="col" rowSpan={2} className="n">
              판정
            </th>
          </tr>
          <tr>
            <th scope="col" className="n">
              취득
            </th>
            <th scope="col" className="n">
              계획
              <br className="only-n" /> 포함
            </th>
          </tr>
        </thead>
        {groups.map((g, gi) => (
          <tbody key={gi}>
            {g.label && (
              <tr className="grp">
                <th colSpan={6} scope="rowgroup">
                  {g.label}
                  {g.note && <span>{g.note}</span>}
                </th>
              </tr>
            )}
            {g.rows.map(({ now, after }) => {
              const cls = [after.verdict === "lack" && "is-lack", after.verdict === "planned" && "is-plan", after.sub && "sub"].filter(Boolean).join(" ");
              return (
                <tr key={after.key} className={cls || undefined}>
                  <th scope="row">{after.label}</th>
                  <td className="n">
                    {after.need}
                    {after.unit === "학점" ? <span className="only-w">학점</span> : after.unit}
                  </td>
                  <td className="n">{now.total}</td>
                  <td className="n">{after.have}</td>
                  <td className="n">
                    <b>{after.total}</b>
                  </td>
                  {after.verdict === "lack" ? (
                    <td className="n v-lack">
                      {after.lack}
                      {after.unit} 부족
                    </td>
                  ) : after.verdict === "met" ? (
                    <td className="n v-ok">
                      <Icon name="check" />
                      충족
                    </td>
                  ) : (
                    <td className="n v-plan">계획 충족</td>
                  )}
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}
