// 제2트랙 비교. 위에 트랙별 결론 카드, 그 아래 같은 학기를 한 줄에 놓은 계획판, 그 아래 다른 트랙 찾기.
// 계산은 lib/trackSwitch.ts 를 그대로 쓴다. 근거와 가정은 맨 아래 「이 비교의 전제」에 적는다.
import "./compare.css";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type MutableRefObject } from "react";
import { go } from "../App";
import { normName } from "../data/hansung";
import type { LpSolver, Shortfall } from "../lib/autoPlan";
import { loadSolver, resetSolver } from "../lib/highsSolver";
import { anchorOf, evaluateCase, glance, scanVerdict, type ScanVerdict, type SwitchContext, type TrackCase } from "../lib/trackSwitch";
import { REGULAR, TRACK_GROUPS, useApp } from "../state/store";
import type { Course, TrackRef } from "../types";
import { Bar, BarLegend, Card, CatTag, Notice, Seg, Stat, Verdict, type Tone } from "../ui/kit";

type Run = { state: "loading" } | { state: "error" } | { state: "done"; cases: TrackCase[] };
type Filter = "all" | "ok" | "more" | "blocked";

/** 카드와 계획판이 같이 쓰는 판정 글 */
interface View {
  tone: Tone;
  tag: string;
  title: string;
  text: string;
}

const MARK: Record<Tone, string> = { ok: "○", warn: "△", bad: "✕" };
const TONE_BADGE: Record<Tone, string> = { ok: "badge--ok", warn: "badge--warn", bad: "badge--bad" };

const CAUSE: Record<Shortfall["cause"], string> = {
  data: "2026학년도에 열린 과목만으로는 채울 수 없어요.",
  shared: "두 트랙이 같은 과목을 요구해요. 한 과목은 한 트랙에만 셀 수 있어요.",
  capacity: "남은 학기와 학점 한도 안에 다 넣지 못했어요.",
};

const SCAN: Record<ScanVerdict, { text: string; badge: string }> = {
  ok: { text: "○ 제때 졸업", badge: "badge--ok" },
  more: { text: "△ 학기 더 필요", badge: "badge--warn" },
  blocked: { text: "✕ 요건 못 채움", badge: "badge--bad" },
  error: { text: "계산 못 함", badge: "" },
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
  /** 계획판에서 고른 탭과 「달라지는 과목만 보기」. 다시 계산해도 남도록 여기에 둔다 */
  const [tab, setTab] = useState<string | null>(null);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const cardsRef = useRef<HTMLElement>(null);
  /** 결론 카드를 계산하는 동안에는 0이 아니다. 그동안 다른 트랙 찾기의 계산은 잠깐 쉰다 */
  const busy = useRef(0);
  const seq = useRef(0);
  const headId = useId();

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

  /** 다른 트랙 찾기에서 고른 트랙을 둘째 후보 자리에 넣고 결론 카드로 올라간다 */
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

  return (
    <>
      <Notice>참고용이에요. 트랙을 {hasTrack2 ? "바꾸기" : "정하기"} 전에 학사운영팀(760-4219)에 확인해 주세요.</Notice>

      <Card title="비교할 트랙" sub="계산은 이 기기 안에서만 해요.">
        <ul className="cp-base" aria-label="계산 기준">
          <li>
            <span>시작 학기</span>
            <b>{labelOf(start)}</b>
          </li>
          <li>
            <span>들은 학점</span>
            <b>{sum(ctx.taken)}학점</b>
          </li>
          <li>
            <span>남은 정규 학기</span>
            <b>{Math.max(0, REGULAR - start)}학기</b>
          </li>
          <li>
            <span>제1트랙</span>
            <b>{student.track1.track.name}</b>
          </li>
        </ul>

        <div className="cp-pick">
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
          <div className="cp-pick__seg">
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
      </Card>

      <section className="cp-sec" ref={cardsRef} aria-labelledby={headId}>
        <div className="cp-sec__head">
          <h2 id={headId}>트랙별 결론</h2>
          <small>교과 졸업요건만 봤어요. 비교과 포인트는 넣지 않았어요.</small>
          {failed && (
            <button type="button" className="btn btn--sm" onClick={() => setAgain((n) => n + 1)}>
              다시 계산
            </button>
          )}
        </div>

        {run.state === "loading" && (
          <p className="cp-wait" role="status">
            계산하고 있어요…
          </p>
        )}
        {run.state === "error" && (
          <p className="error" role="alert">
            계산 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 「다시 계산」을 눌러 주세요.
          </p>
        )}

        {cases.length > 0 && (
          <>
            <div className="cp-cards" data-n={Math.min(3, cases.length)}>
              {cases.map((c) => (
                <TrackCard
                  key={c.ref.track.id}
                  c={c}
                  base={base}
                  view={viewOf(c)}
                  role={roleOf(c)}
                  asking={asking === c.ref.track.id}
                  onAsk={(open) => setAsking(open ? c.ref.track.id : null)}
                  onApply={() => apply(c)}
                />
              ))}
            </div>
            <BarLegend />
          </>
        )}
      </section>

      {cases.length > 0 && <Board cases={cases} base={base} viewOf={viewOf} roleOf={roleOf} tab={tab} onTab={setTab} onlyDiff={onlyDiff} onOnlyDiff={setOnlyDiff} />}

      <Finder ctx={ctx} all={all} picks={picks} busy={busy} onPick={addPick} />

      <Card title="이 비교의 전제">
        <ul className="notes">
          <li>
            새 트랙 교육과정에 이름이 같은 과목이 있으면 상호 인정 과목으로 봤어요. 상호 인정 과목 목록 자료가 없어서 둔 가정이에요. 실제 목록은 트랙 사무실에서
            확인해요.
          </li>
          <li>인정되지 않는 이전 트랙 전공과목은 일반선택으로 바뀌어요. 졸업학점에는 그대로 들어가요.</li>
          <li>현장실습이나 교환학생 같은 학점인정프로그램으로 받은 전공학점은 따로 신청해야 인정돼요.</li>
          <li>한 과목은 한 트랙에만 셀 수 있어요. 상호 인정 과목은 신청 기간에 인정 트랙을 바꿀 수 있어요.</li>
          {hasTrack2 && <li>후보 계획은 지금 트랙 계획과 최대한 같은 학기에 과목을 뒀어요. 꼭 달라지는 것만 바꿨어요.</li>}
          <li>앞으로도 2026학년도와 같은 학기에 과목이 열린다고 봤어요. 비교과 포인트와 트랙별 졸업요건은 넣지 않았어요.</li>
          <li>
            참고용이에요. 확정은 학사운영팀(760-4219)이나 트랙 사무실에 확인해요. 근거는 학사운영팀 공지 「트랙변경에 따른 학점인정 전공과목 전공 인정 신청
            안내」(2026-09-10)와 「선택 트랙 간 상호 전공과목 변경신청 시행 안내」(2026-10-13)예요.
          </li>
        </ul>
        <div className="cp-where">
          <h3>확인할 곳</h3>
          <ul>
            <li>
              <b>학사운영팀</b>
              <span>760-4219</span>
            </li>
            {offices.map((r) => (
              <li key={r.track.id}>
                <b>{r.track.name} 사무실</b>
                <span>
                  {r.track.room} · {r.track.phone}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Card>
    </>
  );
}

/** 트랙 하나의 결론 카드. 세 카드의 같은 줄이 같은 높이에 놓이도록 줄 수를 여섯으로 맞춘다 */
function TrackCard({
  c,
  base,
  view,
  role,
  asking,
  onAsk,
  onApply,
}: {
  c: TrackCase;
  base: TrackCase | undefined;
  view: View;
  role: string;
  asking: boolean;
  onAsk: (open: boolean) => void;
  onApply: () => void;
}) {
  const { student } = useApp();
  const titleId = useId();
  const boxId = useId();
  const hasTrack2 = !!student.track2;
  const kept = c.moves.filter((m) => m.fate !== "general");
  const lost = c.moves.filter((m) => m.fate === "general");
  /** 앞서 트랙을 바꾸면서 이미 일반선택이 된 과목. 이번에 새로 바뀌는 것이 아니다 */
  const already = lost.filter((m) => m.from.category === "일반선택").length;
  const count = c.taken.filter((x) => x.trackSlot === 2).length;
  const broken = c.verdict === "error";
  /** 견줄 지금 트랙. 지금 트랙 카드에서는 없다. 어느 한쪽이라도 계산하지 못했으면 견주지 않는다 */
  const other = c.current || broken || base?.verdict === "error" ? undefined : base;
  const gap = other && graduates(c) && graduates(other) ? c.lastSemester - other.lastSemester : null;
  const more = other ? c.toTake - other.toTake : null;
  const unmet = c.verdict === "blocked" || c.verdict === "short";
  /** 계획을 다 들어도 모자라는 제2트랙 전공 학점 */
  const total = c.progress.find((p) => p.key === "total");
  const lack = unmet && total ? Math.max(0, total.need - total.end) : 0;

  return (
    <article className={`card cp-card ${c.current ? "cp-card--now" : ""}`} aria-labelledby={titleId}>
      <header className="cp-card__head">
        <span className={`badge ${c.current ? "badge--brand" : ""}`}>{role}</span>
        <h3 id={titleId}>{c.ref.track.name}</h3>
        <p className="muted">
          {c.ref.college} · {c.ref.unit}
        </p>
        {c.sampleCount > 0 && <span className="badge">예시 과목 {c.sampleCount}개</span>}
      </header>

      <Verdict tone={view.tone} tag={view.tag} title={view.title}>
        <p>{view.text}</p>
        {gap !== null && (
          <p className="cp-vs">{gap === 0 ? "지금 트랙과 졸업 시기가 같아요." : `지금 트랙보다 ${Math.abs(gap)}학기 ${gap > 0 ? "늦어요" : "빨라요"}.`}</p>
        )}
      </Verdict>

      <div className="cp-stats">
        <Stat label="이미 인정되는 전공" value={c.recognized} unit="학점" sub={`이미 들은 ${count}과목`} />
        <Stat
          label="일반선택으로 바뀌어요"
          value={c.general}
          unit="학점"
          sub={c.current ? "바뀌지 않아요" : already > 0 ? `${lost.length}과목 · ${already}과목은 이미 일반선택` : `${lost.length}과목`}
        />
        <Stat
          label="더 들을 전공"
          value={broken ? "–" : c.toTake}
          unit={broken ? undefined : "학점"}
          sub={
            broken
              ? "계산하지 못했어요"
              : lack > 0
                ? `계획에 넣은 학점이에요. 요건에는 ${lack}학점 모자라요`
                : more === null
                  ? "제2트랙 기준"
                  : more === 0
                    ? "지금 트랙과 같아요"
                    : `지금 트랙보다 ${Math.abs(more)}학점 ${more > 0 ? "많아요" : "적어요"}`
          }
        />
      </div>

      <div className="cp-card__part">
        <h4>제2트랙 요건</h4>
        {c.progress.map((p) => (
          <Bar key={p.key} label={p.label} now={p.now} plan={p.end} need={p.need} />
        ))}
        {c.final.shortfalls.length > 0 && (
          <ul className="cp-short" aria-label="못 채운 요건">
            {c.final.shortfalls.map((s) => (
              <li key={s.key}>
                <b>
                  <span aria-hidden="true">✕</span> {s.label} {s.short}
                  {s.unit} 부족
                </b>
                <span>{CAUSE[s.cause]}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="cp-card__part">
        <h4>이미 들은 제2트랙 과목</h4>
        {c.current ? (
          <p className="muted">지금 제2트랙이라 바뀌는 과목이 없어요.</p>
        ) : c.moves.length === 0 ? (
          <p className="muted">아직 들은 제2트랙 과목이 없어요. 일반선택으로 바뀌는 학점도 없어요.</p>
        ) : (
          <>
            <div className="cp-split">
              <div>
                <h5>
                  <span aria-hidden="true">✓</span> 전공으로 인정 {kept.length}과목
                </h5>
                {kept.length === 0 && <p className="muted">인정되는 과목이 없어요.</p>}
                <ul>
                  {kept.map((m) => (
                    <li key={m.from.id}>
                      <b>{m.from.name}</b>
                      <small>
                        {m.from.credits}학점
                        {m.fate === "toTrack1" ? " · 제1트랙으로 세요 (확인 필요)" : <CatTag category={m.to.category} />}
                      </small>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h5>
                  <span aria-hidden="true">→</span> 일반선택으로 {lost.length}과목
                </h5>
                {lost.length === 0 && <p className="muted">일반선택으로 바뀌는 과목이 없어요.</p>}
                <ul>
                  {lost.map((m) => (
                    <li key={m.from.id}>
                      <b>{m.from.name}</b>
                      <small>
                        {m.from.credits}학점
                        {m.from.category === "일반선택" && " · 이미 일반선택이에요"}
                      </small>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            {lost.length > 0 && <p className="muted">일반선택 학점도 졸업학점에는 들어가요.</p>}
          </>
        )}
        {c.reassigned.length > 0 && (
          <p className="cp-note">
            이미 들은 과목 {c.reassigned.length}개는 인정 트랙을 바꿔 셌어요 ({c.reassigned.map((r) => `${r.from.name} → 제${r.to.trackSlot ?? 1}트랙`).join(", ")}).
            신청 기간에 종합정보시스템에서 인정 트랙 변경을 신청해야 해요.
          </p>
        )}
      </div>

      <div className="cp-card__act">
        {c.current ? (
          <p className="muted">지금 제2트랙이에요.</p>
        ) : c.verdict === "error" ? (
          <p className="muted">계산이 끝나야 {hasTrack2 ? "바꿀" : "정할"} 수 있어요.</p>
        ) : (
          <>
            <button type="button" className={`btn btn--block ${unmet ? "" : "btn--primary"}`} aria-expanded={asking} aria-controls={asking ? boxId : undefined} onClick={() => onAsk(!asking)}>
              {hasTrack2 ? "이 트랙으로 바꾸기" : "이 트랙으로 정하기"}
            </button>
            {asking && (
              <div id={boxId} className="cp-confirm" role="group" aria-label={`${c.ref.track.name} ${hasTrack2 ? "바꾸기" : "정하기"} 확인`}>
                <p>
                  앱 안의 설계만 바뀌어요. {hasTrack2 ? "실제 트랙 변경은 정해진 기간에 종합정보시스템에서 신청해요." : "실제 제2트랙은 정해진 기간에 종합정보시스템에서 신청해요."} 지금
                  설계는 버전으로 저장해 둬요.
                </p>
                {unmet && <p className="cp-confirm__warn">이 트랙은 지금 계산으로는 졸업요건을 다 채우지 못해요.</p>}
                <div className="cp-confirm__btns">
                  <button type="button" className="btn btn--primary" onClick={onApply}>
                    {hasTrack2 ? "바꾸고 계획 넣기" : "정하고 계획 넣기"}
                  </button>
                  <button type="button" className="btn" onClick={() => onAsk(false)}>
                    취소
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </article>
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
    if (c.verdict === "error")
      return (
        <div key={key} role="cell" className="cp-cell cp-cell--none">
          <b>{labelOf(semester)}</b>
          <span>계산하지 못했어요</span>
        </div>
      );

    const s = c.final.semesters.find((x) => x.semester === semester);
    const compared = basis && !c.current ? basis : undefined;
    // 지금 계획의 이 학기 과목 가운데 후보 계획 어디에도 없는 과목
    const dropped = compared ? coursesAt(compared, semester).filter((x) => whereIn(c, x) === undefined) : [];
    const drop = dropped.length > 0 && (
      <div className="cp-drop">
        <b>－ 빠지는 과목 {dropped.length}개</b>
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
        <div key={key} role="cell" className="cp-cell cp-cell--none">
          <b>{labelOf(semester)}</b>
          <span>이 학기는 없어요</span>
          {drop}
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
      <div key={key} role="cell" className={`cp-cell ${extra ? "cp-cell--extra" : ""}`}>
        <div className="cp-cell__head">
          <b>{labelOf(semester)}</b>
          <small>
            {cal.year}년 {cal.term}학기
          </small>
          {extra && <span className="badge badge--warn">초과학기</span>}
          <span className="cp-cell__credits">
            {credits}/{s.cap}학점
          </span>
        </div>
        {compared && (
          <p className="cp-cell__sum">
            새로 {items.filter((i) => i.kind === "new").length} · 옮김 {items.filter((i) => i.kind === "moved").length} · 빠짐 {dropped.length}
            {!theirs ? " · 지금 트랙에는 없는 학기예요" : theirs.credits + theirs.free !== credits ? ` · 지금 트랙은 ${theirs.credits + theirs.free}학점` : ""}
          </p>
        )}
        {(visible.length > 0 || showFree) && (
          <ul className="cp-cell__list">
            {visible.map(({ course, kind, from }) => (
              <li key={course.id} className="cp-course">
                <CatTag category={course.category} short />
                <span className="cp-course__name">
                  {course.name}
                  {course.source === "sample" && <span className="badge">예시</span>}
                </span>
                <span className="cp-course__credits">{course.credits}학점</span>
                {kind === "new" && <span className="cp-course__mark badge badge--brand">＋ 새로</span>}
                {kind === "moved" && from !== undefined && <span className="cp-course__mark badge badge--warn">→ {labelOf(from)}에서 옮김</span>}
              </li>
            ))}
            {showFree && (
              <li className="cp-course cp-course--free">
                <CatTag category="일반선택" short />
                <span className="cp-course__name">자유 선택 (직접 골라요)</span>
                <span className="cp-course__credits">{s.free}학점</span>
              </li>
            )}
          </ul>
        )}
        {visible.length === 0 && !showFree && !drop && <p className="muted">{hiding ? "달라지는 과목이 없어요." : "넣을 과목이 없어요."}</p>}
        {hidden > 0 && <p className="cp-cell__hidden">같은 과목 {hidden}개는 숨겼어요.</p>}
        {drop}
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
      <p className="cp-legend">
        {basis && (
          <>
            <span>＋ 새로 들어요</span>
            <span>→ 학기가 바뀌어요</span>
            <span>－ 빠져요</span>
          </>
        )}
        <span>예시 = 실제 개설 자료가 없는 예시 과목</span>
      </p>

      {tabs.length > 0 && (
        <div className="cp-tabs" role="group" aria-label={cols === 1 ? "볼 트랙 고르기" : "지금 트랙 옆에 놓을 후보 고르기"}>
          {tabs.map((c) => {
            const v = viewOf(c);
            return (
              <button key={c.ref.track.id} type="button" aria-pressed={shown.includes(c)} onClick={() => onTab(c.ref.track.id)}>
                <small>{roleOf(c)}</small>
                <b>{c.ref.track.name}</b>
                <span>
                  <span aria-hidden="true">{MARK[v.tone]}</span> {v.tag}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="cp-board" role="table" aria-label="학기별 계획 비교" style={{ "--cp-n": shown.length } as CSSProperties}>
        <div className="cp-board__row" role="row">
          {shown.map((c) => {
            const v = viewOf(c);
            return (
              <div key={c.ref.track.id} role="columnheader" className="cp-colhead">
                <small>{roleOf(c)}</small>
                <b>{c.ref.track.name}</b>
                <span className={`badge ${TONE_BADGE[v.tone]}`}>
                  <span aria-hidden="true">{MARK[v.tone]}</span> {v.tag}
                </span>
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
      {semesters.length === 0 && <p className="muted">보일 계획이 없어요. 위의 「다시 계산」을 눌러 주세요.</p>}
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
        // 결론 카드를 계산하는 동안에는 기다린다.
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
        {!open && <p className="muted">열면 모든 트랙에서 이미 들은 과목이 얼마나 인정되는지 보여요.</p>}
        {open && (
          <>
            <p className="muted">이미 들은 과목이 많이 인정되는 순서예요. 추천 순서가 아니에요.</p>
            <p className="muted">여기 판정은 남은 정규 학기로만 봐요. 초과학기 수는 비교에 넣으면 나와요.</p>
            <div className="cp-find__tools">
              <Seg label="판정으로 거르기" value={filter} options={FILTERS} onChange={setFilter} />
              <p className="cp-find__count" role="status">
                {count}/{rows.length} 계산했어요
              </p>
            </div>
            {noSolver && (
              <p className="error" role="alert">
                계산 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 접었다가 다시 열어 주세요.
              </p>
            )}
            {list.length === 0 && <p className="muted">{count < rows.length ? "이 판정인 트랙이 아직 없어요. 계산이 끝나면 더 나올 수 있어요." : "이 판정인 트랙이 없어요."}</p>}
            <ul className="cp-find__list">
              {visible.map((r) => {
                const id = r.ref.track.id;
                const verdict = done[id];
                const using = picks.includes(id);
                return (
                  <li key={id} className="cp-find__row">
                    <div className="cp-find__name">
                      <b>{r.ref.track.name}</b>
                      <small>
                        {r.ref.college} · {r.ref.unit}
                      </small>
                    </div>
                    <div className="cp-find__nums">
                      <span>
                        인정 <b>{r.recognized}</b>학점
                      </span>
                      <span>
                        일반선택 <b>{r.general}</b>학점
                      </span>
                      {r.sample && <span className="badge">예시</span>}
                    </div>
                    <span className={`cp-find__verdict badge ${verdict ? SCAN[verdict].badge : ""}`}>
                      {verdict ? SCAN[verdict].text : noSolver ? SCAN.error.text : "계산 중"}
                    </span>
                    <button type="button" className="btn btn--sm" disabled={using} aria-label={`${r.ref.track.name} ${using ? "비교 중" : "비교에 넣기"}`} onClick={() => onPick(id)}>
                      {using ? "비교 중" : "비교에 넣기"}
                    </button>
                  </li>
                );
              })}
            </ul>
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
