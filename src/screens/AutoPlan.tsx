// 로드맵 자동 설계. 조건을 고르면 남은 학기 계획을 계산해 보여 준다.
// 계산은 lib/autoPlan.ts의 planToGraduate가 한다. 이 화면은 조건을 넘기고 결과를 그리기만 한다.
import "./autoplan.css";
import { useEffect, useRef, useState } from "react";
import { go } from "../App";
import { planToGraduate, type AutoPlanResult, type GraduationPlan, type LpSolver, type PlannedSemester, type Shortfall } from "../lib/autoPlan";
import { loadSolver, resetSolver } from "../lib/highsSolver";
import { REGULAR, useApp, type App } from "../state/store";
import { Card, CatTag, Empty, Notice, Seg, Stat, Verdict, type Tone } from "../ui/kit";

type Run = { state: "loading" } | { state: "done" } | { state: "none" } | { state: "error"; message: string };

const LOAD_ERROR = "계산 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.";
const SOLVE_ERROR = "계산을 끝내지 못했어요. 조건을 바꾸거나 다시 계산해 주세요.";

const CAUSE: Record<Shortfall["cause"], string> = {
  data: "개설 과목 자료가 모자라요.",
  shared: "두 트랙이 같은 과목을 요구해요. 한 과목은 한 트랙에만 세요.",
  capacity: "남은 학기와 학점 한도로는 모자라요.",
};

/**
 * 계산 전에 한 번 쉰다. 계산이 화면을 붙잡기 전에 「계산하고 있어요」가 먼저 그려지게 하려는 것이다.
 * 다음 그리기를 기다린 뒤 setTimeout(0)으로 넘긴다. 화면이 가려져 그리기가 오지 않으면 조금 기다렸다가 그냥 넘어간다.
 */
const rest = () =>
  new Promise<void>((resolve) => {
    let passed = false;
    const next = () => {
      if (passed) return;
      passed = true;
      window.setTimeout(resolve, 0);
    };
    window.requestAnimationFrame(next);
    window.setTimeout(next, 120);
  });

interface Summary {
  tone: Tone;
  tag: string;
  title: string;
  text: string;
}

/** 결과 맨 위에 둘 결론 한 문장 */
function summarize(app: App, plan: GraduationPlan, final: AutoPlanResult): Summary {
  const last = final.semesters[final.semesters.length - 1]?.semester ?? REGULAR - 1;
  const extra = plan.extended ? (plan.extraSemesters ?? 0) : 0;
  if (final.ok && extra > 0)
    return { tone: "warn", tag: `초과 ${extra}학기`, title: `초과학기 ${extra}학기가 필요해요`, text: `졸업이 ${app.gradOf(last)}로 늦어져요.` };
  if (final.ok)
    return { tone: "ok", tag: "제때 졸업", title: `${app.gradOf(last)}에 졸업할 수 있어요`, text: `${app.labelOf(last)}까지 교과 졸업요건을 채워요.` };
  const causes = final.shortfalls.map((s) => s.cause);
  if (causes.every((c) => c === "capacity"))
    return { tone: "bad", tag: "학기 부족", title: "남은 학기로는 다 못 채워요", text: "초과학기를 넣어도 다 채우는 계획을 찾지 못했어요." };
  if (causes.includes("shared"))
    return { tone: "bad", tag: "과목 겹침", title: "두 트랙이 같은 과목을 요구해요", text: "한 과목은 한 트랙에만 세요. 대신 들을 과목은 트랙 사무실에 확인해요." };
  return {
    tone: "bad",
    tag: "자료 부족",
    title: "끝까지 계산하지 못했어요",
    text: "이 트랙은 2026학년도 개설 과목 자료가 모자라요. 불가능하다는 뜻은 아니에요.",
  };
}

function SemesterBox({ app, sem, reasons }: { app: App; sem: PlannedSemester; reasons: Record<string, string[]> }) {
  const cal = app.calOf(sem.semester);
  const extra = sem.semester >= REGULAR;
  const load = sem.credits + sem.free;
  const courses = sem.courseIds.flatMap((id) => app.byId.get(id) ?? []);
  return (
    <li className={`au__sem ${extra ? "au__sem--extra" : ""}`}>
      <div className="au__semhead">
        <div className="au__semname">
          <h3>{app.labelOf(sem.semester)}</h3>
          {extra && <span className="badge badge--warn">초과학기</span>}
        </div>
        <span className="au__semcr">
          {load}/{sem.cap}학점
        </span>
        <small>
          {cal.year}년 {cal.term}학기
        </small>
        <div className="au__load" aria-hidden="true">
          <i style={{ width: `${sem.cap > 0 ? Math.min(100, (load / sem.cap) * 100) : 0}%` }} />
        </div>
      </div>
      <ul className="au__courses">
        {courses.map((c) => {
          const why = (reasons[c.id] ?? []).join(" · ");
          return (
            <li key={c.id} className="au__course">
              <CatTag category={c.category} short />
              <span className="au__name">
                {c.name}
                {c.source === "sample" && <span className="badge badge--warn">예시</span>}
              </span>
              <span className="au__cr">{c.credits}학점</span>
              {why && <small className="au__why">{why}</small>}
            </li>
          );
        })}
        {sem.free > 0 && (
          <li className="au__course au__course--free">
            <CatTag category="일반선택" short />
            <span className="au__name">자유 선택</span>
            <span className="au__cr">{sem.free}학점</span>
            <small className="au__why">듣고 싶은 과목을 직접 골라요</small>
          </li>
        )}
        {courses.length === 0 && sem.free === 0 && <li className="au__none">넣을 과목이 없어요</li>}
      </ul>
    </li>
  );
}

export function AutoPlan() {
  const app = useApp();
  const { saved, student, courses, labelOf, calOf } = app;
  const { plans } = saved;
  const [picked, setPicked] = useState(saved.current);
  const [light, setLight] = useState(false);
  const [keep, setKeep] = useState(true);
  const [tries, setTries] = useState(0);
  const [run, setRun] = useState<Run>({ state: "loading" });
  const [plan, setPlan] = useState<GraduationPlan | null>(null);
  /** 로드맵에 넣고 화면을 떠나는 중이면 다시 계산하지 않는다 */
  const leaving = useRef(false);

  const starts = Array.from({ length: Math.max(0, REGULAR - saved.current) }, (_, k) => saved.current + k);
  const start = Math.min(Math.max(picked, saved.current), REGULAR - 1);
  const startCount = app.coursesOf(start).length;
  const keepStart = keep && startCount > 0;
  const cap = app.capOf(start);

  useEffect(() => {
    if (leaving.current) return;
    let alive = true;
    const input = app.planInput(start, { light, keepStart });
    if (!input.semesters.length) {
      setPlan(null);
      setRun({ state: "none" });
      return;
    }
    const fail = (message: string) => {
      setPlan(null);
      setRun({ state: "error", message });
    };
    setRun({ state: "loading" });
    void (async () => {
      let solver: LpSolver;
      try {
        solver = await loadSolver();
      } catch {
        if (alive) fail(LOAD_ERROR);
        return;
      }
      await rest();
      if (!alive) return;
      try {
        const next = planToGraduate(input, solver);
        if (next.result.solved) {
          setPlan(next);
          setRun({ state: "done" });
          return;
        }
      } catch {
        // 아래에서 풀이 실패와 같이 다룬다.
      }
      resetSolver();
      fail(SOLVE_ERROR);
    })();
    return () => {
      alive = false;
    };
    // app은 저장할 때마다 새로 만들어진다. planInput이 실제로 읽는 과목 목록과 학기 계획이 바뀔 때만 다시 계산한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courses, plans, start, light, keepStart, tries]);

  const busy = run.state === "loading";
  const final = plan ? (plan.extended ?? plan.result) : null;
  const summary = plan && final ? summarize(app, plan, final) : null;
  // 초과학기로 채운 계획이면 정규 학기 안에서 모자랐던 요건을 같이 보여 준다.
  const shorts = plan?.extended ? plan.result.shortfalls : (final?.shortfalls ?? []);
  const first = final?.semesters[0]?.semester ?? start;
  const last = final?.semesters[final.semesters.length - 1]?.semester ?? REGULAR - 1;
  const placed = final ? final.semesters.reduce((acc, s) => acc + s.courseIds.length, 0) : 0;
  const placedCredits = final ? final.semesters.reduce((acc, s) => acc + s.credits, 0) : 0;
  const moved = final ? final.reassigned.map((r) => app.byId.get(r.altId)?.name ?? "과목") : [];

  const apply = () => {
    // 두 번 눌러도 한 번만 넣는다. 두 번 넣으면 되돌릴 버전이 이미 바뀐 설계로 하나 더 쌓인다.
    if (!final || busy || leaving.current) return;
    leaving.current = true;
    app.applyPlan(final);
    go("plan");
  };

  return (
    <div className="au">
      <Card title="설계 조건" className="au__opts">
        <label className="field">
          시작 학기
          <select value={start} onChange={(e) => setPicked(Number(e.target.value))}>
            {starts.map((i) => (
              <option key={i} value={i}>
                {labelOf(i)} · {calOf(i).year}년 {calOf(i).term}학기{i === saved.current ? " (지금 학기)" : ""}
              </option>
            ))}
          </select>
          <small>이 학기부터 남은 학기를 채워요. 앞 학기는 그대로 둬요.</small>
        </label>

        <div className="field">
          <span>학기당 학점</span>
          <Seg
            label="학기당 학점"
            value={light}
            options={[
              { value: false, label: `한도까지 (${cap}학점)` },
              { value: true, label: "15학점까지" },
            ]}
            onChange={setLight}
          />
          <small>{light ? "한 학기에 15학점까지만 넣어요." : `한 학기에 ${cap}학점까지 넣어요.`}</small>
        </div>

        <div className={`au__keep ${startCount > 0 ? "" : "is-off"}`}>
          <label className="check">
            <input type="checkbox" checked={keepStart} disabled={startCount === 0} onChange={(e) => setKeep(e.target.checked)} />
            시작 학기에 담아 둔 과목은 그대로 두기
          </label>
          <p className="muted">
            {startCount === 0
              ? `${labelOf(start)}에 담아 둔 과목이 없어요.`
              : keepStart
                ? `${labelOf(start)}에 담아 둔 ${startCount}과목은 그 자리에 둬요.`
                : `${labelOf(start)}에 담아 둔 ${startCount}과목도 다시 골라요.`}
          </p>
        </div>

        <Notice>학칙과 2026학년도 개설 과목으로만 계산해요. 계산은 이 기기 안에서 해요.</Notice>
      </Card>

      <div className="au__result">
        <h2 className="sr">설계 결과</h2>

        {busy && (
          <div className="au__wait" role="status">
            <b>계산하고 있어요…</b>
            <span>졸업요건과 개설 학기를 맞춰 보고 있어요. 몇 초 걸릴 수 있어요.</span>
          </div>
        )}

        {run.state === "error" && (
          <div className="au__alert">
            <p role="alert">
              <span aria-hidden="true">✕</span> {run.message}
            </p>
            <button type="button" className="btn" onClick={() => setTries((n) => n + 1)}>
              다시 계산하기
            </button>
          </div>
        )}

        {run.state === "none" && (
          <Empty title="계획할 학기가 없어요">
            <p>남은 정규 학기가 없어서 자동 설계를 할 수 없어요.</p>
            <button type="button" className="btn" onClick={() => go("plan")}>
              학업계획 보기
            </button>
          </Empty>
        )}

        {plan && final && summary && (
          <div className={`au__body ${busy ? "is-stale" : ""}`} aria-busy={busy}>
            {!busy && (
              <Verdict tone={summary.tone} tag={summary.tag} title={summary.title}>
                <p>{summary.text}</p>
              </Verdict>
            )}

            <div className="au__stats">
              <Stat label="넣은 과목" value={placed} unit="개" />
              <Stat label="넣은 학점" value={placedCredits} unit="학점" sub="과목 학점만 셌어요" />
              <Stat label="직접 고를 자유 선택" value={final.freeCredits} unit="학점" sub="과목은 직접 골라요" />
              {final.sampleCount > 0 && <Stat label="예시 과목" value={final.sampleCount} unit="개" sub="실제 개설 자료가 없어요" />}
            </div>

            {!student.track2 && <Notice>제2트랙을 아직 고르지 않아서 제1트랙과 교양만 계산했어요.</Notice>}

            {shorts.length > 0 && (
              <Card
                title={plan.extended ? `${labelOf(REGULAR - 1)}까지는 못 채우는 요건` : "못 채운 요건"}
                sub={plan.extended ? "초과학기를 넣으면 채워져요" : `${shorts.length}개`}
              >
                <ul className="au__short">
                  {shorts.map((s) => (
                    <li key={s.key}>
                      <b>{s.label}</b>
                      <span className={`badge ${plan.extended ? "badge--warn" : "badge--bad"}`}>
                        {s.short}
                        {s.unit} 부족
                      </span>
                      {/* 초과학기를 넣어 채운 요건은 원인이 무엇으로 나왔든 남은 정규 학기가 모자랐던 것이다 */}
                      <small>{plan.extended ? CAUSE.capacity : CAUSE[s.cause]}</small>
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            <Card title="학기별 계획" sub={`${labelOf(first)}부터 ${labelOf(last)}까지`}>
              <ol className="au__sems">
                {final.semesters.map((s) => (
                  <SemesterBox key={s.semester} app={app} sem={s} reasons={final.reasons} />
                ))}
              </ol>
            </Card>

            {moved.length > 0 && (
              <Notice warn>
                이미 들은 {moved.join(", ")}은(는) 인정 트랙을 바꿔 셌어요. 신청 기간에 종합정보시스템에서 인정 트랙 변경을 신청해야 해요.
              </Notice>
            )}

            <div className="au__apply">
              <button type="button" className="btn btn--primary" onClick={apply} disabled={busy}>
                이 계획을 로드맵에 넣기
              </button>
              <p>
                {labelOf(first)}부터 뒤 학기가 이 계획으로 바뀌어요. 넣기 전 설계는 버전으로 저장해 둬요. 내 정보에서 되돌릴 수 있어요.
              </p>
            </div>

            <Card title="이 계획의 전제">
              <ul className="notes">
                <li>앞으로도 2026학년도와 같은 학기에 과목이 열린다고 봤어요.</li>
                <li>선수과목 자료가 없어서 권장 학년보다 먼저 듣지 않게만 했어요.</li>
                {student.track2 && <li>두 트랙에 모두 있는 과목은 한 트랙에만 셌어요.</li>}
                <li>요건이 같은 과목 중에서는 관심사와 겹치는 과목을 먼저 넣었어요.</li>
                <li>일반선택은 과목을 정하지 않고 자유 선택 학점으로 잡았어요.</li>
                <li>비교과 포인트와 트랙별 졸업요건은 넣지 않았어요.</li>
                {final.sampleCount > 0 && <li>실제 개설 자료가 없는 트랙이라 예시 과목 {final.sampleCount}개가 섞여 있어요.</li>}
                <li>참고용이에요. 확정은 학사운영팀(760-4219)에 확인해요.</li>
              </ul>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
