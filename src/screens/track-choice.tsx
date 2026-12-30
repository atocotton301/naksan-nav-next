// 제1트랙 고르기. 학부로 입학해 아직 트랙이 없는 학생이 트랙 비교에 오면 이 화면을 본다.
// 놓는 순서: 신청 기간과 방법 → 후보 트랙(담아 둔 전공기초가 있는 트랙 먼저, 그다음 학부 순서) → 펼친 트랙의 과목과 진출 분야 → 담은 과목이 어떻게 바뀌는지 확인 → 정하기.
// 어느 트랙이 낫다는 점수는 매기지 않는다. 학교 자료에서 셀 수 있는 것만 보인다.
import "./track-choice.css";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { CAREERS, CAREERS_AS_OF } from "../data/careers";
import { majorCourses } from "../data/curriculum";
import { FREE_ENTRY, gradeRule, quotaRule } from "../data/entries";
import { normName } from "../data/hansung";
import { termOfEvent, whenText } from "../lib/calendar";
import { useCalendar } from "../lib/calendarStore";
import { todayOf } from "../lib/days";
import { basicsOf, FIRST_YEAR_GUIDE, interestCourses } from "../lib/firstYear";
import { calIndex, useApp, type App } from "../state/store";
import type { Course, EntryUnit, TrackRef } from "../types";
import { Icon } from "../ui/icons";
import { Button, CatTag, countsAs, Notes, OfficeNote, Panel } from "../ui/kit";
import { CourseName } from "../ui/words";
import { AptitudeTest } from "./aptitude";
import { periodText } from "./Calendar";
import { withRo } from "./compare-data";

/** 트랙을 고르는 기간과 방법을 적은 학교 공지 */
const NOTICE = { url: "https://www.hansung.ac.kr/bbs/hansung/2127/221936/artclView.do", source: "2026학년도 2학기 트랙선택 안내" };

/** 펼친 줄에 이름을 적는 관심 과목의 수 */
const HITS = 8;

export function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="tc-out" href={href} target="_blank" rel="noreferrer">
      {children}
      <Icon name="external" />
      <span className="sr">새 창</span>
    </a>
  );
}

/** 이 학생이 다음에 신청할 수 있는 트랙선택 기간. 신입생은 1학년 2학기에 처음 신청한다 */
function useTrackPeriod(app: App) {
  const { events } = useCalendar();
  const today = todayOf();
  const first = calIndex(app.calOf(1));
  const next = events.filter((e) => /트랙선택/.test(e.title) && e.to >= today && termOfEvent(e) >= first).sort((a, b) => a.from.localeCompare(b.from))[0];
  return { text: periodText(next), when: next ? whenText(next, today) : null };
}

/** 신청 기간, 신청하는 곳, 고르는 수 */
export function ApplyFacts({ app, entry }: { app: App; entry: EntryUnit }) {
  const period = useTrackPeriod(app);
  return (
    <dl className="tc-facts">
      <div>
        <dt>다음 신청 기간</dt>
        <dd>
          {period.text}
          {period.when && <span className="badge">{period.when}</span>}
        </dd>
      </div>
      <div>
        <dt>신청하는 곳</dt>
        <dd>종합정보시스템 신청서비스의 트랙신청</dd>
      </div>
      <div>
        <dt>고르는 트랙</dt>
        <dd>{entry.name === FREE_ENTRY ? "2개 모두 자유롭게" : `2개. 하나는 ${entry.name} 안에서`}</dd>
      </div>
    </dl>
  );
}

interface Candidate {
  ref: TrackRef;
  basics: Course[];
  required: Course[];
  /** 관심 분야와 겹치는 전공 과목 */
  hits: Course[];
  /** 이 트랙의 전공기초를 담아 두었는지 */
  mine: boolean;
}

export function TrackChoice({ onDone }: { onDone: (said: string) => void }) {
  const app = useApp();
  const { student, plans, coursesOf } = app;
  const { interests, entryYear } = student;
  const entry = student.entry!;
  const [open, setOpen] = useState<string | null>(null);
  const [unit, setUnit] = useState("");

  const list = useMemo<Candidate[]>(() => {
    const placed = new Set(plans.flatMap((_, i) => coursesOf(i)).filter((c) => c.category !== "필수교양" && c.category !== "선택필수교양").map((c) => normName(c.name)));
    return entry.refs.map((ref) => {
      const basics = basicsOf(ref);
      return {
        ref,
        basics,
        required: majorCourses(ref, 1).filter((c) => c.category === "전공필수" && c.source !== "sample"),
        hits: interestCourses(ref, interests),
        mine: basics.some((c) => placed.has(normName(c.name))),
      };
    });
  }, [entry, interests, plans, coursesOf]);

  // 학과 하나가 학부인 곳은 단과대학 이름으로 묶는다
  const unitOf = (r: TrackRef) => (r.unit === r.track.name ? r.college : r.unit);
  const units = [...new Set(list.map((c) => unitOf(c.ref)))];
  const mine = list.filter((c) => c.mine);
  const groups = [
    { name: "전공기초를 담은 트랙", list: mine },
    ...units.map((name) => ({ name, list: list.filter((c) => !c.mine && unitOf(c.ref) === name) })),
  ].filter((g) => g.list.length > 0 && (!unit || g.name === unit || g.list === mine));

  return (
    <>
      <Panel title="트랙 신청" level="sub">
        <ApplyFacts app={app} entry={entry} />
        <Notes
          items={[
            "앱에서 트랙을 정해도 학교에는 신청되지 않습니다. 신청하기 전까지 내 정보에서 다시 바꿀 수 있습니다.",
            ...(entry.name === FREE_ENTRY ? ["2학년이 되면 고른 트랙 가운데 한 곳으로 소속이 정해집니다. 예술학부 전공은 소속으로 정할 수 없어 후보에 없습니다.", "자기설계전공도 이 목록에 없습니다. 상상력인재학부(02-760-5742)에 문의하시기 바랍니다."] : []),
            <>
              근거는 학사운영팀 <Out href={NOTICE.url}>{NOTICE.source}</Out>와 <Out href={FIRST_YEAR_GUIDE.url}>{FIRST_YEAR_GUIDE.source}</Out> 37쪽입니다.
            </>,
          ]}
        />
      </Panel>

      <Panel
        title="제1트랙 후보"
        meta={`${entry.name} ${list.length}개`}
        aside={
          units.length > 4 && (
            <label className="field tc-unit">
              <span className="sr">학부</span>
              <select value={unit} onChange={(e) => setUnit(e.target.value)}>
                <option value="">모든 학부</option>
                {units.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
          )
        }
      >
        {groups.map((g) => (
          <section key={g.name} className="tc-group" aria-label={g.name}>
            {(groups.length > 1 || units.length > 1) && <h3>{g.name}</h3>}
            <ul className="tc-list">
              {g.list.map((c) => (
                <Row
                  key={c.ref.track.id}
                  c={c}
                  grade={gradeRule(c.ref, entryYear)}
                  quota={quotaRule(c.ref, entry)}
                  open={open === c.ref.track.id}
                  onToggle={() => setOpen(open === c.ref.track.id ? null : c.ref.track.id)}
                  onDone={onDone}
                />
              ))}
            </ul>
          </section>
        ))}
        <Notes
          items={[
            `관심 과목은 내 관심 분야(${interests.join(", ")})와 이름이 겹치는 전공 과목의 수입니다. 트랙의 순위가 아닙니다.`,
            <>
              진출 분야는 학교 안내에서 골라 옮긴 것이고 <span className="tc-nb">{CAREERS_AS_OF}</span>에 확인했습니다. 과목은 2026학년도 개설 기준입니다.
            </>,
            <OfficeNote key="office" />,
          ]}
        />
      </Panel>

      <AptitudeTest />
    </>
  );
}

function Row({ c, grade, quota, open, onToggle, onDone }: { c: Candidate; grade: string | null; quota: string | null; open: boolean; onToggle: () => void; onDone: (said: string) => void }) {
  const id = useId();
  const [asking, setAsking] = useState(false);
  const { track } = c.ref;
  const job = CAREERS[track.id];
  const rules = [
    grade && `신청하려면 전공기초 성적이 ${grade}이어야 합니다. 2학기에 듣는 중이면 컴퓨터공학부 밖의 트랙을 2지망으로 함께 고르고 성적이 모자라면 2지망으로 정해집니다.`,
    quota && "이 학과로 입학하지 않은 학생은 모집 인원의 30% 안에서만 고를 수 있습니다.",
    track.note,
  ].filter((x): x is string => !!x);
  return (
    <li className={open ? "tc-row is-open" : "tc-row"}>
      <h4>
        <button
          type="button"
          className="tc-row__hd"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            setAsking(false);
            onToggle();
          }}
        >
          <span className="tc-row__name">
            <CourseName name={track.name} />
            {grade && <span className="badge">전공기초 {grade}</span>}
            {quota && <span className="badge">{quota}</span>}
          </span>
          <span className="tc-row__basic">
            <small>전공기초</small> {c.basics.length > 0 ? c.basics.map((b) => b.name).join(", ") : "자료 없음"}
          </span>
          <span className="tc-row__n">
            <small>관심 과목</small> {c.hits.length}개
          </span>
          <Icon name="down" />
        </button>
      </h4>
      <div id={id} className="tc-more" hidden={!open}>
        {open && (
          <>
            <div className="tc-cols">
              <section aria-labelledby={`${id}-c`}>
                <h5 id={`${id}-c`}>전공기초와 전공필수</h5>
                <ul className="tc-crs">
                  {[...c.basics, ...c.required].map((x) => (
                    <li key={x.id}>
                      <CatTag category={x.category} short />
                      <span>
                        <CourseName name={x.name} />
                      </span>
                    </li>
                  ))}
                </ul>
                {c.required.length === 0 && <p className="tc-none">전공필수 자료 없음</p>}
              </section>
              <section aria-labelledby={`${id}-i`}>
                <h5 id={`${id}-i`}>관심 과목 {c.hits.length}개</h5>
                {c.hits.length > 0 ? (
                  <ul className="tc-names">
                    {c.hits.slice(0, HITS).map((x) => (
                      <li key={x.id}>
                        <CourseName name={x.name} />
                      </li>
                    ))}
                    {c.hits.length > HITS && <li className="tc-none">외 {c.hits.length - HITS}개</li>}
                  </ul>
                ) : (
                  <p className="tc-none">관심 분야와 겹치는 과목 없음</p>
                )}
              </section>
              <section aria-labelledby={`${id}-j`}>
                <h5 id={`${id}-j`}>진출 분야</h5>
                {job ? (
                  <>
                    <ul className="tc-names">
                      {job.careers.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                    {job.certs.length > 0 && <p className="tc-cert">자격증 {job.certs.join(", ")}</p>}
                    <Out href={job.url}>학교 안내</Out>
                  </>
                ) : (
                  <p className="tc-none">학교 안내에서 찾지 못함</p>
                )}
              </section>
            </div>
            {rules.length > 0 && <Notes items={rules} />}
            {asking ? (
              <Ask trackId={track.id} name={track.name} onClose={() => setAsking(false)} onDone={onDone} />
            ) : (
              <Button variant="pri" className="tc-pick" onClick={() => setAsking(true)}>
                이 트랙으로 정하기
              </Button>
            )}
          </>
        )}
      </div>
    </li>
  );
}

/** 정하기 전에 담아 둔 과목이 어떻게 세어지는지 보인다 */
function Ask({ trackId, name, onClose, onDone }: { trackId: string; name: string; onClose: () => void; onDone: (said: string) => void }) {
  const app = useApp();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  const all = app.previewTrack1(trackId);
  const majors = all.filter(({ from, to }) => from.trackSlot || from.category !== to.category);
  const rest = all.length - majors.length;
  return (
    <div className="confirm tc-ask" role="group" aria-label={`${name} 확인`} ref={box} tabIndex={-1}>
      <b>제1트랙을 {withRo(name)} 정하기</b>
      {majors.length > 0 && (
        <table className="tbl tc-moves">
          <caption className="sr">담아 둔 과목이 바뀌는 구분</caption>
          <thead>
            <tr>
              <th scope="col">담아 둔 과목</th>
              <th scope="col">정한 뒤</th>
            </tr>
          </thead>
          <tbody>
            {majors.map(({ from, to }) => (
              <tr key={from.id}>
                <th scope="row">
                  <CourseName name={from.name} />
                </th>
                <td className={to.trackSlot ? "tc-keep" : undefined}>{countsAs(to)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ul className="notes">
        {all.length === 0 && <li>담아 둔 과목이 없어 바뀌는 것이 없습니다.</li>}
        {rest > 0 && <li>{majors.length > 0 ? "나머지" : "담아 둔"} {rest}과목은 그대로 셉니다.</li>}
        {majors.some(({ to }) => !to.trackSlot) && <li>일반선택이 된 과목도 졸업학점에 들어가고 제2트랙에 있는 과목이면 제2트랙을 고를 때 전공으로 셉니다.</li>}
        <li>정하기 전 설계는 내 정보의 저장한 설계에 남습니다.</li>
      </ul>
      <div className="confirm__btns">
        <Button
          variant="pri"
          onClick={() => {
            app.changeTrack1(trackId);
            onDone(`제1트랙을 ${withRo(name)} 정했습니다.`);
          }}
        >
          제1트랙으로 정하기
        </Button>
        <Button className="btn--quiet" onClick={onClose}>
          취소
        </Button>
      </div>
    </div>
  );
}
