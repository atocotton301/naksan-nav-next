// 트랙 비교. 조건 → 요건별 묶음 막대와 같은 숫자의 표(맨 아래 판정) → 인정이 달라지는 과목과 누적 학점 → 학기별 계획 → 다른 트랙 찾기 → 전제와 확인처.
// 계산은 lib/trackSwitch.ts를 그대로 쓴다. 표와 그래프의 값은 compare-data에서 같이 받는다.
import "./compare.css";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { go } from "../App";
import { creditSplit } from "../lib/chartData";
import { loadSolver, resetSolver } from "../lib/highsSolver";
import { anchorOf, evaluateCase, type SwitchContext, type TakenMove, type TrackCase } from "../lib/trackSwitch";
import { REGULAR, TRACK_GROUPS, useApp } from "../state/store";
import type { TrackRef } from "../types";
import { TableView } from "../ui/charts";
import { Button, CatTag, Empty, Note, Panel, Seg, Tabs, useNarrow } from "../ui/kit";
import { PlanBoards } from "./compare-board";
import { ReqBars, SeriesKey, TrackLines } from "./compare-charts";
import { barGroups, broken, CAUSE, factsOf, fullTitle, graduates, lineData, seriesOf, signed, sumCredits, termNames, viewOf, withRo, type LineData, type Series, type TermName } from "./compare-data";
import { Finder } from "./compare-finder";

type Run = { state: "loading" } | { state: "error" } | { state: "done"; ctx: SwitchContext; cases: TrackCase[] };

const NONE: TrackCase[] = [];
const pause = (ms = 0) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const dash = <span className="cp-z">–</span>;

/** 인정 트랙을 바꿔 센 과목. 「자료구조(제1트랙 인정)」 */
const reassignedNames = (c: TrackCase) => c.reassigned.map((r) => `${r.from.name}(제${r.to.trackSlot ?? 1}트랙 인정)`).join(", ");

export function Compare() {
  const app = useApp();
  const { student, saved, labelOf } = app;
  const start = saved.current;
  const hasTrack2 = !!student.track2;
  const narrow = useNarrow();

  const groups = useMemo(
    () =>
      TRACK_GROUPS.map((g) => ({
        name: g.name,
        refs: g.refs.filter((r) => r.track.id !== student.track1.track.id && r.track.id !== student.track2?.track.id),
      })).filter((g) => g.refs.length),
    [student.track1, student.track2],
  );
  const all = useMemo(() => groups.flatMap((g) => g.refs), [groups]);

  const [picks, setPicks] = useState<[string, string]>(() => {
    // 제1트랙과 같은 학부의 다른 트랙부터. 없으면 같은 단과대학의 트랙.
    const mate = all.find((r) => r.unit === student.track1.unit) ?? all.find((r) => r.college === student.track1.college) ?? all[0];
    return [mate?.track.id ?? "", ""];
  });
  const [light, setLight] = useState(false);
  const [run, setRun] = useState<Run>({ state: "loading" });
  const [again, setAgain] = useState(0);
  /** 바꾸기 확인 상자를 연 트랙 */
  const [asking, setAsking] = useState<string | null>(null);
  /** 고른 후보와 「달라지는 과목만」. 다시 계산해도 남도록 여기에 둔다. 과목 표와 학기별 계획이 같은 값을 쓴다 */
  const [tab, setTab] = useState<string | null>(null);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  /** 비교를 계산하는 동안에는 0이 아니다. 그동안 다른 트랙 찾기의 계산은 잠깐 쉰다 */
  const busy = useRef(0);
  const seq = useRef(0);

  // app은 저장 값이 조금만 바뀌어도 새로 만들어진다. 계산에 실제로 쓰는 값이 바뀔 때만 다시 계산한다.
  // switchContext가 읽는 것: 학생, 학기별 계획, 교육과정 밖 과목, 과목 찾기 표.
  const { plans, extraCourses } = saved;
  const { byId } = app;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ctx = useMemo(() => app.switchContext(start, light), [student, plans, extraCourses, byId, start, light]);

  useEffect(() => {
    let alive = true;
    const id = ++seq.current;
    busy.current = id;
    setRun({ state: "loading" });
    setAsking(null);
    const ids = [...new Set(picks.filter(Boolean))];
    const refs = [student.track2, ...ids.map((p) => all.find((r) => r.track.id === p))].filter((r): r is TrackRef => !!r);
    void (async () => {
      const cases: TrackCase[] = [];
      // 지금 제2트랙을 먼저 풀고 그 계획을 다른 후보의 기준으로 넘긴다. 꼭 달라지는 과목만 달라 보이게 하려는 것이다.
      let anchor: Record<string, number> | undefined;
      try {
        for (const ref of refs) {
          const solver = await loadSolver();
          // 한 트랙씩 계산하고 화면이 멈추지 않게 잠깐 쉰다.
          await pause();
          if (!alive) return;
          const c = evaluateCase(ctx, ref, solver, anchor);
          if (c.verdict === "error") resetSolver();
          else if (c.current) anchor = anchorOf(c);
          cases.push(c);
        }
        if (alive) setRun({ state: "done", ctx, cases });
      } catch {
        if (alive) setRun({ state: "error" });
      } finally {
        if (busy.current === id) busy.current = 0;
      }
    })();
    return () => {
      alive = false;
      if (busy.current === id) busy.current = 0;
    };
  }, [ctx, picks, all, student.track2, again]);

  // 조건이 바뀐 뒤 새 계산이 끝나기 전에는 앞의 결과를 보이지 않는다 (지금 계획과 숫자가 어긋난다).
  const cases = run.state === "done" && run.ctx === ctx ? run.cases : NONE;
  const loading = run.state === "loading" || (run.state === "done" && run.ctx !== ctx);
  const failed = run.state === "error" || cases.some(broken);
  const series = useMemo(() => seriesOf(cases), [cases]);
  const lines = useMemo(() => lineData(app, cases, series, start), [app, cases, series, start]);
  const terms = useMemo(() => termNames(app, lines), [app, lines]);
  const need = creditSplit(app).need;

  const pick = (slot: 0 | 1, id: string) => {
    setPicks((prev) => (slot === 0 ? [id, prev[1]] : [prev[0], id]));
    if (id) setTab(id);
  };

  /** 다른 트랙 찾기에서 고른 트랙을 둘째 후보 자리에 넣고 비교 결과로 올라간다 */
  const addPick = (id: string) => {
    setPicks((prev) => [prev[0], id]);
    setTab(id);
    resultRef.current?.scrollIntoView({ block: "start" });
  };

  const apply = (c: TrackCase) => {
    app.applySwitch(c);
    go("plan");
  };

  /** 확인할 곳: 제1트랙과 비교한 트랙의 사무실 (같은 트랙은 한 번만) */
  const offices = [student.track1, ...cases.map((c) => c.ref)].filter((r, i, list) => list.findIndex((x) => x.track.id === r.track.id) === i);

  const premises: [string, string][] = [
    ["상호 인정 과목", "후보 트랙 교육과정에 이름이 같은 과목 (상호 인정 과목 목록 자료가 없어 둔 가정)"],
    ["일반선택 전환", "인정되지 않는 이전 트랙 전공과목. 졸업학점에는 포함"],
    ["학점인정프로그램", "현장실습이나 교환학생으로 받은 전공학점은 별도 신청 필요"],
    ["중복 인정", "한 과목은 한 트랙에만 인정. 상호 인정 과목은 신청 기간에 인정 트랙 변경 가능"],
    ...(hasTrack2 ? ([["과목 배치", "후보 계획은 지금 트랙 계획과 같은 학기에 우선 배치"]] as [string, string][]) : []),
    ["개설 학기", "2026학년도와 같은 학기에 개설된다고 가정"],
    ["제외 항목", "비교과 포인트, 트랙별 졸업요건"],
    ["근거 공지", "학사운영팀 「트랙변경에 따른 학점인정 전공과목 전공 인정 신청 안내」(2026-09-10), 「선택 트랙 간 상호 전공과목 변경신청 시행 안내」(2026-10-13)"],
  ];
  const premiseTable = (
    <div className="table-wrap">
      <table className="tbl cp-info">
        <caption className="sr">비교 전제</caption>
        <thead>
          <tr>
            <th scope="col">구분</th>
            <th scope="col">내용</th>
          </tr>
        </thead>
        <tbody>
          {premises.map(([label, text]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const moves = cases.length > 0 && <Moves cases={cases} series={series} tab={tab} onTab={setTab} />;

  return (
    <>
      <Panel title="비교 조건" level="sub" className="cp-cond">
        <div className="query">
          {([0, 1] as const).map((slot) => (
            <label key={slot} className="field">
              <span>{slot === 0 ? "후보 트랙" : "후보 트랙 2 (선택)"}</span>
              <select value={picks[slot]} onChange={(e) => pick(slot, e.target.value)}>
                {slot === 1 && <option value="">선택 안 함</option>}
                {groups.map((g) => (
                  <optgroup key={g.name} label={g.name}>
                    {g.refs.map((r) => (
                      <option key={r.track.id} value={r.track.id} disabled={picks[1 - slot] === r.track.id}>
                        {r.track.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          ))}
          <div className="field query__fit">
            <span>학기당 학점</span>
            <Seg
              label="학기당 학점"
              value={light}
              options={[
                { value: false, label: `한도 ${app.capOf(start)}학점` },
                { value: true, label: "15학점" },
              ]}
              onChange={setLight}
            />
          </div>
        </div>
        <dl className="cp-facts" aria-label="계산 기준">
          <div>
            <dt>시작 학기</dt>
            <dd>{labelOf(start)}</dd>
          </div>
          <div>
            <dt>이수 학점</dt>
            <dd>{sumCredits(ctx.taken)}학점</dd>
          </div>
          <div>
            <dt>남은 정규 학기</dt>
            <dd>{Math.max(0, REGULAR - start)}개</dd>
          </div>
          <div>
            <dt>제1트랙</dt>
            <dd>{student.track1.track.name}</dd>
          </div>
        </dl>
      </Panel>

      <div className="cp-anchor" ref={resultRef}>
        <Panel
          title="비교 결과"
          icon="compare"
          meta="교과 졸업요건 기준"
          aside={
            failed && (
              <Button size="sm" onClick={() => setAgain((n) => n + 1)}>
                다시 계산
              </Button>
            )
          }
        >
          {loading && (
            <div className="cp-wait" role="status">
              <b>계산 중</b>
              <span>트랙별 졸업요건과 개설 학기 대조</span>
            </div>
          )}
          {run.state === "error" && (
            <p className="error" role="alert">
              계산 도구를 불러오지 못했으니 인터넷 연결을 확인한 뒤 다시 계산하시기 바랍니다.
            </p>
          )}
          {cases.length > 0 && <Result cases={cases} series={series} asking={asking} onAsk={setAsking} onApply={apply} />}
        </Panel>
      </div>

      {cases.length > 0 &&
        (lines.length > 0 ? (
          <div className="cols cols--7-5">
            {moves}
            <Timing cases={cases} series={series} lines={lines} terms={terms} need={need} start={start} />
          </div>
        ) : (
          moves
        ))}

      {cases.length > 0 && <PlanBoards cases={cases} series={series} tab={tab} onTab={setTab} onlyDiff={onlyDiff} onOnlyDiff={setOnlyDiff} />}

      <Finder ctx={ctx} all={all} picks={picks} busy={busy} onPick={addPick} />

      <div className="cols cols--7-5">
        <Panel title="비교 전제" level="sub" meta={`${premises.length}건`}>
          {narrow ? <TableView label="전제 보기">{premiseTable}</TableView> : premiseTable}
        </Panel>
        <Panel title="확인처" level="sub">
          <div className="table-wrap">
            <table className="tbl cp-info">
              <caption className="sr">트랙 변경을 확인할 곳</caption>
              <thead>
                <tr>
                  <th scope="col">구분</th>
                  <th scope="col">위치</th>
                  <th scope="col">전화</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">학사운영팀</th>
                  <td>{dash}</td>
                  <td className="cp-tel">760-4219</td>
                </tr>
                {offices.map((r) => (
                  <tr key={r.track.id}>
                    <th scope="row">{r.track.name} 사무실</th>
                    <td>{r.track.room}</td>
                    <td className="cp-tel">{r.track.phone}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Note>본 결과는 참고용이며 확정은 학사운영팀이나 트랙 사무실에서 확인하시기 바랍니다.</Note>
        </Panel>
      </div>
    </>
  );
}

/* ───────── 비교 결과: 묶음 막대, 표, 판정, 바꾸기 ───────── */

function Result({
  cases,
  series,
  asking,
  onAsk,
  onApply,
}: {
  cases: TrackCase[];
  series: Series[];
  asking: string | null;
  onAsk: (trackId: string | null) => void;
  onApply: (c: TrackCase) => void;
}) {
  const { student, saved, labelOf } = useApp();
  const hasTrack2 = !!student.track2;
  const boxId = useId();
  const base = cases.find((c) => c.current);
  const groups = barGroups(cases, series);
  const cols = cases.map((c, i) => ({ c, s: series[i]!, view: viewOf(c), dead: broken(c), ...factsOf(c, base) }));
  type Col = (typeof cols)[number];
  const span = cols.length + 2;
  /** 계획을 다 들어도 못 채우는 요건. 트랙마다 다를 수 있어서 이름으로 모아 줄을 세운다 */
  const shorts = [...new Map(cols.flatMap((x) => (x.dead ? [] : x.c.final.shortfalls.map((s) => [s.key, s.label] as const)))).entries()];
  const candidates = cols.filter((x) => !x.c.current && !x.dead);
  const asked = candidates.find((x) => x.s.id === asking);
  const verb = hasTrack2 ? "변경" : "선택";
  /** 「정규 학기 내」. 좁은 화면에서는 판정 줄의 머리에 한 번만 적는다 */
  const lead = cols.find((x) => x.view.lead)?.view.lead;

  const line = (label: ReactNode, cell: (x: Col) => ReactNode, cls?: string, key?: string) => (
    <tr key={key} className={cls}>
      <th scope="row">{label}</th>
      <td className="n" />
      {cols.map((x) => (
        <td key={x.s.id} className="n">
          {cell(x)}
        </td>
      ))}
    </tr>
  );
  const head = (label: string, note?: string) => (
    <tr className="grp">
      <th colSpan={span} scope="rowgroup">
        {label}
        {note && <span>{note}</span>}
      </th>
    </tr>
  );

  return (
    <>
      <p className="sr" role="status">
        {cols.map((x) => `${x.s.role} ${x.s.name} ${fullTitle(x.view)}`).join(", ")}
      </p>
      <SeriesKey series={series} />

      <div className={`cp-result cp-result--${cols.length}`}>
        {groups.some((g) => g.rows.length > 0) && <ReqBars groups={groups} planFrom={labelOf(saved.current)} />}

        <div className="table-wrap">
          <table className={`tbl cp-cmp cp-cmp--${cols.length} cp-vs`}>
            <caption className="sr">제2트랙 전공 요건과 졸업 판정 비교</caption>
            <thead>
              <tr>
                <th scope="col">구분</th>
                <th scope="col" className="n">
                  기준
                </th>
                {cols.map(({ s }) => (
                  <th key={s.id} scope="col" className="n">
                    <span className="cp-vs__role">
                      <i className={`cp-dot cp-b${s.slot}`} aria-hidden="true" />
                      {s.role}
                    </span>
                    <small className="only-w">{s.name}</small>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {head("제2트랙 전공 요건", "계획 포함 학점")}
              {groups.map((g) => (
                <tr key={g.key} className={g.key === "total" ? undefined : "sub"}>
                  <th scope="row">{g.label}</th>
                  <td className="n">
                    {g.need}
                    <span className="only-w">학점</span>
                  </td>
                  {cols.map(({ c, s, dead, count }) => {
                    const p = c.progress.find((x) => x.key === g.key);
                    if (!p || dead)
                      return (
                        <td key={s.id} className="n">
                          {dash}
                        </td>
                      );
                    const lack = Math.max(0, p.need - p.end);
                    return (
                      <td key={s.id} className={`n ${lack > 0 ? "cp-lack" : ""}`}>
                        <b>{p.end}</b>
                        <span className="only-w">학점</span>
                        {lack > 0 && <em className="v-lack">{lack}학점 부족</em>}
                        <small>
                          이수 {p.now}
                          {g.key === "total" && (
                            <>
                              {" "}
                              <span className="cp-nb">({count}과목)</span>
                            </>
                          )}
                        </small>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>

            {shorts.length > 0 && (
              <tbody>
                {head("미충족 요건")}
                {shorts.map(([key, label]) =>
                  line(
                    label,
                    ({ c, dead }) => {
                      const s = dead ? undefined : c.final.shortfalls.find((x) => x.key === key);
                      return s ? (
                        <>
                          <em className="v-lack">
                            {s.short}
                            {s.unit} 부족
                          </em>
                          <small>{CAUSE[s.cause]}</small>
                        </>
                      ) : (
                        dash
                      );
                    },
                    "sub",
                    key,
                  ),
                )}
              </tbody>
            )}

            <tfoot>
              <tr>
                <th scope="row">
                  판정
                  {lead && <small className="only-n">{lead}</small>}
                </th>
                <td />
                {cols.map(({ s, view }) => (
                  <td key={s.id} className={`n cp-j cp-j--${view.tone}`}>
                    <b>
                      {view.lead && <span className="cp-j__lead">{view.lead} </span>}
                      {view.title}
                    </b>
                    {view.detail && <small>{view.detail}</small>}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {candidates.length > 0 && (
        <div className="cp-acts" role="group" aria-label={`제2트랙 ${verb}`}>
          {candidates.map(({ s }) => {
            const open = asking === s.id;
            return (
              <Button key={s.id} expanded={open} controls={open ? boxId : undefined} onClick={() => onAsk(open ? null : s.id)}>
                {hasTrack2 ? `${withRo(s.name)} 변경` : `${s.name} 선택`}
              </Button>
            );
          })}
        </div>
      )}

      {asked && (
        <div id={boxId} className="confirm" role="group" aria-label={`${asked.s.name} ${verb} 확인`}>
          <b>
            {verb}할 제2트랙 : {asked.s.name}
          </b>
          <p>앱 안의 학업계획만 바뀌며 지금 계획은 내 정보의 저장한 설계에 남습니다.</p>
          <p>실제 {hasTrack2 ? "트랙 변경" : "제2트랙 선택"}은 정해진 기간에 종합정보시스템에서 신청합니다.</p>
          <p className={`cp-v--${asked.view.tone}`}>
            판정 : {fullTitle(asked.view)}
            {asked.view.detail && ` (${asked.view.detail})`}
          </p>
          <div className="confirm__btns">
            <Button variant="pri" icon="plan" onClick={() => onApply(asked.c)}>
              {verb}하고 계획 담기
            </Button>
            <Button onClick={() => onAsk(null)}>취소</Button>
          </div>
        </div>
      )}
    </>
  );
}

/* ───────── 이수 과목 인정 변화 ───────── */

/** 이미 들은 제2트랙 과목이 후보 트랙에서 어떻게 되는지. 후보가 둘이면 탭으로 고른다 */
function Moves({ cases, series, tab, onTab }: { cases: TrackCase[]; series: Series[]; tab: string | null; onTab: (trackId: string) => void }) {
  const now = cases.find((c) => c.current);
  const candidates = cases.flatMap((c, i) => (c.current ? [] : [{ c, s: series[i]! }]));
  const shown = candidates.find((x) => x.s.id === tab) ?? candidates[0];
  const kept = shown ? shown.c.moves.filter((m) => m.fate !== "general") : [];
  const lost = shown ? shown.c.moves.filter((m) => m.fate === "general") : [];
  const total = shown ? sumCredits(shown.c.moves.map((m) => m.from)) : 0;
  /** 앞서 트랙을 바꾸면서 이미 일반선택이 된 과목. 이번에 새로 바뀌는 것이 아니다 */
  const was = (m: TakenMove) => m.from.category === "일반선택";
  const already = lost.filter(was).length;
  /** 이미 들은 과목의 인정 트랙을 바꿔야 성립하는 계획. 보고 있는 후보와 지금 트랙 */
  const swaps = [...(shown ? [{ role: shown.s.role, c: shown.c }] : []), ...(now ? [{ role: "지금", c: now }] : [])].flatMap((x) => (x.c.reassigned.length > 0 ? [{ role: x.role, names: reassignedNames(x.c) }] : []));

  const fate = (m: TakenMove) =>
    m.fate === "recognized" ? (
      "전공 인정"
    ) : m.fate === "toTrack1" ? (
      <>
        제1트랙 인정 <small>확인 필요</small>
      </>
    ) : was(m) ? (
      "일반선택 유지"
    ) : (
      <b className="v-lack">일반선택 전환</b>
    );

  return (
    <Panel title="이수 과목 인정 변화" icon="list" meta={shown && shown.c.moves.length > 0 ? `제2트랙 과목 ${shown.c.moves.length}개 · ${total}학점` : undefined} className="cp-moves">
      {candidates.length > 1 && (
        <Tabs
          label="인정 변화를 볼 후보"
          className="cp-tabs"
          value={shown?.s.id ?? ""}
          options={candidates.map(({ s }) => ({
            value: s.id,
            label: (
              <>
                <b>{s.role}</b>
                <small>{s.name}</small>
              </>
            ),
          }))}
          onChange={onTab}
        />
      )}
      {!shown && <Empty title="비교할 후보 트랙 없음" />}
      {shown &&
        (shown.c.moves.length === 0 ? (
          <Empty title="이수한 제2트랙 과목 없음" />
        ) : (
          <div className="table-wrap">
            <table className="tbl cp-mv">
              <caption className="sr">{shown.s.name} 기준으로 다시 센 이수 제2트랙 과목</caption>
              <thead>
                <tr>
                  <th scope="col">과목명</th>
                  <th scope="col" className="n">
                    학점
                  </th>
                  <th scope="col" className="only-w">
                    지금
                  </th>
                  <th scope="col">
                    {shown.s.role} <small className="only-w">{shown.s.name}</small>
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...kept, ...lost].map((m) => (
                  <tr key={m.from.id} className={m.fate === "general" && !was(m) ? "is-lack" : undefined}>
                    <th scope="row">
                      {m.from.name}
                      <small className="only-n">지금 {m.from.category}</small>
                    </th>
                    <td className="n">{m.from.credits}</td>
                    <td className="only-w">{m.from.category}</td>
                    <td>
                      <span className="cp-fate">
                        <CatTag category={m.to.category} short />
                        <span>{fate(m)}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">합계 {shown.c.moves.length}과목</th>
                  <td className="n">{total}</td>
                  <td className="only-w" />
                  <td>
                    인정 {kept.length}과목 {total - shown.c.general}학점 · 일반선택 {lost.length}과목 {shown.c.general}학점
                    {already > 0 && ` (이미 일반선택 ${already}과목)`}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        ))}
      {swaps.length > 0 && (
        <>
          <dl className="cp-facts cp-swaps">
            {swaps.map((x) => (
              <div key={x.role}>
                <dt>{x.role} 계획</dt>
                <dd>{x.names}</dd>
              </div>
            ))}
          </dl>
          <Note>인정 트랙을 바꿔 계산한 이수 과목은 신청 기간에 종합정보시스템에서 인정 트랙 변경을 신청해야 합니다.</Note>
        </>
      )}
    </Panel>
  );
}

/* ───────── 졸업 시점: 누적 학점 선과 남은 학기 계획의 숫자 ───────── */

function Timing({ cases, series, lines, terms, need, start }: { cases: TrackCase[]; series: Series[]; lines: LineData[]; terms: TermName[]; need: number; start: number }) {
  const { labelOf, gradOf } = useApp();
  const base = cases.find((c) => c.current);
  const cols = cases.map((c, i) => ({ c, s: series[i]!, dead: broken(c), line: lines.find((l) => l.series.id === series[i]!.id), ...factsOf(c, base) }));
  type Col = (typeof cols)[number];
  const line = (label: ReactNode, cell: (x: Col) => ReactNode) => (
    <tr>
      <th scope="row">{label}</th>
      {cols.map((x) => (
        <td key={x.s.id} className="n">
          {cell(x)}
        </td>
      ))}
    </tr>
  );
  return (
    <Panel title="졸업 시점" level="sub" meta={`졸업 기준 ${need}학점`} className="cp-cum">
      <TrackLines lines={lines} terms={terms} need={need} start={start} />
      <div className="table-wrap">
        <table className={`tbl cp-cmp cp-cmp--${cols.length}`}>
          <caption className="sr">트랙별 졸업 예정과 남은 학기 계획</caption>
          <thead>
            <tr>
              <th scope="col">구분</th>
              {cols.map(({ s }) => (
                <th key={s.id} scope="col" className="n">
                  <span className="cp-vs__role">
                    <i className={`cp-dot cp-b${s.slot}`} aria-hidden="true" />
                    {s.role}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {line("졸업 예정", ({ c, gap }) =>
              graduates(c) ? (
                <>
                  <b>{gradOf(c.lastSemester)}</b>
                  <small>{labelOf(c.lastSemester)}</small>
                  {gap !== null && <small>{gap === 0 ? "지금과 같음" : `지금 대비 ${signed(gap)}학기`}</small>}
                </>
              ) : (
                dash
              ),
            )}
            {line("누적 학점", ({ line: l }) =>
              l ? (
                <>
                  <b>{l.total}</b>
                  <span className="only-w">학점</span>
                  <small>{labelOf(l.last)}까지</small>
                </>
              ) : (
                dash
              ),
            )}
            {line("추가 이수 전공", ({ c, dead, more }) =>
              dead ? (
                dash
              ) : (
                <>
                  <b>{c.toTake}</b>
                  <span className="only-w">학점</span>
                  {more !== null && <small>{more === 0 ? "지금과 같음" : `지금 대비 ${signed(more)}`}</small>}
                </>
              ),
            )}
            {line("예시 과목", ({ c, dead }) => (dead ? dash : c.sampleCount > 0 ? <b>{c.sampleCount}개</b> : "없음"))}
          </tbody>
        </table>
      </div>
      <TableView label="학기별 표로 보기">
        <div className="table-wrap">
          <table className="tbl">
            <caption className="sr">트랙별 학기별 누적 학점</caption>
            <thead>
              <tr>
                <th scope="col">학기</th>
                {lines.map((l) => (
                  <th key={l.series.id} scope="col">
                    {l.series.role}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {terms.map((t) => (
                <tr key={t.index} className={t.index === start ? "is-now" : undefined}>
                  <th scope="row">
                    {t.short} <small>{t.index < start ? "이수" : "계획"}</small>
                  </th>
                  {lines.map((l) =>
                    t.index <= l.last ? (
                      <td key={l.series.id}>
                        {l.values[t.index]} <small>+{l.credits[t.index]}</small>
                      </td>
                    ) : (
                      <td key={l.series.id} className="z">
                        –
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">합계</th>
                {lines.map((l) => (
                  <td key={l.series.id}>{l.total}</td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </TableView>
    </Panel>
  );
}
