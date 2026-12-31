// 내 정보. 학사 DB가 없어서 학생이 직접 고친다.
// 놓는 순서: 학생 정보 목록(학번과 제1트랙은 시작 화면에서, 다닌 학기와 제2트랙, 관심 분야는 여기서 고친다) → 저장한 설계(저장, 목록, 되돌리기, 지우기) → 일반선택으로 남은 과목 → 자료 지우기.
// 넓은 화면에서는 왼쪽 열에 학생 정보가, 오른쪽 열에 나머지가 온다. 입력 목록(.su-form)과 고르기 부품은 시작 화면(Setup.tsx)의 것을 같이 쓴다.
import "./me.css";
import { useId, useMemo, useState, type FormEvent } from "react";
import { go } from "../App";
import { buildCatalog, commonCourses, sharedTrack2Courses } from "../data/curriculum";
import { canMinor, entryOf, FREE_ENTRY, track2Note } from "../data/entries";
import { MAX_INTERESTS, MIN_INTERESTS } from "../data/interests";
import { entryYearOf, REQ, requirementVersion } from "../lib/requirements";
import { attendedOf } from "../lib/attended";
import { useFolio } from "../lib/folio";
import { idsOf, looseOf } from "../lib/termPlan";
import { withTransfer } from "../lib/planView";
import { wipeRest } from "../lib/wipe";
import { calIndex, REGULAR, trackOf, upcomingCalendar, useApp, useRoot, type Saved, type Version } from "../state/store";
import { Swatch, TableView } from "../ui/charts";
import { Icon } from "../ui/icons";
import { Button, CatTag, Empty, Note, Panel } from "../ui/kit";
import { stepName } from "../ui/AttendedPicker";
import { MajorWay } from "../ui/MajorWay";
import { TermDialog } from "../ui/TermDialog";
import { TrackPicker } from "../ui/TrackPicker";
import { dropPaste } from "./PastImport";
import { SchoolBox } from "./school-box";
import { InterestPicker } from "./Setup";

type Design = Version["data"];

/** 목록의 한 줄: 지금 설계이거나 저장한 설계 */
interface Row {
  id: string;
  name: string;
  /** 저장한 때. 지금 설계는 없다 */
  time?: string;
  /** 제2트랙 이름. 제1트랙을 정하기 전의 설계면 null */
  track2: string | null;
  /** 학기별 학점 (0번이 1학년 1학기) */
  credits: number[];
  total: number;
  version?: Version;
}

/**
 * 학기별 학점 막대. 한 칸이 한 학기이고 윗선이 학기당 한도다. current는 지금 학기의 칸이다.
 * 채움은 다른 그래프와 같다: 이수 진한 파랑, 수강 중 하늘, 계획 옅은 파랑. 숫자는 label과 「표로 보기」에 그대로 있다.
 */
function Spark({ credits, current, cap, label }: { credits: number[]; current: number; cap: number; label: string }) {
  const W = credits.length * 10 - 2;
  const H = 28;
  const top = Math.max(cap, ...credits);
  const at = (c: number) => Math.round((c / top) * 24);
  return (
    <svg className="me-spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} focusable="false">
      <path className="me-spark__cap" d={`M0 ${H - at(cap) - 1}H${W}`} />
      {credits.map((c, i) => {
        if (c <= 0) return <rect key={i} x={i * 10} y={H - 2} width="8" height="2" className="st-rest" />;
        const box = { x: i * 10, y: H - at(c), width: 8, height: at(c) };
        return <rect key={i} {...box} className={i > current ? "st-plan" : i === current ? "st-now" : "st-done"} />;
      })}
    </svg>
  );
}

export function Me() {
  const app = useApp();
  const { reset } = useRoot();
  /** 자료 지우기의 진행. 서버의 커뮤니티 글을 지우지 못하면 이유를 적고 멈춘다 */
  const [wiping, setWiping] = useState<{ busy: boolean; why: string }>({ busy: false, why: "" });
  const wipe = async (onlyHere: boolean) => {
    setWiping({ busy: true, why: "" });
    const why = await wipeRest(onlyHere);
    if (why) return setWiping({ busy: false, why });
    dropPaste();
    reset();
  };
  const { saved, student } = app;
  const folio = useFolio();
  const uid = useId();
  const ids = { track2: `${uid}-t2`, tags: `${uid}-tags`, name: `${uid}-name` };
  const [pick, setPick] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  /** 제2트랙을 바꾼 뒤 그 칸 아래에 알리는 줄 */
  const [moved, setMoved] = useState<string | null>(null);
  /** 지우기를 한 번 누른 설계. 한 번 더 눌러야 지워진다 */
  const [dropping, setDropping] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  /** 다닌 학기를 고치는 창 */
  const [terms1, setTerms1] = useState(false);
  const [tagSaid, setTagSaid] = useState<string | null>(null);

  const current2 = saved.track2 ?? "";
  const nowCal = app.calOf(saved.current);
  // 다닌 학기 창과 같은 셈이다. 4-2 뒤에 쉰 학기까지 들어 있다
  const rested = attendedOf(student.entryYear, saved.plans, app.calOf, saved.current, calIndex(upcomingCalendar()), student.admission).off.length;
  const pending = pick !== null && pick !== current2;
  const nameOf = (trackId: string | null) => (trackId ? (trackOf(trackId)?.track.name ?? trackId) : "없음");
  const cap = app.capOf(saved.current);
  // 트랙을 다시 바꾸면 전공으로 돌아간 과목도 extraCourses에 남는다. 학업계획에 놓여 있는 것만 일반선택으로 남은 과목이다.
  const generals = saved.extraCourses.filter((c) => saved.plans.some((p) => idsOf(p).includes(c.id)));

  const toggle = (tag: string) => {
    const has = saved.interests.includes(tag);
    if (has && saved.interests.length <= MIN_INTERESTS) return setTagSaid(`관심 분야는 ${MIN_INTERESTS}개 이상 선택합니다.`);
    if (!has && saved.interests.length >= MAX_INTERESTS) return setTagSaid(`관심 분야는 ${MAX_INTERESTS}개까지 선택합니다.`);
    setTagSaid(null);
    app.setInterests(has ? saved.interests.filter((t) => t !== tag) : [...saved.interests, tag]);
  };

  // 지금 설계와 저장한 설계의 학기별 학점. 저장한 설계는 그 설계의 제2트랙 과목 목록에서 학점을 찾는다 (되돌렸을 때 스토어가 세는 값과 같다).
  const rows = useMemo<Row[]>(() => {
    const tables = new Map<string, Map<string, number>>();
    const tableOf = ({ studentId, track1, track2, entry }: Design) => {
      const key = `${studentId} ${track1} ${track2} ${entry}`;
      let table = tables.get(key);
      if (!table) {
        // 학번마다 교양 과목의 목록이 달라서 그 설계의 학번으로 찾는다
        const entryYear = studentId ? entryYearOf(studentId) : student.entryYear;
        const who = { track1: trackOf(track1), track2: trackOf(track2), entry: entryOf(entry, entryYear), entryYear };
        table = new Map([...buildCatalog(who).courses, ...sharedTrack2Courses(who), ...commonCourses(who)].map((c) => [c.id, c.credits]));
        tables.set(key, table);
      }
      return table;
    };
    const semesters = (data: Design): number[] => {
      const table = tableOf(data);
      const extra = new Map(data.extraCourses.map((c) => [c.id, c.credits]));
      const of = (id: string) => table.get(id) ?? extra.get(id) ?? 0;
      const placed = (p: (typeof data.plans)[number]) => idsOf(p).reduce((acc, id) => acc + of(id), 0);
      // 저장한 설계에도 전적 대학 인정 학점을 넣어 지금 설계와 견준다
      return withTransfer(data.plans, student, (p) => placed(p) + looseOf({ ...p, free: 0 })).map((p) => looseOf(p) + placed(p));
    };
    const sum = (list: number[]) => list.reduce((acc, c) => acc + c, 0);
    const nowCredits = saved.plans.map((_, i) => app.creditsOf(i));
    const list: Row[] = [{ id: "now", name: "지금 설계", track2: saved.track1 ? nameOf(saved.track2) : null, credits: nowCredits, total: sum(nowCredits) }];
    for (const v of [...saved.versions].reverse()) {
      const credits = semesters(v.data);
      const tail = ` (${v.savedAt})`;
      list.push({ id: v.id, name: v.name.endsWith(tail) ? v.name.slice(0, -tail.length) : v.name, time: v.savedAt, track2: v.data.track1 ? nameOf(v.data.track2) : null, credits, total: sum(credits), version: v });
    }
    // 막대의 칸 수를 줄마다 맞춘다
    const n = Math.max(REGULAR, ...list.map((r) => r.credits.length));
    return list.map((r) => ({ ...r, credits: Array.from({ length: n }, (_, i) => r.credits[i] ?? 0) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved.versions, saved.plans, saved.track1, saved.track2, app.byId, student.entryYear, student.admission]);
  // 학기 이름. 초과학기는 좁은 칸에 들어가는 이름을 같이 둔다
  const terms = rows[0]!.credits.map((_, i) => {
    const name = app.labelOf(i);
    const n = i - REGULAR + 1;
    return n > 0 ? { name, short: `초과${n}`, tiny: `초${n}` } : { name, short: name, tiny: name };
  });
  const sparkText = (r: Row) => {
    const part = (from: number, to: number) => r.credits.slice(from, to).reduce((acc, c) => acc + c, 0);
    const { current } = saved;
    return `${r.name} 학기별 학점. ${r.credits.map((c, i) => `${terms[i]!.name} ${c}`).join(", ")}. 이수 ${part(0, current)}, 수강 중 ${part(current, current + 1)}, 계획 ${part(current + 1, r.credits.length)}, 합계 ${r.total}학점`;
  };
  /** 확인 상자가 닫히면 초점을 제2트랙 칸으로 돌려준다 */
  const closePick = () => {
    setPick(null);
    document.getElementById(ids.track2)?.focus({ preventScroll: true });
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    app.saveVersion(name.trim() || "직접 저장");
    setName("");
    setDone("지금 설계를 저장했습니다.");
  };

  return (
    <div className="me-cols">
      <Panel
        title="학생 정보"
        className="me-info"
        aside={
          <Button size="sm" icon="edit" href="#/start">
            학번 · 트랙 고치기
          </Button>
        }
      >
        {terms1 && <TermDialog onClose={() => setTerms1(false)} />}
        <div className="su-form me-form">
          <div className="su-row su-row--say">
            <span className="su-k">학번</span>
            <div className="su-v">{saved.studentId.slice(0, 2)}학번</div>
          </div>
          <div className="su-row su-row--say">
            <span className="su-k">적용 졸업요건</span>
            <div className="su-v">{requirementVersion(student.entryYear)} 기준</div>
          </div>
          <div className="su-row su-row--say">
            <span className="su-k">제1트랙</span>
            <div className="su-v">
              {student.track1 ? (
                <>
                  {student.track1.track.name}
                  <small>
                    {student.track1.college} · {student.track1.unit}
                  </small>
                </>
              ) : (
                <>
                  미정
                  <small>{student.entry?.name} 입학</small>
                </>
              )}
            </div>
          </div>
          {!student.track1 && (
            <div className="me-choose">
              <Button variant="soft" icon="compare" href="#/compare">
                트랙 고르기
              </Button>
              <p>트랙을 정하면 담아 둔 전공기초가 그 트랙의 전공으로 이어집니다.</p>
            </div>
          )}

          {student.track1 && <div className="su-row">
            <label className="su-k" htmlFor={ids.track2}>
              제2트랙
              {REQ.solo && <small>없어도 졸업</small>}
            </label>
            <div className="su-act">
              <Button size="sm" className="btn--quiet" icon="compare" onClick={() => go("compare")}>
                트랙 비교
              </Button>
            </div>
            <div className="su-v field">
              <TrackPicker
                id={ids.track2}
                title="제2트랙"
                value={pick ?? current2}
                empty={REQ.solo ? `없음 (${REQ.solo} ${REQ.major.total}학점)` : "아직 없음"}
                blocked={(t) => (t === saved.track1 ? "제1트랙" : t === FREE_ENTRY ? "트랙이 아님" : null)}
                note={(t) => track2Note(trackOf(t), student.track1, student.entryYear)}
                onChange={(v) => {
                  setPick(v);
                  setMoved(null);
                }}
              />
              {!pending && student.track2 && canMinor(student) && <MajorWay value={!!student.minor} main={student.track1.track.name} second={student.track2.track.name} onChange={app.setMinor} />}
              {!pending && (
                <p className="said" role="status">
                  {moved}
                </p>
              )}
            </div>
            {pending && (
              <div className="su-more">
                <div className="confirm" role="group" aria-label="제2트랙 변경 확인">
                  <b>
                    제2트랙 변경 : {nameOf(saved.track2)} → {nameOf(pick || null)}
                  </b>
                  <ul className="notes">
                    <li>
                      <b>학업계획</b> : 그대로 유지
                    </li>
                    {saved.track2 && (
                      <li>
                        <b>이전 제2트랙 과목</b> : {pick ? "새 트랙" : "제1트랙"}에 같은 과목이 있으면 인정, 없으면 일반선택으로 남음
                      </li>
                    )}
                    <li>
                      <b>변경 전 설계</b> : 저장한 설계에 자동 저장
                    </li>
                  </ul>
                  <div className="confirm__btns">
                    <Button
                      variant="pri"
                      onClick={() => {
                        app.changeTrack2(pick || null);
                        closePick();
                        setMoved("제2트랙을 바꾸고 변경 전 설계를 저장했습니다.");
                      }}
                    >
                      제2트랙만 바꾸기
                    </Button>
                    <Button onClick={() => go("compare")}>트랙 비교에서 먼저 보기</Button>
                    <Button className="btn--quiet" onClick={closePick}>
                      취소
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>}

          <div className="su-row">
            <span className="su-k">다닌 학기</span>
            <div className="su-act">
              <Button size="sm" className="btn--quiet" icon="edit" label="다닌 학기 고치기" onClick={() => setTerms1(true)}>
                고치기
              </Button>
            </div>
            <div className="su-v me-now">
              {nowCal.year}년 {nowCal.term}학기 {stepName(saved.current)}
              <small>
                {student.admission && `${student.admission.transferGrade}학년 ${student.admission.kind} · `}
                {rested > 0 ? `지금까지 휴학 ${rested}학기` : "휴학 없음"}
              </small>
            </div>
          </div>

          <div className="su-row me-leave">
            <span className="su-k">
              처음 화면
              <small>담은 과목은 남습니다</small>
            </span>
            <div className="su-act">
              <Button size="sm" className="btn--quiet" icon="start" label="처음 화면으로 나가기" href="#/start">
                나가기
              </Button>
            </div>
          </div>

          <div className="su-row">
            <span className="su-k">
              관심 분야
              <small>
                선택 {saved.interests.length} / {MAX_INTERESTS}
              </small>
            </span>
            <div className="su-act">
              <Button
                size="sm"
                className="btn--quiet"
                icon={editing ? undefined : "edit"}
                expanded={editing}
                controls={ids.tags}
                onClick={() => {
                  setEditing(!editing);
                  setTagSaid(null);
                }}
              >
                {editing ? "닫기" : "고치기"}
              </Button>
            </div>
            <ul className="su-v me-tags" aria-label="선택한 관심 분야">
              {saved.interests.map((tag) => (
                <li key={tag} className="badge">
                  {tag}
                </li>
              ))}
            </ul>
            <div id={ids.tags} className="su-more me-pick" hidden={!editing}>
              <InterestPicker value={saved.interests} onToggle={toggle} said={tagSaid} />
              <Note>
                {MIN_INTERESTS}개 이상 {MAX_INTERESTS}개 이하. 요건이 같은 과목 가운데 관심 분야 과목을 자동 설계가 먼저 배정합니다.
              </Note>
            </div>
          </div>
        </div>
      </Panel>

      <div className="stack me-saved">
        <Panel title="저장한 설계" meta={`${saved.versions.length}개`} lead="설계마다 작은 막대 하나가 한 학기이고 높이는 학점입니다. 오른쪽 숫자는 졸업까지 더한 학점입니다.">
          <form className="me-save" onSubmit={save}>
            <div className="field">
              <label className="sr" htmlFor={ids.name}>
                저장할 설계의 이름
              </label>
              <input id={ids.name} value={name} maxLength={30} placeholder="이름 (예: 웹공학으로 가는 안)" autoComplete="off" onChange={(e) => setName(e.target.value)} />
            </div>
            <button type="submit" className="btn btn--soft">
              <Icon name="save" />
              지금 설계 저장
            </button>
          </form>
          {/* 한 일을 알리는 줄. 비어 있으면 보이지 않는다 */}
          <p className="said" role="status">
            {done}
          </p>

          <div className="table-wrap">
            <table className="tbl me-list" role="table">
              <caption className="sr">지금 설계와 저장한 설계 목록. 새로 저장한 것부터</caption>
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">
                    설계
                  </th>
                  <th scope="col" role="columnheader">
                    제2트랙
                  </th>
                  <th scope="col" role="columnheader">
                    학기별 학점
                  </th>
                  <th scope="col" role="columnheader" className="n">
                    합계
                  </th>
                  <th scope="col" role="columnheader">
                    <span className="sr">되돌리기와 지우기</span>
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {rows.map((r) => (
                  <tr key={r.id} role="row" className={r.version ? undefined : "is-now"}>
                    <th scope="row" role="rowheader" className="me-list__name">
                      {r.name}
                      {r.time && <small>{r.time} 저장</small>}
                    </th>
                    <td role="cell" className="me-list__track">
                      {r.track2 ? (
                        <>
                          <span className="me-list__k">제2트랙</span> {r.track2}
                        </>
                      ) : (
                        "트랙 미정"
                      )}
                    </td>
                    <td role="cell" className="me-list__spark">
                      <Spark credits={r.credits} current={saved.current} cap={cap} label={sparkText(r)} />
                    </td>
                    <td role="cell" className="n me-list__sum">
                      <b>{r.total}</b>
                      <span className="me-list__k">학점</span>
                    </td>
                    <td role="cell" className="me-list__acts">
                      {/* 버튼 둘의 자리는 그대로 두고 글만 바꾼다. 초점이 두 번째 버튼(취소)에 남는다 */}
                      {r.version && (dropping === r.id ? (
                        <>
                          <button
                            type="button"
                            className="btn btn--sm btn--danger"
                            aria-label={`${r.name} 지우기 확인`}
                            onClick={() => {
                              app.deleteVersion(r.version!.id);
                              setDropping(null);
                              setDone(`「${r.name}」 설계를 지웠습니다.`);
                            }}
                          >
                            지우기 확인
                          </button>
                          {/* 두 번 눌러도 지워지지 않게 「지우기」가 있던 자리에 「취소」가 온다 */}
                          <button type="button" className="btn btn--sm btn--quiet" aria-label={`${r.name} 지우기 취소`} onClick={() => setDropping(null)}>
                            취소
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn btn--sm"
                            aria-label={`${r.name} 되돌리기`}
                            onClick={() => {
                              app.restoreVersion(r.version!.id);
                              setPick(null);
                              setMoved(null);
                              setDone(`「${r.name}」 설계로 되돌렸습니다. 되돌리기 전 설계도 저장했습니다.`);
                            }}
                          >
                            되돌리기
                          </button>
                          <button
                            type="button"
                            className="btn btn--sm btn--quiet me-drop"
                            aria-label={`${r.name} 지우기`}
                            onClick={() => setDropping(r.id)}
                          >
                            지우기
                          </button>
                        </>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {saved.versions.length === 0 && <Empty title="저장한 설계 없음" />}

          <ul className="key" aria-label="막대 색">
            <li>
              <Swatch kind="done" />
              이수
            </li>
            <li>
              <Swatch kind="now" />
              수강 중
            </li>
            <li>
              <Swatch kind="plan" />
              계획
            </li>
            <li>
              <svg className="me-capkey" width="12" height="12" aria-hidden="true" focusable="false">
                <path d="M0 6H12" />
              </svg>
              학기당 한도 <b>{cap}</b>
            </li>
          </ul>
          <TableView>
            <div className="table-wrap">
              {/* 설계 이름을 묶음 머리 줄로 올려 초과학기까지 열세 칸이 핸드폰 폭에 들어오게 한다 */}
              <table className="tbl me-terms">
                <caption className="sr">설계마다 학기별 학점과 합계</caption>
                <thead>
                  <tr>
                    {terms.map((t) => (
                      <th key={t.name} scope="col" aria-label={t.name}>
                        <span className="only-w">{t.short}</span>
                        <span className="only-n">{t.tiny}</span>
                      </th>
                    ))}
                    <th scope="col">합계</th>
                  </tr>
                </thead>
                {rows.map((r) => (
                  <tbody key={r.id}>
                    <tr className="grp">
                      <th colSpan={terms.length + 1} scope="rowgroup">
                        {r.name}
                        {r.time && <span>{r.time} 저장</span>}
                      </th>
                    </tr>
                    <tr>
                      {r.credits.map((c, i) => (
                        <td key={i} className={c === 0 ? "z" : undefined}>
                          {c}
                        </td>
                      ))}
                      <td>
                        <b>{r.total}</b>
                      </td>
                    </tr>
                  </tbody>
                ))}
              </table>
            </div>
          </TableView>
          <Note>자동 설계를 담거나 트랙을 바꾸면 이전 설계가 자동으로 저장됩니다.</Note>
        </Panel>

        <SchoolBox />

        {generals.length > 0 && <Extra courses={generals} />}
      </div>

      <Panel level="sub" title="자료 지우기" className="me-wipe">
        <ul className="notes">
          <li>
            <b>지워지는 것</b> : 학번, 트랙, 관심 분야, 학업계획, 저장한 설계, 받은 로드맵, 비교과 포인트와 성적, 포트폴리오, 커뮤니티에 쓴 글
          </li>
          <li>
            <b>학번 · 제1트랙 변경</b> : 지우지 않고 <a href="#/start">시작 화면</a>에서 고침
          </li>
        </ul>
        {asking ? (
          <div className="confirm me-danger" role="group" aria-label="자료 지우기 확인">
            <b>모든 자료를 지웁니다. 되돌릴 수 없습니다.</b>
            {folio.length > 0 && <p>포트폴리오 {folio.length}건도 지워집니다.</p>}
            {wiping.why && (
              <p className="error" role="alert">
                커뮤니티에 올린 글을 지우지 못했습니다. {wiping.why} 이 기기의 자료만 먼저 지우면 올린 글은 더 지울 수 없습니다.
              </p>
            )}
            <div className="confirm__btns">
              <Button className="btn--danger" icon="trash" onClick={() => !wiping.busy && void wipe(false)}>
                {wiping.busy ? "지우는 중" : wiping.why ? "다시 지우기" : "모두 지우고 다시 시작"}
              </Button>
              {wiping.why && (
                <Button className="btn--danger" onClick={() => void wipe(true)}>
                  이 기기의 자료만 지우기
                </Button>
              )}
              <Button
                disabled={wiping.busy}
                onClick={() => {
                  setAsking(false);
                  setWiping({ busy: false, why: "" });
                }}
              >
                취소
              </Button>
            </div>
          </div>
        ) : (
          <div className="me-reset">
            <Button className="btn--danger" icon="trash" onClick={() => setAsking(true)}>
              자료 지우기
            </Button>
          </div>
        )}
      </Panel>
    </div>
  );
}

/** 트랙을 바꾸면서 전공으로 인정되지 않아 일반선택으로 남은 과목 */
function Extra({ courses }: { courses: Saved["extraCourses"] }) {
  const sum = courses.reduce((acc, c) => acc + c.credits, 0);
  return (
    <Panel level="sub" title="일반선택으로 남은 과목" meta={`${courses.length}과목`}>
      <div className="table-wrap">
        <table className="tbl me-extra">
          <caption className="sr">트랙 변경으로 전공 인정이 되지 않아 일반선택으로 남은 과목</caption>
          <thead>
            <tr>
              <th scope="col">이수구분</th>
              <th scope="col">과목명</th>
              <th scope="col" className="n">
                학점
              </th>
            </tr>
          </thead>
          <tbody>
            {courses.map((c) => (
              <tr key={c.id}>
                <td>
                  <CatTag category={c.category} />
                </td>
                <th scope="row">{c.name}</th>
                <td className="n">{c.credits}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={2}>
                합계
              </th>
              <td className="n">{sum}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <Note>트랙 변경으로 전공 인정이 되지 않은 과목이며 졸업학점에는 그대로 포함됩니다.</Note>
    </Panel>
  );
}
