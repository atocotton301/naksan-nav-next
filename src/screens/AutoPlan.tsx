// 자동 설계. 조건을 고르고 「설계」를 누르면 남은 학기 계획을 계산해 그림으로 보인다.
// 계산은 lib/autoPlan.ts의 planToGraduate가 한다 (HiGHS 풀이). 이 화면은 조건을 넘기고 결과를 그리기만 한다.
// 그림과 표의 숫자는 풀이가 준 학기별 과목을 담았을 때의 값을 lib의 요건 계산으로 다시 센 것이다 (autoplan-data.tsx).
// 놓는 순서: 설계 조건 → 설계 결과(판정을 가장 크게, 계획에 담기, 졸업학점 막대) → 못 채운 요건의 원인 → 졸업요건(요건마다 막대) → 학기별 학점 → 설계 과목(학년 열 보드, 계획에 담기) → 전제.
import "./autoplan.css";
import { Fragment, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { go } from "../App";
import { type GraduationPlan, type LpSolver, type Shortfall } from "../lib/autoPlan";
import { catTotals, creditSplit, TERM_STATE_LABEL, type TermDatum } from "../lib/chartData";
import { loadSolver, resetSolver } from "../lib/highsSolver";
import { withTopic } from "../lib/josa";
import { REQ, requirementVersion } from "../lib/requirements";
import { AWAY_LABEL, cutByEarly, EARLY_AT, isAbroad, isOwn } from "../lib/termPlan";
import { isFreshman } from "../lib/schoolLink";
import { EARLY_SEASONS, seasonCount } from "../lib/termRules";
import { calIndex, REGULAR, useApp, type App } from "../state/store";
import { CatLegend, CumulativeLine, SemesterBars, SemesterTable, TableView, YearBar } from "../ui/charts";
import { Icon } from "../ui/icons";
import { Board, Button, CourseRow, Empty, Note, Notes, OfficeNote, Panel, Seg, SemBox, useNarrow, YearCol } from "../ui/kit";
import { PastHint } from "../ui/PastHint";
import { LeadFigure, ReqCompareTable, ReqFigure } from "./autoplan-charts";
import { capText, CAUSE, changeOf, optsFor, reasonText, solveDesign, type DesignView } from "./autoplan-data";
import { EditBar, EditStart, FreeStep, RowActs, useDesignEdit, type TermEdit } from "./autoplan-edit";
import { FirstYear } from "./first-year";

type Run = { state: "loading" } | { state: "done" } | { state: "none" } | { state: "error"; message: string };

/** 설계 조건: 시작 학기, 학기당 학점을 줄일지, 시작 학기에 담아 둔 과목을 그대로 둘지 */
interface Cond {
  start: number;
  light: boolean;
  keepStart: boolean;
  /** 7학기 조기졸업으로 설계할지 */
  early: boolean;
  /** 성적우수로 늘린 한도로 설계할지. 없으면 학기마다 정해 둔 한도를 따른다 (DesignOpts의 boost) */
  boost?: boolean;
}

const LOAD_ERROR = "계산 도구를 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 계산하시기 바랍니다.";
const SOLVE_ERROR = "계산을 끝내지 못했습니다. 조건을 바꾸거나 다시 계산하시기 바랍니다.";

/**
 * 계산 전에 한 번 쉰다. 계산이 화면을 붙잡기 전에 「계산 중」이 먼저 그려지게 하려는 것이다.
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

/**
 * 판정 한 줄. 요건은 설계를 담았을 때의 값을 lib의 요건 계산으로 센 것이고 까닭은 풀이가 적어 준 것이다.
 * 「졸업 가능」은 요건 계산에 모자란 줄이 없고 풀이가 못 채운 요건도 없을 때만 적는다.
 */
function verdictOf(app: App, view: DesignView, early: boolean): { tone: "ok" | "bad"; title: string; sub: string; pickTrack?: boolean } {
  const { lacks, end, extra, shorts, placed, freeCredits } = view;
  const { gradOf } = view.after;
  const until = app.labelOf(view.until);
  // 그린 계획에서 풀이가 못 채운 요건. 초과학기를 넣어 채운 계획에는 없다.
  const open = view.final.shortfalls;
  const causes = shorts.map((s) => s.cause);
  const why =
    causes.length === 0
      ? `${until}까지 설계한 결과`
      : causes.every((c) => c === "capacity")
        ? CAUSE.capacity
        : causes.includes("shared")
          ? "두 트랙 공통 과목은 한 트랙에만 인정"
          : CAUSE.data;
  const more = (rest: number) => (rest > 0 ? `그 밖의 미충족 ${rest}건` : why);

  if (lacks.length === 0 && open.length === 0) {
    if (early && view.longer) return { tone: "bad", title: "7학기 조기졸업 불가", sub: extra > 0 ? `초과학기 ${extra}학기 필요 · 졸업 예정 ${gradOf(end)}` : `${until}까지 다니면 ${gradOf(end)} 졸업 가능` };
    if (early) {
      const seasons = seasonCount(view.after.plans);
      const { gpa, failed, admission } = app.saved.school?.record ?? {};
      if (seasons > EARLY_SEASONS) return { tone: "bad", title: "7학기 조기졸업 불가", sub: `계절학기 ${seasons}회 · ${EARLY_SEASONS}회까지만 신청 가능` };
      if (failed) return { tone: "bad", title: "7학기 조기졸업 불가", sub: "F나 Non-pass 이력 있음" };
      if (admission && !isFreshman(admission)) return { tone: "bad", title: "7학기 조기졸업 불가", sub: `${admission} · 신입학한 학생만 신청 가능` };
      // 평점은 남은 학기에 오를 수 있어서 불가라고 하지 않고 모자란 것을 앞에 적는다
      if (gpa !== undefined && gpa < 4) return { tone: "bad", title: "평점 4.0 이상 필요", sub: `지금 평점 ${gpa} · 교과 졸업요건은 7학기 안에 충족` };
      return { tone: "ok", title: `${gradOf(end)} 조기졸업 가능`, sub: `7학기 안에 교과 졸업요건 충족 · ${gpa === undefined ? "성적 조건은 직접 확인" : `지금 평점 ${gpa}`}` };
    }
    if (extra > 0) return { tone: "bad", title: `초과학기 ${extra}학기 필요`, sub: `졸업 예정 ${gradOf(end)}` };
    return { tone: "ok", title: `${gradOf(end)} 졸업 가능`, sub: placed === 0 && freeCredits === 0 ? "추가 배정 과목 없음" : `${until}까지 교과 졸업요건 충족` };
  }
  // 요건 표에는 없는 줄(필수교양의 과목 하나 등)만 풀이가 못 채운 경우
  if (lacks.length === 0) {
    const head = open[0]!;
    return { tone: "bad", title: `${head.label} ${head.short}${head.unit} 부족`, sub: more(open.length - 1) };
  }
  // 제2트랙을 고르지 않았으면 풀이는 제1트랙과 교양만 채운다. 남는 것이 그 한 줄뿐이면 트랙을 고르라고 알린다.
  const real = lacks.filter((it) => !it.pickTrack);
  if (real.length === 0 && open.length === 0) return { tone: "bad", title: "제2트랙 선택 필요", sub: `제1트랙과 교양 요건은 ${until}까지 충족`, pickTrack: true };
  if (real.length === 0) {
    const head = open[0]!;
    return { tone: "bad", title: `${head.label} ${head.short}${head.unit} 부족`, sub: more(open.length - 1), pickTrack: true };
  }
  // 무엇이 얼마나 모자라는지를 먼저 적는다. 졸업학점이 모자라면 그 줄을, 아니면 요건 표의 순서로 첫 줄을 적는다.
  const head = real.find((it) => it.key === "total") ?? real[0]!;
  return { tone: "bad", title: `${head.fullLabel} ${head.lack}${head.unit} 부족`, sub: more(lacks.length - 1), pickTrack: real.length < lacks.length };
}

/** 판정의 글: 작은 이름, 가장 큰 판정, 덧붙임, 설계에 쓴 조건(children). 계산 중에는 tone 없이 같은 자리에 같은 짜임으로 둔다 */
function JudgeText({ tone, title, sub, children }: { tone?: "ok" | "bad"; title: string; sub: string; children?: ReactNode }) {
  return (
    <div className={`au-judge__text ${tone ? `is-${tone}` : ""}`}>
      <span className="au-judge__label">
        {tone && <Icon name={tone === "bad" ? "alert" : "check"} />}
        교과 졸업요건 판정
      </span>
      <strong>{title}</strong>
      <span>{sub}</span>
      {children}
    </div>
  );
}

/** 배정 사유 한 줄. 사유마다 한 덩어리로 두어 줄이 바뀌어도 사유 중간에서 끊기지 않게 한다 */
const whyLine = (list: string[]) =>
  list.map((text, i) => (
    <Fragment key={i}>
      {i > 0 && " "}
      <span className="au-why">
        {reasonText(text)}
        {i < list.length - 1 && " ·"}
      </span>
    </Fragment>
  ));

/** 설계 과목 판의 머리 글: 저장된 계획에 견주어 새로 넣은 과목과 학기가 바뀐 과목의 수 */
function courseText({ placed, fresh, shifted }: DesignView): string | undefined {
  if (placed === 0) return undefined;
  if (fresh === placed) return `과목 ${placed}개 모두 신규`;
  if (fresh + shifted === 0) return "신규 과목 없음";
  return `과목 ${placed}개 가운데 ${[fresh > 0 && `신규 ${fresh}개`, shifted > 0 && `이동 ${shifted}개`].filter(Boolean).join(", ")}`;
}

/** 과목이 없는 학기의 글. 학업계획의 학기 칸과 같은 말을 쓴다 */
const emptyText = (state: TermDatum["state"]) => (state === "done" ? "이수 과목 없음" : state === "now" ? "수강 과목 없음" : "배정 과목 없음");

/**
 * 학기 칸 하나. 설계 범위 앞의 학기는 저장된 그대로 보인다.
 * 새로 넣은 과목은 학기 머리에 「신규 N개」로 한 번 적고, 다른 과목과 섞인 학기에서만 과목마다 「신규」를 적는다.
 * 설계한 과목이 모두 새 과목이거나 새 과목이 없으면 (tagFresh가 false) 가르는 것이 없으므로 적지 않고 판 머리에 한 번 적는다.
 * 저장된 계획의 다른 학기에 있던 과목은 새 과목이 아니라 「3-2에서 이동」이다 (트랙 비교와 같은 말).
 */
function Term({ app, view, t, narrow, showWhy, tagFresh, edit }: { app: App; view: DesignView; t: TermDatum; narrow: boolean; showWhy: boolean; tagFresh: boolean; edit: TermEdit | null }) {
  const designed = view.designed.has(t.index);
  /** 설계한 학기만 고친다. 앞 학기와 교환학생 학기는 설계가 건드리지 않는다 */
  const fix = designed ? edit : null;
  const list = view.after.mainOf(t.index);
  const abroad = t.away?.kind === "exchange";
  const reasons = view.final.reasons;
  const change = new Map(designed ? list.map((c) => [c.id, changeOf(app, t.index, c.id)] as const) : []);
  const count = (kind: "new" | "moved") => [...change.values()].filter((c) => c.kind === kind).length;
  const fresh = tagFresh ? count("new") : 0;
  const shifted = count("moved");
  const mixed = fresh > 0 && fresh < list.length;
  // 담아 둔 과목을 그대로 두어 한도를 넘는 학기. 학업계획의 학기 칸과 같은 글로 알린다.
  const over = !abroad && t.load > t.cap;
  return (
    <SemBox
      as="h4"
      name={t.label}
      badge={
        <>
          {/* 지난 학기의 달력은 적지 않는다. 휴학이 끼면 알 수 없다 */}
          {t.state !== "done" && <small>{t.calText} </small>}
          {t.state === "now" ? <span className="chip-now">수강 중</span> : <small>{TERM_STATE_LABEL[t.state]}</small>}
          {over && (
            <>
              {" "}
              <small className="au-warn">
                <Icon name="alert" />
                한도 초과
              </small>
            </>
          )}
        </>
      }
      credit={
        <>
          <b className={over ? "au-over" : undefined}>{t.load}</b>
          {abroad ? "학점" : ` / ${t.cap}`}
          {!abroad && <span className="sr">학점</span>}
        </>
      }
      agg={
        fresh + shifted > 0 ? (
          <>
            {fresh > 0 && <span className="au-mark">신규 {fresh}개</span>}
            {shifted > 0 && <span>이동 {shifted}개</span>}
          </>
        ) : undefined
      }
      tone={t.state === "now" ? "now" : t.extra ? "extra" : undefined}
      foldable={narrow}
      defaultOpen={designed}
      foot={
        fix && (
          <button type="button" className="rm-add" data-edit={`add-${t.index}`} aria-label={`${t.label} 설계에 과목 더하기`} onClick={() => fix.pick(t.index)}>
            <Icon name="add" />
            과목 더하기
          </button>
        )
      }
    >
      {list.length === 0 && t.total === 0 && !fix ? (
        <p className="sem__empty">{emptyText(t.state)}</p>
      ) : (
        <ul className="sem__list">
          {list.map((c) => {
            const why = designed ? (reasons[c.id] ?? []) : [];
            const diff = change.get(c.id);
            // 이름과 작은 글 사이에 빈칸을 둔다. 화면 낭독기가 「데이터베이스제2트랙」으로 붙여 읽지 않는다.
            return (
              <CourseRow
                key={c.id}
                category={c.category}
                name={c.name}
                credits={c.credits}
                badges={
                  <>
                    {!showWhy && c.trackSlot === 2 && (
                      <>
                        {" "}
                        <small>제2트랙</small>
                      </>
                    )}
                    {mixed && diff?.kind === "new" && (
                      <>
                        {" "}
                        <small className="au-mark">신규</small>
                      </>
                    )}
                    {diff?.kind === "moved" && (
                      <>
                        {" "}
                        <small>{app.labelOf(diff.from)}에서 이동</small>
                      </>
                    )}
                    {c.source === "sample" && (
                      <>
                        {" "}
                        <span className="badge">예시</span>
                      </>
                    )}
                  </>
                }
                sub={showWhy && why.length > 0 ? whyLine(why) : undefined}
                actions={fix && !isOwn(c.id) && <RowActs edit={fix} course={c} at={t.index} />}
              />
            );
          })}
          {(t.free > 0 || fix) && (
            <CourseRow
              category="일반선택"
              name="자유 선택"
              credits={t.free}
              badges={
                <>
                  {" "}
                  <small>과목 미지정</small>
                </>
              }
              actions={fix && <FreeStep edit={fix} t={t} />}
            />
          )}
          {/* 설계가 건드리지 않는 일정. 학업계획에서 넣은 그대로다 */}
          {t.away && (
            <CourseRow
              category="일반선택"
              name={AWAY_LABEL[t.away.kind]}
              credits={t.away.credits}
              badges={
                <>
                  {" "}
                  <small>{t.state === "done" ? "인정" : "인정 예정"}</small>
                </>
              }
            />
          )}
          {view.after.seasonOf(t.index).map((c) => (
            <CourseRow
              key={c.id}
              category={c.category}
              name={c.name}
              credits={c.credits}
              badges={
                <>
                  {" "}
                  <small>{t.season?.name}</small>
                </>
              }
            />
          ))}
          {t.season && t.season.free > 0 && (
            <CourseRow
              category="일반선택"
              name="자유 선택"
              credits={t.season.free}
              badges={
                <>
                  {" "}
                  <small>{t.season.name}</small>
                </>
              }
            />
          )}
        </ul>
      )}
    </SemBox>
  );
}

/**
 * 지금 학기나 그 달력이 바뀌면 처음부터 다시 설계한다.
 * 이 화면을 연 채로 지금 학기를 바꾸면 앞서 계산한 설계에 이미 이수한 학기가 들어 있어 그대로 담을 수 없다.
 */
export function AutoPlan() {
  const { saved, student, calOf } = useApp();
  // 졸업까지의 설계는 제1트랙이 있어야 풀 수 있다. 트랙을 정하기 전에는 남은 1학년 학기만 설계한다
  if (!student.track1) return <FirstYear key={saved.current} />;
  return <Designer key={`${saved.current}-${calIndex(calOf(saved.current))}`} />;
}

function Designer() {
  const app = useApp();
  const { saved, student, courses, labelOf, calOf } = app;
  const { plans } = saved;
  const narrow = useNarrow();
  const formId = useId();

  // 고르는 중인 조건
  const [picked, setPicked] = useState(saved.current);
  /** 학업계획에서 한도를 늘려 둔 학기가 있는지 */
  const raised = plans.some((_, i) => i >= saved.current && i <= app.lastTerm && app.capOf(i) > REQ.baseCreditsPerSemester);
  /** own은 학기마다 정해 둔 한도다. 늘린 한도로 담은 조기졸업 계획이면 그 조건으로 다시 연다 */
  const [picking, setLoad] = useState<"own" | "base" | "boost" | "light">(() => (raised ? (app.early ? "boost" : "own") : "base"));
  const [keep, setKeep] = useState(true);
  /** 4-2에 다니고 있으면 조기졸업을 고를 수 없다 */
  const canEarly = saved.current <= EARLY_AT;
  const [wantEarly, setWantEarly] = useState(app.early);
  const early = canEarly && wantEarly;
  const lastTerm = early ? EARLY_AT : REGULAR - 1;
  const load = picking !== "own" ? picking : !raised ? "base" : early ? "boost" : "own";
  const light = load === "light";
  const boost = light || load === "own" ? undefined : load === "boost";
  const starts = Array.from({ length: Math.max(0, lastTerm + 1 - saved.current) }, (_, k) => saved.current + k);
  const start = Math.min(Math.max(picked, saved.current), lastTerm);
  const startCount = app.keepable(start).length;
  /** 휴학으로 달력이 밀려 시작 학기에 열리지 않게 된 과목 */
  const closed = isAbroad(plans[start]) ? 0 : app.mainOf(start).length - app.ownOf(start).length - startCount;
  const draft: Cond = { start, light, keepStart: keep && startCount > 0, early, boost };

  // 설계에 쓴 조건. 처음 열 때 한 번 설계하고 그 뒤에는 「설계」를 눌러야 바뀐다.
  const [used, setUsed] = useState<Cond>(draft);
  const [tries, setTries] = useState(0);
  const [run, setRun] = useState<Run>({ state: "loading" });
  const [solved, setPlan] = useState<GraduationPlan | null>(null);
  /** 과목마다 배정 사유를 보일지. 계산과는 상관없다. 핸드폰에서는 접어 둔다 */
  const [showWhy, setShowWhy] = useState(() => !window.matchMedia("(max-width: 719px)").matches);
  /** 핸드폰에서 조건 칸을 펼쳤는지 */
  const [openForm, setOpenForm] = useState(false);
  /** 학업계획에 담고 화면을 떠나는 중이면 다시 계산하지 않는다 */
  const leaving = useRef(false);
  /** 판정 자리. 「설계」나 「다시 계산」을 누르면 초점을 여기로 옮긴다 (누른 버튼은 접히거나 사라진다) */
  const judgeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (tries > 0) judgeRef.current?.focus();
  }, [tries]);

  useEffect(() => {
    if (leaving.current) return;
    let alive = true;
    const input = app.planInput(used.start, { light: used.light, keepStart: used.keepStart, early: used.early, boost: used.boost });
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
        const next = solveDesign(app, used, solver);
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
    // app은 저장할 때마다 새로 만들어진다. planInput이 실제로 읽는 과목 목록과 학기 계획, 달력이 바뀔 때만 다시 계산한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courses, plans, saved.anchor, used, tries]);

  const busy = run.state === "loading";
  // 풀이가 준 설계를 고치는 중이면 고친 것으로 바꿔 보인다. 요건과 학기 값은 lib의 계산 함수로 다시 센다.
  const fix = useDesignEdit(app, solved, used);
  const { plan, view } = fix;
  const dirty = draft.start !== used.start || draft.light !== used.light || draft.keepStart !== used.keepStart || draft.early !== used.early || draft.boost !== used.boost;
  // 다시 계산하는 동안 이전 결과는 흐리게 남겨 둔다.
  const stale = busy ? "au-stale" : "";

  const design = () => {
    setUsed(draft);
    setTries((n) => n + 1);
    setOpenForm(false);
  };
  const apply = () => {
    // 두 번 눌러도 한 번만 담는다. 두 번 담으면 되돌릴 설계가 이미 바뀐 계획으로 하나 더 쌓인다.
    if (!view || busy || leaving.current) return;
    leaving.current = true;
    app.applyPlan(view.final, optsFor(plan!, used));
    go("plan", "자동 설계한 과목을 담았습니다.");
  };

  const usedCap = capText(app, used.start, used.light, used.early ? EARLY_AT : REGULAR - 1, used.boost);
  const usedText = [`${labelOf(used.start)}부터`, `학기당 ${usedCap}`, ...(used.early ? ["7학기 조기졸업"] : []), ...(used.keepStart ? [`${labelOf(used.start)} 담은 과목 유지`] : [])].map((text, i, list) => (
    <Fragment key={i}>
      {i > 0 && " "}
      <span>
        {text}
        {i < list.length - 1 && " ·"}
      </span>
    </Fragment>
  ));
  const verdict = view ? verdictOf(app, view, used.early) : null;
  const split = view ? creditSplit(view.after) : null;
  // 설계한 학기가 든 학년만 보인다.
  const years = view ? view.years.filter((y) => y.terms.some((t) => view.designed.has(t.index))) : [];
  // 1학년에 듣는 필수교양을 뒤늦게 넣었으면 이미 들었는데 담지 않은 것일 수 있다
  const late = view ? years.flatMap((y) => y.terms.filter((t) => t.index >= 2 && view.designed.has(t.index)).flatMap((t) => view.after.mainOf(t.index))).filter((c) => c.category === "필수교양" && c.grade === 1).map((c) => c.name) : [];
  // 줄에 혼자 남는 마지막 학년은 학기를 옆으로 놓아 폭을 다 쓴다. 그 학년의 학기 수를 CSS에 넘긴다.
  const lastTerms = years[years.length - 1]?.terms.length ?? 1;
  // 그대로 둔 과목과 새로 넣은 과목이 섞여 있을 때만 「신규」로 가른다.
  const tagFresh = !!view && view.fresh > 0 && view.fresh < view.placed;
  // 못 채운 요건의 원인마다 한 줄. 초과학기를 넣어 채운 계획에는 적지 않는다 (표 머리에 적혀 있다).
  const causeOf = (cause: Shortfall["cause"]) => !!view && !view.longer && view.shorts.some((s) => s.cause === cause);
  /** 7학기 안에 모자란 졸업학점 */
  const shortTotal = used.early && view?.longer ? view.shorts.find((s) => s.key === "total")?.short : undefined;
  /** 조기졸업으로 담으면 빠지는 4-2부터의 일정 */
  const cut = used.early && view && !view.longer && !app.early ? cutByEarly(plans) : [];
  /** 21학점으로 설계했어도 기본 한도를 넘게 넣은 학기가 없는지. 담을 때도 넘은 학기만 한도를 늘린다 (termPlan의 raiseCaps) */
  const calm = !!used.boost && !!view && [...view.designed].every((i) => view.after.capOf(i) <= REQ.baseCreditsPerSemester);
  const causeNotes = [
    ...(cut.length ? [`계획에 담으면 ${labelOf(EARLY_AT + 1)}부터 넣어 둔 일정이 빠집니다: ${cut.join(", ")}. 이전 설계는 저장한 설계에 보관합니다.`] : []),
    ...(shortTotal ? [`7학기 안에 졸업학점 ${shortTotal}학점이 모자랍니다. ${used.boost ? "" : `학기당 ${REQ.maxCreditsPerSemester}학점으로 설계하거나 `}학기 일정에서 계절학기를 더하면 줄일 수 있습니다.`] : []),
    ...(causeOf("capacity") ? ["초과학기를 넣어도 모든 요건을 채우는 계획을 찾지 못했습니다."] : []),
    ...(causeOf("data") ? [`원인이 「${CAUSE.data}」인 요건은 2026학년도 개설 자료에 과목이 모자란 경우이며 졸업 불가를 뜻하지 않습니다.`] : []),
    ...(causeOf("shared") ? ["두 트랙 공통 과목 대신 들을 과목은 트랙 사무실에서 확인하시기 바랍니다."] : []),
  ];

  // 핸드폰에서 조건 칸을 접어 두면 조건은 그 칸에 한 줄로 적힌다
  const shut = narrow && !openForm;

  return (
    <>
      <PastHint at="auto" />
      <Panel
        title="설계 조건"
        level="sub"
        className={`au-cond ${shut ? "au-cond--shut" : ""}`}
        aside={
          narrow && (
            <Button size="sm" variant={openForm ? "line" : "soft"} expanded={openForm} controls={formId} onClick={() => setOpenForm(!openForm)}>
              {openForm ? "조건 닫기" : "조건 변경"}
            </Button>
          )
        }
      >
        {/* 인쇄에는 고르는 칸 대신 설계에 쓴 조건 한 줄을 찍는다 */}
        <p className={`au-cond__used ${shut ? "" : "printonly"}`}>{usedText}</p>
        <div id={formId} className={`au-form ${canEarly ? "au-form--early" : ""}`} hidden={shut}>
          <label className="field au-form__start">
            <span>시작 학기</span>
            <select value={start} onChange={(e) => setPicked(Number(e.target.value))}>
              {starts.map((i) => (
                <option key={i} value={i}>
                  {labelOf(i)} · {calOf(i).year}년 {calOf(i).term}학기{i === saved.current ? " (수강 중)" : ""}
                  {isAbroad(plans[i]) ? " (교환학생)" : ""}
                </option>
              ))}
            </select>
            <small>{start === lastTerm ? `배정 학기 ${labelOf(start)}` : `배정 학기 ${labelOf(start)} ~ ${labelOf(lastTerm)}`}</small>
          </label>

          {canEarly && (
            <div className="field">
              <span>졸업 시기</span>
              <Seg
                label="졸업 시기"
                value={early}
                options={[
                  { value: false, label: "8학기" },
                  { value: true, label: "7학기 조기졸업" },
                ]}
                onChange={setWantEarly}
              />
            </div>
          )}

          <div className="field">
            <span>학기당 학점</span>
            <Seg
              label="학기당 학점"
              value={load}
              options={[
                { value: "light", label: capText(app, start, true, lastTerm) },
                { value: "base", label: capText(app, start, false, lastTerm, false) },
                { value: "boost", label: capText(app, start, false, lastTerm, true) },
                ...(raised && !early ? [{ value: "own" as const, label: "학기별 한도" }] : []),
              ]}
              onChange={setLoad}
            />
          </div>

          <div className="field">
            <span>시작 학기 과목</span>
            <label className="check au-switch">
              <input type="checkbox" checked={draft.keepStart} disabled={startCount === 0} onChange={(e) => setKeep(e.target.checked)} />
              담은 과목 유지
            </label>
            <small>{startCount > 0 ? `${labelOf(start)} 과목 ${startCount}개` : closed > 0 ? "유지할 과목 없음" : `${labelOf(start)} 담은 과목 없음`}</small>
          </div>

          <div className="au-form__go">
            <Button variant={dirty ? "pri" : "soft"} icon="route" onClick={design} disabled={busy}>
              설계
            </Button>
          </div>
        </div>
        {early && !shut && <Note>조기졸업은 전체 평점 4.0 이상, F와 Non-pass 없음, 계절학기 {EARLY_SEASONS}회 이내일 때 신청할 수 있습니다. {app.saved.school?.record ? "" : "성적은 앱에서 확인하지 않습니다."}</Note>}
        {boost && !shut && <Note>{REQ.maxCreditsPerSemester}학점은 직전 학기에 15학점 이상을 듣고 평점 4.0 이상, F가 없을 때 신청할 수 있습니다. 학기마다 성적을 확인하시기 바랍니다.</Note>}
        {fix.changes > 0 && dirty && <Note>다시 설계하면 직접 고친 {fix.changes}건이 사라집니다.</Note>}
        {closed > 0 && <Note>{labelOf(start)} 과목 가운데 이 학기에 열리지 않는 {closed}개는 다시 배정합니다.</Note>}
      </Panel>

      <Panel className="au-res">
        <h2 className="sr">설계 결과</h2>
        {/* 판정은 계산 중, 결과, 실패가 같은 자리에서 바뀐다. 바뀐 글을 화면 낭독기가 읽는다 */}
        <div ref={judgeRef} className={`au-judge ${busy ? "is-busy" : ""}`} role="status" tabIndex={-1}>
          {busy ? (
            <JudgeText title="계산 중" sub="졸업요건과 개설 학기 대조" />
          ) : run.state === "error" ? (
            <>
              <JudgeText tone="bad" title="계산 실패" sub={run.message} />
              <div className="au-judge__acts">
                <Button className="btn--lg" variant={dirty ? "soft" : "pri"} onClick={() => setTries((n) => n + 1)}>
                  다시 계산
                </Button>
              </div>
            </>
          ) : run.state === "none" ? (
            <Empty title="설계할 학기 없음">
              <Button icon="plan" href="#/plan">
                학업계획
              </Button>
            </Empty>
          ) : view && verdict ? (
            <>
              {/* 설계에 쓴 조건은 한 번만 보인다. 핸드폰에서 조건 칸을 접어 두면 그 칸에 적혀 있고, 인쇄에서는 설계 조건 판에 찍힌다 */}
              <JudgeText tone={verdict.tone} title={verdict.title} sub={verdict.sub}>
                {!shut && <span className="au-used noprint">{usedText}</span>}
              </JudgeText>
              <div className="au-judge__acts">
                <Button className="btn--lg" variant={dirty ? "soft" : "pri"} icon="plan" onClick={apply}>
                  계획에 담기
                </Button>
                <EditStart fix={fix} />
                {verdict.pickTrack && (
                  <Button className="btn--lg" icon="compare" href="#/compare">
                    트랙 비교
                  </Button>
                )}
              </div>
              <dl className="au-facts">
                <div>
                  <dt>설계 학기</dt>
                  <dd>{view.first === view.last ? labelOf(view.first) : `${labelOf(view.first)} ~ ${labelOf(view.last).replace(" ", "\u00A0")}`}</dd>
                </div>
                <div>
                  <dt>과목</dt>
                  <dd>
                    {view.placed}개 <span>{view.placedCredits}학점</span>
                  </dd>
                </div>
                <div>
                  <dt>자유 선택</dt>
                  <dd>{view.freeCredits}학점</dd>
                </div>
                {view.sampleCount > 0 && (
                  <div>
                    <dt>예시 과목</dt>
                    <dd>{view.sampleCount}개</dd>
                  </div>
                )}
              </dl>
            </>
          ) : null}
        </div>

        {view && (
          <div className={stale} aria-busy={busy}>
            <LeadFigure pairs={view.pairs} />
          </div>
        )}
      </Panel>

      {view && view.shorts.length > 0 && (
        <Panel
          title={!view.longer ? "미충족 요건의 원인" : used.early ? `7학기(${labelOf(EARLY_AT)}까지) 미충족 요건` : `정규 학기(${labelOf(REGULAR - 1)}까지) 미충족 요건`}
          meta={!view.longer ? undefined : view.extra > 0 ? `초과학기 ${view.extra}학기를 넣으면 충족` : `${labelOf(view.until)}까지 다니면 충족`}
          className={`au-short ${stale}`}
        >
          {/* 좁은 화면에서는 원인이 요건 아래로 내려간다. 칸의 display가 바뀌어도 표로 읽히게 role을 적는다 */}
          <div className="table-wrap">
            <table className="tbl" role="table">
              <caption className="sr">{view.longer ? "정한 학기 안에 못 채우는 요건의 부족 학점과 원인" : "설계 뒤에도 못 채우는 요건의 부족 학점과 원인"}</caption>
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">
                    요건
                  </th>
                  <th scope="col" role="columnheader">
                    원인
                  </th>
                  <th scope="col" role="columnheader" className="n">
                    부족
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {view.shorts.map((s) => (
                  <tr key={s.key} role="row">
                    <th scope="row" role="rowheader">
                      {s.label}
                    </th>
                    {/* 초과학기를 넣어 채운 요건은 원인이 무엇으로 나왔든 남은 정규 학기가 모자랐던 것이다 */}
                    <td role="cell">{view.longer ? CAUSE.capacity : CAUSE[s.cause]}</td>
                    <td role="cell" className={`n ${view.longer ? "au-later" : "v-lack"}`}>
                      {s.short}
                      {s.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {causeNotes.length > 0 && <Notes items={causeNotes} />}
        </Panel>
      )}

      {view && (
        <Panel title="졸업요건" meta={`${requirementVersion(student.entryYear)} 기준`} lead="설계대로 들었을 때 요건마다 얼마나 차는지입니다. 화살표 왼쪽은 지금 계획이고 오른쪽은 설계 뒤의 학점입니다." className={`au-req ${stale}`}>
          <ReqFigure pairs={view.pairs} />
          {REQ.solo ? (
            <Note>
              제2트랙 없이 {student.track1!.track.name} 전공 {REQ.major.total}학점으로 졸업하는 {REQ.solo === "전공" ? student.admission?.kind : REQ.solo} 기준입니다.
            </Note>
          ) : REQ.minor ? (
            <Note>
              {student.track1!.track.name} 57학점과 부전공 {student.track2!.track.name} 21학점으로 졸업하는 융합전공Ⅱ 기준입니다.
            </Note>
          ) : (
            !student.track2 && <Note>제2트랙 미선택 상태라 제1트랙과 교양만 설계했습니다.</Note>
          )}
          <TableView>
            <ReqCompareTable pairs={view.pairs} caption="졸업요건별 기준, 취득, 지금 계획, 설계 뒤, 판정" />
          </TableView>
        </Panel>
      )}

      {view && split && (
        <>
          <Panel title="학기별 학점" meta={`졸업 기준 ${split.need}학점 · 학기당 한도 ${capText(view.after, used.start, used.light, view.last)}`} className={`au-chart ${stale}`}>
            {calm && <Note>{REQ.baseCreditsPerSemester}학점을 넘는 학기가 없어 {REQ.maxCreditsPerSemester}학점까지 늘리지 않아도 됩니다.</Note>}
            <div className="charts__grid">
              <SemesterBars terms={view.terms} caption="학기별 학점" />
              <CumulativeLine
                terms={view.terms}
                need={split.need}
                caption={
                  <>
                    누적 학점{" "}
                    {view.reach && (
                      <small>
                        {view.reach.label}에 {split.need}학점 도달
                      </small>
                    )}
                  </>
                }
              />
            </div>
            <CatLegend totals={catTotals(view.terms)} plan={split.plan > 0} />
            <TableView>
              <SemesterTable terms={view.terms} caption="설계 뒤 학기별 이수구분 학점과 누적 학점" />
            </TableView>
          </Panel>

          <Panel
            title="설계 과목"
            meta={courseText(view)}
            lead="학기마다 들을 과목입니다. 학년 옆의 막대는 그해에 신청할 수 있는 학점 가운데 담은 만큼이고 색은 과목 종류입니다."
            aside={
              <>
                <label className="check au-switch au-whycheck">
                  <input type="checkbox" checked={showWhy} onChange={(e) => setShowWhy(e.target.checked)} />
                  배정 사유
                </label>
                <Button size="sm" variant={fix.editing ? "pri" : "soft"} icon={fix.editing ? "check" : "edit"} disabled={busy} onClick={() => fix.setEditing(!fix.editing)}>
                  {fix.editing ? "고치기 끝" : "고치기"}
                </Button>
              </>
            }
            className={`au-plan ${stale}`}
          >
            <EditBar fix={fix} verdict={verdict!} />
            <div className="au-board" data-cols={years.length} style={{ "--n": lastTerms } as CSSProperties}>
              <Board>
                {years.map((y) => (
                  <YearCol key={y.key} title={y.title} credits={y.load} cap={y.cap} season={y.season} bar={<YearBar year={y} />}>
                    {y.terms.map((t) => (
                      <Term key={t.index} app={app} view={view} t={t} narrow={narrow} showWhy={showWhy} tagFresh={tagFresh} edit={busy ? null : fix.edit} />
                    ))}
                  </YearCol>
                ))}
              </Board>
            </div>

            {late.length > 0 && (
              <Note>
                {withTopic(late.join(", "))} 들은 학기에 담겨 있지 않아 넣었습니다. 이미 들었으면 <a href="#/import">지난 학기 담기</a>에서 담습니다.
              </Note>
            )}

            {view.moved.length > 0 && (
              <Note>이수한 {view.moved.join(", ")}의 인정 트랙을 바꿔 계산했으며 신청 기간에 종합정보시스템에서 인정 트랙 변경을 신청해야 합니다.</Note>
            )}

            <div className="apply">
              <p>담으면 {labelOf(view.first)}부터의 학업계획이 이 설계로 바뀌고 이전 계획은 내 정보의 저장한 설계에 남습니다.</p>
              <Button variant="soft" icon="plan" onClick={apply} disabled={busy}>
                계획에 담기
              </Button>
            </div>
          </Panel>

          <div className="au-premise">
            <TableView label="전제 보기">
              <Notes
                items={[
                  ...(view.first > 0 ? [`${labelOf(view.first)} 이전 학기는 바꾸지 않습니다.`] : []),
                  "개설 학기는 2026학년도와 같다고 보고 계산합니다.",
                  "선수과목 자료가 없어 권장 학년보다 앞선 학기에는 배정하지 않습니다.",
                  ...(student.track2 ? ["두 트랙에 모두 있는 과목은 한 트랙에만 인정합니다."] : []),
                  "요건이 같은 과목은 관심 분야와 겹치는 과목을 먼저 배정합니다.",
                  "일반선택은 과목을 정하지 않고 자유 선택 학점으로 둡니다.",
                  "비교과 포인트와 트랙별 졸업요건(졸업작품 등)은 계산에 포함하지 않습니다.",
                  ...(view.sampleCount > 0 ? [`개설 자료가 없는 트랙이라 예시 과목 ${view.sampleCount}개가 들어 있습니다.`] : []),
                  <OfficeNote key="office" />,
                ]}
              />
            </TableView>
          </div>
        </>
      )}
    </>
  );
}
