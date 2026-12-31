// 학업 현황. 졸업 이수 현황(게이지와 요건 막대와 판정), 졸업요건 충족 현황 표, 미충족 요건, 이번 학기 수강 과목, 학기별 이수 현황.
// 숫자는 모두 스토어가 계산해 둔 값에서 온다. 그래프와 표는 lib/chartData의 같은 함수에서 값을 받는다.
import "./home.css";
import { useMemo, useState } from "react";
import { ACADEMIC_OFFICE, normName } from "../data/hansung";
import { catTotals, creditSplit, requirementItems, termData, verdictCounts, type RequirementItem } from "../lib/chartData";
import { basicGroups, isLiberal, isMet, REQ, requirementVersion, type RequirementStatus } from "../lib/requirements";
import { AWAY_LABEL, idsOf } from "../lib/termPlan";
import { REGULAR, useApp } from "../state/store";
import type { Category, Course, Student, TrackRef } from "../types";
import { CatLegend, CumulativeLine, Gauge, LoadBar, Meters, SemesterBars, SemesterTable, TableView } from "../ui/charts";
import { Icon } from "../ui/icons";
import { Button, CatTag, countsAs, Empty, Judge, Note, Notes, OfficeNote, Panel, reqRows, ReqTable, useNarrow } from "../ui/kit";
import { PastHint, pastIsExample } from "../ui/PastHint";
import { NextEvents } from "./Calendar";
import { PointsLine } from "./school-box";

/** 채울 과목은 이만큼까지만 보인다 */
const MAX_FILL = 6;
/** 채울 과목을 보이는 순서. 필수 과목이 먼저다 */
const CAT_ORDER: Record<Category, number> = { 전공기초: 0, 전공필수: 1, 필수교양: 2, 전공선택: 3, 선택필수교양: 4, 일반선택: 5 };
/** 미충족 요건을 보이는 순서. 세부 요건이 합계보다 먼저다 */
const GAP_ORDER = ["t1-none", "t1-basic", "t1-required", "t1-total", "t2-basic", "t2-required", "t2-total", "t2-none", "liberal-basic", "area-core", "area-count", "area-credits", "liberal-total", "total"];

const sumCredits = (list: Course[]) => list.reduce((acc, c) => acc + c.credits, 0);

/** 계획을 다 들어도 못 채우는 요건 한 줄. 숫자는 요건 표와 같은 RequirementItem에서 온다 */
interface Gap {
  item: RequirementItem;
  /** 어느 부분이 모자라는지 */
  detail?: string;
  /** 채울 과목 위에 적는 안내 */
  hint?: string;
  /** 이 요건에 세어지는 과목인지 */
  counts: (c: Course) => boolean;
  /** 전공 요건이면 그 트랙. 채울 과목이 없을 때 사무실을 알려 준다 */
  office?: TrackRef;
}

function gapsOf(items: RequirementItem[], plan: RequirementStatus, student: Student): Gap[] {
  const track = (slot: 1 | 2) => (slot === 1 ? student.track1 : student.track2);
  const major = (slot: 1 | 2, category?: Category) => (c: Course) => c.trackSlot === slot && (!category || c.category === category);
  // 필수교양은 그룹마다 따로 채워야 한다. 모자라는 그룹의 과목만 채울 과목으로 본다.
  const shortGroups = REQ.liberalBasic.filter((g, i) => (plan.liberalBasic[i]?.have ?? 0) < g.need).map((g) => g.group);
  const inArea = (c: Course) => c.category === "선택필수교양" && !!c.group && REQ.liberalAreas.includes(c.group);
  const openAreas = plan.areas.filter((a) => a.credits === 0).map((a) => a.name);
  const more: Record<string, Omit<Gap, "item">> = {
    "t1-basic": { counts: major(1, "전공기초"), office: track(1) },
    "t1-required": { counts: major(1, "전공필수"), office: track(1) },
    "t1-total": { counts: major(1), office: track(1) },
    "t2-basic": { counts: major(2, "전공기초"), office: track(2) },
    "t2-required": { counts: major(2, "전공필수"), office: track(2) },
    "t2-total": { counts: major(2), office: track(2) },
    "t1-none": { counts: () => false },
    "t2-none": { counts: () => false },
    "liberal-basic": {
      detail: plan.liberalBasic
        .filter((r) => !isMet(r))
        .map((r) => `${r.label} ${r.need - r.have}학점`)
        .join(" · "),
      counts: (c) => basicGroups(c).some((g) => shortGroups.includes(g)),
    },
    "area-count": { detail: `계획에 없는 분야: ${openAreas.join(" · ")}`, counts: (c) => inArea(c) && openAreas.includes(c.group ?? "") },
    "area-credits": { counts: inArea },
    "area-core": { counts: (c) => inArea(c) && c.group === REQ.liberalCore?.area },
    "liberal-total": {
      hint: REQ.liberalOpen ? "전공이 아닌 과목이면 일반선택도 교양 합계에 셉니다." : "필수교양, 선택필수교양, 일반교양을 모두 셉니다.",
      counts: (c) => isLiberal(c),
    },
    total: { hint: "모든 과목이 졸업학점에 포함되며 학업계획에서 자유 선택 학점으로도 채울 수 있습니다.", counts: () => true },
  };
  return GAP_ORDER.flatMap((key) => {
    const item = items.find((it) => it.key === key && it.verdict === "lack");
    return item && more[key] ? [{ item, ...more[key] }] : [];
  });
}

/** 이수구분 이름표와 겹치지 않을 때만 어느 쪽에 세어지는지 적는다 */
const countsNote = (c: Course) => (countsAs(c) === c.category ? undefined : countsAs(c));
const openNote = (c: Course) => (c.term ? `${c.term}학기` : "매 학기");
const gradeNote = (c: Course) => (c.grade > 0 ? `${c.grade}학년` : "전 학년");

export function Home() {
  const app = useApp();
  const { saved, student, courses, byId, labelOf, gradOf, capOf, statusPlan: plan, lastPlanned, gradAt } = app;
  const [open, setOpen] = useState<string | null>(null);
  const narrow = useNarrow();

  // 표와 그래프가 같이 쓰는 값
  const terms = useMemo(() => termData(app), [app]);
  const items = useMemo(() => requirementItems(app), [app]);
  const split = creditSplit(app);
  const counts = verdictCounts(items);
  const gaps = useMemo(() => gapsOf(items, plan, student), [items, plan, student]);

  // 열어 둔 요건에 세어지고 아직 어느 학기에도 놓이지 않은 과목. 이름이 같은 과목은 하나만 남긴다.
  const fill = useMemo(() => {
    const gap = gaps.find((g) => g.item.key === open);
    if (!gap || gap.item.pickTrack) return null;
    const placed = new Set(saved.plans.flatMap((p) => idsOf(p).flatMap((id) => byId.get(id) ?? [])).map((c) => normName(c.name)));
    const wanted = new Set(student.interests);
    const match = (c: Course) => c.tags.filter((t) => wanted.has(t)).length;
    const sample = (c: Course) => Number(c.source === "sample");
    const seen = new Set<string>();
    const list = courses
      .filter(gap.counts)
      .sort(
        (a, b) =>
          CAT_ORDER[a.category] - CAT_ORDER[b.category] || sample(a) - sample(b) || match(b) - match(a) || a.grade - b.grade || a.name.localeCompare(b.name, "ko"),
      )
      .filter((c) => {
        const name = normName(c.name);
        if (placed.has(name) || seen.has(name)) return false;
        seen.add(name);
        return true;
      });
    return { key: gap.item.key, list };
  }, [open, gaps, courses, byId, saved.plans, student.interests]);

  const { current } = saved;
  const now = terms[current];
  const version = requirementVersion(student.entryYear);
  const track2 = student.track2;

  // 판정. 세는 것은 교과 요건뿐이라 이름에 「교과」를 적는다 (비교과 포인트와 졸업작품은 세지 않는다).
  // 「졸업 예정」은 졸업하는 학기(planView의 gradAt)를 마친 뒤의 학위수여 달이다.
  const allMet = counts.lack === 0;
  const extra = allMet ? Math.max(0, lastPlanned - REGULAR + 1) : 0;
  const facts = [
    ...(allMet ? [{ label: "졸업 예정", value: gradOf(gradAt) }] : []),
    ...(app.early ? [{ label: "조기졸업", value: `${labelOf(app.lastTerm)}까지 ${app.lastTerm + 1}학기` }] : []),
    ...(extra > 0 ? [{ label: "초과학기", value: `정규 ${REGULAR}학기에 ${extra}학기 추가` }] : []),
    ...(!student.track1 ? [{ label: "트랙", value: "미정" }] : REQ.solo ? [{ label: REQ.solo, value: `${REQ.solo === "전공" ? "" : "전공 "}${REQ.major.total}학점` }] : !track2 ? [{ label: "제2트랙", value: "미선택" }] : []),
  ];
  // 판정이 「계획 충족」이면 아래 줄에서 같은 말을 되풀이하지 않는다.
  const countText = [`충족 ${counts.met}건`, counts.planned > 0 && (allMet ? `계획 ${counts.planned}건` : `계획 충족 ${counts.planned}건`)].filter(Boolean).join(" · ");

  // 이번 학기
  const nowCourses = app.mainOf(current);
  const nowFree = saved.plans[current]?.free ?? 0;
  const nowTotal = app.loadOf(current);
  const abroad = now?.away?.kind === "exchange";
  const nowMajor = sumCredits(nowCourses.filter((c) => c.trackSlot));
  const nowLiberal = sumCredits(nowCourses.filter((c) => !c.trackSlot && (c.category === "필수교양" || c.category === "선택필수교양")));
  const nowOther = sumCredits(nowCourses) - nowMajor - nowLiberal;

  const courseCount = terms.reduce((acc, t) => acc + t.courseCount, 0);
  const freeTotal = terms.reduce((acc, t) => acc + t.free, 0);

  // 요건 표의 묶음 머리에는 트랙 이름과 소속을 함께 적는다.
  const groupNote = (it: RequirementItem) => {
    const ref = it.group === "track1" ? student.track1 : it.group === "track2" ? track2 : undefined;
    return ref ? `${ref.track.name} · ${ref.college} ${ref.unit}` : it.groupNote;
  };

  const reqTable = <ReqTable caption="졸업요건별 기준, 취득, 계획 포함, 판정" rows={reqRows(items, groupNote)} />;

  return (
    <>
      <PastHint at="home" />
      <Panel
        title="졸업 이수 현황"
        meta={`${version} 기준`}
        lead={
          <>
            졸업에 필요한 {split.need}학점 가운데 <b>{split.have}학점</b>을 채웠습니다.{" "}
            {split.plan > 0 && (split.lack > 0 ? `계획까지 들으면 ${split.total}학점입니다. ` : `계획까지 들으면 ${split.total}학점으로 모두 채웁니다. `)}
            {split.lack > 0 && (
              <>
                <b>{split.lack}학점</b>을 더 담아야 합니다.
              </>
            )}
          </>
        }
        className="hm-sum"
      >
        <div className="hm-sum__body">
          <Gauge split={split} />
          <Judge label="교과 졸업요건 판정" tone={allMet ? "ok" : "bad"} title={allMet ? (counts.planned > 0 ? "계획 충족" : "충족") : `미충족 ${counts.lack}건`} sub={countText} facts={facts}>
            <Button variant={allMet ? "line" : "pri"} icon="route" href="#/auto">
              자동 설계
            </Button>
            <Button variant={allMet ? "pri" : "line"} icon="plan" href="#/plan">
              학업계획
            </Button>
            {!track2 && (
              <Button icon="compare" href="#/compare">
                {student.track1 ? "트랙 비교" : "트랙 고르기"}
              </Button>
            )}
          </Judge>
          <div className="hm-meters">
            <p className="lead">요건마다 채운 만큼 막대가 찹니다. 끝까지 차면 그 요건은 끝난 것입니다.</p>
            <Meters items={items.filter((it) => it.key !== "total")} />
            <Note>
              취득 학점에는 이번 학기({labelOf(current)}) 수강 과목이 포함됩니다.
            </Note>
          </div>
        </div>
      </Panel>

      <div className="hm-cols">
        <Panel title="졸업요건 충족 현황" lead="졸업 이수 현황의 막대를 숫자로 적은 표입니다. 취득은 이번 학기까지이고 계획 포함은 앞으로 담은 과목까지 더한 학점입니다." className="hm-req">
          {/* 핸드폰에서는 위의 요건 막대와 같은 숫자가 되풀이되어 쪽이 길어진다. 접어 두고 인쇄에서는 펼쳐 찍는다 */}
          {narrow ? <TableView>{reqTable}</TableView> : reqTable}
          <PointsLine />
        </Panel>

        <div className="stack hm-side">
          <Panel title="미충족 요건" level="sub" aside={!allMet && <span className="hm-count">{counts.lack}건</span>}>
            {allMet ? (
              <p className="hm-clear">
                <Icon name="check" />
                미충족 요건 없음
              </p>
            ) : (
              <ul className="hm-lack">
                {gaps.map((gap) => {
                  const { item } = gap;
                  const isOpen = open === item.key && fill?.key === item.key;
                  const panel = `hm-fill-${item.key}`;
                  const list = isOpen && fill ? fill.list : [];
                  const shown = list.slice(0, MAX_FILL);
                  // 한 트랙의 전공 요건이면 요건 이름과 이수구분이 이미 말해 주므로 과목마다 되풀이하지 않는다.
                  const under = (c: Course) => (gap.office ? undefined : countsNote(c));
                  const row = (
                    <>
                      {/* 기준과 계획 포함 숫자는 바로 곁의 요건 표에 있어서 되풀이하지 않는다 */}
                      <span className="hm-lack__name">
                        {item.fullLabel}
                        {item.pickTrack && <small>{student.track1 ? "트랙 비교에서 선택" : item.key === "t1-none" && current < 2 ? "2학년에 올라갈 때 선택" : "제1트랙과 함께 선택"}</small>}
                      </span>
                      <strong className="hm-lack__gap">
                        {item.lack}
                        {item.unit} 부족
                      </strong>
                    </>
                  );
                  return (
                    <li key={item.key}>
                      {item.pickTrack ? (
                        <a className="hm-lack__row" href="#/compare">
                          {row}
                          <Icon name="right" />
                        </a>
                      ) : (
                        <button type="button" className="hm-lack__row" aria-expanded={isOpen} aria-controls={isOpen ? panel : undefined} onClick={() => setOpen(isOpen ? null : item.key)}>
                          {row}
                          <Icon name="down" />
                        </button>
                      )}
                      {isOpen && (
                        <div className="hm-fill" id={panel} role="region" aria-label={`${item.fullLabel} 채울 과목`}>
                          <p className="hm-fill__hd">
                            <b>채울 과목</b>
                            {list.length > 0 && <span>필수 · 개설 · 관심 분야 순</span>}
                          </p>
                          {gap.detail && <p className="hm-fill__detail">{gap.detail}</p>}
                          {list.length === 0 ? (
                            <p className="hm-fill__none">
                              2026학년도 개설 자료에 해당 과목 없음
                              <small>{gap.office ? `${gap.office.track.name} 사무실 ${gap.office.track.room} · ${gap.office.track.phone}` : `${ACADEMIC_OFFICE.name} ${ACADEMIC_OFFICE.phone}`}</small>
                            </p>
                          ) : (
                            <>
                              <table className="tbl hm-ctable">
                                <caption className="sr">{item.fullLabel} 채울 과목의 이수구분, 과목명, 학점</caption>
                                <thead>
                                  <tr>
                                    <th scope="col">구분</th>
                                    <th scope="col">과목명</th>
                                    <th scope="col" className="n">
                                      학점
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {shown.map((c) => (
                                    <tr key={c.id}>
                                      <td>
                                        <CatTag category={c.category} short />
                                      </td>
                                      <th scope="row">
                                        {c.name}
                                        {c.source === "sample" && <span className="badge">예시</span>}
                                        <small className="hm-under">
                                          {under(c) && `${under(c)} · `}
                                          {openNote(c)} 개설 · {gradeNote(c)} 권장
                                        </small>
                                      </th>
                                      <td className="n">{c.credits}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                              {gap.hint && <Note>{gap.hint}</Note>}
                              {shown.some((c) => c.source === "sample") && <Note>예시 과목은 개설 자료가 없어 넣은 과목입니다.</Note>}
                              <div className="hm-fill__ft">
                                <Button size="sm" icon="add" href="#/plan">
                                  학업계획에서 담기
                                </Button>
                                {list.length > shown.length && (
                                  <span className="hm-fill__more">
                                    전체 {list.length}개 가운데 {shown.length}개
                                  </span>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          <NextEvents app={app} />

          <Panel title="이번 학기 수강 과목" level="sub" meta={now ? `${now.label} · ${now.calText}` : undefined} className="hm-now">
            {nowCourses.length === 0 && nowFree === 0 && !now?.away ? (
              <Empty title="수강 과목 없음">
                <Button icon="add" href="#/plan">
                  과목 담기
                </Button>
              </Empty>
            ) : (
              <>
                <div className="hm-load">
                  <span className="hm-load__label">{abroad ? "인정 예정 학점" : "신청 학점"}</span>
                  <span className="hm-load__num">
                    <b>{nowTotal}</b>
                    {abroad ? "학점" : ` / 최대 ${capOf(current)}학점`}
                  </span>
                  {!abroad && <LoadBar value={nowTotal} max={capOf(current)} label={`학기당 한도 ${capOf(current)}학점 가운데 신청 ${nowTotal}학점`} />}
                </div>
                <div>
                  <table className="tbl hm-ctable">
                    <caption className="sr">이번 학기 수강 과목의 이수구분, 과목명, 인정 구분, 학점</caption>
                    <thead>
                      <tr>
                        <th scope="col">구분</th>
                        <th scope="col">과목명</th>
                        <th scope="col" className="only-w">
                          인정 구분
                        </th>
                        <th scope="col" className="n">
                          학점
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {nowCourses.map((c) => (
                        <tr key={c.id}>
                          <td>
                            <CatTag category={c.category} short />
                          </td>
                          <th scope="row">
                            {c.name}
                            <small className="hm-under only-n">{countsAs(c)}</small>
                          </th>
                          <td className="only-w hm-as">{countsAs(c)}</td>
                          <td className="n">{c.credits}</td>
                        </tr>
                      ))}
                      {nowFree > 0 && (
                        <tr>
                          <td>
                            <CatTag category="일반선택" short />
                          </td>
                          <th scope="row">
                            자유 선택
                            <small className="hm-under">과목 미지정 학점</small>
                          </th>
                          <td className="only-w hm-as">일반선택</td>
                          <td className="n">{nowFree}</td>
                        </tr>
                      )}
                      {now?.away && (
                        <tr>
                          <td>
                            <CatTag category="일반선택" short />
                          </td>
                          <th scope="row">
                            {AWAY_LABEL[now.away.kind]}
                            <small className="hm-under">인정 예정 학점</small>
                          </th>
                          <td className="only-w hm-as">일반선택</td>
                          <td className="n">{now.away.credits}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                  <p className="tbl-sum">
                    <b>합계</b>
                    <span>
                      과목 {nowCourses.length}개 · 전공 {nowMajor}학점 · 교양 {nowLiberal}학점 · 자유 선택 {nowFree}학점
                      {nowOther > 0 && ` · 일반선택 ${nowOther}학점`}
                    </span>
                    <b className="num">
                      {nowTotal}
                      <span className="sr">학점</span>
                    </b>
                  </p>
                </div>
              </>
            )}
          </Panel>
        </div>

        {/* 담은 과목이 하나도 없으면 그릴 것이 없다 */}
        {split.total > 0 && (
          <Panel title="학기별 이수 현황" meta={`과목 ${courseCount}개 · 자유 선택 ${freeTotal}학점`} className="hm-chart">
            <div className="charts__grid">
              <SemesterBars terms={terms} caption="학기별 학점" />
              <CumulativeLine terms={terms} need={split.need} caption="누적 학점" />
            </div>
            <CatLegend totals={catTotals(terms)} plan={split.plan > 0} />
            <TableView>
              <SemesterTable terms={terms} />
            </TableView>
          </Panel>
        )}

        <div className="hm-notes">
          <Notes
            items={[
              ...(pastIsExample(saved) ? ["예시 학생 자료이며 지난 학기 과목은 자동 설계로 채웠습니다."] : []),
              "비교과 포인트와 트랙별 졸업요건(졸업작품 등)은 교과 판정에 포함하지 않습니다.",
              <OfficeNote key="office" />,
              ...(REQ.note ? [REQ.note] : []),
            ]}
          />
        </div>
      </div>
    </>
  );
}
