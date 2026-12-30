// 학기별 계획. 트랙마다 학년 열 보드(YearCol, SemBox, CourseRow)를 하나씩 그려 나란히 둔다.
// 넓은 화면은 세 계획까지, 중간은 둘, 핸드폰은 하나를 보이고 나머지는 탭으로 바꿔 본다. 인쇄할 때는 모두 싣는다.
// 학기마다 줄이 있어서 옆 계획과 같은 학기가 같은 높이에 놓인다.
// 후보 계획에는 지금 트랙 계획과 견준 표시가 붙는다: 신규(지금 계획에 없는 과목), 이동(학기가 바뀐 과목), 제외(지금 계획에만 있는 과목).
import { useMemo } from "react";
import { normName } from "../data/hansung";
import type { PlannedSemester } from "../lib/autoPlan";
import { CATS, catOf, type CatKey, type YearDatum } from "../lib/chartData";
import { AWAY_LABEL, isAbroad, restText } from "../lib/termPlan";
import { anchorOf, type TrackCase } from "../lib/trackSwitch";
import { REGULAR, useApp } from "../state/store";
import type { Course } from "../types";
import { YearBar } from "../ui/charts";
import { Board, CourseRow, Empty, Panel, SemBox, Tabs, useNarrow, usePrinting, YearCol } from "../ui/kit";
import { Role, TrackName } from "./compare-charts";
import { broken, fullTitle, pickShown, sumCredits, useMedia, viewOf, type Series } from "./compare-data";

const zeroCats = (): Record<CatKey, number> => Object.fromEntries(CATS.map((c) => [c.key, 0])) as Record<CatKey, number>;

/** 한 학기의 과목 한 줄 */
interface Item {
  course: Course;
  /** new: 지금 계획에 없는 과목. moved: 지금 계획과 학기가 다른 과목 */
  kind: "new" | "moved" | null;
  /** 지금 계획에서 놓였던 학기 */
  from: number | undefined;
  /** 「달라지는 과목만」에서 남길 과목인지 */
  changed: boolean;
}

interface Cell {
  semester: number;
  /** 이 계획에 없는 학기면 undefined (지금 계획에만 있는 학기) */
  s: PlannedSemester | undefined;
  items: Item[];
  /** 지금 계획의 이 학기 과목 가운데 이 계획 어디에도 없는 과목 */
  dropped: Course[];
  /** 지금 계획의 이 학기 학점. 지금 계획에 없는 학기면 null, 견주지 않으면 undefined */
  theirs: number | null | undefined;
}

export function PlanBoards({
  cases,
  series,
  tab,
  onTab,
  onlyDiff,
  onOnlyDiff,
}: {
  cases: TrackCase[];
  series: Series[];
  tab: string | null;
  onTab: (trackId: string) => void;
  onlyDiff: boolean;
  onOnlyDiff: (on: boolean) => void;
}) {
  const app = useApp();
  const { saved, plans, labelOf, calOf, capOf, ownOf } = app;
  const start = saved.current;
  /** 앞으로 갈 교환학생 학기. 어느 트랙이든 같아서 과목 없이 한 줄로 둔다 */
  const abroad = plans.flatMap((p, i) => (i >= start && isAbroad(p) ? [i] : []));
  /** 직접 적은 과목. 설계가 고르지 않아 어느 트랙이든 그 학기에 남고 세는 영역만 트랙에 따라 달라진다 */
  const heldAt = (c: TrackCase, i: number): Course[] => ownOf(i).flatMap((o) => c.taken.find((t) => t.id === (c.idMap.get(o.id) ?? o.id)) ?? []);
  /** 설계가 쓰는 한도에서 빠져 있는 학점: 교환학생이나 학점교류로 인정받을 학점과 직접 적은 과목 */
  const fixedAt = (c: TrackCase, i: number) => (plans[i]?.away?.credits ?? 0) + sumCredits(heldAt(c, i));
  /** 「2027년 1학기 · 일반휴학 2개 학기 뒤」 */
  const calLine = (i: number) => {
    const { year, term } = calOf(i);
    const rest = i > start && plans[i]?.rest;
    return `${year}년 ${term}학기${rest ? ` · ${`${restText(rest)} 뒤`.replace(/개 학기( 뒤)?/g, (t) => t.replace(/ /g, "\u00A0"))}` : ""}`;
  };
  const narrow = useNarrow();
  const wide = useMedia("(min-width: 1200px)");
  const printing = usePrinting();
  const cols = printing ? 3 : narrow ? 1 : wide ? 3 : 2;

  /** 트랙마다 과목 찾기 표와 과목이 놓인 학기 (과목 이름 → 학기 번호). 두 트랙에 걸친 과목은 id가 달라서 이름으로 견준다 */
  const info = useMemo(() => new Map(cases.map((c) => [c.ref.track.id, { at: anchorOf(c), byId: new Map(c.courses.map((x) => [x.id, x])) }])), [cases]);
  const seriesById = new Map(series.map((s) => [s.id, s]));

  const base = cases.find((c) => c.current);
  const { shown, tabs } = pickShown(cases, cols, tab);
  /** 견줄 기준. 지금 제2트랙 계획이 있어야 표시를 붙인다 */
  const basis = base && !broken(base) ? base : undefined;
  const seen = shown.filter((c) => !c.current && !broken(c));
  /** 지금 트랙 열에서 견줄 후보. 지금 트랙만 보일 때는 비교 중인 모든 후보와 견준다 */
  const others = seen.length ? seen : cases.filter((c) => !c.current && !broken(c));
  const hiding = onlyDiff && !!basis;

  const coursesAt = (c: TrackCase, semester: number): Course[] => {
    const byId = info.get(c.ref.track.id)?.byId;
    const s = c.final.semesters.find((x) => x.semester === semester);
    return s && byId ? s.courseIds.flatMap((id) => byId.get(id) ?? []) : [];
  };
  /** 그 트랙 계획에서 이 과목이 놓인 학기. 없으면 undefined */
  const whereIn = (c: TrackCase, course: Course) => info.get(c.ref.track.id)?.at[normName(course.name)];

  const cellOf = (c: TrackCase, semester: number): Cell => {
    const s = c.final.semesters.find((x) => x.semester === semester);
    const compared = basis && !c.current ? basis : undefined;
    const dropped = compared ? coursesAt(compared, semester).filter((x) => whereIn(c, x) === undefined) : [];
    const items = coursesAt(c, semester).map((course): Item => {
      if (compared) {
        const was = whereIn(compared, course);
        const kind = was === undefined ? "new" : was !== semester ? "moved" : null;
        return { course, kind, from: was, changed: kind !== null };
      }
      // 지금 트랙 열: 보이는 후보 가운데 하나라도 이 과목이 빠지거나 옮겨졌는지
      return { course, kind: null, from: undefined, changed: !c.current || others.some((o) => whereIn(o, course) !== semester) };
    });
    const their = compared?.final.semesters.find((x) => x.semester === semester);
    return { semester, s, items, dropped, theirs: compared ? (their ? their.credits + their.free + fixedAt(compared, semester) : null) : undefined };
  };

  /** 한 계획의 학기들. 지금 계획에만 있는 학기도 빠지는 과목이 있으면 넣는다 */
  const cellsOf = (c: TrackCase): Cell[] => {
    const own = c.final.semesters.map((s) => s.semester);
    const extra = basis && !c.current ? basis.final.semesters.map((s) => s.semester).filter((i) => !own.includes(i)) : [];
    return [...own, ...extra, ...abroad]
      .sort((a, b) => a - b)
      .map((i) => cellOf(c, i))
      .filter((cell) => cell.s || cell.dropped.length > 0 || abroad.includes(cell.semester));
  };

  /** 학년 묶음. 초과학기는 맨 뒤에 한 묶음이다 (공용 보드와 같은 약속) */
  const yearsOf = (c: TrackCase, cells: Cell[]) => {
    const groups = new Map<string, { title: string; extra: boolean; cells: Cell[] }>();
    for (const cell of cells) {
      const extra = cell.semester >= REGULAR;
      const key = extra ? "extra" : `y${Math.floor(cell.semester / 2) + 1}`;
      const g = groups.get(key) ?? { title: extra ? "초과학기" : `${Math.floor(cell.semester / 2) + 1}학년`, extra, cells: [] };
      g.cells.push(cell);
      groups.set(key, g);
    }
    return [...groups.entries()].map(([key, g]) => {
      const credits = zeroCats();
      const planned = zeroCats();
      for (const cell of g.cells) {
        // 지금 학기는 수강 중이라 채운 막대, 그 뒤 학기는 계획이라 옅은 막대다.
        const later = cell.semester > start;
        const away = plans[cell.semester]?.away?.credits ?? 0;
        credits.is += away;
        if (later) planned.is += away;
        for (const course of [...heldAt(c, cell.semester), ...cell.items.map((i) => i.course)]) {
          const k = catOf(course.category).key;
          credits[k] += course.credits;
          if (later) planned[k] += course.credits;
        }
        credits.is += cell.s?.free ?? 0;
        if (later) planned.is += cell.s?.free ?? 0;
      }
      const total = g.cells.reduce((acc, cell) => acc + fixedAt(c, cell.semester) + (cell.s ? cell.s.credits + cell.s.free : 0), 0);
      const cap = g.cells.reduce((acc, cell) => acc + (cell.s ? cell.s.cap + fixedAt(c, cell.semester) : abroad.includes(cell.semester) ? capOf(cell.semester) : 0), 0);
      const datum: YearDatum = { key, title: g.title, terms: [], credits, planned, total, load: total, cap, season: 0, extra: g.extra };
      return { ...g, key, datum };
    });
  };

  const sem = (c: TrackCase, cell: Cell) => {
    const { semester, s, items, dropped, theirs } = cell;
    // 학년 칸 안의 줄 번호. 1은 학년 머리, 2부터 학기다. 시작 학기가 2학기면 그 학년은 2학기가 첫 줄이다 (빈 1학기 자리를 남기지 않는다).
    const row = `cp-r${2 + semester - (semester >= REGULAR ? REGULAR : Math.max(start, semester - (semester % 2)))}`;
    const compared = theirs !== undefined;
    // 같은 학기 이름이 트랙마다 되풀이되어서 제목에 트랙 이름을 읽어 주는 글을 붙인다.
    const name = (
      <>
        {labelOf(semester)}
        <span className="sr"> {c.ref.track.name}</span>
      </>
    );
    const drop = dropped.length > 0 && (
      <div className="cp-drop">
        <b>제외 {dropped.length}과목</b>
        <ul>
          {dropped.map((x) => (
            <li key={x.id}>
              {x.name} <small>{x.credits}학점</small>
            </li>
          ))}
        </ul>
      </div>
    );
    const away = plans[semester]?.away;
    if (away?.kind === "exchange")
      return (
        <SemBox
          key={semester}
          as="h4"
          name={name}
          badge={
            <small>{calLine(semester)}</small>
          }
          credit={
            <>
              <b>{fixedAt(c, semester)}</b>학점
            </>
          }
          foldable={narrow}
          className={row}
        >
          <p className="sem__empty">교환학생. 본교 과목을 배정하지 않습니다.</p>
        </SemBox>
      );
    if (!s)
      return (
        <SemBox key={semester} as="h4" name={name} foot={drop} foldable={narrow} className={row}>
          <p className="sem__empty">이 계획에 없는 학기</p>
        </SemBox>
      );

    const visible = hiding ? items.filter((i) => i.changed) : items;
    const hidden = items.length - visible.length;
    const showFree = s.free > 0 && !hiding;
    const held = hiding ? [] : heldAt(c, semester);
    const credits = s.credits + s.free + fixedAt(c, semester);
    const fresh = items.filter((i) => i.kind === "new").length;
    const moved = items.filter((i) => i.kind === "moved").length;
    const same = fresh === 0 && moved === 0 && dropped.length === 0 && theirs === credits;

    return (
      <SemBox
        key={semester}
        as="h4"
        name={name}
        badge={
          <>
            <small>{calLine(semester)}</small>
            {semester === start && <span className="chip-now">수강 중</span>}
          </>
        }
        credit={
          <>
            <b>{credits}</b> / {s.cap + fixedAt(c, semester)}
            <span className="sr">학점</span>
          </>
        }
        agg={
          compared ? (
            same ? (
              <span>지금 계획과 같음</span>
            ) : (
              <>
                {fresh > 0 && <span className="cp-n--new">신규 {fresh}</span>}
                {moved > 0 && <span>이동 {moved}</span>}
                {dropped.length > 0 && <span>제외 {dropped.length}</span>}
                {theirs === null ? <span>지금 계획에 없는 학기</span> : theirs !== credits ? <span>지금 {theirs}학점</span> : null}
              </>
            )
          ) : undefined
        }
        tone={semester === start ? "now" : semester >= REGULAR ? "extra" : undefined}
        foldable={narrow}
        foot={drop}
        className={row}
      >
        {(visible.length > 0 || held.length > 0 || showFree || (away && !hiding)) && (
          <ul className="sem__list">
            {held.map((x) => (
              <CourseRow key={x.id} category={x.category} name={x.name} credits={x.credits} badges={<small>직접 입력</small>} />
            ))}
            {visible.map(({ course, kind, from }) => (
              <CourseRow
                key={course.id}
                category={course.category}
                name={course.name}
                credits={course.credits}
                badges={
                  <>
                    {/* 앞의 빈칸이 줄을 바꿀 자리다. 이름표가 다음 줄로 내려가도 이름과 왼쪽 끝이 맞는다 */}
                    {kind === "new" && <> <small className="cp-mark">신규</small></>}
                    {course.source === "sample" && <small>예시</small>}
                  </>
                }
                sub={kind === "moved" && from !== undefined ? `${labelOf(from)}에서 이동` : undefined}
              />
            ))}
            {showFree && <CourseRow category="일반선택" name="자유 선택" credits={s.free} badges={<small>과목 미지정</small>} />}
            {away && !hiding && <CourseRow category="일반선택" name={AWAY_LABEL[away.kind]} credits={away.credits} badges={<small>인정 예정</small>} />}
          </ul>
        )}
        {visible.length === 0 && held.length === 0 && !showFree && !drop && <p className="sem__empty">{hiding ? "달라지는 과목 없음" : "배정 과목 없음"}</p>}
        {hidden > 0 && <p className="cp-hidden">같은 과목 {hidden}개 숨김</p>}
      </SemBox>
    );
  };

  const anyPlan = shown.some((c) => !broken(c) && c.final.semesters.length > 0);
  const boards = shown.map((c) => ({ c, years: broken(c) ? [] : yearsOf(c, cellsOf(c)) }));
  /** 초과학기 칸의 학기 수. 가장 긴 계획에 맞춘다 */
  const extras = Math.max(0, ...boards.flatMap((b) => b.years.filter((y) => y.extra).map((y) => y.cells.length)));
  /** 학년 칸이 차지하는 줄 수: 머리와 학기들 */
  const spanOf = (extra: boolean) => 1 + (extra ? extras : 2);
  /** 한 계획 안에서 나란히 놓는 학년 칸 수. 계획이 적고 화면이 넓을수록 많다 */
  const perLine = Math.max(1, Math.floor((wide ? 4 : narrow ? 1 : 2) / Math.max(1, shown.length)));
  /** 모든 계획이 같이 쓰는 줄 수. 학년 칸이 perLine개씩 한 단을 이루고 단의 줄 수는 가장 긴 학년 칸이 정한다 */
  const rowsOf = (years: { extra: boolean }[]) => {
    let sum = 0;
    for (let i = 0; i < years.length; i += perLine) sum += Math.max(...years.slice(i, i + perLine).map((y) => spanOf(y.extra)));
    return sum;
  };
  const rows = Math.max(1, ...boards.map((b) => rowsOf(b.years)));

  return (
    <Panel
      title="학기별 계획"
      lead="트랙마다 남은 학기에 들을 과목입니다. 학년 옆의 막대는 그해에 신청할 수 있는 학점 가운데 담은 만큼입니다."
      className="cp-plans"
      aside={
        basis && (
          <label className="check">
            <input type="checkbox" checked={onlyDiff} onChange={(e) => onOnlyDiff(e.target.checked)} />
            달라지는 과목만
          </label>
        )
      }
    >
      <dl className="cp-marks" aria-label="표시 설명">
        {basis && (
          <>
            <div>
              <dt className="cp-mark">신규</dt>
              <dd>지금 계획에 없는 과목</dd>
            </div>
            <div>
              <dt>이동</dt>
              <dd>학기가 바뀐 과목</dd>
            </div>
            <div>
              <dt>제외</dt>
              <dd>지금 계획에만 있는 과목</dd>
            </div>
          </>
        )}
        <div>
          <dt>예시</dt>
          <dd>개설 자료가 없는 예시 과목</dd>
        </div>
        <div>
          <dt>자유 선택</dt>
          <dd>직접 고를 학점</dd>
        </div>
      </dl>

      {tabs.length > 0 && (
        <Tabs
          label={cols === 1 ? "볼 계획" : "지금 트랙 옆에 놓을 후보"}
          className="cp-tabs"
          value={(cols === 1 ? shown[0] : shown[shown.length - 1])?.ref.track.id ?? ""}
          options={tabs.map((c) => {
            const s = seriesById.get(c.ref.track.id);
            return {
              value: c.ref.track.id,
              label: (
                <>
                  <b>{s?.role}</b>
                  <small>
                    <TrackName name={c.ref.track.name} />
                  </small>
                </>
              ),
            };
          })}
          onChange={onTab}
        />
      )}

      {anyPlan ? (
        <div className={`cp-boards cp-boards--${shown.length}`}>
          {boards.map(({ c, years }) => {
            const s = seriesById.get(c.ref.track.id);
            const view = viewOf(app, c);
            return (
              <section key={c.ref.track.id} className={`cp-plan cp-plan--${perLine} cp-s${s?.slot ?? 1}`} style={{ gridRow: `span ${1 + rows}` }} aria-label={`${s?.role ?? ""} ${c.ref.track.name} 학기별 계획`}>
                <div className="cp-plan__hd">
                  <span className="cp-plan__who">
                    {s && <Role series={s} />}
                    <b>{c.ref.track.name}</b>
                  </span>
                  <span className={`cp-plan__v cp-v--${view.tone}`}>{fullTitle(view)}</span>
                </div>
                {years.length === 0 ? (
                  <Empty title={broken(c) ? "계산 실패" : "표시할 계획 없음"} />
                ) : (
                  <Board>
                    {years.map((y) => (
                      <div key={y.key} className="cp-yr" style={{ gridRow: `span ${spanOf(y.extra)}` }}>
                        <YearCol title={y.title} credits={y.datum.total} cap={y.datum.cap} bar={<YearBar year={y.datum} />}>
                          {y.cells.map((cell) => sem(c, cell))}
                        </YearCol>
                      </div>
                    ))}
                  </Board>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <Empty title="표시할 계획 없음" />
      )}
    </Panel>
  );
}
