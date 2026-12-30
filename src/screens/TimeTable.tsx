// 시간표 짜기. 학업계획의 한 학기에 담은 과목을 겹치지 않게 놓는다.
// 놓는 순서: 시간표(결론과 그림) → 조건 → 과목별 분반. 다음 학기 시간표는 학교가 내기 전이라 가장 최근의 같은 학기 분반으로 짠다.
import "./timetable.css";
import { useEffect, useMemo, useState } from "react";
import type { SectionBook } from "../data/sections2026";
import { termData } from "../lib/chartData";
import { clash, clock, makeTables, NO_PREFS, SAT, sectionsOf, WEEK, type Prefs, type Section, type Table } from "../lib/timetable";
import { NO_PICK, setPrefs, setTermPick, useTimetable } from "../lib/timetableStore";
import { useApp } from "../state/store";
import type { Category, Course } from "../types";
import { Button, CourseRow, Empty, Note, Notice, Panel, Seg } from "../ui/kit";

const YEAR = 2026;
const TONE: Record<Category, string> = { 필수교양: "pg", 선택필수교양: "sg", 전공기초: "jg", 전공필수: "jp", 전공선택: "js", 일반선택: "is" };
const timeText = (s: Section) => [...s.meets.map((m) => m.text), s.online > 0 && `온라인 ${s.online}시간`].filter(Boolean).join(" · ") || "시간 미정";
const nightText = ["", "야간", ""] as const;

function Week({ list }: { list: { course: Course; section: Section }[] }) {
  const blocks = list.flatMap(({ course, section }) => section.meets.filter((m) => m.day !== SAT).map((m) => ({ ...m, course })));
  const first = 9;
  const last = Math.max(18, ...blocks.map((b) => Math.ceil(b.to / 60)));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const at = (m: number) => `calc(var(--hour) * ${(m - first * 60) / 60})`;
  const label = WEEK.map((d) => `${d}요일 ${blocks.filter((b) => b.day === d).sort((a, b) => a.from - b.from).map((b) => `${clock(b.from)} ${b.course.name}`).join(", ") || "수업 없음"}`).join(". ");
  return (
    <div className="tt" role="img" aria-label={label}>
      <div className="tt__days">
        {WEEK.map((d) => (
          <b key={d} className={blocks.some((b) => b.day === d) ? undefined : "is-free"}>
            {d}
          </b>
        ))}
      </div>
      <div className="tt__body" style={{ height: `calc(var(--hour) * ${hours.length})` }}>
        {hours.map((h, i) => (
          <span key={h} className="tt__hour" style={{ top: `calc(var(--hour) * ${i})` }}>
            {h}
          </span>
        ))}
        {WEEK.map((d) => (
          <div key={d} className="tt__col">
            {blocks
              .filter((b) => b.day === d)
              .map((b) => (
                <div key={`${b.course.id}${b.from}`} className={`tt__cls tt__cls--${TONE[b.course.category]}`} style={{ top: at(b.from), height: `calc(var(--hour) * ${(b.to - b.from) / 60} - 2px)` }}>
                  <b>{b.course.name}</b>
                  <span>{b.room}</span>
                </div>
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** 짠 결과를 한두 문장으로 */
function leadOf(t: Table, count: number, prefs: Prefs): string {
  const put = count - t.dropped.length;
  const days = t.days.length;
  const said = [t.dropped.length ? `${count}과목 가운데 ${put}과목을 넣었습니다.` : `${count}과목을 겹치지 않게 모두 넣었습니다.`];
  said.push(days ? `수업은 ${t.days.join("·")} ${days}일입니다.` : "학교에 가는 날이 없습니다.");
  if (t.broken) {
    const on = prefs.free.filter((d) => t.days.includes(d));
    said.push(on.length ? `${on.join("·")}요일은 비우지 못했습니다.` : "고른 시간대를 벗어난 수업이 있습니다.");
  }
  return said.join(" ");
}

export function TimeTable() {
  const app = useApp();
  const { saved, coursesOf } = app;
  const kept = useTimetable();
  const [book, setBook] = useState<Record<1 | 2, SectionBook> | null>(null);
  const [failed, setFailed] = useState(false);
  const [ask, setAsk] = useState(0);
  const terms = useMemo(() => termData(app).filter((t) => t.index >= saved.current && saved.plans[t.index]!.courseIds.length > 0), [app, saved]);
  const [chosen, setChosen] = useState<number | null>(null);
  const term = terms.find((t) => t.index === chosen) ?? terms[0];

  // 분반 자료는 커서 이 화면을 열 때만 받는다
  useEffect(() => {
    let live = true;
    setFailed(false);
    import("../data/sections2026").then(
      (m) => live && setBook(m.SECTIONS_2026),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [ask]);

  const courses = useMemo(() => {
    const own = new Set(term ? saved.plans[term.index]!.courseIds : []);
    return term ? coursesOf(term.index).filter((c) => own.has(c.id)) : [];
  }, [term, saved.plans, coursesOf]);
  const wants = useMemo(
    () => (book && term ? courses.map((c) => ({ id: c.id, sections: sectionsOf(book[term.term], c).filter((s) => !s.first || term.index < 2) })) : []),
    [book, term, courses],
  );
  const { prefs } = kept;
  const pick = (term && kept.terms[term.index]) || NO_PICK;
  const { tables } = useMemo(() => makeTables(wants, prefs, pick.locks), [wants, prefs, pick.locks]);

  if (!term)
    return (
      <Panel>
        <Empty title="담은 과목 없음">
          <p>학업계획에서 지금 학기나 앞으로의 학기에 과목을 담으면 시간표를 짭니다.</p>
          <Button variant="pri" icon="plan" href="#/plan">
            학업계획
          </Button>
        </Empty>
      </Panel>
    );
  if (!book)
    return (
      <Panel>
        {failed ? (
          <Empty title="시간표 자료를 받지 못했습니다">
            <Button onClick={() => setAsk(ask + 1)}>다시 받기</Button>
          </Empty>
        ) : (
          <p className="text" role="status">
            시간표 자료를 받는 중입니다.
          </p>
        )}
      </Panel>
    );

  const at = Math.min(pick.at, tables.length - 1);
  const table = tables[at]!;
  const none = courses.filter((c) => !wants.find((w) => w.id === c.id)?.sections.length);
  const placed = courses.flatMap((course) => {
    const section = table.picks[course.id];
    return section ? [{ course, section }] : [];
  });
  /** 넣지 못한 과목의 분반을 모두 막는 과목 */
  const blockers = (id: string) => placed.filter((p) => wants.find((w) => w.id === id)!.sections.every((s) => clash(s, p.section))).map((p) => p.course.name);
  const lock = (id: string, key: string) => {
    const locks = { ...pick.locks };
    if (key) locks[id] = key;
    else delete locks[id];
    setTermPick(term.index, { locks, at: 0 });
  };
  const change = (next: Partial<Prefs>) => setPrefs({ ...prefs, ...next });
  const free = saved.plans[term.index]!.free;
  const touched = Object.keys(pick.locks).length > 0 || prefs.span !== NO_PREFS.span || prefs.free.length > 0 || prefs.late;
  const sat = placed.filter((p) => p.section.meets.some((m) => m.day === SAT));

  return (
    <div className="tt-cols">
      <Panel
        className="tt-main"
        title={`${term.label} 시간표`}
        meta={`${YEAR}학년도 ${term.term}학기 분반 기준`}
        lead={leadOf(table, courses.length - none.length, prefs)}
        aside={
          terms.length > 1 && (
            <label className="tt-term noprint">
              <span className="sr">학기</span>
              <select value={term.index} onChange={(e) => setChosen(Number(e.target.value))}>
                {terms.map((t) => (
                  <option key={t.index} value={t.index}>
                    {t.label} · {t.calText}
                  </option>
                ))}
              </select>
            </label>
          )
        }
      >
        <Week list={placed} />
        {sat.length > 0 && <Notice>토요일 수업: {sat.map((p) => `${p.course.name} ${p.section.meets.filter((m) => m.day === SAT).map((m) => m.text).join(" · ")}`).join(" / ")}</Notice>}
        {tables.length > 1 && (
          <div className="tt-more noprint">
            <Button onClick={() => setTermPick(term.index, { ...pick, at: (at + 1) % tables.length })}>다른 시간표</Button>
            <span role="status">
              {at + 1} / {tables.length}
            </span>
          </div>
        )}
        {table.dropped.map((id) => {
          const name = courses.find((c) => c.id === id)!.name;
          const by = blockers(id);
          return (
            <Notice key={id} warn>
              {name}: {by.length ? `모든 분반이 ${by.join(", ")} 수업과 겹칩니다.` : "다른 과목과 겹치지 않는 분반이 없습니다."} 한 과목을 다른 학기로 옮기면 넣을 수 있습니다.
            </Notice>
          );
        })}
        {none.length > 0 && (
          <Notice warn>
            {none.map((c) => c.name).join(", ")}: {YEAR}학년도 {term.term}학기에 열린 분반이 없습니다.
          </Notice>
        )}
        {free > 0 && <Notice>자유 선택 {free}학점은 과목을 정해야 시간표에 들어갑니다.</Notice>}
      </Panel>

      <Panel
        className="tt-opts noprint"
        title="조건"
        aside={
          touched && (
            <Button
              size="sm"
              className="btn--quiet"
              onClick={() => {
                setPrefs(NO_PREFS);
                setTermPick(term.index, NO_PICK);
              }}
            >
              처음으로
            </Button>
          )
        }
      >
        <div className="tt-opt">
          <b>시간대</b>
          <Seg
            label="시간대"
            value={prefs.span}
            options={[
              { value: "all", label: "전체" },
              { value: "day", label: "18시 전" },
              { value: "night", label: "18시부터" },
            ]}
            onChange={(span) => change({ span })}
          />
        </div>
        <div className="tt-opt">
          <b>비울 요일</b>
          <div className="tt-days" role="group" aria-label="비울 요일">
            {WEEK.map((d) => (
              <button key={d} type="button" aria-pressed={prefs.free.includes(d)} aria-label={`${d}요일 비우기`} onClick={() => change({ free: WEEK.filter((x) => (x === d ? !prefs.free.includes(d) : prefs.free.includes(x))) })}>
                {d}
              </button>
            ))}
          </div>
        </div>
        <label className="tt-check">
          <input type="checkbox" checked={prefs.late} onChange={(e) => change({ late: e.target.checked })} />
          9시 수업 빼기
        </label>
      </Panel>

      <Panel className="tt-list" title="과목별 분반" lead="듣고 싶은 분반을 고르면 나머지 과목을 그에 맞춰 다시 짭니다.">
        <ul className="sem__list">
          {courses.map((c) => {
            const s = table.picks[c.id];
            const all = wants.find((w) => w.id === c.id)?.sections ?? [];
            return (
              <CourseRow
                key={c.id}
                category={c.category}
                name={c.name}
                credits={c.credits}
                sub={s ? [`${s.name}분반`, timeText(s), [...new Set(s.meets.map((m) => m.room))].filter(Boolean).join(", "), nightText[s.night]].filter(Boolean).join(" · ") : all.length ? "겹쳐서 넣지 못함" : "열린 분반 없음"}
                actions={
                  all.length > 1 && (
                    <label className="tt-sec noprint">
                      <span className="sr">{c.name} 분반</span>
                      <select value={all.some((x) => x.key === pick.locks[c.id]) ? pick.locks[c.id] : ""} onChange={(e) => lock(c.id, e.target.value)}>
                        <option value="">자동 ({all.length}개 분반)</option>
                        {all.map((x) => (
                          <option key={x.key} value={x.key}>
                            {x.name}분반 {timeText(x)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )
                }
              />
            );
          })}
        </ul>
        <Note>학교가 새 시간표를 내면 분반과 시간이 바뀝니다. 수강 대상이 정해진 분반도 있어 신청하기 전에 종합정보시스템에서 확인합니다.</Note>
      </Panel>
    </div>
  );
}
