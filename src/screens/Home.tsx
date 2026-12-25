// 대시보드. 결론 문장이 먼저 나오고 그 아래에 내 상태와 이번 학기와 부족한 요건을 둔다.
// 숫자는 모두 store가 계산해 둔 statusNow(지금 학기까지)와 statusPlan(계획을 다 들었을 때)에서 온다.
import "./home.css";
import { useMemo, useState } from "react";
import { go } from "../App";
import { normName } from "../data/hansung";
import { isMet, REQ, requirementVersion, type Progress, type RequirementStatus, type TrackProgress } from "../lib/requirements";
import { REGULAR, useApp } from "../state/store";
import type { Category, Course, Student, TrackRef } from "../types";
import { Bar, BarLegend, Card, CatTag, countsAs, Donut, Empty, Notice, Stat, Verdict } from "../ui/kit";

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

/** statusPlan에서 못 채운 교과 요건만 뽑는다. 순서는 교과 이수 내역 카드와 같다 */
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

/** 요건 막대 한 줄. 색만으로 알리지 않도록 충족 여부를 글로도 적는다 */
function Req({ label, now, plan, unit = "학점" }: { label: string; now: Progress; plan: Progress; unit?: string }) {
  const state = isMet(now)
    ? { text: "충족", tone: "badge--ok" }
    : isMet(plan)
      ? { text: "계획 충족", tone: "badge--brand" }
      : { text: `${plan.need - plan.have}${unit} 부족`, tone: "badge--warn" };
  return (
    <Bar
      label={
        <>
          {label} <span className={`badge ${state.tone}`}>{state.text}</span>
        </>
      }
      now={now.have}
      plan={plan.have}
      need={now.need}
      unit={unit}
    />
  );
}

/** 트랙 하나의 전공 막대. 합계 아래에 전공기초와 전공필수를 작게 둔다 */
function TrackBars({ now, plan }: { now: TrackProgress; plan: TrackProgress }) {
  return (
    <>
      <Req label="합계" now={now.total} plan={plan.total} />
      <div className="hm__sub">
        <Req label="전공기초" now={now.basic} plan={plan.basic} />
        <Req label="전공필수" now={now.required} plan={plan.required} />
      </div>
    </>
  );
}

function CourseRow({ course, meta, flag }: { course: Course; meta?: string; flag?: string }) {
  return (
    <li className="hm__course">
      <CatTag category={course.category} />
      <span className="hm__cname">
        {course.name}
        {flag && (
          <>
            {" "}
            <span className="badge">{flag}</span>
          </>
        )}
      </span>
      <span className="hm__ccredit">{course.credits}학점</span>
      {meta && <span className="hm__cmeta">{meta}</span>}
    </li>
  );
}

/** 이수구분 이름표와 겹치지 않을 때만 어느 쪽에 세어지는지 적는다 */
const countsNote = (c: Course) => (countsAs(c) === c.category ? undefined : countsAs(c));
const openNote = (c: Course) => (c.term ? `${c.term}학기에만 열려요` : "매 학기 열려요");
const gradeNote = (c: Course) => (c.grade > 0 ? `권장 ${c.grade}학년` : "전 학년");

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
  const verdict = !allMet
    ? { mark: "△", tag: "요건 부족", tone: "badge--warn", text: `지금 계획으로는 요건 ${gaps.length}개가 모자라요.` }
    : lastPlanned < current
      ? { mark: "○", tag: "충족", tone: "badge--ok", text: "지난 학기까지 들은 과목으로 교과 졸업요건을 이미 채웠어요." }
      : { mark: "○", tag: "계획 충족", tone: "badge--ok", text: `지금 계획대로 들으면 ${gradOf(lastPlanned)}에 교과 졸업요건을 채워요.` };
  const extra = allMet ? lastPlanned - REGULAR + 1 : 0;

  // 이번 학기
  const nowCourses = coursesOf(current);
  const nowFree = saved.plans[current]?.free ?? 0;
  const nowTotal = creditsOf(current);
  const nowMajor = sumCredits(nowCourses.filter((c) => c.trackSlot));
  const nowLiberal = sumCredits(nowCourses.filter((c) => !c.trackSlot && (c.category === "필수교양" || c.category === "선택필수교양")));
  const nowOther = sumCredits(nowCourses) - nowMajor - nowLiberal;

  // 게이지. 전공은 트랙마다 따로 채워야 해서 한 트랙에서 넘친 학점이 다른 트랙의 부족을 가리지 않게 트랙별 기준까지만 센다.
  // 넘친 트랙이 없으면 store의 majorTotal과 같은 값이다.
  const upToNeed = (p: Progress) => Math.min(p.have, p.need);
  const major: Progress = now.track2 ? { have: upToNeed(now.track1.total) + upToNeed(now.track2.total), need: now.majorTotal.need } : now.track1.total;
  const majorOver = !!now.track2 && major.have < now.majorTotal.have;
  const later = Array.from({ length: Math.max(0, REGULAR - 1 - current) }, (_, k) => current + 1 + k);
  const laterFilled = later.filter((i) => coursesOf(i).length > 0 || (saved.plans[i]?.free ?? 0) > 0).length;

  const courseCount = saved.plans.reduce((acc, _, i) => acc + coursesOf(i).length, 0);

  return (
    <>
      <Card accent className="hm__top">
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
            <p className="hm__line">
              <span className={`badge ${verdict.tone}`}>
                <span aria-hidden="true">{verdict.mark}</span> {verdict.tag}
              </span>
              {verdict.text}
            </p>
            {!track2 && <p className="hm__line">제2트랙을 아직 고르지 않았어요. 트랙 2개를 이수해야 졸업해요.</p>}
            {extra > 0 && (
              <p className="hm__line">
                정규 {REGULAR}학기보다 {extra}학기를 더 다니는 계획이에요.
              </p>
            )}
            <p className="muted">
              이번 학기에 담은 과목과 자유 선택 학점까지 들었다고 보고 셌어요. 지금 {now.totalCredits.have}학점이고 졸업학점은 {now.totalCredits.need}학점이에요.
            </p>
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

      <div className="hm__cols">
        <div className="hm__col">
          <Card title="내 상태 요약">
            <dl className="hm__facts">
              <div>
                <dt>학번</dt>
                <dd>{saved.studentId.slice(0, 2)}학번</dd>
              </div>
              <div>
                <dt>적용 졸업요건</dt>
                <dd>{version} 기준</dd>
              </div>
              <div>
                <dt>지금 학기</dt>
                <dd>
                  {labelOf(current)}
                  <small>{calText}</small>
                </dd>
              </div>
              <div>
                <dt>제1트랙</dt>
                <dd>
                  {student.track1.track.name}
                  <small>
                    {student.track1.college} · {student.track1.unit}
                  </small>
                </dd>
              </div>
              <div>
                <dt>제2트랙</dt>
                <dd>
                  {track2 ? track2.track.name : "아직 없음"}
                  {track2 && (
                    <small>
                      {track2.college} · {track2.unit}
                    </small>
                  )}
                </dd>
              </div>
            </dl>
            <Stat
              label={`이번 학기 신청 학점 (한도 ${capOf(current)}학점)`}
              value={`총 ${nowTotal}`}
              unit="학점"
              sub={`전공 ${nowMajor} · 교양 ${nowLiberal} · 자유 선택 ${nowFree}${nowOther > 0 ? ` · 일반선택 ${nowOther}` : ""}`}
            />
            {REQ.note && <Notice warn>{REQ.note}</Notice>}
            {saved.demo && <Notice>예시 학생이에요. 지난 학기 과목은 자동 설계로 채운 예시예요.</Notice>}
          </Card>

          <Card title="교과 이수 내역" sub="최소학점과 견준 이수학점">
            <div className="hm__group">
              <h3>
                전공 (제1트랙) <small>{student.track1.track.name}</small>
              </h3>
              <TrackBars now={now.track1} plan={plan.track1} />
            </div>
            <div className="hm__group">
              <h3>
                전공 (제2트랙) <small>{track2 ? track2.track.name : "아직 없음"}</small>
              </h3>
              {now.track2 && plan.track2 ? (
                <TrackBars now={now.track2} plan={plan.track2} />
              ) : (
                <p className="muted">제2트랙을 고르면 전공 {REQ.major.total}학점 막대가 여기에 나와요.</p>
              )}
            </div>
            <div className="hm__group">
              <h3>교양</h3>
              <Req label="필수교양 합" now={now.liberalBasicTotal} plan={plan.liberalBasicTotal} />
              <Req label="선택필수교양 학점" now={now.areaCredits} plan={plan.areaCredits} />
              <Req label="선택필수교양 분야 수" now={now.areaCount} plan={plan.areaCount} unit="개" />
            </div>
            <div className="hm__group">
              <h3>졸업</h3>
              <Req label="졸업학점" now={now.totalCredits} plan={plan.totalCredits} />
            </div>
            <BarLegend />
            <p className="muted">「지금까지」에는 이번 학기에 담은 과목도 들어 있어요.</p>
          </Card>
        </div>

        <div className="hm__col">
          <Card accent title="나의 로드맵 현황" sub={`${labelOf(current)} · ${calText}`}>
            <div className="hm__block">
              <h3>
                이번 학기 과목{" "}
                <small>
                  {nowCourses.length}개 · {nowTotal}/{capOf(current)}학점
                </small>
              </h3>
              {nowCourses.length === 0 && nowFree === 0 ? (
                <Empty title="이번 학기에 담은 과목이 없어요.">
                  <button type="button" className="btn btn--primary" onClick={() => go("plan")}>
                    과목 담기
                  </button>
                </Empty>
              ) : (
                <ul className="hm__courses">
                  {nowCourses.map((c) => (
                    <CourseRow key={c.id} course={c} meta={countsNote(c)} />
                  ))}
                  {nowFree > 0 && (
                    <li className="hm__course">
                      <CatTag category="일반선택" />
                      <span className="hm__cname">자유 선택</span>
                      <span className="hm__ccredit">{nowFree}학점</span>
                      <span className="hm__cmeta">과목을 정하지 않고 잡아 둔 학점이에요.</span>
                    </li>
                  )}
                </ul>
              )}
            </div>

            <div className="hm__block">
              <h3>진행 현황</h3>
              <div className="hm__gauges">
                <Donut
                  value={now.totalCredits.have}
                  max={now.totalCredits.need}
                  tone={isMet(now.totalCredits) ? "ok" : "brand"}
                  label="졸업학점 진행"
                  sub={`지금 학기까지 ${now.totalCredits.have}학점 ÷ 졸업 ${now.totalCredits.need}학점`}
                />
                <Donut
                  value={major.have}
                  max={major.need}
                  tone={isMet(major) ? "ok" : "brand"}
                  label="전공 진행"
                  sub={`${track2 ? "제1·제2트랙" : "제1트랙"} 전공 ${major.have}학점 ÷ ${major.need}학점${
                    majorOver ? `. 트랙마다 ${REQ.major.total}학점까지만 셌어요.` : ""
                  }`}
                />
                {later.length > 0 && (
                  <Donut
                    value={laterFilled}
                    max={later.length}
                    tone={laterFilled >= later.length ? "ok" : "brand"}
                    label="남은 학기 계획 채움"
                    sub={`과목이나 자유 선택을 놓은 ${laterFilled}개 학기 ÷ 남은 정규 ${later.length}개 학기`}
                  />
                )}
              </div>
              {later.length === 0 && <p className="muted">지금이 마지막 정규 학기예요. 남은 학기 계획 게이지는 뺐어요.</p>}
            </div>
          </Card>

          <Card title="부족한 요건" sub="계획을 다 들었을 때 기준" aside={!allMet && <span className="badge badge--warn">{gaps.length}개</span>}>
            {allMet ? (
              <Verdict tone="ok" tag="충족" title="계획대로면 교과 졸업요건을 모두 채워요." />
            ) : (
              <ul className="hm__gaps">
                {gaps.map((gap) => {
                  const isOpen = open === gap.key && fill?.key === gap.key;
                  const panel = `hm-fill-${gap.key}`;
                  const list = isOpen && fill ? fill.list : [];
                  const shown = list.slice(0, MAX_FILL);
                  return (
                    <li key={gap.key} className="hm__gap">
                      <div className="hm__gaphead">
                        <div className="hm__gapsaid">
                          <b>{gap.label}</b>
                          <span className="badge badge--warn">
                            <span aria-hidden="true">△</span> {gap.short}
                            {gap.unit} 부족
                          </span>
                          <span className="hm__gapnum">
                            계획 {gap.have} / {gap.need}
                            {gap.unit}
                          </span>
                          {gap.detail && <small>{gap.detail}</small>}
                        </div>
                        {gap.pickTrack ? (
                          <button type="button" className="btn btn--sm" onClick={() => go("compare")}>
                            트랙 비교로 고르기
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn--sm"
                            aria-label={`${gap.label} 채울 과목 보기`}
                            aria-expanded={isOpen}
                            aria-controls={isOpen ? panel : undefined}
                            onClick={() => setOpen(isOpen ? null : gap.key)}
                          >
                            채울 과목 보기 <span aria-hidden="true">{isOpen ? "−" : "+"}</span>
                          </button>
                        )}
                      </div>
                      {isOpen && (
                        <div className="hm__fill" id={panel} role="region" aria-label={`${gap.label} 채울 과목`}>
                          {gap.hint && <p className="muted">{gap.hint}</p>}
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
                              <ul className="hm__courses">
                                {shown.map((c) => (
                                  <CourseRow
                                    key={c.id}
                                    course={c}
                                    flag={c.source === "sample" ? "예시 과목" : undefined}
                                    meta={[countsNote(c), openNote(c), gradeNote(c)].filter(Boolean).join(" · ")}
                                  />
                                ))}
                              </ul>
                              <p className="muted">
                                필수 과목을 먼저 보여요. 같은 구분에서는 실제 개설 과목이 먼저이고 그다음은 관심사와 겹치는 과목이에요.
                                {list.length > shown.length && ` 이 밖에 ${list.length - shown.length}개가 더 있어요.`}
                              </p>
                              {shown.some((c) => c.source === "sample") && <p className="muted">예시 과목은 실제 개설 자료가 없어서 넣은 과목이에요.</p>}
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

          <Card
            title="학기 한눈에"
            aside={
              <a className="btn btn--quiet btn--sm" href="#/plan">
                학업계획에서 고치기
              </a>
            }
          >
            <table className="table hm__sem">
              <caption className="sr">학기별 상태와 과목 수와 학점</caption>
              <thead>
                <tr>
                  <th scope="col">학기</th>
                  <th scope="col">상태</th>
                  <th scope="col" className="num">
                    과목 수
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
                        {labelOf(i)}{" "}
                        <span className="hm__cal">
                          {c.year}년 {c.term}학기
                        </span>
                      </th>
                      <td>
                        <span className={`badge ${state.tone}`}>{state.label}</span>
                      </td>
                      <td className="hm__count">
                        {count}개
                        {p.free > 0 && (
                          <small>
                            자유<span className="hm__wide"> 선택</span> {p.free}학점
                          </small>
                        )}
                      </td>
                      <td className="num">
                        {creditsOf(i)}/{capOf(i)}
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
                  <td className="hm__count">{courseCount}개</td>
                  <td className="num">
                    {plan.totalCredits.have}/{plan.totalCredits.need}
                  </td>
                </tr>
              </tfoot>
            </table>
            <p className="muted">학점 칸은 그 학기 학점과 학기당 한도예요. 자유 선택 학점도 들어 있어요.</p>
          </Card>
        </div>
      </div>

      <div className="hm__foot">
        <Notice>
          교과 졸업요건만 계산해요. 비교과 포인트와 트랙별 졸업요건(졸업작품 등)은 넣지 않았어요. 확정은 학사운영팀(760-4219)에 확인해요.
        </Notice>
      </div>
    </>
  );
}
