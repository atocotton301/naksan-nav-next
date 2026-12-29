// 학업계획의 학기 칸, 요건 막대 줄, 인쇄용 표.
// 학기 칸과 과목 줄의 모양은 공용 부품(SemBox, CourseRow)이다. 여기서는 그 안에 무엇을 넣을지만 정한다.
import { useEffect, useRef } from "react";
import { catOf, CATS, stateTotals, TERM_STATE_LABEL, type CreditSplit, type RequirementItem, type TermDatum, type YearDatum } from "../lib/chartData";
import type { App } from "../state/store";
import { SplitBar } from "../ui/charts";
import { Icon } from "../ui/icons";
import { Button, CourseRow, SemBox } from "../ui/kit";
import { blockOf, Glyph, offTerm } from "./roadmap-bits";

/** 과목이 없는 학기에 적는 말. 지금 학기는 학업 현황의 「이번 학기 수강 과목」과 같은 말을 쓴다. 화면의 학기 칸과 인쇄용 표가 같이 쓴다 */
const emptyText = (state: TermDatum["state"]) => (state === "done" ? "이수 과목 없음" : state === "now" ? "수강 과목 없음" : "배정 과목 없음");

/* ───────── 학기 칸 ───────── */

/**
 * 학기 칸 하나. 머리에 학기 이름, 달력 학기(지금 학기부터), 상태, 「17 / 18」, 이수구분별 과목 수를 둔다.
 * 경고(한도 초과, 그 학기에 열리지 않는 과목)는 머리와 과목 줄 안의 작은 기호와 글자로 적는다.
 * editing이면 과목 줄의 학점 옆에 옮길 학기가, 줄 끝에 둥근 빼기 버튼이 나온다. 자유 선택 줄에는 학점을 줄이고 늘리는 버튼이 나온다.
 */
export function Term({
  app,
  t,
  editing,
  narrow,
  alert,
  onAlert,
  onMoved,
  onPick,
}: {
  app: App;
  t: TermDatum;
  editing: boolean;
  /** 핸드폰 폭이면 접을 수 있고 지난 학기는 접어 둔다 */
  narrow: boolean;
  /** 옮기지 못한 과목과 그 까닭 */
  alert: { courseId: string; text: string } | null;
  onAlert: (alert: { courseId: string; text: string } | null) => void;
  /** 과목을 빼거나 옮긴 뒤 읽어 줄 글 */
  onMoved: (text: string) => void;
  /** season이면 그 학기 뒤의 계절학기에 담는다 */
  onPick: (opener: HTMLElement, season?: boolean) => void;
}) {
  const rows = useRef<HTMLUListElement>(null);
  const addBtn = useRef<HTMLButtonElement>(null);
  // 과목을 빼거나 옮기면 누른 단추가 사라진다. 같은 자리의 다음 과목, 없으면 「과목 담기」로 초점을 옮긴다
  const refocus = useRef<{ at: number; to: string } | null>(null);
  useEffect(() => {
    if (!refocus.current) return;
    const { at, to } = refocus.current;
    refocus.current = null;
    const left = rows.current?.querySelectorAll<HTMLElement>(to) ?? [];
    (left[Math.min(at, left.length - 1)] ?? addBtn.current)?.focus({ preventScroll: true });
  });
  const { saved, labelOf } = app;
  const list = app.coursesOf(t.index);
  const targets = saved.plans.map((_, i) => i).filter((i) => i !== t.index);
  const empty = list.length === 0 && t.free === 0;
  const over = t.total > t.cap;
  const closed = list.filter((c) => offTerm(app, t.index, c)).length;
  const showFree = t.free > 0 || editing;
  const aggs = CATS.filter((c) => t.counts[c.key] > 0);
  const add = (
    <>
      <Icon name="add" />
      과목 담기
    </>
  );

  return (
    <SemBox
      as="h4"
      name={t.label}
      badge={
        <>
          {/* 지난 학기의 달력은 적지 않는다. 휴학이 끼면 알 수 없다 */}
          {t.state !== "done" && <small>{t.calText}</small>}
          {t.state === "now" ? <span className="chip-now">수강 중</span> : <small>{TERM_STATE_LABEL[t.state]}</small>}
          {/* 접어 둔 줄에만 보인다 (roadmap.css) */}
          <small className="rm-n">{t.courseCount}과목</small>
          {over && (
            <small className="rm-warn">
              <Icon name="alert" />
              한도 초과
            </small>
          )}
          {closed > 0 && (
            <small className="rm-warn">
              <Icon name="alert" />
              미개설 {closed}과목
            </small>
          )}
        </>
      }
      credit={
        <>
          <b className={over ? "rm-over" : undefined}>{t.total}</b> / {t.cap}
          <span className="sr">학점</span>
        </>
      }
      agg={
        aggs.length > 0
          ? aggs.map((c) => (
              <span key={c.key}>
                <i className={`dot dot--${c.key}`} />
                {c.short} {t.counts[c.key]}과목
              </span>
            ))
          : undefined
      }
      tone={t.state === "now" ? "now" : t.extra ? "extra" : undefined}
      className={[t.state === "plan" && "rm-todo", t.extra && "rm-x"].filter(Boolean).join(" ")}
      foldable={narrow}
      defaultOpen={t.state !== "done" || empty}
      foot={
        // 한도까지 찬 학기에는 더 담을 수 없다. 빈 학기는 본문에 버튼이 있다.
        (!empty || editing) && t.total < t.cap ? (
          <button ref={addBtn} type="button" className="rm-add" aria-label={`${t.label}에 과목 담기`} onClick={(e) => onPick(e.currentTarget)}>
            {add}
          </button>
        ) : undefined
      }
    >
      {empty && !editing ? (
        <div className="sem__empty">
          <p>{emptyText(t.state)}</p>
          <div className="rm-acts">
            {/* 자동 설계는 지금 학기부터 정규 학기까지 채운다 */}
            {t.state !== "done" && !t.extra && (
              <Button variant="soft" size="sm" icon="route" href="#/auto">
                자동 설계
              </Button>
            )}
            <button type="button" className="btn btn--sm" aria-label={`${t.label}에 과목 담기`} onClick={(e) => onPick(e.currentTarget)}>
              {add}
            </button>
          </div>
        </div>
      ) : (
        <ul className="sem__list" ref={rows}>
          {list.map((c, at) => {
            const off = offTerm(app, t.index, c);
            const failed = alert?.courseId === c.id ? alert.text : null;
            return (
              <CourseRow
                key={c.id}
                category={c.category}
                name={c.name}
                credits={c.credits}
                badges={
                  // 이름과 작은 글 사이에 빈칸을 둔다. 없으면 화면 낭독기가 「자료구조제2트랙」으로 붙여 읽는다.
                  <>
                    {c.trackSlot === 2 && <> <small>제2트랙</small></>}
                    {c.source === "sample" && <> <span className="badge">예시</span></>}
                    {off && (
                      <>
                        {" "}
                        <small className="rm-warn">
                          <Icon name="alert" />
                          {c.term}학기만 개설
                        </small>
                      </>
                    )}
                  </>
                }
                sub={
                  failed && (
                    <span className="rm-fail" role="alert">
                      {failed}
                    </span>
                  )
                }
                actions={
                  editing && (
                    <>
                      {/* 고르기는 작은 글 위에 투명하게 겹친다. 고르기의 글자가 16px보다 작으면 아이폰이 화면을 확대한다 */}
                      <span className="rm-move">
                        <span aria-hidden="true">옮길 학기</span>
                        <Icon name="down" />
                        <select
                          aria-label={`${c.name} 옮길 학기`}
                          value=""
                          onChange={(e) => {
                            if (e.target.value === "") return;
                            const to = Number(e.target.value);
                            const why = app.moveCourse(c.id, t.index, to);
                            onAlert(why ? { courseId: c.id, text: why } : null);
                            if (why) return;
                            refocus.current = { at, to: ".rm-move select" };
                            onMoved(`${c.name} 과목을 ${labelOf(to)}로 옮겼습니다.`);
                          }}
                        >
                          <option value="">옮길 학기</option>
                          {targets.map((i) => {
                            const why = blockOf(app, i, c);
                            return (
                              <option key={i} value={i} disabled={why !== null}>
                                {labelOf(i)}
                                {why && ` (${why})`}
                              </option>
                            );
                          })}
                        </select>
                      </span>
                      <button
                        type="button"
                        className="rm-round rm-del"
                        aria-label={`${c.name} 빼기`}
                        onClick={() => {
                          app.removeCourse(t.index, c.id);
                          onAlert(null);
                          refocus.current = { at, to: ".rm-del" };
                          onMoved(`${c.name} 과목을 뺐습니다.`);
                        }}
                      >
                        <Glyph name="minus" />
                      </button>
                    </>
                  )
                }
              />
            );
          })}
          {showFree && (
            <CourseRow
              category="일반선택"
              name="자유 선택"
              credits={t.free}
              badges={<> <small>과목 미지정</small></>}
              actions={
                editing && (
                  <span className="rm-step">
                    <button
                      type="button"
                      className="rm-round"
                      aria-label={`${t.label} 자유 선택 1학점 줄이기`}
                      disabled={t.free <= 0}
                      onClick={() => {
                        app.setFree(t.index, t.free - 1);
                        onAlert(null);
                      }}
                    >
                      <Glyph name="minus" />
                    </button>
                    <button
                      type="button"
                      className="rm-round"
                      aria-label={`${t.label} 자유 선택 1학점 늘리기`}
                      disabled={t.total >= t.cap}
                      onClick={() => {
                        app.setFree(t.index, t.free + 1);
                        onAlert(null);
                      }}
                    >
                      <Icon name="add" />
                    </button>
                  </span>
                )
              }
            />
          )}
        </ul>
      )}
    </SemBox>
  );
}

/* ───────── 요건 막대 줄 ───────── */

/**
 * 요건 막대 줄. 학업 현황의 요건 막대(charts의 Meters)와 같은 줄에 판정 글자를 더한 것이다.
 * 판정: 취득으로 채웠으면 「충족」, 계획을 다 들어야 채워지면 「계획 충족」, 계획으로도 모자라면 「N학점 부족」.
 */
export function ReqMeters({ items }: { items: RequirementItem[] }) {
  return (
    <div className="meters" role="list">
      {items.map((it) => {
        const isTrack = it.group === "track1" || it.group === "track2";
        const name = it.sub || !isTrack ? it.label : `${it.groupLabel} 전공`;
        const tail = it.unit === "개" ? "개" : "";
        const text = `${it.fullLabel} ${it.need}${it.unit} 가운데 이수 ${it.done}, 수강 중 ${it.now}, 계획 ${it.plan}${it.lack > 0 ? `, 부족 ${it.lack}` : ""}`;
        return (
          <div key={it.key} className={`meter ${it.sub ? "meter--sub" : ""}`} role="listitem">
            <span className="meter__name">
              {name}
              {!it.sub && isTrack && it.groupNote && <> <small>{it.groupNote}</small></>}
            </span>
            <SplitBar split={it} label={text} />
            <span className="meter__num">
              <b>{it.have}</b>
              {it.plan > 0 && <i>+{it.plan}</i>} / {it.need}
              {tail}
            </span>
            {it.verdict === "met" ? (
              <span className="rm-v rm-v--ok">
                <Icon name="check" />
                충족
              </span>
            ) : it.verdict === "planned" ? (
              <span className="rm-v rm-v--plan">계획 충족</span>
            ) : (
              <span className="rm-v rm-v--lack">
                {it.lack}
                {it.unit} 부족
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ───────── 인쇄용 표 ───────── */

/**
 * 인쇄할 때만 보이는 표. 행이 학년이고 열이 1학기와 2학기다 (학과 홈페이지의 교육과정표와 같은 꼴).
 * 초과학기는 맨 아래에 두 칸씩 놓는다. 숫자는 화면의 보드와 같은 TermDatum에서 온다.
 */
export function Sheet({ app, years, terms, split }: { app: App; years: YearDatum[]; terms: TermDatum[]; split: CreditSplit }) {
  const sums = stateTotals(terms);
  const total = terms.reduce((acc, t) => acc + t.total, 0);
  const rows = years.flatMap((y) =>
    y.extra
      ? Array.from({ length: Math.ceil(y.terms.length / 2) }, (_, k) => ({ key: `${y.key}-${k}`, title: y.title, sub: "", pair: y.terms.slice(k * 2, k * 2 + 2) }))
      : [{ key: y.key, title: y.title, sub: `${y.total} / ${y.cap}학점`, pair: y.terms }],
  );
  const cell = (t: TermDatum | undefined, key: number) => {
    if (!t) return <td key={key} />;
    const list = app.coursesOf(t.index);
    return (
      <td key={key}>
        <p className="rm-sheet__hd">
          <b>{t.label}</b>
          <span>{t.state === "done" ? TERM_STATE_LABEL.done : `${t.calText} ${TERM_STATE_LABEL[t.state]}`}</span>
          <span className="num">
            {t.total > t.cap && "한도 초과 "}
            {t.total} / {t.cap}학점
          </span>
        </p>
        {list.length === 0 && t.free === 0 ? (
          <p className="rm-sheet__none">{emptyText(t.state)}</p>
        ) : (
          <ul>
            {list.map((c) => (
              <li key={c.id}>
                <b>{catOf(c.category).short}</b>
                <span>
                  {c.name}
                  {c.trackSlot === 2 && " (제2트랙)"}
                  {offTerm(app, t.index, c) && ` (${c.term}학기만 개설)`}
                </span>
                <span className="num">{c.credits}</span>
              </li>
            ))}
            {t.free > 0 && (
              <li>
                <b>일선</b>
                <span>자유 선택 (과목 미지정)</span>
                <span className="num">{t.free}</span>
              </li>
            )}
          </ul>
        )}
      </td>
    );
  };
  return (
    <table className="tbl rm-sheet">
      <caption className="sr">학년별 학기별 과목 배치</caption>
      <thead>
        <tr>
          <th scope="col">학년</th>
          <th scope="col">1학기</th>
          <th scope="col">2학기</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <th scope="row">
              {r.title}
              {r.sub && <small>{r.sub}</small>}
            </th>
            {cell(r.pair[0], 0)}
            {cell(r.pair[1], 1)}
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">합계</th>
          <td colSpan={2}>
            <span className="rm-sheet__sum">
              <span>이수 {sums.done}학점</span>
              <span>수강 중 {sums.now}학점</span>
              <span>계획 {sums.plan}학점</span>
              <span>
                배정 {total} / {split.need}학점
              </span>
            </span>
          </td>
        </tr>
      </tfoot>
    </table>
  );
}
