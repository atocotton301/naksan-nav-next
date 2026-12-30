// 학업계획. 학과 홈페이지의 교육과정표처럼 학년 머리 아래에 학기 상자를 반듯하게 놓는다.
// 과목 줄은 읽기 모양이 기본이다. 상자의 「고치기」를 켰을 때만 옮기기와 빼기가 줄에 나온다.
// 본보기: 한성대 학과 홈페이지의 교육과정표, 중앙대 학업계획수립(학년 열, 학기 상자, 맨 위 한 문장), 아주대 교육과정 로드맵(초과 칸, 아래 학점 합계).
// 숫자는 모두 store가 준 값이다. 여기서는 빼기와 더하기만 한다.
import "./roadmap.css";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { go } from "../App";
import { normName } from "../data/hansung";
import { isMet, requirementVersion, type Progress, type RequirementStatus, type TrackProgress } from "../lib/requirements";
import { MAX_EXTRA, REGULAR, useApp, type App } from "../state/store";
import type { Category, Course } from "../types";
import { Card, countsAs, CourseRow, Empty, graduationRows, Notice, ReqTable, SemBox, Stat } from "../ui/kit";
import { PastHint } from "../ui/PastHint";

const ORDER: Category[] = ["전공기초", "전공필수", "전공선택", "필수교양", "선택필수교양", "일반선택"];
const rank = (category: Category) => ORDER.indexOf(category);
/** 이수구분 줄임말. 과목 줄의 이름표(kit의 CatTag short)와 같은 글자다 */
const SHORT: Record<Category, string> = { 전공기초: "전기", 전공필수: "전필", 전공선택: "전선", 필수교양: "필교", 선택필수교양: "선교", 일반선택: "일선" };
/** 과목 고르기 창에 한 번에 보이는 과목 수 */
const PAGE = 60;

interface Lack {
  label: string;
  short: number;
  unit: string;
}

type Row = [label: string, progress: Progress, unit: string];

/**
 * 계획을 다 들어도 모자란 교과 졸업요건. 비교과 포인트는 세지 않는다.
 * 학업 현황 화면의 「부족한 요건」과 같은 묶음으로 센다 (필수교양은 한 줄, 제2트랙이 없으면 제2트랙 전공 한 줄). 그래야 두 화면의 개수가 같다.
 */
function lacking(s: RequirementStatus): Lack[] {
  const track = (name: string, t: TrackProgress): Row[] => [
    [`${name} 전공기초`, t.basic, "학점"],
    [`${name} 전공필수`, t.required, "학점"],
    [`${name} 전공 합계`, t.total, "학점"],
  ];
  const rows: Row[] = [
    ...track("제1트랙", s.track1),
    // 제2트랙을 아직 고르지 않았으면 트랙 하나의 전공 학점이 통째로 남아 있다. 이것을 빼면 트랙 하나만으로 졸업요건을 채운다고 말하게 된다.
    ...(s.track2 ? track("제2트랙", s.track2) : [["제2트랙 전공", { have: 0, need: s.track1.total.need }, "학점"] satisfies Row]),
    ["필수교양", s.liberalBasicTotal, "학점"],
    ["선택필수교양 분야 수", s.areaCount, "개"],
    ["선택필수교양 학점", s.areaCredits, "학점"],
    ["졸업학점", s.totalCredits, "학점"],
  ];
  return rows.filter(([, p]) => !isMet(p)).map(([label, p, unit]) => ({ label, short: p.need - p.have, unit }));
}

type Stage = "done" | "now" | "plan";
const STAGE: Record<Stage, { label: string; badge: string }> = {
  done: { label: "이수", badge: "badge--ok" },
  now: { label: "수강 중", badge: "badge--brand" },
  plan: { label: "계획", badge: "" },
};

/** 학기 상자 하나. 「고치기」를 켜면 과목 줄에 옮길 학기와 빼기가 나오고 자유 선택 학점을 늘리고 줄일 수 있다 */
function Term({
  app,
  index,
  alert,
  onAlert,
  onPick,
}: {
  app: App;
  index: number;
  alert: string | null;
  onAlert: (text: string | null) => void;
  onPick: (opener: HTMLElement) => void;
}) {
  const { saved, labelOf } = app;
  const [editing, setEditing] = useState(false);
  const label = labelOf(index);
  const cal = app.calOf(index);
  const list = app.coursesOf(index);
  const credits = app.creditsOf(index);
  const cap = app.capOf(index);
  const free = saved.plans[index]?.free ?? 0;
  const stage: Stage = index < saved.current ? "done" : index === saved.current ? "now" : "plan";
  const counts = ORDER.map((category) => ({ category, n: list.filter((c) => c.category === category).length })).filter((x) => x.n > 0);
  const targets = saved.plans.map((_, i) => i).filter((i) => i !== index);
  const showFree = free > 0 || editing;
  const titleId = `rm-term-${index}`;

  // 묶음 이름은 학기 이름이다. 과목 줄의 「옮길 학기」와 「빼기」가 어느 학기 것인지 화면 낭독기가 알 수 있다.
  return (
    <div className="rm-term" role="group" aria-labelledby={titleId}>
      <SemBox
        as="h4"
        name={<span id={titleId}>{label}</span>}
        badge={
          <>
            {/* 초과학기는 늘 지금 학기 뒤라서 「계획」 대신 자동 설계와 트랙 비교와 같은 「초과학기」 이름표를 단다 */}
            {index >= REGULAR ? <span className="badge badge--warn">초과학기</span> : <span className={`badge ${STAGE[stage].badge}`}>{STAGE[stage].label}</span>}
            {credits > cap && <span className="badge badge--bad">한도 초과</span>}
          </>
        }
        credit={
          <>
            {credits}
            <small>/{cap}학점</small>
          </>
        }
        when={`${cal.year}년 ${cal.term}학기`}
        tone={stage === "now" ? "now" : index >= REGULAR ? "extra" : undefined}
        foot={
          <button type="button" className="btn btn--sm btn--block" aria-label={`${label}에 과목 담기`} onClick={(e) => onPick(e.currentTarget)}>
            과목 담기
          </button>
        }
      >
        {alert && (
          <p className="error" role="alert">
            {alert}
          </p>
        )}

        <div className="rm-bar">
          <p>{counts.length > 0 ? counts.map((x) => `${SHORT[x.category]} ${x.n}과목`).join(" · ") : "아직 담은 과목이 없어요."}</p>
          <button type="button" className="btn btn--sm rm-edit" aria-pressed={editing} aria-label={`${label} 고치기`} onClick={() => setEditing((on) => !on)}>
            고치기
          </button>
        </div>

        {(list.length > 0 || showFree) && (
          <ul className="sem__list">
            {list.map((c) => (
              <CourseRow
                key={c.id}
                category={c.category}
                name={c.name}
                credits={c.credits}
                badges={
                  <>
                    {c.source === "sample" && <span className="badge">예시</span>}
                    {c.trackSlot === 2 && <small className="rm-t2">제2트랙</small>}
                  </>
                }
                actions={
                  editing && (
                    <>
                      <select
                        className="rm-move"
                        aria-label={`${c.name} 옮길 학기`}
                        value=""
                        onChange={(e) => {
                          if (e.target.value === "") return;
                          onAlert(app.moveCourse(c.id, index, Number(e.target.value)));
                        }}
                      >
                        <option value="">옮길 학기</option>
                        {targets.map((i) => (
                          <option key={i} value={i}>
                            {labelOf(i)}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn--sm"
                        aria-label={`${c.name} 빼기`}
                        onClick={() => {
                          app.removeCourse(index, c.id);
                          onAlert(null);
                        }}
                      >
                        빼기
                      </button>
                    </>
                  )
                }
              />
            ))}
            {showFree && (
              <CourseRow
                category="일반선택"
                name="자유 선택"
                credits={free}
                actions={
                  editing && (
                    <>
                      <button
                        type="button"
                        className="btn btn--sm"
                        aria-label={`${label} 자유 선택 1학점 줄이기`}
                        disabled={free <= 0}
                        onClick={() => {
                          app.setFree(index, free - 1);
                          onAlert(null);
                        }}
                      >
                        1학점 줄이기
                      </button>
                      <button
                        type="button"
                        className="btn btn--sm"
                        aria-label={`${label} 자유 선택 1학점 늘리기`}
                        disabled={credits >= cap}
                        onClick={() => {
                          app.setFree(index, free + 1);
                          onAlert(null);
                        }}
                      >
                        1학점 늘리기
                      </button>
                    </>
                  )
                }
              />
            )}
          </ul>
        )}
      </SemBox>
    </div>
  );
}

type Scope = "all" | "t1" | "t2" | "lib" | "gen";
const inScope = (c: Course, scope: Scope) =>
  scope === "all" ||
  (scope === "t1" && c.trackSlot === 1) ||
  (scope === "t2" && c.trackSlot === 2) ||
  (scope === "lib" && (c.category === "필수교양" || c.category === "선택필수교양")) ||
  (scope === "gen" && c.category === "일반선택");

/** 과목 고르기 창. 화면 오른쪽에 붙고 폰에서는 화면 전체를 쓴다 */
function Picker({ app, semester, onClose }: { app: App; semester: number; onClose: () => void }) {
  const { saved, courses, byId, student } = app;
  const label = app.labelOf(semester);
  const cal = app.calOf(semester);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [alert, setAlert] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listBox = useRef<HTMLDivElement>(null);

  // 열리면 검색 칸에 초점을 두고 뒤 화면이 같이 구르지 않게 한다. 스크롤 막대가 사라진 만큼 여백을 줘서 뒤 화면이 밀리지 않게 한다.
  useEffect(() => {
    search.current?.focus();
    const { overflow, paddingRight } = document.body.style;
    const gap = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (gap > 0) document.body.style.paddingRight = `${gap}px`;
    return () => {
      document.body.style.overflow = overflow;
      document.body.style.paddingRight = paddingRight;
    };
  }, []);

  // Esc로 닫는다. Tab은 창 안에서만 돈다.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // 한글을 조합하는 중에 누른 키는 입력기가 쓴다.
      if (e.isComposing) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      const box = panel.current;
      if (e.key !== "Tab" || !box) return;
      const nodes = [...box.querySelectorAll<HTMLElement>("button:not(:disabled), input")];
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      // 목록이 비어 있으면 목록 상자가 창의 마지막 초점 자리다.
      const scroller = listBox.current;
      const atEnd = active === last || (!!scroller && active === scroller && !scroller.contains(last));
      if (!box.contains(active) || (e.shiftKey && active === first) || (!e.shiftKey && atEnd)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // 이 학기에 열리고 아직 어느 학기에도 놓지 않은 과목 (이름 기준)
  const offered = useMemo(() => {
    const placed = new Set(saved.plans.flatMap((p) => p.courseIds).map((id) => normName(byId.get(id)?.name ?? "")));
    return courses
      .filter((c) => (!c.term || c.term === cal.term) && !placed.has(normName(c.name)))
      .sort((a, b) => rank(a.category) - rank(b.category) || a.grade - b.grade || a.name.localeCompare(b.name, "ko"));
  }, [courses, byId, saved.plans, cal.term]);

  const key = normName(query).toLowerCase();
  const found = offered.filter((c) => inScope(c, scope) && (!key || normName(c.name).toLowerCase().includes(key)));
  const shown = found.slice(0, PAGE);
  const more = found.length - shown.length;

  const add = (c: Course) => {
    const why = app.addCourse(semester, c.id);
    setAlert(why);
    setSaid(why ? "" : `${c.name}을(를) 담았어요.`);
    // 담은 줄은 목록에서 사라진다. 초점이 창 밖으로 나가지 않게 목록에 둔다.
    if (!why) listBox.current?.focus();
  };

  const scopes: { value: Scope; label: string }[] = [
    { value: "all", label: "전체" },
    { value: "t1", label: "제1트랙" },
    ...(student.track2 ? [{ value: "t2" as const, label: "제2트랙" }] : []),
    { value: "lib", label: "교양" },
    { value: "gen", label: "일반선택" },
  ];

  return (
    <div className="rm-pick">
      <div className="rm-pick__veil" aria-hidden="true" onClick={onClose} />
      <div className="rm-pick__panel" role="dialog" aria-modal="true" aria-label={`${label}에 과목 담기`} ref={panel}>
        <header className="rm-pick__head">
          <div>
            <h2>{label}에 과목 담기</h2>
            <p>
              {cal.year}년 {cal.term}학기에 열리는 과목만 보여요.
            </p>
          </div>
          <button type="button" className="btn btn--sm" onClick={onClose}>
            닫기
          </button>
        </header>

        <div className="rm-pick__tools">
          <label className="field rm-pick__search">
            과목 이름
            <input ref={search} type="text" enterKeyHint="search" autoComplete="off" placeholder="과목 이름으로 찾기" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className="tabs" role="group" aria-label="과목 거르기">
            {scopes.map((s) => (
              <button key={s.value} type="button" aria-pressed={s.value === scope} onClick={() => setScope(s.value)}>
                {s.label}
              </button>
            ))}
          </div>
          <p className="rm-pick__load">
            <span>
              {label}에 지금{" "}
              <b>
                {app.creditsOf(semester)}/{app.capOf(semester)}학점
              </b>{" "}
              담았어요
            </span>
            <span>찾은 과목 {found.length}개</span>
          </p>
        </div>

        <div className="rm-pick__said">
          {alert && (
            <p className="error" role="alert">
              {alert}
            </p>
          )}
          <p className="said" role="status">
            {said}
          </p>
        </div>

        <div className="rm-pick__list" ref={listBox} tabIndex={-1} role="region" aria-label="과목 목록">
          {shown.length === 0 ? (
            <Empty title="맞는 과목이 없어요">
              <p>검색어를 줄이거나 다른 거르기 칸을 눌러 보세요.</p>
            </Empty>
          ) : (
            <ul className="sem__list">
              {shown.map((c) => (
                <CourseRow
                  key={c.id}
                  category={c.category}
                  name={c.name}
                  credits={c.credits}
                  badges={c.source === "sample" && <span className="badge">예시</span>}
                  sub={`${countsAs(c)}${c.grade > 0 ? ` · 권장 ${c.grade}학년` : ""}`}
                  actions={
                    <button type="button" className="btn btn--sm" aria-label={`${c.name} 담기`} onClick={() => add(c)}>
                      담기
                    </button>
                  }
                />
              ))}
            </ul>
          )}
          {more > 0 && <p className="rm-pick__more">{more}개 더 있어요. 검색으로 좁혀 주세요.</p>}
        </div>
      </div>
    </div>
  );
}

export function Roadmap() {
  const app = useApp();
  const { saved, student, labelOf, statusDone, statusNow, statusPlan } = app;
  const [pick, setPick] = useState<number | null>(null);
  const [alert, setAlert] = useState<{ semester: number; text: string } | null>(null);
  const [said, setSaid] = useState<"saved" | "cleared" | null>(null);
  const [asking, setAsking] = useState(false);
  const opener = useRef<HTMLElement | null>(null);

  const closePick = useCallback(() => {
    setPick(null);
    opener.current?.focus();
  }, []);

  const count = saved.plans.length;
  const extra = Math.max(0, count - REGULAR);
  const need = statusNow.totalCredits.need;
  const left = Math.max(0, need - statusNow.totalCredits.have);
  const lack = lacking(statusPlan);

  // 학점 합계. 들은 학점, 이번 학기, 계획, 합계
  const done = statusDone.totalCredits.have;
  const now = statusNow.totalCredits.have - done;
  const total = statusPlan.totalCredits.have;
  const planned = total - statusNow.totalCredits.have;

  // 지금 학기 뒤에 담아 둔 것
  const after = saved.plans.map((_, i) => i).filter((i) => i > saved.current);
  const afterCourses = after.reduce((acc, i) => acc + app.coursesOf(i).length, 0);
  const afterFree = after.reduce((acc, i) => acc + (saved.plans[i]?.free ?? 0), 0);
  const canClear = afterCourses > 0 || afterFree > 0 || extra > 0;

  const lastPlan = saved.plans[count - 1];
  const lastEmpty = !!lastPlan && lastPlan.courseIds.length === 0 && lastPlan.free === 0;

  const columns = [
    ...Array.from({ length: REGULAR / 2 }, (_, y) => ({ key: `y${y}`, title: `${y + 1}학년`, semesters: [y * 2, y * 2 + 1].filter((i) => i < count) })),
    ...(extra > 0 ? [{ key: "extra", title: "초과학기", semesters: Array.from({ length: extra }, (_, k) => REGULAR + k) }] : []),
  ];
  const picking = pick !== null && pick < count ? pick : null;

  // 졸업요건 표. 줄의 순서와 이름은 학업 현황 화면의 표와 같다 (kit의 graduationRows). 취득은 statusNow, 계획 포함은 statusPlan이다.
  const reqRows = graduationRows(student, statusNow, statusPlan);

  return (
    <>
      <PastHint at="plan" />
      <Card accent>
        <h2 className="rm-lead">
          {left > 0 ? (
            <>
              졸업까지 <b>{left}학점</b> 남았어요.
            </>
          ) : (
            "졸업학점을 다 채웠어요."
          )}
        </h2>

        <ul className="notes">
          <li>
            <b>지금 기준</b> : 지금 학기({labelOf(saved.current)})까지 {statusNow.totalCredits.have}학점을 들은 것으로 셌어요. 졸업학점은 {need}학점이에요.
          </li>
          <li>
            <b>계획 기준</b> :{" "}
            {lack.length > 0
              ? `계획대로 들어도 요건 ${lack.length}개가 모자라요.`
              : app.lastPlanned >= 0
                ? `계획대로 들으면 ${app.gradOf(app.lastPlanned)}에 교과 졸업요건을 채워요.`
                : "교과 졸업요건을 채워요."}
          </li>
          {lack.length > 0 && (
            <li>
              <b>모자란 요건</b> :{" "}
              {lack.map((x, i) => (
                <Fragment key={x.label}>
                  {i > 0 && " · "}
                  <span className="rm-nb">
                    {x.label} {x.short}
                    {x.unit}
                  </span>
                </Fragment>
              ))}
            </li>
          )}
        </ul>

        <div className="rm-tools">
          <button type="button" className="btn btn--primary" onClick={() => go("auto")}>
            자동 설계
          </button>
          <button type="button" className="btn" onClick={() => go("compare")}>
            트랙 비교
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              app.saveVersion("직접 저장");
              setSaid("saved");
              setAsking(false);
            }}
          >
            지금 설계 저장
          </button>
          <button type="button" className="btn" aria-expanded={asking} aria-controls="rm-clear" onClick={() => setAsking((on) => !on)}>
            지금 학기 뒤 비우기
          </button>
        </div>

        {asking && (
          <div id="rm-clear" className="confirm" role="group" aria-label="지금 학기 뒤 비우기 확인">
            {canClear ? (
              <>
                <p>
                  {labelOf(saved.current + 1)}부터 담은 과목 {afterCourses}개와 자유 선택 {afterFree}학점을 비워요.
                  {extra > 0 && " 초과학기 칸도 함께 없어져요."} 비우기 전 설계는 버전으로 남아요.
                </p>
                <div className="confirm__btns">
                  <button
                    type="button"
                    className="btn btn--danger"
                    onClick={() => {
                      app.clearFrom(saved.current + 1);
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
              </>
            ) : (
              <>
                <p>지금 학기 뒤에는 비울 것이 없어요.</p>
                <div className="confirm__btns">
                  <button type="button" className="btn" onClick={() => setAsking(false)}>
                    닫기
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <p className="said" role="status">
          {said === "saved" && `지금 설계를 저장했어요. 저장한 설계는 ${saved.versions.length}개예요. 내 정보에서 되돌릴 수 있어요.`}
          {said === "cleared" && "지금 학기 뒤를 비웠어요. 비우기 전 설계는 내 정보의 저장한 설계에 남아 있어요."}
        </p>
      </Card>

      <Card title="이수 계획표" sub={`한 학기에 ${app.capOf(saved.current)}학점까지 담을 수 있어요`}>
        <ul className="notes">
          <li>
            <b>고치기</b> : 학기 상자의 「고치기」를 켜면 과목을 다른 학기로 옮기거나 뺄 수 있어요.
          </li>
          <li>
            <b>자유 선택</b> : 과목을 정하지 않고 학점만 잡아 두는 줄이에요. 「고치기」를 켜면 늘리고 줄일 수 있어요.
          </li>
          <li>
            <b>지난 학기</b> : 들은 과목은 성적 조회 표를 붙여 넣어 한 번에 담을 수 있어요. <a href="#/import">지난 학기 과목 담기</a>
          </li>
          <li>
            <b>이수구분</b> :{" "}
            {ORDER.map((category, i) => (
              <Fragment key={category}>
                {i > 0 && " · "}
                <span className="rm-nb">
                  {SHORT[category]}({category})
                </span>
              </Fragment>
            ))}
          </li>
        </ul>

        <div className="rm-grid">
          {columns.map((col) => (
            <section key={col.key} className={`rm-year ${col.key === "extra" ? "rm-year--extra" : ""}`} aria-labelledby={`rm-year-${col.key}`}>
              <h3 id={`rm-year-${col.key}`} className="rm-year__head">
                {col.title} <small>{col.semesters.reduce((acc, i) => acc + app.creditsOf(i), 0)}학점</small>
              </h3>
              {col.semesters.map((i) => (
                <Term
                  key={i}
                  app={app}
                  index={i}
                  alert={alert?.semester === i ? alert.text : null}
                  onAlert={(text) => setAlert(text ? { semester: i, text } : null)}
                  onPick={(el) => {
                    opener.current = el;
                    setAlert(null);
                    setPick(i);
                  }}
                />
              ))}
            </section>
          ))}
        </div>

        <div className="rm-extra">
          <button type="button" className="btn" disabled={extra >= MAX_EXTRA} onClick={app.addSemester}>
            초과학기 추가
          </button>
          <button type="button" className="btn" disabled={extra === 0 || !lastEmpty} onClick={app.removeLastSemester}>
            마지막 초과학기 빼기
          </button>
          <p>
            초과학기는 {MAX_EXTRA}개까지 추가할 수 있어요.{extra > 0 && ` 지금 ${extra}개예요.`}
            {extra > 0 && !lastEmpty && " 마지막 초과학기를 비워야 뺄 수 있어요."}
          </p>
        </div>
      </Card>

      <Card title="학점 합계">
        <div className="stats">
          <Stat label="들은 학점" value={done} unit="학점" sub="지금 학기 전까지" />
          <Stat label="이번 학기" value={now} unit="학점" sub={`${labelOf(saved.current)} 수강 중`} />
          <Stat label="계획 학점" value={planned} unit="학점" sub="지금 학기 뒤" />
          <Stat label="합계" value={total} unit={`/ ${need}학점`} sub={total >= need ? "졸업학점을 채워요" : `${need - total}학점을 더 담아야 해요`} />
        </div>
      </Card>

      <Card title="졸업요건 충족 현황" sub={`${requirementVersion(student.entryYear)} 기준`}>
        <ReqTable caption="졸업요건별 기준과 취득 학점과 계획 포함 학점과 판정" rows={reqRows} />
        <ul className="notes">
          <li>
            <b>취득</b> : 지금 학기({labelOf(saved.current)})에 담은 과목과 자유 선택 학점까지 들었다고 보고 센 값이에요.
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
          {!student.track2 && (
            <li>
              <b>제2트랙</b> : 아직 없어서 표에 제2트랙 전공 줄이 없어요. 트랙 비교에서 후보를 견줘 볼 수 있어요.
            </li>
          )}
        </ul>
      </Card>

      <Notice>앞으로도 2026학년도와 같은 학기에 과목이 열린다고 봤어요. 선수과목 자료가 없어서 권장 학년만 표시해요.</Notice>

      {picking !== null && <Picker key={picking} app={app} semester={picking} onClose={closePick} />}
    </>
  );
}
