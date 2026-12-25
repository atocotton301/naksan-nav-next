// 학업계획. 학년 열 안에 학기 상자를 두고 과목을 담고 옮긴다.
// 본보기: 중앙대 학업계획수립(학년 열, 학기 상자, 맨 위 한 문장, 과목 옮기기), 아주대 교육과정 로드맵(학기 칸 격자, 초과 칸, 아래 학점 띠).
// 숫자는 모두 store가 준 값이다. 여기서는 빼기와 더하기만 한다.
import "./roadmap.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { go } from "../App";
import { normName } from "../data/hansung";
import { isMet, type Progress, type RequirementStatus, type TrackProgress } from "../lib/requirements";
import { MAX_EXTRA, REGULAR, useApp, type App } from "../state/store";
import type { Category, Course } from "../types";
import { Bar, BarLegend, Card, CatTag, countsAs, Empty, Notice, Seg, Stat } from "../ui/kit";

const ORDER: Category[] = ["전공기초", "전공필수", "전공선택", "필수교양", "선택필수교양", "일반선택"];
const rank = (category: Category) => ORDER.indexOf(category);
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
 * 대시보드의 「부족한 요건」과 같은 묶음으로 센다 (필수교양은 한 줄, 제2트랙이 없으면 제2트랙 전공 한 줄). 그래야 두 화면의 개수가 같다.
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

/** 학기 상자 하나 */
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
  const label = labelOf(index);
  const cal = app.calOf(index);
  const list = app.coursesOf(index);
  const credits = app.creditsOf(index);
  const cap = app.capOf(index);
  const free = saved.plans[index]?.free ?? 0;
  const stage: Stage = index < saved.current ? "done" : index === saved.current ? "now" : "plan";
  const counts = ORDER.map((category) => ({ category, n: list.filter((c) => c.category === category).length })).filter((x) => x.n > 0);
  const targets = saved.plans.map((_, i) => i).filter((i) => i !== index);
  const titleId = `rm-term-${index}`;

  return (
    <article className={`rm-term ${stage === "now" ? "is-now" : ""}`} aria-labelledby={titleId}>
      <header className="rm-term__head">
        <h4 id={titleId}>{label}</h4>
        <span className={`badge ${STAGE[stage].badge}`}>{STAGE[stage].label}</span>
        <b className={`rm-term__credits ${credits > cap ? "is-over" : ""}`}>
          {credits}/{cap}학점{credits > cap && " · 한도 초과"}
        </b>
        <span className="rm-term__cal">
          {cal.year}년 {cal.term}학기
        </span>
      </header>

      {counts.length > 0 && (
        <ul className="rm-term__cats" aria-label={`${label} 이수구분별 과목 수`}>
          {counts.map((x) => (
            <li key={x.category}>
              <CatTag category={x.category} short />
              <b>{x.n}</b>
            </li>
          ))}
        </ul>
      )}

      {alert && (
        <p className="rm-alert" role="alert">
          {alert}
        </p>
      )}

      {list.length === 0 ? (
        <p className="rm-term__none">아직 담은 과목이 없어요.</p>
      ) : (
        <ul className="rm-term__list">
          {list.map((c) => (
            <li key={c.id} className="rm-course">
              <span className="rm-course__main">
                <CatTag category={c.category} short />
                <span className="rm-course__name">
                  {c.name}
                  {c.source === "sample" && <span className="badge">예시</span>}
                  {c.trackSlot === 2 && <small>제2트랙</small>}
                </span>
              </span>
              <span className="rm-course__meta">{c.credits}학점</span>
              <span className="rm-course__acts">
                <select
                  className="rm-move"
                  aria-label={`${c.name} 옮기기`}
                  value=""
                  onChange={(e) => {
                    if (e.target.value === "") return;
                    onAlert(app.moveCourse(c.id, index, Number(e.target.value)));
                  }}
                >
                  <option value="">옮기기</option>
                  {targets.map((i) => (
                    <option key={i} value={i}>
                      {labelOf(i)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="rm-sq"
                  aria-label={`${c.name} 빼기`}
                  onClick={() => {
                    app.removeCourse(index, c.id);
                    onAlert(null);
                  }}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="rm-free">
        <p className="rm-free__text">
          <b>자유 선택 {free}학점</b>
          <small>과목을 정하지 않고 학점만 잡아 둬요</small>
        </p>
        <span className="rm-free__step">
          <button
            type="button"
            className="rm-sq"
            aria-label={`${label} 자유 선택 1학점 줄이기`}
            disabled={free <= 0}
            onClick={() => {
              app.setFree(index, free - 1);
              onAlert(null);
            }}
          >
            <span aria-hidden="true">−</span>
          </button>
          <button
            type="button"
            className="rm-sq"
            aria-label={`${label} 자유 선택 1학점 늘리기`}
            disabled={credits >= cap}
            onClick={() => {
              app.setFree(index, free + 1);
              onAlert(null);
            }}
          >
            <span aria-hidden="true">+</span>
          </button>
        </span>
      </div>

      <button type="button" className="btn btn--sm btn--block rm-term__add" aria-label={`${label}에 과목 담기`} onClick={(e) => onPick(e.currentTarget)}>
        + 과목 담기
      </button>
    </article>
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
              {cal.year}년 {cal.term}학기에 열리는 과목만 보여요
            </p>
          </div>
          <button type="button" className="btn btn--sm" onClick={onClose}>
            닫기
          </button>
        </header>

        <div className="rm-pick__tools">
          <label className="field">
            과목 이름
            <input ref={search} type="text" enterKeyHint="search" autoComplete="off" placeholder="과목 이름으로 찾기" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className="rm-pick__seg">
            <Seg label="과목 거르기" value={scope} options={scopes} onChange={setScope} />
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
            <p className="rm-alert" role="alert">
              {alert}
            </p>
          )}
          <p className="rm-said" role="status">
            {said}
          </p>
        </div>

        <div className="rm-pick__list" ref={listBox} tabIndex={-1} role="region" aria-label="과목 목록">
          {shown.length === 0 ? (
            <Empty title="맞는 과목이 없어요">
              <p>검색어를 줄이거나 다른 거르기 칸을 눌러 보세요.</p>
            </Empty>
          ) : (
            <ul>
              {shown.map((c) => (
                <li key={c.id} className="rm-pick__row">
                  <div>
                    <span className="rm-pick__name">
                      <CatTag category={c.category} short />
                      <span>{c.name}</span>
                    </span>
                    <small>
                      {c.credits}학점 · {countsAs(c)}
                      {c.grade > 0 && ` · 권장 ${c.grade}학년`}
                      {c.source === "sample" && " · 예시 과목"}
                    </small>
                  </div>
                  <button type="button" className="btn btn--sm" aria-label={`${c.name} 담기`} onClick={() => add(c)}>
                    담기
                  </button>
                </li>
              ))}
            </ul>
          )}
          {more > 0 && <p className="muted rm-pick__more">{more}개 더 있어요. 검색으로 좁혀 주세요.</p>}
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

  // 학점 띠. 들은 학점, 이번 학기, 계획, 합계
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

  return (
    <>
      <Card accent>
        <div className="rm-lead">
          <h2>{left > 0 ? `졸업까지 ${left}학점 남았어요.` : "졸업학점을 다 채웠어요."}</h2>
          <p>
            지금 학기({labelOf(saved.current)})까지 {statusNow.totalCredits.have}학점을 들은 것으로 셌어요. 졸업학점은 {need}학점이에요.
          </p>
        </div>

        {lack.length === 0 ? (
          <p className="rm-planline">
            <span className="badge badge--ok">
              <span aria-hidden="true">○</span> 계획 기준
            </span>
            {app.lastPlanned >= 0 ? `계획대로 들으면 ${app.gradOf(app.lastPlanned)}에 교과 졸업요건을 채워요.` : "교과 졸업요건을 채워요."}
          </p>
        ) : (
          <>
            <p className="rm-planline">
              <span className="badge badge--warn">
                <span aria-hidden="true">△</span> 계획 기준
              </span>
              계획대로 들어도 요건 {lack.length}개가 모자라요.
            </p>
            <ul className="rm-lack" aria-label="모자란 요건">
              {lack.map((x) => (
                <li key={x.label}>
                  {x.label}{" "}
                  <b>
                    {x.short}
                    {x.unit}
                  </b>
                </li>
              ))}
            </ul>
          </>
        )}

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
          <div id="rm-clear" className="rm-confirm" role="group" aria-label="지금 학기 뒤 비우기 확인">
            {canClear ? (
              <>
                <p>
                  {labelOf(saved.current + 1)}부터 담은 과목 {afterCourses}개와 자유 선택 {afterFree}학점을 비워요.
                  {extra > 0 && " 초과학기 칸도 함께 없어져요."} 비우기 전 설계는 버전으로 남아요.
                </p>
                <div>
                  <button
                    type="button"
                    className="btn btn--primary"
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
                <div>
                  <button type="button" className="btn" onClick={() => setAsking(false)}>
                    닫기
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <p className="rm-said" role="status">
          {said === "saved" && `지금 설계를 저장했어요. 저장한 설계는 ${saved.versions.length}개예요. 내 정보에서 되돌릴 수 있어요.`}
          {said === "cleared" && "지금 학기 뒤를 비웠어요. 비우기 전 설계는 내 정보의 저장한 설계에 남아 있어요."}
        </p>
      </Card>

      <section className="rm-board" aria-labelledby="rm-board-title">
        <header className="rm-board__head">
          <h2 id="rm-board-title">학기별 로드맵</h2>
          <p>과목 줄의 옮기기로 다른 학기로 보내요. 한 학기에 {app.capOf(saved.current)}학점까지 담을 수 있어요.</p>
        </header>
        <div className={`rm-grid ${extra > 0 ? "has-extra" : ""}`}>
          {columns.map((col) => (
            <section key={col.key} className="rm-year" aria-labelledby={`rm-year-${col.key}`}>
              <h3 id={`rm-year-${col.key}`}>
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
      </section>

      <section className="rm-sum" aria-label="학점 합계">
        <Stat label="들은 학점" value={done} unit="학점" sub="지금 학기 전까지" />
        <Stat label="이번 학기" value={now} unit="학점" sub={`${labelOf(saved.current)} 수강 중`} />
        <Stat label="계획 학점" value={planned} unit="학점" sub="지금 학기 뒤" />
        <Stat label="합계" value={total} unit={`/ ${need}학점`} sub={total >= need ? "졸업학점을 채워요" : `${need - total}학점을 더 담아야 해요`} />
      </section>

      <div className="rm-extra">
        <button type="button" className="btn" disabled={extra >= MAX_EXTRA} onClick={app.addSemester}>
          + 초과학기 추가
        </button>
        <button type="button" className="btn" disabled={extra === 0 || !lastEmpty} onClick={app.removeLastSemester}>
          마지막 초과학기 빼기
        </button>
        <p>
          초과학기는 {MAX_EXTRA}개까지 추가할 수 있어요.{extra > 0 && ` 지금 ${extra}개예요.`}
          {extra > 0 && !lastEmpty && " 마지막 초과학기를 비워야 뺄 수 있어요."}
        </p>
      </div>

      <Card title="졸업요건 요약" sub="교과 요건만 셌어요. 비교과 포인트는 빠져 있어요.">
        <div className="rm-req">
          <Bar label={`제1트랙 합계 (${student.track1.track.name})`} now={statusNow.track1.total.have} plan={statusPlan.track1.total.have} need={statusPlan.track1.total.need} />
          {statusNow.track2 && statusPlan.track2 && student.track2 && (
            <Bar label={`제2트랙 합계 (${student.track2.track.name})`} now={statusNow.track2.total.have} plan={statusPlan.track2.total.have} need={statusPlan.track2.total.need} />
          )}
          <Bar label="필수교양" now={statusNow.liberalBasicTotal.have} plan={statusPlan.liberalBasicTotal.have} need={statusPlan.liberalBasicTotal.need} />
          {statusPlan.areaCredits.need > 0 && (
            <Bar label="선택필수교양 학점" now={statusNow.areaCredits.have} plan={statusPlan.areaCredits.have} need={statusPlan.areaCredits.need} />
          )}
          <Bar label="졸업학점" now={statusNow.totalCredits.have} plan={total} need={need} />
        </div>
        <BarLegend />
        {!student.track2 && <p className="muted">제2트랙이 아직 없어요. 트랙 비교에서 후보를 견줘 볼 수 있어요.</p>}
      </Card>

      <Notice>앞으로도 2026학년도와 같은 학기에 과목이 열린다고 봤어요. 선수과목 자료가 없어서 권장 학년만 표시해요.</Notice>

      {picking !== null && <Picker key={picking} app={app} semester={picking} onClose={closePick} />}
    </>
  );
}
