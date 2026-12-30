// 학업계획 자동 설계. 조건을 고르면 남은 학기 계획을 계산해 보여 준다.
// 계산은 lib/autoPlan.ts의 planToGraduate가 한다. 이 화면은 조건을 넘기고 결과를 그리기만 한다.
// 놓는 순서: 설계 조건(조회 띠) → 설계 결과 → 학기별 계획 → 학업계획에 넣기 → 전제.
import "./autoplan.css";
import { Fragment, useEffect, useRef, useState } from "react";
import { go } from "../App";
import { planToGraduate, type AutoPlanResult, type GraduationPlan, type LpSolver, type PlannedSemester, type Shortfall } from "../lib/autoPlan";
import { loadSolver, resetSolver } from "../lib/highsSolver";
import { REGULAR, useApp, type App } from "../state/store";
import { Card, CourseRow, Empty, Notice, Seg, SemBox, Stat, Verdict, type Tone } from "../ui/kit";
import { PastHint } from "../ui/PastHint";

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

/** 넣은 이유를 가운뎃점으로 이은 한 줄. 이유마다 한 덩어리로 두어 줄이 바뀌어도 이유 중간(#태그 안)에서 끊기지 않게 한다. */
const whyLine = (list: string[]) =>
  list.map((text, i) => (
    <Fragment key={i}>
      {i > 0 && " "}
      <span className="au__why">
        {text}
        {i < list.length - 1 && " ·"}
      </span>
    </Fragment>
  ));

/** 학기 하나. showWhy면 과목 아래에 넣은 이유를 한 줄로 잇는다. */
function SemesterBox({ app, sem, reasons, showWhy }: { app: App; sem: PlannedSemester; reasons: Record<string, string[]>; showWhy: boolean }) {
  const cal = app.calOf(sem.semester);
  const extra = sem.semester >= REGULAR;
  const load = sem.credits + sem.free;
  const courses = sem.courseIds.flatMap((id) => app.byId.get(id) ?? []);
  return (
    <SemBox
      name={app.labelOf(sem.semester)}
      badge={extra ? <span className="badge badge--warn">초과학기</span> : undefined}
      tone={extra ? "extra" : undefined}
      credit={
        <>
          {load}
          <small>/{sem.cap}학점</small>
        </>
      }
      when={`${cal.year}년 ${cal.term}학기`}
    >
      {courses.length === 0 && sem.free === 0 ? (
        <p className="sem__empty">넣을 과목이 없어요</p>
      ) : (
        <ul className="sem__list">
          {courses.map((c) => {
            const why = reasons[c.id] ?? [];
            return (
              <CourseRow
                key={c.id}
                category={c.category}
                name={c.name}
                credits={c.credits}
                badges={c.source === "sample" ? <span className="badge">예시</span> : undefined}
                sub={showWhy && why.length > 0 ? whyLine(why) : undefined}
              />
            );
          })}
          {sem.free > 0 && <CourseRow category="일반선택" name="자유 선택" credits={sem.free} sub={showWhy ? "듣고 싶은 과목을 직접 골라요" : undefined} />}
        </ul>
      )}
    </SemBox>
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
  /** 과목마다 넣은 이유를 보일지. 계산과는 상관없다 */
  const [showWhy, setShowWhy] = useState(true);
  /** 학업계획에 넣고 화면을 떠나는 중이면 다시 계산하지 않는다 */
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
  // 다시 계산하는 동안 이전 결과는 흐리게 남겨 둔다.
  const stale = busy ? "is-stale" : "";

  const apply = () => {
    // 두 번 눌러도 한 번만 넣는다. 두 번 넣으면 되돌릴 버전이 이미 바뀐 설계로 하나 더 쌓인다.
    if (!final || busy || leaving.current) return;
    leaving.current = true;
    app.applyPlan(final);
    go("plan");
  };

  return (
    <>
      <PastHint at="auto" />
      <Card title="설계 조건">
        {/* 조건 고르는 띠. 트랙 비교의 비교 조건과 같은 모양이다 (app.css의 .query) */}
        <div className="query">
          <label className="field">
            시작 학기
            <select value={start} onChange={(e) => setPicked(Number(e.target.value))}>
              {starts.map((i) => (
                <option key={i} value={i}>
                  {labelOf(i)} · {calOf(i).year}년 {calOf(i).term}학기{i === saved.current ? " (지금 학기)" : ""}
                </option>
              ))}
            </select>
          </label>

          <div className="field query__fit">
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
          </div>

          <label className={`check query__fit au__keep ${startCount > 0 ? "" : "is-off"}`}>
            <input type="checkbox" checked={keepStart} disabled={startCount === 0} aria-describedby="au-keep-note" onChange={(e) => setKeep(e.target.checked)} />
            {labelOf(start)}에 담아 둔 과목은 그대로 두기
          </label>
        </div>
        <ul className="notes">
          <li>{labelOf(start)}부터 남은 학기를 채워요. 앞 학기는 그대로 둬요.</li>
          <li id="au-keep-note">
            {startCount === 0
              ? `${labelOf(start)}에 담아 둔 과목이 없어요.`
              : keepStart
                ? `${labelOf(start)}에 담아 둔 ${startCount}과목은 그 자리에 둬요.`
                : `${labelOf(start)}에 담아 둔 ${startCount}과목도 다시 골라요.`}
          </li>
          <li>학칙과 2026학년도 개설 과목으로만 계산해요. 계산은 이 기기 안에서 해요.</li>
        </ul>
      </Card>

      <Card title="설계 결과">
        {busy && (
          <div className="verdict verdict--busy au__wait" role="status">
            <b>계산하고 있어요…</b>
            <p>졸업요건과 개설 학기를 맞춰 보고 있어요. 몇 초 걸릴 수 있어요.</p>
          </div>
        )}

        {run.state === "error" && (
          <div className="verdict verdict--bad">
            <span className="verdict__tag">계산 실패</span>
            <p role="alert">{run.message}</p>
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
          <>
            {!busy && (
              <Verdict tone={summary.tone} tag={summary.tag} title={summary.title}>
                <p>{summary.text}</p>
              </Verdict>
            )}

            <div className={`au__sum ${stale}`} aria-busy={busy}>
              <div className="stats">
                <Stat label="넣은 과목" value={placed} unit="개" />
                <Stat label="넣은 과목 학점" value={placedCredits} unit="학점" />
                <Stat label="직접 고를 자유 선택" value={final.freeCredits} unit="학점" />
                {final.sampleCount > 0 && <Stat label="예시 과목" value={final.sampleCount} unit="개" />}
              </div>

              {!student.track2 && <Notice>제2트랙을 아직 고르지 않아서 제1트랙과 교양만 계산했어요.</Notice>}

              {shorts.length > 0 && (
                <div className="au__short">
                  <div className="au__shorthead">
                    <h3 className="h3">{plan.extended ? `${labelOf(REGULAR - 1)}까지는 못 채우는 요건` : "못 채운 요건"}</h3>
                    <span>{plan.extended ? "초과학기를 넣으면 채워져요" : `${shorts.length}개`}</span>
                  </div>
                  <div className="table-wrap">
                    <table className="table">
                      <caption className="sr">{plan.extended ? "정규 학기 안에 못 채우는 요건과 부족한 양과 원인" : "못 채운 요건과 부족한 양과 원인"}</caption>
                      <thead>
                        <tr>
                          <th scope="col">요건</th>
                          <th scope="col" className="num">
                            부족
                          </th>
                          <th scope="col">원인</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shorts.map((s) => (
                          <tr key={s.key}>
                            <th scope="row">{s.label}</th>
                            <td className="num">
                              <span className={plan.extended ? "au__later" : "req__short"}>
                                {s.short}
                                {s.unit}
                              </span>
                            </td>
                            {/* 초과학기를 넣어 채운 요건은 원인이 무엇으로 나왔든 남은 정규 학기가 모자랐던 것이다 */}
                            <td>{plan.extended ? CAUSE.capacity : CAUSE[s.cause]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </Card>

      {plan && final && (
        <div className={`au__body ${stale}`} aria-busy={busy}>
          <Card
            title="학기별 계획"
            sub={`${labelOf(first)}부터 ${labelOf(last)}까지`}
            aside={
              <label className="check au__whycheck">
                <input type="checkbox" checked={showWhy} onChange={(e) => setShowWhy(e.target.checked)} />
                넣은 이유 보기
              </label>
            }
          >
            {/* 세 칸씩 놓으면 학기가 네 개일 때 마지막 학기만 아랫줄에 혼자 남는다. 그때와 두 개 이하일 때는 두 칸씩 놓는다 */}
            <div className={`au__sems ${final.semesters.length === 4 || final.semesters.length <= 2 ? "au__sems--pair" : ""}`}>
              {final.semesters.map((s) => (
                <SemesterBox key={s.semester} app={app} sem={s} reasons={final.reasons} showWhy={showWhy} />
              ))}
            </div>

            {moved.length > 0 && (
              <Notice warn>
                이미 들은 {moved.join(", ")}은(는) 인정 트랙을 바꿔 셌어요. 신청 기간에 종합정보시스템에서 인정 트랙 변경을 신청해야 해요.
              </Notice>
            )}
          </Card>

          <div className="apply">
            <button type="button" className="btn btn--primary btn--lg" onClick={apply} disabled={busy}>
              이 계획을 학업계획에 넣기
            </button>
            <p>{labelOf(first)}부터 뒤 학기가 이 계획으로 바뀌어요. 넣기 전 설계는 버전으로 저장해 둬요. 내 정보에서 되돌릴 수 있어요.</p>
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
    </>
  );
}
