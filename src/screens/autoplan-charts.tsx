// 자동 설계의 요건 그림. 요건마다 설계 뒤(굵은 막대)와 지금(가는 막대)을 나란히 두고, 맨 위 졸업학점 줄은 취득에서 계획을 거쳐 졸업 기준에 닿는 흐름으로 그린다.
// 숫자는 lib/chartData의 CreditSplit과 RequirementItem 그대로다. 색과 빗금은 공용 그래프의 약속을 따른다 (이수 남색, 수강 중 하늘, 계획 빗금, 빈 자리 옅은 회청색).
import { useId, useLayoutEffect, useRef, useState } from "react";
import type { CreditSplit, RequirementItem } from "../lib/chartData";
import { SplitBar, Swatch } from "../ui/charts";
import { Icon } from "../ui/icons";
import type { ReqPair } from "./autoplan-data";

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

/* ───────── 졸업학점 흐름 막대 ───────── */

const F = { labelY: 13, armY: 21, armEnd: 27, barY: 32, barH: 26, nowY: 62, nowH: 5, footY: 85, h: 90 };

function FlowSvg({ now, after, width }: { now: CreditSplit; after: CreditSplit; width: number }) {
  const uid = useUid();
  const w = Math.max(160, width);
  const max = Math.max(after.need, after.total, now.total, 1);
  const x = (v: number) => 1 + (v / max) * (w - 2);
  const xHave = x(after.have);
  const xTotal = x(after.total);
  const xNeed = x(after.need);

  // 굵은 막대(설계 뒤)와 가는 막대(지금)의 조각. 값이 0인 조각은 그리지 않는다.
  const cut = (s: CreditSplit) =>
    [
      { key: "done", from: 0, to: s.done },
      { key: "now", from: s.done, to: s.have },
      { key: "plan", from: s.have, to: s.total },
    ].filter((p) => p.to > p.from);
  const rect = (p: { key: string; from: number; to: number }, y: number, h: number) => (
    <rect key={p.key} x={r1(x(p.from))} y={y} width={r1(x(p.to) - x(p.from))} height={h} className={p.key === "plan" ? undefined : `st-${p.key}`} fill={p.key === "plan" ? `url(#${uid})` : undefined} />
  );
  const gaps = (s: CreditSplit, y: number, h: number) =>
    cut(s)
      .slice(0, -1)
      .map((p) => <line key={p.key} x1={r1(x(p.to))} x2={r1(x(p.to))} y1={y} y2={y + h} className="bar__gap" />);

  // 막대 위의 글: 취득, 계획, 부족. 왼쪽에서 한 번 오른쪽에서 한 번 밀어 서로 붙지 않게 한다. 다 들어가지 않으면 부족을 뺀다 (판정과 숫자 칸에 같은 값이 있다).
  // 취득(이수와 수강 중)의 글. 둘 다 있으면 자리가 될 때 나눠 적고, 한쪽뿐이면 그 이름으로 적는다.
  const haveLong = `취득 ${after.have}학점 (이수 ${after.done} · 수강 중 ${after.now})`;
  const haveText =
    after.done > 0 && after.now > 0
      ? textWidth(haveLong) + 16 <= xHave
        ? haveLong
        : `취득 ${after.have}학점`
      : after.now > 0
        ? `수강 중 ${after.now}학점`
        : `이수 ${after.done}학점`;
  const spans = [
    ...(after.have > 0 ? [{ key: "have", text: haveText, from: 1, to: xHave, cls: "c-v" }] : []),
    ...(after.plan > 0 ? [{ key: "plan", text: `계획 +${after.plan}학점`, from: xHave, to: xTotal, cls: "au-plus" }] : []),
    ...(after.lack > 0 ? [{ key: "lack", text: `${after.lack}학점 부족`, from: xTotal, to: xNeed, cls: "c-bad" }] : []),
  ];
  const fits = (list: typeof spans) => list.reduce((acc, s) => acc + textWidth(s.text) + 8, -8) <= w - 4;
  const labels = fits(spans) ? spans : spans.filter((s) => s.key !== "lack");
  const at = labels.map((s) => (s.from + s.to) / 2);
  let edge = 2;
  labels.forEach((s, i) => {
    const half = textWidth(s.text) / 2;
    at[i] = Math.max(at[i]!, edge + half);
    edge = at[i]! + half + 8;
  });
  edge = w - 2;
  for (let i = labels.length - 1; i >= 0; i--) {
    const half = textWidth(labels[i]!.text) / 2;
    at[i] = Math.min(at[i]!, edge - half);
    edge = at[i]! - half - 8;
  }

  // 졸업 기준의 글은 기준선에 오른쪽 끝을 맞춘다. 기준선이 왼쪽에 치우쳐 글이 들어가지 않으면 왼쪽 끝을 맞춘다.
  const needText = `졸업 기준 ${after.need}학점`;
  const needEnd = xNeed - 3 >= textWidth(needText) + 24;
  const label = `설계 뒤 졸업학점 ${after.total}학점. 이수 ${after.done}학점, 수강 중 ${after.now}학점, 계획 ${after.plan}학점. 지금 계획은 ${now.total}학점. 졸업 기준 ${after.need}학점${after.lack > 0 ? `까지 ${after.lack}학점 부족` : " 충족"}.`;
  return (
    <svg viewBox={`0 0 ${w} ${F.h}`} width={w} height={F.h} role="img" aria-label={label}>
      <defs>
        <pattern id={uid} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
          <rect className="st-paper" width="6" height="6" />
          <rect className="st-plan" width="3" height="6" />
        </pattern>
        <clipPath id={`${uid}-a`}>
          <rect x="1" y={F.barY} width={w - 2} height={F.barH} rx="4" />
        </clipPath>
        <clipPath id={`${uid}-b`}>
          <rect x="1" y={F.nowY} width={w - 2} height={F.nowH} rx="2.5" />
        </clipPath>
      </defs>

      {/* 취득에서 계획으로 이어지는 흐름 */}
      {after.have > 0 && <path d={`M1.5 ${F.armEnd}V${F.armY}H${r1(xHave - 2)}V${F.armEnd}`} className="c-axis" />}
      {after.plan > 0 && (
        <g className="au-arrow">
          {/* 계획이 몇 학점뿐이면 화살표가 들어갈 자리가 없다. 그때는 계획 조각의 가운데에 짧은 금만 긋는다 */}
          {xTotal - xHave >= 14 ? (
            <>
              <path d={`M${r1(xHave + 2)} ${F.armEnd}V${F.armY}H${r1(xTotal - 1.5)}`} />
              <path d={`M${r1(xTotal - 7)} ${F.armY - 4}L${r1(xTotal - 1.5)} ${F.armY}L${r1(xTotal - 7)} ${F.armY + 4}`} />
            </>
          ) : (
            <path d={`M${r1((xHave + xTotal) / 2)} ${F.armEnd}V${F.armY - 2}`} />
          )}
        </g>
      )}
      {labels.map((s, i) => (
        <text key={s.key} x={r1(at[i]!)} y={F.labelY} textAnchor="middle" className={`${s.cls} c-num`}>
          {s.text}
        </text>
      ))}

      {/* 설계 뒤 */}
      <g clipPath={`url(#${uid}-a)`}>
        <rect x="1" y={F.barY} width={w - 2} height={F.barH} className="st-rest" />
        {cut(after).map((p) => rect(p, F.barY, F.barH))}
        {gaps(after, F.barY, F.barH)}
      </g>
      {/* 지금 */}
      <g clipPath={`url(#${uid}-b)`}>
        <rect x="1" y={F.nowY} width={w - 2} height={F.nowH} className="st-rest" />
        {cut(now).map((p) => rect(p, F.nowY, F.nowH))}
        {gaps(now, F.nowY, F.nowH)}
      </g>

      <line x1={r1(xNeed - 0.75)} x2={r1(xNeed - 0.75)} y1={F.barY - 4} y2={F.nowY + F.nowH + 5} className="c-refline" />
      <text x="1" y={F.footY} className="c-t c-num">
        0
      </text>
      <text x={needEnd ? r1(xNeed) : r1(xNeed + 3)} y={F.footY} textAnchor={needEnd ? "end" : "start"} className="c-ref c-num">
        {needText}
      </text>
    </svg>
  );
}

/** 세로로 놓은 A4에서 판 안쪽의 폭 */
const PAPER = 670;

/**
 * 졸업학점 흐름 막대. 굵은 막대는 설계 뒤, 그 아래 가는 막대는 지금이다. 기준을 넘는 학점도 자르지 않고 기준선을 막대 안에 긋는다.
 * 인쇄할 때는 화면 폭을 다시 재지 않으므로 종이 폭으로 그린 그림을 따로 둔다 (넓은 화면에서 잰 그림은 오른쪽이 잘린다).
 */
function FlowBar({ now, after }: { now: CreditSplit; after: CreditSplit }) {
  const [ref, width] = useWidth();
  return (
    <div className="au-flow">
      <div ref={ref} className="noprint">
        {width > 0 && <FlowSvg now={now} after={after} width={width} />}
      </div>
      <div className="printonly">
        <FlowSvg now={now} after={after} width={PAPER} />
      </div>
    </div>
  );
}

/* ───────── 요건 줄 ───────── */

const tailOf = (it: RequirementItem) => (it.unit === "개" ? "개" : "");
const barLabel = (it: RequirementItem, when: "설계 뒤" | "지금 계획") =>
  `${it.fullLabel} ${when}: ${it.need}${it.unit} 가운데 이수 ${it.done}, 수강 중 ${it.now}, 계획 ${it.plan}${it.lack > 0 ? `, 부족 ${it.lack}` : ""}`;

/** 「지금 계획 → 설계 뒤 / 기준」. 지금 계획은 저장된 학업계획을 다 들었을 때의 값이다. 설계 뒤와 같으면 한 번만 적는다 */
function Nums({ now, after, lead }: { now: RequirementItem; after: RequirementItem; lead?: boolean }) {
  const tail = lead ? "학점" : tailOf(after);
  return (
    <span className="au-pair__num">
      <span className="sr">
        지금 계획 {now.total}
        {after.unit}, 설계 뒤 {after.total}
        {after.unit}, 기준 {after.need}
        {after.unit}
      </span>
      <span aria-hidden="true">
        {now.total !== after.total && (
          <>
            {now.total}
            <i>→</i>
          </>
        )}
        <b>{after.total}</b> / {after.need}
        {tail}
      </span>
    </span>
  );
}

/** 판정 글. 요건 표와 같은 말을 쓴다: 취득으로 채웠으면 「충족」, 계획을 다 들어야 채워지면 「계획 충족」, 모자라면 「N학점 부족」 */
function VerdictText({ item }: { item: RequirementItem }) {
  if (item.verdict === "lack")
    return (
      <span className="au-pair__v v-lack">
        {item.lack}
        {item.unit} 부족
      </span>
    );
  if (item.verdict === "planned") return <span className="au-pair__v v-plan">계획 충족</span>;
  return (
    <span className="au-pair__v v-ok">
      <Icon name="check" />
      충족
    </span>
  );
}

/**
 * 요건 그림. 맨 위는 졸업학점 흐름 막대, 그 아래는 요건마다 막대 두 줄 (굵은 막대 설계 뒤, 가는 막대 지금)이다.
 * 숫자 칸은 「지금 계획 → 설계 뒤 / 기준」, 판정 칸은 설계 뒤의 판정이다. 같은 숫자의 표는 ReqCompareTable이다.
 */
export function ReqFigure({ pairs }: { pairs: ReqPair[] }) {
  const lead = pairs.find((p) => p.after.key === "total");
  const rest = pairs.filter((p) => p.after.key !== "total");
  return (
    <div className="au-fig">
      <div className="au-fig__hd">
        <span className="only-w">구분</span>
        <ul className="key" aria-label="막대 보는 법">
          <li>
            <Swatch kind="done" />
            이수
          </li>
          <li>
            <Swatch kind="now" />
            수강 중
          </li>
          <li>
            <Swatch kind="plan" />
            계획
          </li>
          <li>
            <svg className="au-twobar" width="16" height="12" aria-hidden="true" focusable="false">
              <rect width="16" height="6" rx="2" className="st-done" />
              <rect y="9" width="16" height="3" rx="1.5" className="st-done" />
            </svg>
            위 설계 뒤 · 아래 지금 계획
          </li>
        </ul>
        <span className="au-fig__n">지금 계획 → 설계 뒤 / 기준</span>
        <span className="only-w au-fig__v">판정</span>
      </div>
      <div role="list" className="au-pairs">
        {lead && (
          <div className="au-pair au-pair--lead" role="listitem">
            <span className="au-pair__name">{lead.after.label}</span>
            <FlowBar now={lead.now} after={lead.after} />
            <Nums now={lead.now} after={lead.after} lead />
            <VerdictText item={lead.after} />
          </div>
        )}
        {rest.map(({ now, after }) => {
          const isTrack = after.group === "track1" || after.group === "track2";
          const name = after.sub || !isTrack ? after.label : `${after.groupLabel} 전공`;
          return (
            <div key={after.key} className={`au-pair ${after.sub ? "au-pair--sub" : ""}`} role="listitem">
              <span className="au-pair__name">
                {name}
                {!after.sub && isTrack && after.groupNote && (
                  <>
                    {" "}
                    <small>{after.groupNote}</small>
                  </>
                )}
              </span>
              <span className="au-pair__bars">
                <SplitBar split={after} label={barLabel(after, "설계 뒤")} />
                <SplitBar split={now} label={barLabel(now, "지금 계획")} />
              </span>
              <Nums now={now} after={after} />
              <VerdictText item={after} />
            </div>
          );
        })}
      </div>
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
