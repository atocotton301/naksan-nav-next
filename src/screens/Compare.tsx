// 제2트랙 비교. 트랙이 열이고 항목이 줄인 비교표가 가운데 있다.
// 그 아래에 이미 들은 과목 표, 같은 학기를 한 줄에 놓은 계획판, 다른 트랙 찾기가 온다.
// 계산은 lib/trackSwitch.ts 를 그대로 쓴다. 근거와 가정은 맨 아래 「이 비교의 전제」에 적는다.
import "./compare.css";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type MutableRefObject, type ReactNode } from "react";
import { go } from "../App";
import { normName } from "../data/hansung";
import type { LpSolver, Shortfall } from "../lib/autoPlan";
import { loadSolver, resetSolver } from "../lib/highsSolver";
import { anchorOf, evaluateCase, glance, scanVerdict, type ScanVerdict, type SwitchContext, type TakenMove, type TrackCase } from "../lib/trackSwitch";
import { REGULAR, TRACK_GROUPS, useApp } from "../state/store";
import type { Course, TrackRef } from "../types";
import { Card, CatTag, CourseRow, InfoTable, Notice, Seg, SemBox, type Tone } from "../ui/kit";

type Run = { state: "loading" } | { state: "error" } | { state: "done"; cases: TrackCase[] };
type Filter = "all" | "ok" | "more" | "blocked";

/** 비교표와 계획판이 같이 쓰는 판정 글 */
interface View {
  tone: Tone;
  tag: string;
  title: string;
  text: string;
}

/** 판정 이름표의 색. 뜻은 이름표의 글이 말한다 */
const TONE_TAG: Record<Tone, string> = { ok: "", warn: "cp-tag--warn", bad: "cp-tag--bad" };

const CAUSE: Record<Shortfall["cause"], string> = {
  data: "2026학년도에 열린 과목만으로는 채울 수 없어요.",
  shared: "두 트랙이 같은 과목을 요구해요. 한 과목은 한 트랙에만 셀 수 있어요.",
  capacity: "남은 학기와 학점 한도 안에 다 넣지 못했어요.",
};

const SCAN: Record<ScanVerdict, { text: string; tone: string }> = {
  ok: { text: "제때 졸업", tone: "cp-v--ok" },
  more: { text: "학기 더 필요", tone: "cp-v--warn" },
  blocked: { text: "요건 못 채움", tone: "cp-v--bad" },
  error: { text: "계산 못 함", tone: "" },
};

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "ok", label: "제때" },
  { value: "more", label: "학기 더 필요" },
  { value: "blocked", label: "못 채움" },
];

/** 다른 트랙 찾기에서 처음 보이는 줄 수 */
const FIRST_ROWS = 12;

const pause = (ms = 0) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const sum = (list: Course[]) => list.reduce((acc, c) => acc + c.credits, 0);
const graduates = (c: TrackCase) => c.verdict === "ok" || c.verdict === "extra";

const columnsFor = (width: number) => (width >= 960 ? 3 : width >= 640 ? 2 : 1);

/** 계획판에 한 번에 보일 열 수. 창 폭으로 정한다 (960px 이상 3열, 640px 이상 2열, 그 아래 1열) */
function useColumns(): number {
  const [cols, setCols] = useState(() => columnsFor(window.innerWidth));
  useEffect(() => {
    const on = () => setCols(columnsFor(window.innerWidth));
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return cols;
}

/** 열 수보다 트랙이 많을 때 보일 트랙과 탭. 2열이면 지금 트랙을 고정하고 후보 하나를 고른다 */
function pickShown(cases: TrackCase[], cols: number, tab: string | null): { shown: TrackCase[]; tabs: TrackCase[] } {
  const [first, ...rest] = cases;
  if (!first || cases.length <= cols) return { shown: cases, tabs: [] };
  if (cols === 1) {
    // 지금 트랙이 있으면 후보부터 보인다. 후보 칸에 달라지는 과목이 다 적혀 있어서다.
    const fallback = first.current ? (rest[0] ?? first) : first;
    return { shown: [cases.find((c) => c.ref.track.id === tab) ?? fallback], tabs: cases };
  }
  const side = rest.find((c) => c.ref.track.id === tab) ?? rest[0];
  return { shown: side ? [first, side] : [first], tabs: rest };
}

/** 비교표의 한 열을 그릴 때 읽는 값. TrackCase에 있는 값을 꺼내 쓸 뿐이다 */
function factsOf(c: TrackCase, base: TrackCase | undefined) {
  const lost = c.moves.filter((m) => m.fate === "general");
  /** 앞서 트랙을 바꾸면서 이미 일반선택이 된 과목. 이번에 새로 바뀌는 것이 아니다 */
  const already = lost.filter((m) => m.from.category === "일반선택").length;
  const count = c.taken.filter((x) => x.trackSlot === 2).length;
  const broken = c.verdict === "error";
  /** 견줄 지금 트랙. 지금 트랙 열에서는 없다. 어느 한쪽이라도 계산하지 못했으면 견주지 않는다 */
  const other = c.current || broken || base?.verdict === "error" ? undefined : base;
  const gap = other && graduates(c) && graduates(other) ? c.lastSemester - other.lastSemester : null;
  const more = other ? c.toTake - other.toTake : null;
  const unmet = c.verdict === "blocked" || c.verdict === "short";
  /** 계획을 다 들어도 모자라는 제2트랙 전공 학점 */
  const total = c.progress.find((p) => p.key === "total");
  const lack = unmet && total ? Math.max(0, total.need - total.end) : 0;
  return { lost, already, count, broken, gap, more, lack };
}

/** 인정 트랙을 바꿔 센 과목 안내 */
const reassignedText = (c: TrackCase) =>
  `이미 들은 과목 ${c.reassigned.length}개는 인정 트랙을 바꿔 셌어요 (${c.reassigned.map((r) => `${r.from.name} 제${r.to.trackSlot ?? 1}트랙으로`).join(", ")}). 신청 기간에 종합정보시스템에서 인정 트랙 변경을 신청해야 해요.`;

export function Compare() {
  const app = useApp();
  const { student, saved, labelOf, gradOf } = app;
  const start = saved.current;
  const hasTrack2 = !!student.track2;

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
  /** 고른 탭과 「달라지는 과목만 보기」. 다시 계산해도 남도록 여기에 둔다. 비교표와 과목 표와 계획판이 같은 탭 값을 쓴다 */
  const [tab, setTab] = useState<string | null>(null);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const cardsRef = useRef<HTMLDivElement>(null);
  /** 비교표를 계산하는 동안에는 0이 아니다. 그동안 다른 트랙 찾기의 계산은 잠깐 쉰다 */
  const busy = useRef(0);
  const seq = useRef(0);
  const boxId = useId();
  const cols = useColumns();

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
        if (alive) setRun({ state: "done", cases });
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

  const cases = run.state === "done" ? run.cases : [];
  const base = cases.find((c) => c.current);
  const failed = run.state === "error" || cases.some((c) => c.verdict === "error");

  const roleOf = (c: TrackCase) => (c.current ? "지금 제2트랙" : hasTrack2 ? "바꾼다면" : "고른다면");

  const viewOf = (c: TrackCase): View => {
    const lead = c.current ? "지금대로 가면" : hasTrack2 ? "바꿔도" : "이 트랙을 고르면";
    if (c.verdict === "ok")
      return { tone: "ok", tag: "제때 졸업", title: `${lead} ${gradOf(c.lastSemester)}에 졸업할 수 있어요`, text: `${labelOf(c.lastSemester)}까지 교과 졸업요건을 채워요.` };
    if (c.verdict === "extra") {
      const n = c.plan.extraSemesters ?? 0;
      return { tone: "warn", tag: `초과 ${n}학기`, title: `초과학기 ${n}학기가 필요해요`, text: `졸업이 ${gradOf(c.lastSemester)}로 늦어져요.` };
    }
    if (c.verdict === "error") return { tone: "bad", tag: "계산 못 함", title: "계산을 끝내지 못했어요", text: "위의 「다시 계산」을 눌러 주세요." };
    if (c.verdict === "short")
      return { tone: "bad", tag: "학기 부족", title: "남은 학기로는 다 못 채워요", text: "학기당 학점을 늘리거나 졸업 시기를 다시 잡아야 해요." };
    return c.final.shortfalls.some((s) => s.cause === "shared")
      ? { tone: "bad", tag: "과목 겹침", title: "두 트랙이 같은 과목을 요구해요", text: "한 과목은 한 트랙에만 셀 수 있어요. 학과에 확인이 필요해요." }
      : { tone: "bad", tag: "자료 부족", title: "끝까지 계산하지 못했어요", text: "이 트랙은 2026학년도 개설 과목 자료가 모자라요. 불가능하다는 뜻은 아니에요." };
  };

  const pick = (slot: 0 | 1, id: string) => {
    setPicks((prev) => (slot === 0 ? [id, prev[1]] : [prev[0], id]));
    if (id) setTab(id);
  };

  /** 다른 트랙 찾기에서 고른 트랙을 둘째 후보 자리에 넣고 비교표로 올라간다 */
  const addPick = (id: string) => {
    setPicks((prev) => [prev[0], id]);
    setTab(id);
    cardsRef.current?.scrollIntoView({ block: "start" });
  };

  const apply = (c: TrackCase) => {
    app.applySwitch(c);
    go("plan");
  };

  const offices = [student.track1, ...cases.map((c) => c.ref)];
  /** 비교표는 폰에서도 두 트랙을 나란히 둔다. 트랙이 셋이고 창이 좁으면 지금 트랙 옆에 놓을 후보를 탭으로 고른다 */
  const table = pickShown(cases, Math.max(2, cols), tab);
  /** 확인 상자를 연 후보. 표에 보이는 후보일 때만 상자를 보인다 (탭으로 다른 후보를 보는 동안에는 숨긴다) */
  const asked = table.shown.find((c) => c.ref.track.id === asking && !c.current && c.verdict !== "error");

  return (
    <>
      <Notice>참고용이에요. 트랙을 {hasTrack2 ? "바꾸기" : "정하기"} 전에 학사운영팀(760-4219)에 확인해 주세요.</Notice>

      <Card title="비교 조건" sub="계산은 이 기기 안에서만 해요.">
        {/* 조건 고르는 띠. 자동 설계의 설계 조건과 같은 모양이다 (app.css의 .query) */}
        <div className="query">
          {([0, 1] as const).map((slot) => (
            <label key={slot} className="field">
              {slot === 0 ? "비교할 트랙" : "하나 더 (선택)"}
              <select value={picks[slot]} onChange={(e) => pick(slot, e.target.value)}>
                {slot === 1 && <option value="">고르지 않음</option>}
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
                { value: false, label: `한도까지 (${app.capOf(start)}학점)` },
                { value: true, label: "15학점까지" },
              ]}
              onChange={setLight}
            />
          </div>
        </div>
        <div className="cp-basis" role="group" aria-label="계산 기준">
          <dl>
            <div>
              <dt>시작 학기</dt>
              <dd>{labelOf(start)}</dd>
            </div>
            <div>
              <dt>들은 학점</dt>
              <dd>{sum(ctx.taken)}학점</dd>
            </div>
            <div>
              <dt>계획할 정규 학기</dt>
              <dd>{Math.max(0, REGULAR - start)}개</dd>
            </div>
            <div>
              <dt>제1트랙</dt>
              <dd>{student.track1.track.name}</dd>
            </div>
          </dl>
        </div>
      </Card>

      <div className="cp-anchor" ref={cardsRef} role="region" aria-label="트랙별 결론">
        <Card
          title="트랙별 결론"
          sub="교과 졸업요건만 봤어요. 비교과 포인트는 넣지 않았어요."
          aside={
            failed && (
              <button type="button" className="btn btn--sm" onClick={() => setAgain((n) => n + 1)}>
                다시 계산
              </button>
            )
          }
        >
          {run.state === "loading" && (
            <div className="verdict verdict--busy" role="status">
              <b>계산하고 있어요…</b>
              <p>트랙마다 졸업요건과 개설 학기를 맞춰 보고 있어요. 몇 초 걸릴 수 있어요.</p>
            </div>
          )}
          {run.state === "error" && (
            <p className="error" role="alert">
              계산 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 「다시 계산」을 눌러 주세요.
            </p>
          )}

          {cases.length > 0 && (
            <>
              {table.tabs.length > 0 && (
                <TrackTabs label="지금 트랙 옆에 놓을 후보 고르기" items={table.tabs} on={(c) => table.shown.includes(c)} viewOf={viewOf} roleOf={roleOf} onPick={setTab} />
              )}
              <VsTable shown={table.shown} base={base} viewOf={viewOf} roleOf={roleOf} asking={asking} boxId={boxId} onAsk={setAsking} />
              {asked && (
                <div id={boxId} className="confirm" role="group" aria-label={`${asked.ref.track.name} ${hasTrack2 ? "바꾸기" : "정하기"} 확인`}>
                  <b>
                    {hasTrack2 ? "바꿀" : "정할"} 트랙 : {asked.ref.track.name}
                  </b>
                  <p>
                    앱 안의 설계만 바뀌어요. {hasTrack2 ? "실제 트랙 변경은 정해진 기간에 종합정보시스템에서 신청해요." : "실제 제2트랙은 정해진 기간에 종합정보시스템에서 신청해요."} 지금 설계는
                    버전으로 저장해 둬요.
                  </p>
                  {(asked.verdict === "blocked" || asked.verdict === "short") && <p className="cp-warn">이 트랙은 지금 계산으로는 졸업요건을 다 채우지 못해요.</p>}
                  <div className="confirm__btns">
                    <button type="button" className="btn btn--primary" onClick={() => apply(asked)}>
                      {hasTrack2 ? "바꾸고 계획 넣기" : "정하고 계획 넣기"}
                    </button>
                    <button type="button" className="btn" onClick={() => setAsking(null)}>
                      취소
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </Card>
      </div>

      {cases.length > 0 && <Moves cases={cases} viewOf={viewOf} roleOf={roleOf} tab={tab} onTab={setTab} />}

      {cases.length > 0 && <Board cases={cases} base={base} viewOf={viewOf} roleOf={roleOf} tab={tab} onTab={setTab} onlyDiff={onlyDiff} onOnlyDiff={setOnlyDiff} />}

      <Finder ctx={ctx} all={all} picks={picks} busy={busy} onPick={addPick} />

      <Card title="이 비교의 전제">
        <ul className="notes">
          <li>
            <b>상호 인정 과목</b> : 새 트랙 교육과정에 이름이 같은 과목이 있으면 상호 인정 과목으로 봤어요. 상호 인정 과목 목록 자료가 없어서 둔 가정이에요. 실제 목록은 트랙
            사무실에서 확인해요.
          </li>
          <li>
            <b>일반선택</b> : 인정되지 않는 이전 트랙 전공과목은 일반선택으로 바뀌어요. 졸업학점에는 그대로 들어가요.
          </li>
          <li>
            <b>학점인정프로그램</b> : 현장실습이나 교환학생 같은 학점인정프로그램으로 받은 전공학점은 따로 신청해야 인정돼요.
          </li>
          <li>
            <b>중복 인정</b> : 한 과목은 한 트랙에만 셀 수 있어요. 상호 인정 과목은 신청 기간에 인정 트랙을 바꿀 수 있어요.
          </li>
          {hasTrack2 && (
            <li>
              <b>과목 배치</b> : 후보 계획은 지금 트랙 계획과 최대한 같은 학기에 과목을 뒀어요. 꼭 달라지는 것만 바꿨어요.
            </li>
          )}
          <li>
            <b>개설 학기</b> : 앞으로도 2026학년도와 같은 학기에 과목이 열린다고 봤어요.
          </li>
          <li>
            <b>넣지 않은 것</b> : 비교과 포인트와 트랙별 졸업요건이에요.
          </li>
          <li>
            <b>근거</b> : 참고용이에요. 확정은 학사운영팀(760-4219)이나 트랙 사무실에 확인해요. 근거는 학사운영팀 공지 「트랙변경에 따른 학점인정 전공과목 전공 인정 신청
            안내」(2026-09-10)와 「선택 트랙 간 상호 전공과목 변경신청 시행 안내」(2026-10-13)예요.
          </li>
        </ul>
        <div className="cp-where">
          <h3 className="h3">확인할 곳</h3>
          <InfoTable
            caption="확인할 곳"
            rows={[
              { label: "학사운영팀", value: "760-4219" },
              ...offices.map((r) => ({
                label: `${r.track.name} 사무실`,
                value: (
                  <>
                    {r.track.room}
                    <span className="cp-tel">
                      <i aria-hidden="true"> · </i>
                      {r.track.phone}
                    </span>
                  </>
                ),
              })),
            ]}
          />
        </div>
      </Card>
    </>
  );
}

/** 트랙 고르기 탭 줄. 고른 값은 Compare가 들고 있어서 세 구역이 같이 바뀐다 */
function TrackTabs({
  label,
  items,
  on,
  viewOf,
  roleOf,
  onPick,
}: {
  label: string;
  items: TrackCase[];
  on: (c: TrackCase) => boolean;
  viewOf: (c: TrackCase) => View;
  roleOf: (c: TrackCase) => string;
  onPick: (trackId: string) => void;
}) {
  return (
    <div className="tabs cp-tabs" role="group" aria-label={label}>
      {items.map((c) => (
        <button key={c.ref.track.id} type="button" aria-pressed={on(c)} onClick={() => onPick(c.ref.track.id)}>
          <b>{c.ref.track.name}</b>
          <small>
            {roleOf(c)} · {viewOf(c).tag}
          </small>
        </button>
      ))}
    </div>
  );
}

/** 트랙이 열이고 항목이 줄인 비교표. 640px 아래에서는 항목 이름이 한 줄을 다 쓰고 그 아래에 트랙 칸이 나란히 온다 */
function VsTable({
  shown,
  base,
  viewOf,
  roleOf,
  asking,
  boxId,
  onAsk,
}: {
  shown: TrackCase[];
  base: TrackCase | undefined;
  viewOf: (c: TrackCase) => View;
  roleOf: (c: TrackCase) => string;
  asking: string | null;
  boxId: string;
  onAsk: (trackId: string | null) => void;
}) {
  const { student, gradOf, labelOf } = useApp();
  const hasTrack2 = !!student.track2;
  const columns = shown.map((c) => ({ c, id: c.ref.track.id, view: viewOf(c), ...factsOf(c, base) }));
  type Column = (typeof columns)[number];
  /** 제2트랙 요건의 줄. 모든 트랙이 같은 세 줄(전공기초, 전공필수, 전공 합계)을 가진다 */
  const reqs = shown[0]?.progress ?? [];

  const line = (label: ReactNode, cell: (x: Column) => ReactNode) => (
    <tr role="row">
      <th scope="row" role="rowheader">
        {label}
      </th>
      {columns.map((x) => (
        <td key={x.id} role="cell">
          {cell(x)}
        </td>
      ))}
    </tr>
  );

  // 좁은 폭에서 줄을 격자로 바꿔 그리기 때문에 표의 역할을 role로 한 번 더 적는다.
  return (
    <table className="table cp-vs" role="table" style={{ "--cp-n": shown.length } as CSSProperties}>
      <caption className="sr">트랙별 결론 비교표</caption>
      <thead role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader" className="cp-vs__corner">
            구분
          </th>
          {columns.map(({ c, id }) => (
            <th key={id} scope="col" role="columnheader">
              <span className={`cp-vs__role ${c.current ? "is-now" : ""}`}>{roleOf(c)}</span>
              <span className="cp-vs__name">{c.ref.track.name}</span>
              <span className="cp-vs__unit">
                {c.ref.college} · {c.ref.unit}
              </span>
            </th>
          ))}
        </tr>
      </thead>

      <tbody role="rowgroup">
        {/* 다시 계산해서 판정이 바뀌면 읽어 주도록 예전 결론 띠처럼 status로 둔다 */}
        {line("판정", ({ view }) => (
          <div role="status">
            <span className={`cp-tag ${TONE_TAG[view.tone]}`}>{view.tag}</span>
            <b className="cp-lead">{view.title}</b>
            <span className="cp-more">{view.text}</span>
          </div>
        ))}
        {line("졸업 시기", ({ c, broken, gap }) =>
          graduates(c) ? (
            <>
              <b className="cp-val">{gradOf(c.lastSemester)}</b>
              <span className="cp-more">{labelOf(c.lastSemester)}까지 다녀요.</span>
              {gap !== null && (
                <span className="cp-more">{gap === 0 ? "지금 트랙과 졸업 시기가 같아요." : `지금 트랙보다 ${Math.abs(gap)}학기 ${gap > 0 ? "늦어요" : "빨라요"}.`}</span>
              )}
            </>
          ) : (
            <span className="cp-more">{broken ? "계산하지 못했어요." : "요건을 다 채우지 못해서 정할 수 없어요."}</span>
          ),
        )}
        {line("이미 인정되는 전공", ({ c, count }) => (
          <>
            <span className="cp-val">
              <b>{c.recognized}</b>학점
            </span>
            <span className="cp-more">이미 들은 {count}과목</span>
          </>
        ))}
        {line("일반선택으로 바뀌는 학점", ({ c, lost, already }) => (
          <>
            <span className="cp-val">
              <b>{c.general}</b>학점
            </span>
            <span className="cp-more">{c.current ? "바뀌지 않아요." : already > 0 ? `${lost.length}과목 · ${already}과목은 이미 일반선택` : `${lost.length}과목`}</span>
          </>
        ))}
        {line("더 들을 전공", ({ c, broken, lack, more }) =>
          broken ? (
            <span className="cp-more">계산하지 못했어요.</span>
          ) : (
            <>
              <span className="cp-val">
                <b>{c.toTake}</b>학점
              </span>
              <span className="cp-more">
                {lack > 0
                  ? `계획에 넣은 학점이에요. 요건에는 ${lack}학점 모자라요.`
                  : more === null
                    ? "제2트랙 기준"
                    : more === 0
                      ? "지금 트랙과 같아요."
                      : `지금 트랙보다 ${Math.abs(more)}학점 ${more > 0 ? "많아요" : "적어요"}.`}
              </span>
            </>
          ),
        )}
      </tbody>

      <tbody role="rowgroup">
        {/* 묶음 이름 줄. 왼쪽 회색 칸이 끊기지 않게 이름은 머리 칸에 두고 읽는 법은 오른쪽 칸에 적는다 */}
        <tr role="row" className="cp-vs__group">
          <th scope="rowgroup" role="rowheader">
            제2트랙 요건
          </th>
          <td role="cell" colSpan={columns.length}>
            계획 포함 학점 / 기준 학점으로 적었어요.
          </td>
        </tr>
        {reqs.map((r) => (
          <tr key={r.key} role="row" className="cp-vs__sub">
            <th scope="row" role="rowheader">
              {r.label}
            </th>
            {columns.map(({ c, id, broken }) => {
              const p = c.progress.find((x) => x.key === r.key);
              if (!p) return <td key={id} role="cell" />;
              const short = Math.max(0, p.need - p.end);
              return (
                <td key={id} role="cell">
                  <span className="cp-val">
                    <b>{p.end}</b> / {p.need}학점{" "}
                    {!broken && (short === 0 ? <span className="req__ok">충족</span> : <span className="req__short">{short}학점 부족</span>)}
                  </span>
                  <span className="cp-more">지금까지 취득 {p.now}학점</span>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>

      <tbody role="rowgroup">
        {line("못 채운 요건", ({ c, broken }) =>
          broken ? (
            <span className="cp-more">계산하지 못했어요.</span>
          ) : c.final.shortfalls.length === 0 ? (
            <span className="cp-more">없어요.</span>
          ) : (
            <ul className="cp-short">
              {c.final.shortfalls.map((s) => (
                <li key={s.key}>
                  <b>
                    {s.label} {s.short}
                    {s.unit} 부족
                  </b>
                  <span>{CAUSE[s.cause]}</span>
                </li>
              ))}
            </ul>
          ),
        )}
        {line("예시 과목 수", ({ c, broken }) =>
          broken ? (
            <span className="cp-more">계산하지 못했어요.</span>
          ) : c.sampleCount > 0 ? (
            <>
              <span className="cp-val">
                <b>{c.sampleCount}</b>개
              </span>
              <span className="cp-more">실제 개설 자료가 없어서 예시 과목으로 채웠어요.</span>
            </>
          ) : (
            <span className="cp-more">없어요.</span>
          ),
        )}
      </tbody>

      <tfoot role="rowgroup">
        <tr role="row">
          <th scope="row" role="rowheader">
            {hasTrack2 ? "트랙 바꾸기" : "트랙 정하기"}
          </th>
          {columns.map(({ c, id, broken }) => {
            const open = asking === id;
            return (
              <td key={id} role="cell">
                {c.current ? (
                  "지금 제2트랙이에요."
                ) : broken ? (
                  `계산이 끝나야 ${hasTrack2 ? "바꿀" : "정할"} 수 있어요.`
                ) : (
                  <button type="button" className="btn" aria-expanded={open} aria-controls={open ? boxId : undefined} onClick={() => onAsk(open ? null : id)}>
                    {hasTrack2 ? "이 트랙으로 바꾸기" : "이 트랙으로 정하기"}
                  </button>
                )}
              </td>
            );
          })}
        </tr>
      </tfoot>
    </table>
  );
}

/** 이미 들은 제2트랙 과목이 후보 트랙에서 어떻게 되는지. 후보가 둘이면 탭으로 고른다 */
function Moves({
  cases,
  viewOf,
  roleOf,
  tab,
  onTab,
}: {
  cases: TrackCase[];
  viewOf: (c: TrackCase) => View;
  roleOf: (c: TrackCase) => string;
  tab: string | null;
  onTab: (trackId: string) => void;
}) {
  const now = cases.find((c) => c.current);
  const candidates = cases.filter((c) => !c.current);
  const shown = candidates.find((c) => c.ref.track.id === tab) ?? candidates[0];
  const kept = shown ? shown.moves.filter((m) => m.fate !== "general") : [];
  const lost = shown ? shown.moves.filter((m) => m.fate === "general") : [];

  const fate = (m: TakenMove) =>
    m.fate === "recognized" ? (
      <>
        <b className="cp-fate cp-fate--ok">전공 인정</b> <CatTag category={m.to.category} />
      </>
    ) : m.fate === "toTrack1" ? (
      <b className="cp-fate">제1트랙으로 세요 (확인 필요)</b>
    ) : (
      // 앞서 트랙을 바꾸면서 이미 일반선택이 된 과목은 이번에 바뀌는 것이 아니다
      <span className="cp-fate">{m.from.category === "일반선택" ? "이미 일반선택이에요" : "일반선택으로"}</span>
    );

  return (
    <Card title="이미 들은 제2트랙 과목은 이렇게 돼요">
      {candidates.length > 1 && <TrackTabs label="과목 처리를 볼 후보 고르기" items={candidates} on={(c) => c === shown} viewOf={viewOf} roleOf={roleOf} onPick={onTab} />}
      {!shown && <p className="text">비교할 트랙을 고르면 여기에 보여요.</p>}
      {shown && (
        <div className="cp-moves">
          {/* 탭이 있으면 탭이 트랙 이름을 보인다. 제목은 읽어 주는 글로만 남긴다 */}
          <h3 className={candidates.length > 1 ? "sr" : "h3"}>
            {shown.ref.track.name} <small>{roleOf(shown)}</small>
          </h3>
          {shown.moves.length === 0 ? (
            <p className="text">아직 들은 제2트랙 과목이 없어요. 일반선택으로 바뀌는 학점도 없어요.</p>
          ) : (
            <div className="table-wrap">
              <table className="table cp-moves__table">
                <caption className="sr">{shown.ref.track.name} 기준으로 다시 센 이미 들은 제2트랙 과목</caption>
                <thead>
                  <tr>
                    <th scope="col">과목명</th>
                    <th scope="col" className="num cp-moves__credit">
                      학점
                    </th>
                    <th scope="col" className="cp-moves__fate">
                      처리
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[...kept, ...lost].map((m) => (
                    <tr key={m.from.id}>
                      <th scope="row">{m.from.name}</th>
                      <td className="num">{m.from.credits}</td>
                      <td>{fate(m)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">합계 {shown.moves.length}과목</th>
                    <td className="num">{sum(shown.moves.map((m) => m.from))}</td>
                    <td>
                      전공 인정 {kept.length}과목 · 일반선택으로 {lost.length}과목
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
          {shown.reassigned.length > 0 && <Notice warn>{reassignedText(shown)}</Notice>}
        </div>
      )}
      {now && now.reassigned.length > 0 && (
        <Notice warn>
          지금 제2트랙({now.ref.track.name}) 계획에서 {reassignedText(now)}
        </Notice>
      )}
      {(lost.length > 0 || now) && (
        <ul className="notes">
          {lost.length > 0 && <li>일반선택 학점도 졸업학점에는 들어가요.</li>}
          {now && <li>지금 제2트랙을 그대로 두면 바뀌는 과목이 없어요.</li>}
        </ul>
      )}
    </Card>
  );
}

/** 학기 줄 맞춤 계획판. 가로가 트랙이고 세로가 학기라서 같은 학기가 같은 줄에 놓인다 */
function Board({
  cases,
  base,
  viewOf,
  roleOf,
  tab,
  onTab,
  onlyDiff,
  onOnlyDiff,
}: {
  cases: TrackCase[];
  base: TrackCase | undefined;
  viewOf: (c: TrackCase) => View;
  roleOf: (c: TrackCase) => string;
  tab: string | null;
  onTab: (trackId: string) => void;
  onlyDiff: boolean;
  onOnlyDiff: (on: boolean) => void;
}) {
  const { labelOf, calOf } = useApp();
  const cols = useColumns();

  /** 트랙마다 과목 찾기 표와 과목이 놓인 학기 (과목 이름 → 학기 번호). 두 트랙에 걸친 과목은 id가 달라서 이름으로 견준다 */
  const info = useMemo(() => new Map(cases.map((c) => [c.ref.track.id, { at: anchorOf(c), byId: new Map(c.courses.map((x) => [x.id, x])) }])), [cases]);

  const { shown, tabs } = pickShown(cases, cols, tab);
  /** 견줄 기준. 지금 제2트랙 계획이 있어야 표시를 붙인다 */
  const basis = base && base.verdict !== "error" ? base : undefined;
  const live = shown.filter((c) => c.verdict !== "error");
  const seen = live.filter((c) => !c.current);
  /** 지금 트랙 열에서 견줄 후보. 폰에서 지금 트랙만 보일 때는 비교 중인 모든 후보와 견준다 */
  const others = seen.length ? seen : cases.filter((c) => !c.current && c.verdict !== "error");
  const semesters = [...new Set(live.flatMap((c) => c.final.semesters.map((s) => s.semester)))].sort((a, b) => a - b);
  const hiding = onlyDiff && !!basis;

  const coursesAt = (c: TrackCase, semester: number): Course[] => {
    const byId = info.get(c.ref.track.id)?.byId;
    const s = c.final.semesters.find((x) => x.semester === semester);
    return s && byId ? s.courseIds.flatMap((id) => byId.get(id) ?? []) : [];
  };
  /** 그 트랙 계획에서 이 과목이 놓인 학기. 없으면 undefined */
  const whereIn = (c: TrackCase, course: Course) => info.get(c.ref.track.id)?.at[normName(course.name)];

  const cell = (c: TrackCase, semester: number) => {
    const key = `${c.ref.track.id}:${semester}`;
    // 같은 학기 이름이 트랙마다 되풀이되어서 제목에 트랙 이름을 읽어 주는 글을 붙인다.
    const name = (
      <>
        {labelOf(semester)}
        <span className="sr"> {c.ref.track.name}</span>
      </>
    );
    if (c.verdict === "error")
      return (
        <div key={key} role="cell" className="cp-cell">
          <SemBox name={name} className="cp-sem--none">
            <p className="sem__empty">계산하지 못했어요</p>
          </SemBox>
        </div>
      );

    const s = c.final.semesters.find((x) => x.semester === semester);
    const compared = basis && !c.current ? basis : undefined;
    // 지금 계획의 이 학기 과목 가운데 후보 계획 어디에도 없는 과목
    const dropped = compared ? coursesAt(compared, semester).filter((x) => whereIn(c, x) === undefined) : [];
    const drop = dropped.length > 0 && (
      <div className="cp-drop">
        <b>빠지는 과목 {dropped.length}개</b>
        <ul>
          {dropped.map((x) => (
            <li key={x.id}>
              {x.name} <small>{x.credits}학점</small>
            </li>
          ))}
        </ul>
      </div>
    );

    if (!s)
      return (
        <div key={key} role="cell" className="cp-cell">
          <SemBox name={name} className="cp-sem--none" foot={drop}>
            <p className="sem__empty">이 학기는 없어요</p>
          </SemBox>
        </div>
      );

    const items = coursesAt(c, semester).map((course) => {
      if (compared) {
        const was = whereIn(compared, course);
        const kind = was === undefined ? ("new" as const) : was !== semester ? ("moved" as const) : null;
        return { course, kind, from: was, changed: kind !== null };
      }
      // 지금 트랙 열: 보이는 후보 가운데 하나라도 이 과목이 빠지거나 옮겨졌는지
      return { course, kind: null, from: undefined, changed: !c.current || others.some((o) => whereIn(o, course) !== semester) };
    });
    const visible = hiding ? items.filter((i) => i.changed) : items;
    const hidden = items.length - visible.length;
    const showFree = s.free > 0 && !hiding;
    const cal = calOf(semester);
    const credits = s.credits + s.free;
    const theirs = compared?.final.semesters.find((x) => x.semester === semester);
    const extra = semester >= REGULAR;

    return (
      <div key={key} role="cell" className="cp-cell">
        <SemBox
          name={name}
          badge={extra ? <span className="badge badge--warn">초과학기</span> : undefined}
          tone={extra ? "extra" : undefined}
          credit={
            <>
              {credits}
              <small>/{s.cap}학점</small>
            </>
          }
          when={`${cal.year}년 ${cal.term}학기`}
          foot={drop}
        >
          {compared && (
            <p className="cp-sum">
              새로 {items.filter((i) => i.kind === "new").length} · 옮김 {items.filter((i) => i.kind === "moved").length} · 빠짐 {dropped.length}
              {!theirs ? " · 지금 트랙에는 없는 학기예요" : theirs.credits + theirs.free !== credits ? ` · 지금 트랙은 ${theirs.credits + theirs.free}학점` : ""}
            </p>
          )}
          {(visible.length > 0 || showFree) && (
            <ul className="sem__list">
              {visible.map(({ course, kind, from }) => {
                const moved = kind === "moved" && from !== undefined;
                return (
                  <CourseRow
                    key={course.id}
                    category={course.category}
                    name={course.name}
                    credits={course.credits}
                    badges={
                      <>
                        {course.source === "sample" && <span className="badge">예시</span>}
                        {kind === "new" && <span className="badge badge--brand">새로</span>}
                        {moved && <span className="badge badge--warn">옮김</span>}
                      </>
                    }
                    sub={moved ? `${labelOf(from)}에서 옮김` : undefined}
                  />
                );
              })}
              {showFree && <CourseRow category="일반선택" name="자유 선택" credits={s.free} />}
            </ul>
          )}
          {visible.length === 0 && !showFree && !drop && <p className="sem__empty">{hiding ? "달라지는 과목이 없어요" : "넣을 과목이 없어요"}</p>}
          {hidden > 0 && <p className="cp-hidden">같은 과목 {hidden}개는 숨겼어요.</p>}
        </SemBox>
      </div>
    );
  };

  return (
    <Card
      title="학기별로 나란히 보기"
      sub="같은 학기가 같은 줄에 놓여요."
      aside={
        basis && (
          <label className="check">
            <input type="checkbox" checked={onlyDiff} onChange={(e) => onOnlyDiff(e.target.checked)} />
            달라지는 과목만 보기
          </label>
        )
      }
    >
      <ul className="cp-legend" aria-label="표시 설명">
        {basis && (
          <>
            <li>
              <span className="badge badge--brand">새로</span> 지금 계획에 없던 과목이에요
            </li>
            <li>
              <span className="badge badge--warn">옮김</span> 듣는 학기가 바뀌어요
            </li>
            <li>
              <b>빠지는 과목</b> 지금 계획에만 있어요
            </li>
          </>
        )}
        <li>
          <span className="badge">예시</span> 실제 개설 자료가 없는 예시 과목이에요
        </li>
        <li>
          <b className="is-plain">자유 선택</b> 듣고 싶은 과목을 직접 골라요
        </li>
      </ul>

      {tabs.length > 0 && (
        <TrackTabs
          label={cols === 1 ? "볼 트랙 고르기" : "지금 트랙 옆에 놓을 후보 고르기"}
          items={tabs}
          on={(c) => shown.includes(c)}
          viewOf={viewOf}
          roleOf={roleOf}
          onPick={onTab}
        />
      )}

      <div className="cp-board" role="table" aria-label="학기별 계획 비교" style={{ "--cp-n": shown.length } as CSSProperties}>
        <div className="cp-board__row" role="row">
          {shown.map((c) => {
            const v = viewOf(c);
            return (
              <div key={c.ref.track.id} role="columnheader" className="cp-colhead">
                <small>{roleOf(c)}</small>
                <b>{c.ref.track.name}</b>
                <span className={`cp-tag ${TONE_TAG[v.tone]}`}>{v.tag}</span>
              </div>
            );
          })}
        </div>
        {semesters.map((semester) => (
          <div key={semester} className="cp-board__row" role="row">
            {shown.map((c) => cell(c, semester))}
          </div>
        ))}
      </div>
      {semesters.length === 0 && <p className="text">보일 계획이 없어요. 위의 「다시 계산」을 눌러 주세요.</p>}
    </Card>
  );
}

/** 다른 트랙 찾기. 인정 학점은 바로 채우고 판정은 한 트랙씩 풀어서 채운다 */
function Finder({
  ctx,
  all,
  picks,
  busy,
  onPick,
}: {
  ctx: SwitchContext;
  all: TrackRef[];
  picks: string[];
  busy: MutableRefObject<number>;
  onPick: (trackId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [showAll, setShowAll] = useState(false);
  const [scan, setScan] = useState<{ ctx: SwitchContext | null; done: Record<string, ScanVerdict> }>({ ctx: null, done: {} });
  const [noSolver, setNoSolver] = useState(false);
  /** 계산해 둔 판정. 접었다가 다시 열면 이어서 계산한다 */
  const store = useRef<{ ctx: SwitchContext | null; done: Record<string, ScanVerdict> }>({ ctx: null, done: {} });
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
    // 옵션이나 학생 정보가 바뀌면 처음부터 다시 계산한다.
    if (store.current.ctx !== ctx) store.current = { ctx, done: {} };
    const mine = store.current;
    setScan({ ctx, done: { ...mine.done } });
    setNoSolver(false);
    void (async () => {
      for (const row of rows) {
        const id = row.ref.track.id;
        if (mine.done[id]) continue;
        await pause();
        // 비교표를 계산하는 동안에는 기다린다.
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
        let verdict: ScanVerdict;
        try {
          verdict = scanVerdict(ctx, row.ref, solver);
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
  const list = rows.filter((r) => filter === "all" || done[r.ref.track.id] === filter);
  const visible = showAll ? list : list.slice(0, FIRST_ROWS);

  return (
    <Card
      className="cp-find"
      title="다른 트랙 찾기"
      sub={`${ctx.student.track2 ? "제1트랙과 지금 제2트랙" : "제1트랙"}을 뺀 ${all.length}개 트랙`}
      aside={
        <button type="button" className="btn btn--sm" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((v) => !v)}>
          {open ? "접기" : "열기"}
        </button>
      }
    >
      <div id={bodyId} className="cp-find__body">
        {!open && <p className="text">열면 모든 트랙에서 이미 들은 과목이 얼마나 인정되는지 보여요.</p>}
        {open && (
          <>
            <ul className="notes">
              <li>이미 들은 과목이 많이 인정되는 순서예요. 추천 순서가 아니에요.</li>
              <li>여기 판정은 남은 정규 학기로만 봐요. 초과학기 수는 비교에 넣으면 나와요.</li>
            </ul>
            <div className="tabs cp-find__filter" role="group" aria-label="판정으로 거르기">
              {FILTERS.map((f) => (
                <button key={f.value} type="button" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
                  {f.label}
                </button>
              ))}
            </div>
            <p className="cp-find__count" role="status">
              {count}/{rows.length} 계산했어요
            </p>
            {noSolver && (
              <p className="error" role="alert">
                계산 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 접었다가 다시 열어 주세요.
              </p>
            )}
            {list.length === 0 && <p className="text">{count < rows.length ? "이 판정인 트랙이 아직 없어요. 계산이 끝나면 더 나올 수 있어요." : "이 판정인 트랙이 없어요."}</p>}
            {visible.length > 0 && (
              // 좁은 폭에서 줄을 격자로 접어 그리기 때문에 표의 역할을 role로 한 번 더 적는다.
              <table className="table cp-find__table" role="table">
                <caption className="sr">다른 트랙의 인정 학점과 판정</caption>
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col" role="columnheader">
                      트랙
                    </th>
                    <th scope="col" role="columnheader" className="cp-find__unit">
                      단과대학 · 학부
                    </th>
                    <th scope="col" role="columnheader" className="num">
                      인정 학점
                    </th>
                    <th scope="col" role="columnheader" className="num">
                      일반선택 학점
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
                    return (
                      <tr key={id} role="row">
                        <th scope="row" role="rowheader" className="cp-find__name">
                          {r.ref.track.name}
                          {r.sample && <span className="badge">예시</span>}
                        </th>
                        <td role="cell" className="cp-find__unit">
                          {r.ref.college} · {r.ref.unit}
                        </td>
                        <td role="cell" className="num cp-find__rec">
                          <span className="cp-find__lab">인정 </span>
                          {r.recognized}
                          <span className="cp-find__lab">학점</span>
                        </td>
                        <td role="cell" className="num cp-find__gen">
                          <span className="cp-find__lab">일반선택 </span>
                          {r.general}
                          <span className="cp-find__lab">학점</span>
                        </td>
                        <td role="cell" className="cp-find__verdict">
                          <span className={`cp-v ${verdict ? SCAN[verdict].tone : ""}`}>{verdict ? SCAN[verdict].text : noSolver ? SCAN.error.text : "계산 중"}</span>
                        </td>
                        <td role="cell" className="cp-find__act">
                          <button type="button" className="btn btn--sm" disabled={using} aria-label={`${r.ref.track.name} ${using ? "비교 중" : "비교에 넣기"}`} onClick={() => onPick(id)}>
                            {using ? "비교 중" : "비교에 넣기"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {!showAll && list.length > FIRST_ROWS && (
              <button type="button" className="btn btn--block" onClick={() => setShowAll(true)}>
                나머지 {list.length - FIRST_ROWS}개 더 보기
              </button>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
