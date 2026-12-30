// 학업계획. 졸업학점 요약 카드(고리와 큰 숫자, 요건 판정 줄), 학기별 학점 그래프, 학년 열 보드 순서다.
// 과목을 담거나 빼면 그래프와 요약, 요건 막대가 같은 값에서 바로 다시 그려진다 (lib/chartData).
// 미충족 요건은 요약 카드의 판정 줄을 누르면 그 자리에서 요건 막대로 펼쳐진다. 인쇄할 때는 보드 대신 학년 × 학기 표를 찍는다.
import "./roadmap.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { takeNotice } from "../App";
import { catTotals, creditSplit, requirementItems, termData, verdictCounts, yearData, type RequirementItem, type TermDatum } from "../lib/chartData";
import { requirementVersion } from "../lib/requirements";
import { AWAY_LABEL, isFilled } from "../lib/termPlan";
import { MAX_EXTRA, useApp } from "../state/store";
import { CatLegend, CumulativeLine, SemesterBars, SemesterTable, StateKey, Swatch, TableView, YearBar } from "../ui/charts";
import { Icon } from "../ui/icons";
import { Board, Button, Note, Notes, PageTools, Panel, reqRows, ReqTable, Seg, Stat, useNarrow, YearCol } from "../ui/kit";
import { PastHint } from "../ui/PastHint";
import { Ring } from "./roadmap-bits";
import { ReqMeters, Sheet, Term } from "./roadmap-board";
import { Picker } from "./roadmap-picker";
import { Schedule } from "./term-schedule";

const REQ_PANEL = "rm-req";
const CLEAR_BOX = "rm-clear";
const SUM_NAME = "rm-sum-name";

/** 이후 학기를 비워도 남는 일정의 이름 (스토어의 clearFrom은 과목과 자유 선택만 비운다) */
function keptNames(terms: TermDatum[]): string {
  const some = (test: (t: TermDatum) => boolean) => terms.some((t) => !t.extra && test(t));
  return [
    some((t) => !!t.rest) && "휴학",
    some((t) => t.away?.kind === "exchange") && AWAY_LABEL.exchange,
    some((t) => t.away?.kind === "domestic") && AWAY_LABEL.domestic,
    some((t) => !!t.season) && "계절학기 칸",
    some((t) => t.cap !== t.baseCap) && "신청 한도",
    some((t) => t.early) && "조기졸업",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function Roadmap() {
  const app = useApp();
  const { saved, student, labelOf } = app;
  const narrow = useNarrow();
  /** 과목 담기 창을 연 학기. season이면 그 학기 뒤의 계절학기다 */
  const [pick, setPick] = useState<{ index: number; season: boolean } | null>(null);
  const [editing, setEditing] = useState(false);
  /** 보드에 보일 학기. all 전체, rest 지금 학기부터 (인쇄용 표는 늘 전체다) */
  const [scope, setScope] = useState<"all" | "rest">("all");
  const [reqOpen, setReqOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState<"saved" | "cleared" | null>(null);
  /** 트랙 비교나 자동 설계에서 계획을 담고 넘어왔을 때의 알림 */
  const [came, setCame] = useState("");
  /** 과목을 빼거나 옮긴 결과. 보드에서 바로 보이므로 읽어 주기만 한다 */
  const [moved, setMoved] = useState("");
  const [alert, setAlert] = useState<{ courseId: string; text: string } | null>(null);
  const opener = useRef<{ el: HTMLElement | null; name: string; cell: string }>({ el: null, name: "", cell: "" });
  const editBtn = useRef<HTMLButtonElement>(null);

  // 창을 닫으면 눌렀던 버튼으로 초점을 돌린다. 빈 학기에 과목을 담으면 그 버튼이 없어져서 같은 이름의 버튼(학기 바닥의 담기)을 찾고, 접힌 학기라 그것도 없으면 학기 칸에 둔다.
  const closePick = useCallback(() => {
    setPick(null);
    const { el, name, cell } = opener.current;
    const back = el?.isConnected ? el : document.querySelector<HTMLElement>(`.rm-plan button[aria-label="${name}"]`);
    (back ?? document.getElementById(cell))?.focus();
  }, []);

  // 화면이 뜬 뒤에 글을 넣어야 화면 낭독기가 읽는다
  useEffect(() => {
    const text = takeNotice();
    if (text) setCame(text);
  }, []);

  // 그래프, 보드, 요건 막대, 인쇄용 표가 같이 쓰는 값
  const terms = useMemo(() => termData(app), [app]);
  const years = useMemo(() => yearData(terms), [terms]);
  const items = useMemo(() => requirementItems(app), [app]);
  const split = creditSplit(app);
  const counts = verdictCounts(items);
  const allMet = counts.lack === 0;

  const { current } = saved;
  const courseCount = terms.reduce((acc, t) => acc + t.courseCount, 0);
  const freeOf = (list: TermDatum[]) => list.reduce((acc, t) => acc + t.free + (t.season?.free ?? 0), 0);
  const freeTotal = freeOf(terms);
  const awayTotal = terms.reduce((acc, t) => acc + (t.away?.credits ?? 0), 0);
  const extra = terms.filter((t) => t.extra).length;
  const lastEmpty = !isFilled(saved.plans[saved.plans.length - 1]);

  // 보드의 학년 열. 지난 학기를 빼도 학년 머리의 숫자는 그 학년 전체다
  const shown = scope === "all" ? years : years.map((y) => ({ ...y, terms: y.terms.filter((t) => t.index >= current) })).filter((y) => y.terms.length > 0);
  const cols = shown.filter((y) => !y.extra).length;

  // 지금 학기 뒤에 담아 둔 것. 교환학생 학기의 과목은 비우지 않는다. 초과학기는 통째로 없어진다 (스토어의 clearFrom과 같다)
  const after = terms.filter((t) => t.index > current);
  const cleared = after.filter((t) => t.extra || t.away?.kind !== "exchange");
  const afterCourses = cleared.reduce((acc, t) => acc + t.courseCount, 0);
  const afterFree = freeOf(cleared);
  const kept = keptNames(after);
  const canClear = afterCourses > 0 || afterFree > 0 || extra > 0;

  // 「졸업 예정」은 졸업하는 학기(planView의 gradAt)를 마친 뒤의 학위수여 달이다. 요건을 다 채웠을 때만 적는다.
  const grad = allMet ? app.gradOf(app.gradAt) : null;
  const verdict = allMet ? (counts.planned > 0 ? "계획 충족" : "요건 충족") : `미충족 ${counts.lack}건`;

  // 요건 막대는 넓은 화면에서 두 열로 놓는다: 졸업학점과 제1트랙, 제2트랙과 교양.
  const leftItems = items.filter((it) => it.group === "total" || it.group === "track1");
  const rightItems = items.filter((it) => it.group === "track2" || it.group === "liberal");
  const groupNote = (it: RequirementItem) => {
    const ref = it.group === "track1" ? student.track1 : it.group === "track2" ? student.track2 : undefined;
    return ref ? `${ref.track.name} · ${ref.college} ${ref.unit}` : it.groupNote;
  };

  const toggleEdit = () => {
    setEditing(!editing);
    setAlert(null);
  };

  const picking = pick ? terms[pick.index] : undefined;

  return (
    <>
      <PageTools>
        <div className="pg__acts rm-acts-hd">
          <Button variant="pri" icon="route" href="#/auto">
            자동 설계
          </Button>
          <Button icon="calendar" href="#/timetable">
            시간표 짜기
          </Button>
          {/* 첫 학기에는 지난 학기가 없다 */}
          {current > 0 && (
            <Button icon="paste" href="#/import">
              지난 학기 담기
            </Button>
          )}
          <Button
            icon="save"
            onClick={() => {
              app.saveVersion("직접 저장");
              setSaid("saved");
              setAsking(false);
            }}
          >
            설계 저장
          </Button>
          <Button icon="trash" disabled={!canClear} expanded={asking} controls={CLEAR_BOX} onClick={() => {
              setAsking(!asking);
              setSaid(null);
            }}
          >
            이후 학기 비우기
          </Button>
        </div>
      </PageTools>

      {asking && canClear && (
        <div id={CLEAR_BOX} className="confirm rm-ask" role="group" aria-label="이후 학기 비우기 확인">
          <b>이후 학기 비우기</b>
          <dl className="rm-clear">
            <div>
              <dt>대상</dt>
              <dd>
                {after.length > 1 ? `${labelOf(current + 1)}부터 ${labelOf(terms.length - 1)}까지` : labelOf(current + 1)}
              </dd>
            </div>
            <div>
              <dt>과목</dt>
              <dd>{afterCourses}개</dd>
            </div>
            <div>
              <dt>자유 선택</dt>
              <dd>{afterFree}학점</dd>
            </div>
            {extra > 0 && (
              <div>
                <dt>초과학기</dt>
                <dd>{extra}개 삭제</dd>
              </div>
            )}
            {kept && (
              <div>
                <dt>남는 일정</dt>
                <dd>{kept}</dd>
              </div>
            )}
            <div>
              <dt>이전 설계</dt>
              <dd>저장한 설계에 보관</dd>
            </div>
          </dl>
          <div className="confirm__btns">
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                app.clearFrom(current + 1);
                setSaid("cleared");
                setAsking(false);
                setAlert(null);
              }}
            >
              비우기
            </button>
            <button type="button" className="btn" onClick={() => setAsking(false)}>
              취소
            </button>
          </div>
        </div>
      )}

      <p className="said rm-said" role="status">
        {!said && came && (
          <>
            <b>{came}</b>
            <span>이전 설계는 저장한 설계에 보관</span>
            <a href="#/me">내 정보에서 복원</a>
          </>
        )}
        {said === "saved" && (
          <>
            <b>설계 저장 완료</b>
            <span>저장한 설계 {saved.versions.length}개</span>
            <a href="#/me">내 정보에서 복원</a>
          </>
        )}
        {said === "cleared" && (
          <>
            <b>이후 학기 비움</b>
            {kept && <span>{kept} 유지</span>}
            <span>이전 설계는 저장한 설계에 보관</span>
            <a href="#/me">내 정보에서 복원</a>
          </>
        )}
      </p>

      <PastHint at="plan" />

      <section className="panel rm-sum" aria-labelledby={SUM_NAME}>
        <div className="rm-sum__top">
          <Ring split={split} />
          <div className="rm-sum__total">
            <h2 id={SUM_NAME}>졸업학점 배정</h2>
            <p className="rm-sum__num">
              <b>{split.total}</b> <span>/ {split.need}학점</span>
            </p>
            {split.lack > 0 && <p className="rm-sum__left">미배정 {split.lack}학점</p>}
            {grad && <p className="rm-sum__left">졸업 예정 {grad}</p>}
          </div>
          {/* 고리의 색 설명을 겸한다 */}
          <div className="stats rm-sum__stats">
            <Stat label={<><Swatch kind="done" />이수</>} value={split.done} unit="학점" />
            <Stat label={<><Swatch kind="now" />수강 중</>} value={split.now} unit="학점" />
            <Stat label={<><Swatch kind="plan" />계획</>} value={split.plan} unit="학점" />
          </div>
        </div>

        <h2 className="rm-sum__req">
          <button
            type="button"
            className={`rm-gap ${allMet ? "rm-gap--ok" : ""}`}
            aria-expanded={reqOpen}
            aria-controls={REQ_PANEL}
            aria-label={`교과 졸업요건 ${verdict}. 요건별 현황 ${reqOpen ? "접기" : "펼치기"}`}
            onClick={() => setReqOpen(!reqOpen)}
          >
            <span className="rm-gap__name">
              졸업요건 충족 현황 <small>{requirementVersion(student.entryYear)} 기준</small>
            </span>
            <span className="rm-gap__verdict">
              <Icon name={allMet ? "check" : "alert"} />
              {verdict}
            </span>
            <Icon name="down" />
          </button>
        </h2>
        {/* 접혀 있어도 인쇄할 때는 요건 표를 찍는다 (roadmap.css) */}
        <div id={REQ_PANEL} className="rm-req" hidden={!reqOpen}>
          <div className="rm-req__cols">
            <ReqMeters items={leftItems} />
            <ReqMeters items={rightItems} />
          </div>
          <div className="rm-req__ft">
            <StateKey />
            <div className="rm-req__go">
              <Button size="sm" icon="compare" href="#/compare">
                트랙 비교
              </Button>
              <Button size="sm" icon="cap" href="#/home">
                학업 현황
              </Button>
            </div>
          </div>
          <TableView>
            <ReqTable caption="졸업요건별 기준, 취득, 계획 포함, 판정" rows={reqRows(items, groupNote)} />
          </TableView>
          <Notes
            items={[`취득 학점에는 이번 학기(${labelOf(current)}) 수강 과목이 포함됩니다.`, "비교과 포인트와 트랙별 졸업요건(졸업작품 등)은 계산에 포함하지 않습니다."]}
          />
        </div>
      </section>

      {/* 담은 과목이 하나도 없으면 그릴 것이 없다 */}
      {split.total > 0 && (
        <Panel title="학기별 학점">
          <div className="charts__grid">
            <SemesterBars terms={terms} caption={terms.some((t) => t.season?.credits) ? "학기별 신청 학점 (계절학기 포함)" : "학기별 신청 학점"} />
            <CumulativeLine terms={terms} need={split.need} caption="누적 학점" />
          </div>
          <CatLegend totals={catTotals(terms)} plan={split.plan > 0} />
          <TableView>
            <SemesterTable terms={terms} />
          </TableView>
        </Panel>
      )}

      <Schedule app={app} />

      <Panel
        title="학기별 과목 배치"
        meta={`과목 ${courseCount}개 · 자유 선택 ${freeTotal}학점${awayTotal > 0 ? ` · 타대학 인정 ${awayTotal}학점` : ""}`}
        aside={
          <>
            {/* 첫 학기에는 지난 학기가 없어서 고를 것이 없다 */}
            {current > 0 && (
              <Seg
                label="보드에 보일 학기"
                value={scope}
                options={[
                  { value: "all", label: "전체 학기" },
                  { value: "rest", label: "현재·남은 학기" },
                ]}
                onChange={setScope}
              />
            )}
            <button ref={editBtn} type="button" className={`btn btn--sm ${editing ? "btn--pri" : ""}`} onClick={toggleEdit}>
              <Icon name={editing ? "check" : "edit"} />
              {editing ? "수정 완료" : "수정"}
            </button>
          </>
        }
        className={`rm-plan rm-plan--${cols}`}
      >
        <Board>
          {shown.map((y) => (
            <YearCol key={y.key} title={y.title} credits={y.load} cap={y.cap} season={y.season} bar={<YearBar year={y} />}>
              {y.terms.map((t) => (
                <Term
                  key={t.index}
                  app={app}
                  t={t}
                  editing={editing}
                  narrow={narrow}
                  alert={alert}
                  onAlert={setAlert}
                  onMoved={setMoved}
                  onPick={(el, season = false) => {
                    opener.current = { el, name: el.getAttribute("aria-label") ?? "", cell: `rm-t${t.index}` };
                    setAlert(null);
                    setPick({ index: t.index, season });
                  }}
                />
              ))}
            </YearCol>
          ))}
        </Board>
        <p className="sr" role="status">
          {moved}
        </p>
        <Sheet app={app} years={years} terms={terms} split={split} />
        <div className="rm-board-ft">
          <Button size="sm" icon="add" disabled={extra >= MAX_EXTRA || app.early} onClick={app.addSemester}>
            초과학기 추가
          </Button>
          {extra > 0 && (
            <Button size="sm" disabled={!lastEmpty} onClick={app.removeLastSemester}>
              마지막 초과학기 빼기
            </Button>
          )}
          <Note>{app.early ? "조기졸업 계획에는 초과학기를 넣을 수 없습니다. 학기 일정에서 바꿉니다." : extra > 0 && !lastEmpty ? "마지막 초과학기는 비운 뒤에 뺄 수 있습니다." : `초과학기는 ${MAX_EXTRA}개까지 추가할 수 있습니다.`}</Note>
        </div>
        {/* 핸드폰에서는 보드가 길어 위의 버튼까지 다시 올라가야 한다. 수정하는 동안 아래에 붙여 둔다 */}
        {editing && narrow && (
          <button
            type="button"
            className="btn btn--pri rm-done"
            onClick={() => {
              toggleEdit();
              // 누른 버튼이 사라진다. 화면은 그대로 두고 초점만 위의 버튼으로 옮긴다
              editBtn.current?.focus({ preventScroll: true });
            }}
          >
            <Icon name="check" />
            수정 완료
          </button>
        )}
      </Panel>

      <Notes items={["개설 학기는 2026학년도와 같다고 보고 계산합니다.", "선수과목 자료가 없어 권장 학년만 표시합니다."]} />

      {pick && picking && <Picker key={`${pick.index}${pick.season}`} app={app} term={picking} season={pick.season} onClose={closePick} />}
    </>
  );
}
