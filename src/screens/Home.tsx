// 학업 현황. 학사 안내의 「졸업요건 충족 현황」 쪽처럼 결론 한 문장 아래에 표를 둔다.
// 숫자는 모두 store가 계산해 둔 statusNow(지금 학기까지)와 statusPlan(계획을 다 들었을 때)에서 온다.
import "./home.css";
import { useMemo, useState } from "react";
import { go } from "../App";
import { normName } from "../data/hansung";
import { isMet, REQ, requirementVersion, type Progress, type RequirementStatus, type TrackProgress } from "../lib/requirements";
import { REGULAR, useApp } from "../state/store";
import type { Category, Course, Student, TrackRef } from "../types";
import { Card, CatTag, countsAs, Empty, graduationRows, InfoTable, Notice, ReqTable, Stat, Verdict } from "../ui/kit";
import { PastHint } from "../ui/PastHint";

/** 채울 과목은 이만큼까지만 보인다 */
const MAX_FILL = 6;
/** 채울 과목을 보이는 순서. 필수 과목이 먼저다 */
const CAT_ORDER: Record<Category, number> = { 전공기초: 0, 전공필수: 1, 필수교양: 2, 전공선택: 3, 선택필수교양: 4, 일반선택: 5 };

const sumCredits = (list: Course[]) => list.reduce((acc, c) => acc + c.credits, 0);

/** 계획을 다 들어도 못 채우는 요건 한 줄 */
interface Gap {
  key: string;
  label: string;
  short: number;
  unit: "학점" | "개";
  have: number;
  need: number;
  /** 어느 부분이 모자라는지 */
  detail?: string;
  /** 채울 과목 위에 적는 안내 */
  hint?: string;
  /** 이 요건에 세어지는 과목인지 */
  counts: (c: Course) => boolean;
  /** 전공 요건이면 그 트랙. 채울 과목이 없을 때 사무실을 알려 준다 */
  office?: TrackRef;
  /** 과목보다 트랙을 먼저 골라야 하는 줄 */
  pickTrack?: boolean;
}

/** statusPlan에서 못 채운 교과 요건만 뽑는다. 전공, 교양, 졸업학점 순서다 */
function gapsOf(plan: RequirementStatus, student: Student): Gap[] {
  const out: Gap[] = [];
  const add = (gap: Omit<Gap, "short" | "have" | "need">, p: Progress) => {
    if (!isMet(p)) out.push({ ...gap, short: p.need - p.have, have: p.have, need: p.need });
  };
  const track = (slot: 1 | 2, t: TrackProgress, office: TrackRef) => {
    const mine = (c: Course) => c.trackSlot === slot;
    add({ key: `t${slot}-basic`, label: `제${slot}트랙 전공기초`, unit: "학점", office, counts: (c) => mine(c) && c.category === "전공기초" }, t.basic);
    add({ key: `t${slot}-required`, label: `제${slot}트랙 전공필수`, unit: "학점", office, counts: (c) => mine(c) && c.category === "전공필수" }, t.required);
    add({ key: `t${slot}-total`, label: `제${slot}트랙 전공 합계`, unit: "학점", office, counts: mine }, t.total);
  };
  track(1, plan.track1, student.track1);
  if (plan.track2 && student.track2) track(2, plan.track2, student.track2);
  else
    out.push({
      key: "t2-none",
      label: "제2트랙 전공",
      unit: "학점",
      short: REQ.major.total,
      have: 0,
      need: REQ.major.total,
      detail: "제2트랙을 먼저 골라야 과목을 담을 수 있어요.",
      counts: () => false,
      pickTrack: true,
    });

  // 필수교양은 그룹마다 따로 채워야 한다. 모자라는 그룹의 과목만 채울 과목으로 본다.
  const shortGroups = REQ.liberalBasic.filter((g, i) => (plan.liberalBasic[i]?.have ?? 0) < g.need).map((g) => g.group);
  add(
    {
      key: "liberal-basic",
      label: "필수교양",
      unit: "학점",
      detail: plan.liberalBasic
        .filter((r) => !isMet(r))
        .map((r) => `${r.label} ${r.need - r.have}학점`)
        .join(" · "),
      counts: (c) => c.category === "필수교양" && !!c.group && shortGroups.includes(c.group),
    },
    plan.liberalBasicTotal,
  );

  const inArea = (c: Course) => c.category === "선택필수교양" && !!c.group && REQ.liberalAreas.includes(c.group);
  const openAreas = plan.areas.filter((a) => a.credits === 0).map((a) => a.name);
  add(
    {
      key: "area-count",
      label: "선택필수교양 분야 수",
      unit: "개",
      detail: `계획에 아직 없는 분야: ${openAreas.join(" · ")}`,
      counts: (c) => inArea(c) && openAreas.includes(c.group ?? ""),
    },
    plan.areaCount,
  );
  add({ key: "area-credits", label: "선택필수교양 학점", unit: "학점", counts: inArea }, plan.areaCredits);
  add(
    {
      key: "total",
      label: "졸업학점",
      unit: "학점",
      hint: "어떤 과목이든 졸업학점에 세어져요. 학업계획에서 자유 선택 학점으로 잡아 둘 수도 있어요.",
      counts: () => true,
    },
    plan.totalCredits,
  );
  return out;
}

/** 이수구분 이름표와 겹치지 않을 때만 어느 쪽에 세어지는지 적는다 */
const countsNote = (c: Course) => (countsAs(c) === c.category ? undefined : countsAs(c));
const openNote = (c: Course) => (c.term ? `${c.term}학기` : "매 학기");
const gradeNote = (c: Course) => (c.grade > 0 ? `${c.grade}학년` : "전 학년");

const STATE = {
  done: { label: "이수", tone: "badge--ok" },
  now: { label: "수강 중", tone: "badge--brand" },
  plan: { label: "계획", tone: "" },
  empty: { label: "비어 있음", tone: "badge--warn" },
};

export function Home() {
  const { saved, student, courses, byId, labelOf, calOf, gradOf, capOf, coursesOf, creditsOf, statusNow: now, statusPlan: plan, lastPlanned } = useApp();
  const [open, setOpen] = useState<string | null>(null);

  const gaps = useMemo(() => gapsOf(plan, student), [plan, student]);

  // 열어 둔 요건에 세어지고 아직 어느 학기에도 놓이지 않은 과목. 이름이 같은 과목은 하나만 남긴다.
  const fill = useMemo(() => {
    const gap = gaps.find((g) => g.key === open);
    if (!gap || gap.pickTrack) return null;
    const placed = new Set(saved.plans.flatMap((p) => p.courseIds.flatMap((id) => byId.get(id) ?? [])).map((c) => normName(c.name)));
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
    return { key: gap.key, list };
  }, [open, gaps, courses, byId, saved.plans, student.interests]);

  const { current } = saved;
  const cal = calOf(current);
  const calText = `${cal.year}년 ${cal.term}학기`;
  const version = requirementVersion(student.entryYear);
  const track2 = student.track2;

  // 결론. 계획이 지난 학기에서 끝나 있으면 졸업하는 달을 말하지 않는다 (이미 지난 달이 나온다).
  const left = Math.max(0, now.totalCredits.need - now.totalCredits.have);
  const allMet = gaps.length === 0;
  const planLine = !allMet
    ? `지금 계획으로는 요건 ${gaps.length}개가 모자라요.`
    : lastPlanned < current
      ? "지난 학기까지 들은 과목으로 교과 졸업요건을 이미 채웠어요."
      : `지금 계획대로 들으면 ${gradOf(lastPlanned)}에 교과 졸업요건을 채워요.`;
  const extra = allMet ? lastPlanned - REGULAR + 1 : 0;

  // 이번 학기
  const nowCourses = coursesOf(current);
  const nowFree = saved.plans[current]?.free ?? 0;
  const nowTotal = creditsOf(current);
  const nowMajor = sumCredits(nowCourses.filter((c) => c.trackSlot));
  const nowLiberal = sumCredits(nowCourses.filter((c) => !c.trackSlot && (c.category === "필수교양" || c.category === "선택필수교양")));
  const nowOther = sumCredits(nowCourses) - nowMajor - nowLiberal;

  // 전공 학점. 전공은 트랙마다 따로 채워야 해서 한 트랙에서 넘친 학점이 다른 트랙의 부족을 가리지 않게 트랙별 기준까지만 센다.
  // 넘친 트랙이 없으면 store의 majorTotal과 같은 값이다.
  const upToNeed = (p: Progress) => Math.min(p.have, p.need);
  const major: Progress = now.track2 ? { have: upToNeed(now.track1.total) + upToNeed(now.track2.total), need: now.majorTotal.need } : now.track1.total;
  const majorOver = !!now.track2 && major.have < now.majorTotal.have;
  const later = Array.from({ length: Math.max(0, REGULAR - 1 - current) }, (_, k) => current + 1 + k);
  const laterFilled = later.filter((i) => coursesOf(i).length > 0 || (saved.plans[i]?.free ?? 0) > 0).length;

  const courseCount = saved.plans.reduce((acc, _, i) => acc + coursesOf(i).length, 0);
  const freeTotal = saved.plans.reduce((acc, p) => acc + p.free, 0);

  // 졸업요건 표. 줄의 순서와 이름은 학업계획 화면의 표와 같다 (kit의 graduationRows). 취득은 statusNow, 계획 포함은 statusPlan이다.
  const reqRows = graduationRows(student, now, plan);

  return (
    <>
      <PastHint at="home" />
      <div className="hm__intro">
        <Card accent>
          <div className="hm__lead">
            <div className="hm__said">
              <h2 className="hm__headline">
                {left > 0 ? (
                  <>
                    졸업까지 <b>{left}학점</b> 남았어요.
                  </>
                ) : (
                  "졸업학점을 다 채웠어요."
                )}
              </h2>
              <p className="hm__plan">{planLine}</p>
              {!track2 && <p className="hm__plan">제2트랙을 아직 고르지 않았어요. 트랙 2개를 이수해야 졸업해요.</p>}
              {extra > 0 && (
                <p className="hm__plan">
                  정규 {REGULAR}학기보다 {extra}학기를 더 다니는 계획이에요.
                </p>
              )}
              <p className="text">이번 학기에 담은 과목과 자유 선택 학점까지 들었다고 보고 셌어요.</p>
            </div>
            <div className="hm__actions">
              <button type="button" className={`btn ${allMet ? "" : "btn--primary"}`} onClick={() => go("auto")}>
                자동 설계로 채우기
              </button>
              <button type="button" className={`btn ${allMet ? "btn--primary" : ""}`} onClick={() => go("plan")}>
                학업계획 열기
              </button>
              {!track2 && (
                <button type="button" className="btn" onClick={() => go("compare")}>
                  트랙 비교로 고르기
                </button>
              )}
            </div>
          </div>
        </Card>

        <div className="stats" role="group" aria-label="요약">
          <Stat label="취득 학점" value={now.totalCredits.have} unit="학점" sub={`이번 학기 ${nowTotal}학점 포함 · 졸업 기준 ${now.totalCredits.need}학점`} />
          <Stat
            label="전공 학점"
            value={major.have}
            unit="학점"
            sub={
              <>
                <span className="hm__part">
                  {track2 ? "두 트랙" : "제1트랙"} 기준 {major.need}학점{majorOver && "."}
                </span>
                {majorOver && " "}
                {majorOver && <span className="hm__part">트랙마다 {REQ.major.total}학점까지만 셌어요.</span>}
              </>
            }
          />
          <Stat label="이번 학기 신청 학점" value={nowTotal} unit="학점" sub={`한도 ${capOf(current)}학점`} />
          <Stat
            label="남은 정규 학기"
            value={later.length}
            unit="개"
            sub={
              later.length > 0 ? (
                <>
                  <span className="hm__part">지금 학기 뒤로 셌어요.</span> <span className="hm__part">계획한 학기 {laterFilled}개</span>
                </>
              ) : (
                "지금이 마지막 정규 학기예요."
              )
            }
          />
        </div>
      </div>

      <Card title="졸업요건 충족 현황" sub={`${version} 기준`}>
        <ReqTable caption="졸업요건별 기준과 취득 학점과 계획 포함 학점과 판정" rows={reqRows} />
        {!track2 && (
          <p className="hm__pick">
            제2트랙을 아직 고르지 않아서 제2트랙 전공 {REQ.major.total}학점 줄이 표에 없어요.
            <a className="btn btn--quiet btn--sm" href="#/compare">
              트랙 비교로 고르기
            </a>
          </p>
        )}
        <ul className="notes">
          <li>
            <b>취득</b> : 지금 학기({labelOf(current)})에 담은 과목과 자유 선택 학점까지 들었다고 보고 센 값이에요.
          </li>
          <li>
            <b>계획 포함</b> : 학업계획에 담은 과목을 다 들었을 때 값이에요.
          </li>
          <li>
            <b>판정</b> : 취득으로 이미 채웠으면 「충족」이에요. 계획을 다 들어야 채워지면 「계획 충족」이에요.
          </li>
          <li>
            <b>비교과 포인트</b> : 이 표에서는 세지 않았어요.
          </li>
        </ul>
        {REQ.note && <Notice warn>{REQ.note}</Notice>}
      </Card>

      <Card title="부족한 요건과 채울 과목" sub={allMet ? "계획을 다 들었을 때 기준" : `계획을 다 들어도 못 채우는 요건 ${gaps.length}개`}>
        {allMet ? (
          <Verdict tone="ok" tag="충족" title="계획대로면 교과 졸업요건을 모두 채워요." />
        ) : (
          <ul className="hm__gaps">
            {gaps.map((gap) => {
              const isOpen = open === gap.key && fill?.key === gap.key;
              const panel = `hm-fill-${gap.key}`;
              const list = isOpen && fill ? fill.list : [];
              const shown = list.slice(0, MAX_FILL);
              const toggle = isOpen ? "채울 과목 접기" : "채울 과목 보기";
              // 한 트랙의 전공 요건이면 요건 이름과 이수구분이 이미 말해 주므로 과목마다 되풀이하지 않는다.
              const under = (c: Course) => (gap.office ? undefined : countsNote(c));
              return (
                <li key={gap.key} className="hm__gap">
                  <div className="hm__gaphead">
                    <div className="hm__gapname">
                      <h3>{gap.label}</h3>
                      {gap.detail && <p>{gap.detail}</p>}
                    </div>
                    <p className="hm__gapnum">
                      <b className="req__short">
                        {gap.short}
                        {gap.unit} 부족
                      </b>
                      <span>
                        계획 포함 {gap.have} / 기준 {gap.need}
                        {gap.unit}
                      </span>
                    </p>
                    {gap.pickTrack ? (
                      <button type="button" className="btn btn--sm" onClick={() => go("compare")}>
                        트랙 비교로 고르기
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn--sm"
                        aria-label={`${gap.label} ${toggle}`}
                        aria-expanded={isOpen}
                        aria-controls={isOpen ? panel : undefined}
                        onClick={() => setOpen(isOpen ? null : gap.key)}
                      >
                        {toggle}
                      </button>
                    )}
                  </div>
                  {isOpen && (
                    <div className="hm__fill" id={panel} role="region" aria-label={`${gap.label} 채울 과목`}>
                      {gap.hint && <p className="text">{gap.hint}</p>}
                      {list.length === 0 ? (
                        <p className="hm__none">
                          2026학년도 개설 자료에 채울 과목이 없어요. {gap.office ? "트랙 사무실에 확인해요." : "학사운영팀(760-4219)에 확인해요."}
                          {gap.office && (
                            <small>
                              {gap.office.track.name} 사무실 {gap.office.track.room} · {gap.office.track.phone}
                            </small>
                          )}
                        </p>
                      ) : (
                        <>
                          <div className="table-wrap">
                            <table className="table hm__ctable">
                              <caption className="sr">{gap.label} 채울 과목</caption>
                              <thead>
                                <tr>
                                  <th scope="col" className="hm__c-cat">
                                    이수구분
                                  </th>
                                  <th scope="col">과목명</th>
                                  <th scope="col" className="num hm__c-num">
                                    학점
                                  </th>
                                  <th scope="col" className="hm__c-mid hm__wide">
                                    개설 학기
                                  </th>
                                  <th scope="col" className="hm__c-mid hm__wide">
                                    권장 학년
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {shown.map((c) => (
                                  <tr key={c.id}>
                                    <td>
                                      <CatTag category={c.category} />
                                    </td>
                                    <th scope="row">
                                      {c.name}
                                      {c.source === "sample" && <span className="badge">예시</span>}
                                      {under(c) && <small className="hm__under">{under(c)}</small>}
                                      {/* 좁은 화면에서는 뒤의 두 칸을 숨기고 같은 내용을 과목명 아래에 적는다 */}
                                      <small className="hm__under hm__narrow">
                                        {openNote(c)} 개설 · {gradeNote(c)} 권장
                                      </small>
                                    </th>
                                    <td className="num">{c.credits}</td>
                                    <td className="hm__wide">{openNote(c)}</td>
                                    <td className="hm__wide">{gradeNote(c)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          <ul className="notes">
                            <li>필수 과목을 먼저 보여요. 같은 구분에서는 실제 개설 과목이 먼저이고 그다음은 관심사와 겹치는 과목이에요.</li>
                            {list.length > shown.length && <li>이 밖에 {list.length - shown.length}개가 더 있어요.</li>}
                            {shown.some((c) => c.source === "sample") && <li>예시 과목은 실제 개설 자료가 없어서 넣은 과목이에요.</li>}
                          </ul>
                          <div>
                            <button type="button" className="btn btn--sm" onClick={() => go("plan")}>
                              학업계획에서 담기
                            </button>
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
      </Card>

      <div className="hm__cols">
        <Card
          title="내 정보"
          aside={
            <a className="btn btn--quiet btn--sm hm__more" href="#/me">
              내 정보에서 고치기
            </a>
          }
        >
          <InfoTable
            caption="학번과 적용 졸업요건과 지금 학기와 트랙"
            rows={[
              { label: "학번", value: `${saved.studentId.slice(0, 2)}학번` },
              { label: "적용 졸업요건", value: `${version} 기준` },
              {
                label: "지금 학기",
                value: (
                  <>
                    {labelOf(current)}
                    <small>{calText}</small>
                  </>
                ),
              },
              {
                label: "제1트랙",
                value: (
                  <>
                    {student.track1.track.name}
                    <small>
                      {student.track1.college} · {student.track1.unit}
                    </small>
                  </>
                ),
              },
              {
                label: "제2트랙",
                value: (
                  <>
                    {track2 ? track2.track.name : "아직 없음"}
                    {track2 && (
                      <small>
                        {track2.college} · {track2.unit}
                      </small>
                    )}
                  </>
                ),
              },
            ]}
          />
          {saved.demo && <Notice>예시 학생이에요. 지난 학기 과목은 자동 설계로 채운 예시예요.</Notice>}
        </Card>

        <Card title="이번 학기 수강 과목" sub={`${labelOf(current)} · ${calText}`}>
          {nowCourses.length === 0 && nowFree === 0 ? (
            <Empty title="이번 학기에 담은 과목이 없어요">
              <button type="button" className="btn" onClick={() => go("plan")}>
                과목 담기
              </button>
            </Empty>
          ) : (
            <div className="table-wrap">
              <table className="table hm__ctable">
                <caption className="sr">이번 학기 수강 과목의 이수구분과 인정 구분과 학점</caption>
                <thead>
                  <tr>
                    <th scope="col" className="hm__c-cat">
                      이수구분
                    </th>
                    <th scope="col">과목명</th>
                    <th scope="col">인정 구분</th>
                    <th scope="col" className="num hm__c-num">
                      학점
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {nowCourses.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <CatTag category={c.category} />
                      </td>
                      <th scope="row">{c.name}</th>
                      <td>{countsAs(c)}</td>
                      <td className="num">{c.credits}</td>
                    </tr>
                  ))}
                  {nowFree > 0 && (
                    <tr>
                      <td>
                        <CatTag category="일반선택" />
                      </td>
                      <th scope="row">
                        자유 선택
                        <small className="hm__under">과목을 정하지 않고 잡아 둔 학점이에요.</small>
                      </th>
                      <td>일반선택</td>
                      <td className="num">{nowFree}</td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={3}>
                      합계
                      <span className="hm__sumnote">
                        과목 {nowCourses.length}개 · 전공 {nowMajor}학점 · 교양 {nowLiberal}학점 · 자유 선택 {nowFree}학점
                        {nowOther > 0 && ` · 일반선택 ${nowOther}학점`}
                      </span>
                    </th>
                    <td className="num">{nowTotal}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Card>
      </div>

      <Card
        title="학기별 이수 현황"
        aside={
          <a className="btn btn--quiet btn--sm hm__more" href="#/plan">
            학업계획에서 고치기
          </a>
        }
      >
        <div className="table-wrap">
          <table className="table hm__sem">
            <caption className="sr">학기별 상태와 과목 수와 자유 선택 학점과 학점</caption>
            <thead>
              <tr>
                <th scope="col">학기</th>
                <th scope="col">상태</th>
                <th scope="col" className="num">
                  과목 수
                </th>
                <th scope="col" className="num">
                  자유 선택
                </th>
                <th scope="col" className="num">
                  학점
                </th>
              </tr>
            </thead>
            <tbody>
              {saved.plans.map((p, i) => {
                const count = coursesOf(i).length;
                const state = i === current ? STATE.now : count === 0 && p.free === 0 ? STATE.empty : i < current ? STATE.done : STATE.plan;
                const c = calOf(i);
                return (
                  <tr key={i} aria-current={i === current ? "true" : undefined}>
                    <th scope="row">
                      {labelOf(i)}
                      <span className="hm__cal">
                        {c.year}년 {c.term}학기
                      </span>
                    </th>
                    <td>
                      <span className={`badge ${state.tone}`}>{state.label}</span>
                    </td>
                    <td className="num">{count}개</td>
                    <td className="num">{p.free}학점</td>
                    <td className="num">
                      {creditsOf(i)} / {capOf(i)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={2}>
                  계획 합계와 졸업학점
                </th>
                <td className="num">{courseCount}개</td>
                <td className="num">{freeTotal}학점</td>
                <td className="num">
                  {plan.totalCredits.have} / {plan.totalCredits.need}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <ul className="notes">
          <li>
            <b>학점</b> : 그 학기에 담은 학점과 학기당 한도예요. 자유 선택 학점도 들어 있어요.
          </li>
          <li>
            <b>자유 선택</b> : 과목을 정하지 않고 잡아 둔 학점이에요.
          </li>
        </ul>
      </Card>

      <Notice>
        교과 졸업요건만 계산해요. 비교과 포인트와 트랙별 졸업요건(졸업작품 등)은 넣지 않았어요. 확정은 학사운영팀(760-4219)에 확인해요.
      </Notice>
    </>
  );
}
