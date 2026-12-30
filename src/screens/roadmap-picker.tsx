// 과목 담기 창. 넓은 화면에서는 오른쪽에 뜨는 카드이고 핸드폰에서는 아래에서 올라온 판처럼 화면을 거의 다 쓴다.
// 위에는 찾기와 구분 탭, 가운데는 과목 목록, 아래에는 그 학기의 신청 학점 막대와 닫는 버튼이 늘 보인다.
// 목록에 없는 과목은 「직접 입력」 양식(own-course)으로 적는다. 교환학생 학기에는 본교 과목이 없어서 양식만 연다.
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { normName } from "../data/hansung";
import type { TermDatum } from "../lib/chartData";
import { AWAY_LABEL, idsOf, isOwn, SEASON_MAX } from "../lib/termPlan";
import { capNote } from "../lib/termRules";
import type { App, OwnCourse } from "../state/store";
import type { Category, Course } from "../types";
import { LoadBar } from "../ui/charts";
import { Icon } from "../ui/icons";
import { Button, countsAs, CourseRow, Empty, Note, Tabs, useNarrow } from "../ui/kit";
import { OwnForm, type OwnDraft } from "./own-course";
import { blockOf, CapPick, Glyph, PICK_ORDER, topCap } from "./roadmap-bits";

const rank = (category: Category) => PICK_ORDER.indexOf(category);
/** 한 번에 보이는 과목 수. 「더 보기」로 이만큼씩 늘린다 */
const PAGE = 40;

type Scope = "all" | "t1" | "t2" | "lib" | "gen";
const inScope = (c: Course, scope: Scope) =>
  scope === "all" ||
  (scope === "t1" && c.trackSlot === 1) ||
  (scope === "t2" && c.trackSlot === 2) ||
  (scope === "lib" && (c.category === "필수교양" || c.category === "선택필수교양")) ||
  (scope === "gen" && c.category === "일반선택");
/** 고른 탭에서 「직접 입력」으로 넘어갈 때 미리 골라 둘 값 */
const DRAFT: Record<Scope, Omit<OwnDraft, "name">> = {
  all: {},
  t1: { category: "전공선택", slot: 1 },
  t2: { category: "전공선택", slot: 2 },
  lib: { category: "선택필수교양" },
  gen: { category: "일반선택" },
};

export function Picker({ app, term, season, onClose }: { app: App; term: TermDatum; season: boolean; onClose: () => void }) {
  const { saved, courses, byId, student } = app;
  const { index } = term;
  const narrow = useNarrow();
  // 지난 학기는 실제로 들은 기록이라 개설 학기를 따지지 않는다 (스토어도 지난 학기에는 따지지 않는다). 지금 학기부터는 그 학기에 열리는 과목만 보인다.
  const past = term.state === "done";
  const abroad = !season && term.away?.kind === "exchange";
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [count, setCount] = useState(PAGE);
  const [alert, setAlert] = useState<string | null>(null);
  /** 직접 입력 양식을 열었으면 미리 채울 값 */
  const [draft, setDraft] = useState<OwnDraft | null>(abroad ? { name: "" } : null);
  /** 방금 한 일. 바로 되돌릴 수 있다 */
  const [last, setLast] = useState<{ text: string; undoName: string; undo: (app: App) => void } | null>(null);
  const box = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listBox = useRef<HTMLDivElement>(null);
  const live = useRef(app);
  live.current = app;

  // 열리면 뒤 화면이 같이 구르지 않게 한다. 핸드폰에서는 자판이 목록을 가리지 않게 찾기 칸 대신 창에 초점을 둔다.
  useEffect(() => {
    const el = box.current;
    if (el && !el.open) el.showModal();
    (narrow ? el : el?.querySelector<HTMLElement>("input"))?.focus();
    const { overflow, paddingRight } = document.body.style;
    const gap = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    if (gap > 0) document.body.style.paddingRight = `${gap}px`;
    return () => {
      document.body.style.overflow = overflow;
      document.body.style.paddingRight = paddingRight;
    };
    // 열릴 때 한 번만 한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 아직 어느 학기에도 놓지 않은 과목 (이름 기준). 계절학기에 무엇이 열리는지는 자료가 없어서 모두 보인다
  const offered = useMemo(() => {
    const placed = new Set(saved.plans.flatMap(idsOf).map((id) => normName(byId.get(id)?.name ?? "")));
    return courses
      .filter((c) => (past || c.open !== false) && (past || season || !c.term || c.term === term.term) && !placed.has(normName(c.name)))
      .sort((a, b) => rank(a.category) - rank(b.category) || a.grade - b.grade || a.name.localeCompare(b.name, "ko"));
  }, [courses, byId, saved.plans, past, season, term.term]);

  const key = normName(query).toLowerCase();
  const found = offered.filter((c) => inScope(c, scope) && (!key || normName(c.name).toLowerCase().includes(key)));
  const shown = found.slice(0, count);

  /** 이 창에 담은 학점과 담을 수 있는 학점의 끝 */
  const load = season ? (term.season?.credits ?? 0) : term.load;
  const max = season ? SEASON_MAX : app.limitOf(index);
  const left = Math.max(0, max - load);
  /** 신청 한도를 바꿀 수 있는 학기 */
  const capped = !past && !season && !abroad;
  const top = topCap(app, index);
  const note = capped ? capNote(app, index) : null;

  /** 담은 과목은 이름으로 다시 찾는다. 직접 적은 과목의 id는 스토어가 정한다 */
  const didAdd = (name: string, back?: (now: App) => void) =>
    setLast({
      text: `${name} 담음`,
      undoName: `${name} 담기 취소`,
      undo: (now) => {
        const c = now.coursesOf(index).find((x) => normName(x.name) === normName(name));
        if (c) now.removeCourse(index, c.id);
        back?.(now);
      },
    });
  const add = (c: Course) => {
    const why = app.addCourse(index, c.id, season);
    setAlert(why);
    if (why) return setLast(null);
    didAdd(c.name);
    // 담은 줄은 목록에서 사라진다. 초점이 창 밖으로 나가지 않게 목록에 둔다.
    listBox.current?.focus();
  };
  const addOwn = (input: OwnCourse, cut: number) => {
    const away = term.away;
    const back = cut > 0 && away ? () => live.current.setAway([index], away) : undefined;
    // 인정 예정 학점에서 먼저 빼야 그 자리에 과목이 들어간다. 담지 못하면 되돌린다
    if (back && away) flushSync(() => app.setAway([index], { ...away, credits: away.credits - cut }));
    const why = live.current.addOwn(index, input, season);
    if (why) back?.();
    else didAdd(input.name.trim(), back);
    if (!why && !abroad) closeDraft();
    return why;
  };
  const openDraft = () => {
    setAlert(null);
    setLast(null);
    setDraft({ name: query.trim(), ...(scope === "t1" && !student.track1 ? {} : DRAFT[scope]) });
  };
  const closeDraft = () => {
    flushSync(() => setDraft(null));
    listBox.current?.focus();
  };

  const scopes: { value: Scope; label: string }[] = [
    { value: "all", label: "전체" },
    { value: "t1", label: student.track1 ? "제1트랙" : "전공기초" },
    ...(student.track2 ? [{ value: "t2" as const, label: "제2트랙" }] : []),
    { value: "lib", label: "교양" },
    { value: "gen", label: "일반선택" },
  ];
  const name = season && term.season ? `${term.label} ${term.season.name}` : term.label;
  const title = abroad ? `${name} 인정 과목 입력` : draft ? `${name} 직접 입력` : `${name} 과목 담기`;
  const sub = abroad ? AWAY_LABEL.exchange : season ? "개설 과목은 학기마다 학교 공지로 확인합니다." : past ? "이수 학기" : `${term.calText}${draft ? "" : " 개설 과목"}`;

  // 남은 학점을 넘어 담지 못하는 과목이 있으면 그 까닭을 목록 위에 한 번만 적는다 (줄마다 되풀이하지 않는다). 신청 한도라면 그 자리에서 늘릴 수 있다.
  const limited = found.some((c) => blockOf(app, index, c, season) === "한도 초과");
  const raise = capped && index > 0 && term.cap < top.cap;
  const limitNote = raise ? top.note : note;
  const limit = (
    <div className="rm-limit">
      <p>
        <b>{left > 0 ? `잔여 ${left}학점 초과 과목 담기 불가` : `${past && !season ? "입력 " : season ? "계절학기 " : ""}한도 ${max}학점 도달`}</b>
        {limitNote && <small>{limitNote}</small>}
      </p>
      {raise && (
        <button
          type="button"
          className="btn btn--sm btn--soft"
          onClick={() => {
            const before = term.cap;
            app.setCap(index, top.cap);
            setAlert(null);
            setLast({ text: `신청 한도 ${top.cap}학점으로 변경`, undoName: "신청 한도 변경 취소", undo: (now) => now.setCap(index, before) });
            // 누른 버튼이 사라진다. 초점이 창 밖으로 나가지 않게 목록이나 양식에 둔다
            box.current?.querySelector<HTMLElement>(".rm-pick__list")?.focus();
          }}
        >
          {top.cap}학점으로 늘리기
        </button>
      )}
    </div>
  );
  const said = (
    <p className="said" role="status">
      {last && (
        <>
          <span>{last.text}</span>
          <button
            type="button"
            className="rm-undo"
            aria-label={last.undoName}
            onClick={() => {
              last.undo(app);
              setLast(null);
              box.current?.querySelector<HTMLElement>(".rm-pick__list")?.focus();
            }}
          >
            취소
          </button>
        </>
      )}
    </p>
  );

  return (
    <dialog
      ref={box}
      className="rm-pick"
      aria-label={title}
      tabIndex={-1}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === box.current) box.current?.close();
      }}
    >
      <header className="rm-pick__head">
        <div>
          <h2>{title}</h2>
          <p>{sub}</p>
        </div>
        <button type="button" className="btn btn--icon" aria-label="닫기" onClick={() => box.current?.close()}>
          <Icon name="close" />
        </button>
      </header>

      {draft ? (
        <OwnForm
          app={app}
          draft={draft}
          room={max - load}
          awayCredits={season ? 0 : (term.away?.credits ?? 0)}
          said={said}
          limit={limit}
          backLabel={abroad ? "닫기" : "목록"}
          onBack={abroad ? () => box.current?.close() : closeDraft}
          onAdd={addOwn}
        />
      ) : (
        <>
          <div className="rm-pick__tools">
            <label className="rm-find">
              <span className="sr">과목명 검색</span>
              <Glyph name="search" />
              <input
                ref={search}
                type="text"
                enterKeyHint="search"
                autoComplete="off"
                placeholder="과목명 검색"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setCount(PAGE);
                }}
                onKeyDown={(e) => {
                  // 핸드폰 자판의 「검색」을 누르면 자판을 내려 목록을 보인다.
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
                }}
              />
              {query !== "" && (
                <button
                  type="button"
                  className="rm-find__x"
                  aria-label="검색어 지우기"
                  onClick={() => {
                    setQuery("");
                    setCount(PAGE);
                    search.current?.focus();
                  }}
                >
                  <Icon name="close" />
                </button>
              )}
            </label>
            <Tabs
              label="과목 구분"
              value={scope}
              options={scopes}
              onChange={(value) => {
                setScope(value);
                setCount(PAGE);
              }}
            />
          </div>

          {/* 구르는 목록은 자판으로도 닿아야 한다. 한도에 걸려 담기 버튼이 모두 꺼져 있으면 목록 안에 초점을 받을 것이 없다 */}
          <div className="rm-pick__list" ref={listBox} tabIndex={0} role="region" aria-label="과목 목록">
            {/* 지난 학기와 계절학기에는 목록에 없는 과목이 많아서 직접 입력을 크게 둔다 */}
            {(past || season) && (
              <button type="button" className="rm-write" onClick={openDraft}>
                <Icon name="edit" />
                <span>
                  직접 입력 <small>목록에 없는 과목</small>
                </span>
                <Icon name="right" />
              </button>
            )}
            <p className="rm-pick__count">
              <span>
                과목 <b>{found.length}</b>개
              </span>
              {!past && !season && (
                <button type="button" className="btn btn--sm btn--quiet" onClick={openDraft}>
                  직접 입력
                </button>
              )}
            </p>
            {limited && limit}
            {!limited && note && <Note>{note}</Note>}
            <div className="rm-pick__msg">
              {alert && (
                <p className="error" role="alert">
                  {alert}
                </p>
              )}
              {said}
            </div>
            {shown.length === 0 ? (
              <Empty title={key ? "검색 결과 없음" : "과목 없음"}>
                <Button variant="soft" size="sm" icon="edit" onClick={openDraft}>
                  {key ? "이 이름으로 직접 입력" : "직접 입력"}
                </Button>
              </Empty>
            ) : (
              <ul className="sem__list">
                {shown.map((c) => {
                  const why = blockOf(app, index, c, season);
                  return (
                    <CourseRow
                      key={c.id}
                      category={c.category}
                      name={c.name}
                      credits={c.credits}
                      badges={c.source === "sample" ? <span className="badge">예시</span> : isOwn(c.id) && <span className="badge">직접 입력</span>}
                      sub={[countsAs(c), past && !season && !isOwn(c.id) && (c.term ? `${c.term}학기 개설` : "매 학기 개설"), c.grade > 0 && `${c.grade}학년 권장`].filter(Boolean).join(" · ")}
                      actions={
                        // 담지 못하는 까닭은 목록 위에 한 번 적고 버튼의 이름으로도 읽어 준다.
                        <button type="button" className="btn btn--sm btn--soft" aria-label={why ? `${c.name} 담기 불가, ${why === "한도 초과" ? `잔여 ${left}학점` : why}` : `${c.name} 담기`} disabled={why !== null} onClick={() => add(c)}>
                          담기
                        </button>
                      }
                    />
                  );
                })}
              </ul>
            )}
            {found.length > shown.length && (
              <div className="rm-pick__more">
                <span>
                  전체 {found.length}개 가운데 {shown.length}개
                </span>
                <Button size="sm" onClick={() => setCount(count + PAGE)}>
                  더 보기
                </Button>
              </div>
            )}
          </div>

          <footer className="rm-pick__ft">
            <div className="rm-pick__load">
              <span className="rm-pick__label">
                {past ? "이수" : "신청"} 학점 {(!past || season) && <small>잔여 {left}</small>}
              </span>
              <LoadBar value={load} max={max} state={term.state} label={`${name} ${past ? "이수" : "신청"} ${load}학점. ${past && !season ? "입력 " : ""}한도 ${max}학점`} />
              {/* 지난 학기의 끝은 학교 규정이 아니라 이 앱이 받는 만큼이라 적지 않는다 */}
              <span className="rm-pick__num">
                <b>{load}</b>
                {past && !season ? "학점" : " / "}
                {capped ? <CapPick app={app} semester={index} /> : (!past || season) && `${max}학점`}
              </span>
            </div>
            <Button variant="pri" onClick={() => box.current?.close()}>
              완료
            </Button>
          </footer>
        </>
      )}
    </dialog>
  );
}
