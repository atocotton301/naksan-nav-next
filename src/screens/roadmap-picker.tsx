// 과목 담기 창. 넓은 화면에서는 오른쪽에 뜨는 카드이고 핸드폰에서는 아래에서 올라온 판처럼 화면을 거의 다 쓴다.
// 위에는 찾기와 구분 탭, 가운데는 과목 목록, 아래에는 그 학기의 신청 학점 막대와 닫는 버튼이 늘 보인다.
import { useEffect, useMemo, useRef, useState } from "react";
import { normName } from "../data/hansung";
import type { TermDatum } from "../lib/chartData";
import { idsOf } from "../lib/termPlan";
import type { App } from "../state/store";
import type { Category, Course } from "../types";
import { LoadBar } from "../ui/charts";
import { Icon } from "../ui/icons";
import { Button, countsAs, CourseRow, Empty, Tabs, useNarrow } from "../ui/kit";
import { blockOf, Glyph } from "./roadmap-bits";

/** 목록의 순서. 전공이 먼저다 */
const ORDER: Category[] = ["전공기초", "전공필수", "전공선택", "필수교양", "선택필수교양", "일반선택"];
const rank = (category: Category) => ORDER.indexOf(category);
/** 한 번에 보이는 과목 수. 「더 보기」로 이만큼씩 늘린다 */
const PAGE = 40;

type Scope = "all" | "t1" | "t2" | "lib" | "gen";
const inScope = (c: Course, scope: Scope) =>
  scope === "all" ||
  (scope === "t1" && c.trackSlot === 1) ||
  (scope === "t2" && c.trackSlot === 2) ||
  (scope === "lib" && (c.category === "필수교양" || c.category === "선택필수교양")) ||
  (scope === "gen" && c.category === "일반선택");

export function Picker({ app, term, season, onClose }: { app: App; term: TermDatum; season: boolean; onClose: () => void }) {
  void season;
  const { saved, courses, byId, student } = app;
  const narrow = useNarrow();
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [count, setCount] = useState(PAGE);
  const [alert, setAlert] = useState<string | null>(null);
  /** 방금 담은 과목. 바로 되돌릴 수 있다 */
  const [last, setLast] = useState<{ id: string; name: string } | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listBox = useRef<HTMLDivElement>(null);

  // 지난 학기는 실제로 들은 기록이라 개설 학기를 따지지 않는다 (스토어도 지난 학기에는 따지지 않는다). 지금 학기부터는 그 학기에 열리는 과목만 보인다.
  const past = term.state === "done";

  // 열리면 초점을 창 안으로 옮기고 뒤 화면이 같이 구르지 않게 한다. 핸드폰에서는 자판이 목록을 가리지 않게 찾기 칸 대신 창에 초점을 둔다.
  useEffect(() => {
    (narrow ? panel.current : search.current)?.focus();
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
      const end = nodes[nodes.length - 1];
      if (!first || !end) return;
      const active = document.activeElement;
      if (!box.contains(active) || active === box || (e.shiftKey && active === first) || (!e.shiftKey && active === end)) {
        e.preventDefault();
        (e.shiftKey ? end : first).focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // 아직 어느 학기에도 놓지 않은 과목 (이름 기준)
  const offered = useMemo(() => {
    const placed = new Set(saved.plans.flatMap(idsOf).map((id) => normName(byId.get(id)?.name ?? "")));
    return courses
      .filter((c) => (past || !c.term || c.term === term.term) && !placed.has(normName(c.name)))
      .sort((a, b) => rank(a.category) - rank(b.category) || a.grade - b.grade || a.name.localeCompare(b.name, "ko"));
  }, [courses, byId, saved.plans, past, term.term]);

  const key = normName(query).toLowerCase();
  const found = offered.filter((c) => inScope(c, scope) && (!key || normName(c.name).toLowerCase().includes(key)));
  const shown = found.slice(0, count);

  const add = (c: Course) => {
    const why = app.addCourse(term.index, c.id);
    setAlert(why);
    setLast(why ? null : { id: c.id, name: c.name });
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
  const title = `${term.label} 과목 담기`;
  const left = Math.max(0, term.cap - term.total);
  // 남은 학점을 넘어 담지 못하는 과목이 있으면 그 까닭을 목록 위에 한 번만 적는다 (줄마다 되풀이하지 않는다).
  const limited = found.some((c) => blockOf(app, term.index, c) === "한도 초과");
  const limit = left > 0 ? `잔여 ${left}학점 초과 과목 담기 불가` : `한도 ${term.cap}학점 도달`;

  return (
    <div className="rm-pick">
      <div className="rm-pick__veil" aria-hidden="true" onClick={onClose} />
      <div className="rm-pick__panel" role="dialog" aria-modal="true" aria-label={title} ref={panel} tabIndex={-1}>
        <header className="rm-pick__head">
          <div>
            <h2>{title}</h2>
            <p>{past ? "이수 학기" : `${term.calText} 개설 과목`}</p>
          </div>
          <button type="button" className="btn btn--icon" aria-label="닫기" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>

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
          <p className="rm-pick__count">
            <span>
              과목 <b>{found.length}</b>개
            </span>
            {limited && <span className="rm-pick__limit">{limit}</span>}
          </p>
          <div className="rm-pick__msg">
            {alert && (
              <p className="error" role="alert">
                {alert}
              </p>
            )}
            <p className="said" role="status">
              {last && (
                <>
                  <span>{last.name} 담음</span>
                  <button
                    type="button"
                    className="rm-undo"
                    aria-label={`${last.name} 담기 취소`}
                    onClick={() => {
                      app.removeCourse(term.index, last.id);
                      setLast(null);
                      // 누른 버튼이 사라진다. 초점이 창 밖으로 나가지 않게 목록에 둔다.
                      listBox.current?.focus();
                    }}
                  >
                    취소
                  </button>
                </>
              )}
            </p>
          </div>
          {shown.length === 0 ? (
            <Empty title="검색 결과 없음" />
          ) : (
            <ul className="sem__list">
              {shown.map((c) => {
                const why = blockOf(app, term.index, c);
                return (
                  <CourseRow
                    key={c.id}
                    category={c.category}
                    name={c.name}
                    credits={c.credits}
                    badges={c.source === "sample" && <span className="badge">예시</span>}
                    sub={[countsAs(c), past && (c.term ? `${c.term}학기 개설` : "매 학기 개설"), c.grade > 0 && `${c.grade}학년 권장`].filter(Boolean).join(" · ")}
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
              {term.label} 신청 학점 <small>잔여 {left}</small>
            </span>
            <LoadBar value={term.total} max={term.cap} state={term.state} label={`${term.label} 학기당 한도 ${term.cap}학점 가운데 신청 ${term.total}학점`} />
            <span className="rm-pick__num">
              <b>{term.total}</b> / {term.cap}학점
            </span>
          </div>
          <Button variant="pri" onClick={onClose}>
            완료
          </Button>
        </footer>
      </div>
    </div>
  );
}
