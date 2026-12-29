// 다른 트랙 찾기. 제1트랙과 지금 제2트랙을 뺀 모든 트랙의 인정 학점을 바로 보이고, 판정은 한 트랙씩 풀어서 채운다.
import { useEffect, useId, useMemo, useRef, useState, type MutableRefObject } from "react";
import type { LpSolver } from "../lib/autoPlan";
import { loadSolver, resetSolver } from "../lib/highsSolver";
import { evaluateCase, glance, type SwitchContext } from "../lib/trackSwitch";
import type { TrackRef } from "../types";
import { Button, Empty, Note, Panel, Tabs } from "../ui/kit";
import { TrackName } from "./compare-charts";
import { REGULAR } from "../lib/planView";
import { scanText, scanKind, type ScanKind } from "./compare-data";

type Filter = "all" | "ok" | "more" | "blocked";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "ok", label: "가능" },
  { value: "more", label: "학기 추가" },
  { value: "blocked", label: "미충족·보류" },
];
const inFilter = (filter: Filter, kind: ScanKind | undefined) => filter === "all" || (filter === "blocked" ? kind === "lack" || kind === "hold" : kind === filter);

/** 처음 보이는 줄 수 */
const FIRST_ROWS = 12;

const pause = (ms = 0) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/**
 * 한 트랙을 남은 정규 학기로 한 번만 푼다. 미충족이면 까닭(과목 중복인지 개설 자료 부족인지)까지 알아야 비교 결과와 같은 말로 적을 수 있어서 evaluateCase를 쓴다.
 * 초과학기를 늘려 가며 다시 푸는 것은 둘째 풀이를 막아 멈춘다. 풀이는 오류를 받으면 정규 학기의 결과를 돌려준다.
 */
function scanOne(ctx: SwitchContext, ref: TrackRef, solver: LpSolver): ScanKind {
  let used = false;
  const once: LpSolver = {
    solve: (problem, options) => {
      if (used) throw new Error("정규 학기만 푼다");
      used = true;
      return solver.solve(problem, options);
    },
  };
  return scanKind(evaluateCase(ctx, ref, once));
}

export function Finder({
  ctx,
  all,
  picks,
  busy,
  onPick,
}: {
  ctx: SwitchContext;
  all: TrackRef[];
  picks: string[];
  /** 비교 결과를 계산하는 동안에는 0이 아니다 */
  busy: MutableRefObject<number>;
  onPick: (trackId: string) => void;
}) {
  const SCAN = scanText(ctx.regular);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [showAll, setShowAll] = useState(false);
  const [scan, setScan] = useState<{ ctx: SwitchContext | null; done: Record<string, ScanKind> }>({ ctx: null, done: {} });
  const [noSolver, setNoSolver] = useState(false);
  /** 계산해 둔 판정. 접었다가 다시 열면 이어서 계산한다 */
  const store = useRef<{ ctx: SwitchContext | null; done: Record<string, ScanKind> }>({ ctx: null, done: {} });
  const bodyId = useId();

  // 풀이 없이 바로 알 수 있는 값으로 먼저 줄을 세운다. 인정 학점이 많은 순, 일반선택 학점이 적은 순, 이름 순.
  const rows = useMemo(
    () =>
      open
        ? all
            .map((ref) => glance(ctx, ref))
            .sort((a, b) => b.recognized - a.recognized || a.general - b.general || a.ref.track.name.localeCompare(b.ref.track.name, "ko"))
        : [],
    [open, ctx, all],
  );

  useEffect(() => {
    if (!open) return;
    let alive = true;
    // 조건이나 학생 정보가 바뀌면 처음부터 다시 계산한다.
    if (store.current.ctx !== ctx) store.current = { ctx, done: {} };
    const mine = store.current;
    setScan({ ctx, done: { ...mine.done } });
    setNoSolver(false);
    void (async () => {
      for (const row of rows) {
        const id = row.ref.track.id;
        // 계산에 실패한 트랙은 목록을 다시 열 때 한 번 더 계산한다.
        if (mine.done[id] && mine.done[id] !== "error") continue;
        await pause();
        // 비교 결과를 계산하는 동안에는 기다린다.
        while (alive && busy.current) await pause(60);
        if (!alive) return;
        let solver: LpSolver;
        try {
          solver = await loadSolver();
        } catch {
          if (alive) setNoSolver(true);
          return;
        }
        if (!alive) return;
        let verdict: ScanKind;
        try {
          verdict = scanOne(ctx, row.ref, solver);
        } catch {
          verdict = "error";
        }
        // 풀이 중에 오류가 나면 다음 트랙에서 풀이 도구를 새로 받는다.
        if (verdict === "error") resetSolver();
        mine.done[id] = verdict;
        setScan({ ctx, done: { ...mine.done } });
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, ctx, rows, busy]);

  const done = scan.ctx === ctx ? scan.done : {};
  const count = rows.filter((r) => done[r.ref.track.id]).length;
  const list = rows.filter((r) => inFilter(filter, done[r.ref.track.id]));
  const visible = showAll ? list : list.slice(0, FIRST_ROWS);

  return (
    <Panel
      title="다른 트랙 찾기"
      level="sub"
      className={`cp-find ${open ? "" : "cp-find--closed"}`}
      meta={`제1트랙${ctx.student.track2 ? "과 지금 제2트랙" : ""} 제외 ${all.length}개 트랙`}
      aside={
        <Button size="sm" expanded={open} controls={bodyId} onClick={() => setOpen((v) => !v)}>
          {open ? "목록 접기" : "목록 보기"}
        </Button>
      }
    >
      <div id={bodyId} className="cp-find__body" hidden={!open}>
        {open && (
          <>
            <div className="cp-find__bar">
              <Tabs label="판정으로 거르기" value={filter} options={FILTERS.map((f) => (f.value === "more" && ctx.regular < REGULAR ? { ...f, label: `${ctx.regular}학기 불가` } : f))} onChange={setFilter} />
              <p className="cp-find__count" role="status">
                {ctx.regular < REGULAR ? `${ctx.regular}학기` : "정규 학기"} 기준 판정 <b>{count}</b> / {rows.length}
              </p>
            </div>
            {noSolver && (
              <p className="error" role="alert">
                계산 도구를 불러오지 못했으니 인터넷 연결을 확인한 뒤 목록을 다시 여시기 바랍니다.
              </p>
            )}
            {list.length === 0 && <Empty title={count < rows.length ? "해당 판정 트랙 없음 (계산 중)" : "해당 판정 트랙 없음"} />}
            {visible.length > 0 && (
              // 좁은 폭에서 줄을 격자로 접어 그리기 때문에 표의 역할을 role로 한 번 더 적는다.
              <table className="tbl cp-find__tbl" role="table">
                <caption className="sr">다른 트랙의 인정 학점과 판정</caption>
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col" role="columnheader">
                      트랙
                    </th>
                    <th scope="col" role="columnheader" className="cp-find__unit">
                      단과대학 · 학부
                    </th>
                    <th scope="col" role="columnheader" className="n">
                      전공 인정
                    </th>
                    <th scope="col" role="columnheader" className="n">
                      일반선택 전환
                    </th>
                    <th scope="col" role="columnheader">
                      판정
                    </th>
                    <th scope="col" role="columnheader" className="cp-find__act">
                      비교
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {visible.map((r) => {
                    const id = r.ref.track.id;
                    const verdict = done[id];
                    const using = picks.includes(id);
                    const shown = verdict ? SCAN[verdict] : noSolver ? SCAN.error : { text: "계산 중", cls: "cp-z" };
                    return (
                      <tr key={id} role="row">
                        <th scope="row" role="rowheader" className="cp-find__name">
                          <TrackName name={r.ref.track.name} />
                          {r.sample && <small>예시</small>}
                        </th>
                        <td role="cell" className="cp-find__unit">
                          {r.ref.college} · <span className="cp-nb">{r.ref.unit}</span>
                        </td>
                        <td role="cell" className="n cp-find__rec">
                          <span className="cp-lab">전공 인정 </span>
                          {r.recognized}
                          <span className="cp-lab">학점</span>
                        </td>
                        <td role="cell" className="n cp-find__gen">
                          <span className="cp-lab">일반선택 </span>
                          {r.general}
                          <span className="cp-lab">학점</span>
                        </td>
                        <td role="cell" className="cp-find__verdict">
                          <span className={shown.cls}>{shown.text}</span>
                        </td>
                        <td role="cell" className="cp-find__act">
                          {using ? (
                            <span className="badge">비교 중</span>
                          ) : (
                            <Button size="sm" label={`${r.ref.track.name} 비교에 추가`} onClick={() => onPick(id)}>
                              비교에 추가
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {!showAll && list.length > FIRST_ROWS && (
              <Button block onClick={() => setShowAll(true)}>
                나머지 {list.length - FIRST_ROWS}개 더 보기
              </Button>
            )}
            <Note>이수 과목의 전공 인정 학점이 많은 순서이며 추천 순서가 아닙니다.</Note>
          </>
        )}
      </div>
    </Panel>
  );
}
