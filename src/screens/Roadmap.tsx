// 학업계획. 쪽 제목 줄의 한 줄 요약과 버튼, 학기별 학점 그래프, 학년 열 보드 순서다.
// 과목을 담거나 빼면 그래프와 요약, 요건 막대가 같은 값에서 바로 다시 그려진다 (lib/chartData).
// 미충족 요건은 제목 줄의 「미충족 N건」을 누르면 요건 막대 줄로 펼쳐진다. 인쇄할 때는 보드 대신 학년 × 학기 표를 찍는다.
import "./roadmap.css";
import { useCallback, useMemo, useRef, useState } from "react";
import { catTotals, creditSplit, requirementItems, termData, verdictCounts, yearData, type RequirementItem } from "../lib/chartData";
import { requirementVersion } from "../lib/requirements";
import { MAX_EXTRA, useApp } from "../state/store";
import { CatLegend, CumulativeLine, SemesterBars, SemesterTable, StateKey, TableView, YearBar } from "../ui/charts";
import { Icon } from "../ui/icons";
import { Board, Button, Note, Notes, PageTools, Panel, reqRows, ReqTable, useNarrow, YearCol } from "../ui/kit";
import { ReqMeters, Sheet, Term } from "./roadmap-board";
import { Picker } from "./roadmap-picker";

const REQ_PANEL = "rm-req";
const CLEAR_BOX = "rm-clear";

export function Roadmap() {
  const app = useApp();
  const { saved, student, labelOf } = app;
  const narrow = useNarrow();
  const [pick, setPick] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [reqOpen, setReqOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [said, setSaid] = useState<"saved" | "cleared" | null>(null);
  const [alert, setAlert] = useState<{ courseId: string; text: string } | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  // 창을 닫으면 눌렀던 버튼으로 초점을 돌린다. 빈 학기에 과목을 담으면 그 버튼이 없어져서 같은 이름의 버튼(학기 바닥의 담기)을 찾는다.
  const closePick = useCallback(() => {
    setPick(null);
    const el = opener.current;
    const name = el?.getAttribute("aria-label");
    const back = el?.isConnected ? el : name ? document.querySelector<HTMLElement>(`.rm-plan button[aria-label="${name}"]`) : null;
    back?.focus();
  }, []);

  // 그래프, 보드, 요건 막대, 인쇄용 표가 같이 쓰는 값
  const terms = useMemo(() => termData(app), [app]);
  const years = useMemo(() => yearData(terms), [terms]);
  const items = useMemo(() => requirementItems(app), [app]);
  const split = creditSplit(app);
  const counts = verdictCounts(items);
  const allMet = counts.lack === 0;

  const { current } = saved;
  const cap = app.capOf(current);
  const courseCount = terms.reduce((acc, t) => acc + t.courseCount, 0);
  const freeTotal = terms.reduce((acc, t) => acc + t.free, 0);
  const extra = terms.filter((t) => t.extra).length;
  const last = terms[terms.length - 1];
  const lastEmpty = !!last && last.courseCount === 0 && last.free === 0;

  // 지금 학기 뒤에 담아 둔 것
  const after = terms.filter((t) => t.index > current);
  const afterCourses = after.reduce((acc, t) => acc + t.courseCount, 0);
  const afterFree = after.reduce((acc, t) => acc + t.free, 0);
  const canClear = afterCourses > 0 || afterFree > 0 || extra > 0;

  // 「졸업 예정」은 과목을 담은 마지막 학기를 마친 뒤의 학위수여 달이다. 요건을 다 채웠고 계획이 지금 학기 뒤까지 있을 때만 적는다.
  const grad = allMet && app.lastPlanned >= current ? app.gradOf(app.lastPlanned) : null;
  const verdict = allMet ? (counts.planned > 0 ? "계획 충족" : "요건 충족") : `미충족 ${counts.lack}건`;

  // 요건 막대는 넓은 화면에서 두 열로 놓는다: 졸업학점과 제1트랙, 제2트랙과 교양.
  const leftItems = items.filter((it) => it.group === "total" || it.group === "track1");
  const rightItems = items.filter((it) => it.group === "track2" || it.group === "liberal");
  const groupNote = (it: RequirementItem) => {
    const ref = it.group === "track1" ? student.track1 : it.group === "track2" ? student.track2 : undefined;
    return ref ? `${ref.track.name} · ${ref.college} ${ref.unit}` : it.groupNote;
  };

  const picking = pick !== null ? terms[pick] : undefined;

  return (
    <>
      <PageTools>
        <div className="rm-facts">
          <p className="pg__fact">
            <span className="rm-facts__main">
              배정 <b>{split.total}</b> / {split.need}학점
            </span>
            {split.lack > 0 && <span>미배정 {split.lack}학점</span>}
            {grad && <span>졸업 예정 {grad}</span>}
          </p>
          <button
            type="button"
            className={`rm-gap ${allMet ? "rm-gap--ok" : ""}`}
            aria-expanded={reqOpen}
            aria-controls={REQ_PANEL}
            aria-label={`교과 졸업요건 ${verdict}. 요건별 현황 ${reqOpen ? "접기" : "펼치기"}`}
            onClick={() => setReqOpen(!reqOpen)}
          >
            <Icon name={allMet ? "check" : "alert"} />
            {verdict}
            <Icon name="down" />
          </button>
        </div>
        <div className="pg__acts rm-acts-hd">
          <Button variant="pri" icon="route" href="#/auto">
            자동 설계
          </Button>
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
        <div id={CLEAR_BOX} className="confirm" role="group" aria-label="이후 학기 비우기 확인">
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
            <span>이전 설계는 저장한 설계에 보관</span>
            <a href="#/me">내 정보에서 복원</a>
          </>
        )}
      </p>

      {/* 접혀 있어도 인쇄할 때는 요건 표를 찍는다 (roadmap.css) */}
      <div id={REQ_PANEL} className="rm-req" hidden={!reqOpen}>
        <Panel title="졸업요건 충족 현황" icon="list" meta={`${requirementVersion(student.entryYear)} 기준`}>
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
        </Panel>
      </div>

      {/* 담은 과목이 하나도 없으면 그릴 것이 없다 */}
      {split.total > 0 && (
        <Panel title="학기별 학점" icon="chart" meta={`졸업 기준 ${split.need}학점 · 학기당 한도 ${cap}학점`}>
          <div className="charts__grid">
            <SemesterBars terms={terms} caption="학기별 신청 학점" />
            <CumulativeLine terms={terms} need={split.need} caption="누적 학점" />
          </div>
          <CatLegend totals={catTotals(terms)} hatch={split.plan > 0} />
          <TableView>
            <SemesterTable terms={terms} />
          </TableView>
        </Panel>
      )}

      <Panel
        title="학기별 과목 배치"
        icon="columns"
        meta={`과목 ${courseCount}개 · 자유 선택 ${freeTotal}학점`}
        aside={
          <button
            type="button"
            className={`btn btn--sm ${editing ? "btn--soft" : ""}`}
            onClick={() => {
              setEditing(!editing);
              setAlert(null);
            }}
          >
            <Icon name={editing ? "check" : "edit"} />
            {editing ? "수정 완료" : "수정"}
          </button>
        }
        className="rm-plan"
      >
        <Board>
          {years.map((y) => (
            <YearCol key={y.key} title={y.title} credits={y.total} cap={y.cap} bar={<YearBar year={y} />}>
              {y.terms.map((t) => (
                <Term
                  key={t.index}
                  app={app}
                  t={t}
                  editing={editing}
                  narrow={narrow}
                  alert={alert}
                  onAlert={setAlert}
                  onPick={(el) => {
                    opener.current = el;
                    setAlert(null);
                    setPick(t.index);
                  }}
                />
              ))}
            </YearCol>
          ))}
        </Board>
        <Sheet app={app} years={years} terms={terms} split={split} />
        <div className="rm-board-ft">
          <Button size="sm" icon="add" disabled={extra >= MAX_EXTRA} onClick={app.addSemester}>
            초과학기 추가
          </Button>
          {extra > 0 && (
            <Button size="sm" disabled={!lastEmpty} onClick={app.removeLastSemester}>
              마지막 초과학기 빼기
            </Button>
          )}
          <Note>{extra > 0 && !lastEmpty ? "마지막 초과학기는 과목을 모두 뺀 뒤에 뺄 수 있습니다." : `초과학기는 ${MAX_EXTRA}개까지 추가할 수 있습니다.`}</Note>
        </div>
      </Panel>

      <Notes items={["개설 학기는 2026학년도와 같다고 보고 계산합니다.", "선수과목 자료가 없어 권장 학년만 표시합니다."]} />

      {picking && <Picker key={picking.index} app={app} term={picking} onClose={closePick} />}
    </>
  );
}
