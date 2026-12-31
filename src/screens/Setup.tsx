// 시작 화면. 학사 DB와 이어져 있지 않아서 학번과 트랙을 직접 고른다. 성적 PDF가 있으면 학번, 다닌 학기, 트랙을 채워 두고 학생이 확인한다.
// 놓는 순서: 첫머리(하는 일 한 문장, 예시 학생, 성곽 선 그림) → 학생 정보 입력 목록과 그 학번의 졸업요건 → 관심 분야 → 시작.
// 이미 쓰고 있으면(#/start) 같은 화면이 고치기로 열린다. 담은 과목은 지우지 않는다. 예시 학생이면 새로 시작한다.
// 예시 학생으로 둘러보면 자동 설계로 지난 학기를 채운 상태에서 시작한다. 관심 분야 고르기는 내 정보 화면도 같이 쓴다.
import "./setup.css";
import { useEffect, useId, useState, type FormEvent } from "react";
import { go } from "../App";
import { INTEREST_GROUPS, MAX_INTERESTS, MIN_INTERESTS } from "../data/interests";
import { buildCatalog, preferTerm, sharedTrack2Courses } from "../data/curriculum";
import { canMinor, entryOf, entryUnits, FREE_ENTRY, FREE_ENTRY_ID, FREE_ENTRY_SINCE, isDept, ONLY_TRACK2, track2Note } from "../data/entries";
import { attendedFrom, attendedOf, standingOf, type Attended } from "../lib/attended";
import { autoPlan } from "../lib/autoPlan";
import { sheetSlots, type GradeSheet } from "../lib/gradePdf";
import { loadSolver } from "../lib/highsSolver";
import { applyRequirementVersion, entryYearOf, REQ } from "../lib/requirements";
import { guessTracks, type TrackGuess } from "../lib/sheetTracks";
import { wipeRest } from "../lib/wipe";
import { calFrom, calIndex, REGULAR, TRACK_GROUPS, trackOf, upcomingCalendar, useRoot, type SemesterPlan, type SetupInput } from "../state/store";
import { AttendedPicker, stepName } from "../ui/AttendedPicker";
import { Note, Panel, Seg } from "../ui/kit";
import { MajorWay } from "../ui/MajorWay";
import { MySpec } from "../ui/MySpec";
import { SheetPick, takeSheet, type Whose } from "../ui/SheetPick";
import { TrackPicker } from "../ui/TrackPicker";
import { CourseName } from "../ui/words";
import { keepSheet } from "./PastImport";

// 예시 학생은 지어낸 학번이다. 25학번이 휴학 없이 다니면 2027년 1학기가 3-1이다.
const DEMO: SetupInput = {
  studentId: "2571234",
  track1: "빅데이터트랙",
  track2: "웹공학트랙",
  interests: ["인공지능", "데이터분석", "웹개발"],
  attended: { current: 4, anchor: { year: 2027, term: 1 }, rests: {}, last: 4 },
};

/** 예시 학생의 지난 학기와 이번 학기를 자동 설계로 채운다. 남은 학기는 비워 둔다. */
async function demoPlans(input: SetupInput): Promise<SemesterPlan[]> {
  const track1 = trackOf(input.track1)!;
  const track2 = trackOf(input.track2);
  const entryYear = entryYearOf(input.studentId);
  const student = { track1, track2, entryYear };
  applyRequirementVersion(student);
  const solver = await loadSolver();
  const result = autoPlan(
    {
      courses: [...buildCatalog(student).courses, ...sharedTrack2Courses(student)],
      taken: [],
      semesters: Array.from({ length: REGULAR }, (_, i) => i),
      termOf: (i) => ((i % 2) + 1) as 1 | 2,
      capOf: () => REQ.baseCreditsPerSemester,
      req: REQ,
      hasTrack2: !!track2,
      interests: input.interests,
      prefer: preferTerm(student),
    },
    solver,
  );
  return result.semesters.map((s) => (s.semester <= input.attended.current ? { courseIds: s.courseIds, free: s.free } : { courseIds: [], free: 0 }));
}

/* ───────── 고르기 부품 (내 정보 화면도 쓴다) ───────── */

/**
 * 관심 분야 고르기. 누르면 onToggle이 불린다. 더 고를 수 없으면(MAX_INTERESTS개) 고르지 않은 것을 잠근다.
 * said는 방금 누른 것이 받아들여지지 않았을 때 알리는 한 줄이다.
 */
export function InterestPicker({ id, value, onToggle, said }: { id?: string; value: string[]; onToggle: (tag: string) => void; said?: string | null }) {
  const full = value.length >= MAX_INTERESTS;
  return (
    <div id={id} className="tags su-tags" role="group" aria-label={`관심 분야 ${value.length}개 선택. ${MIN_INTERESTS}개 이상 ${MAX_INTERESTS}개 이하`} tabIndex={-1}>
      {INTEREST_GROUPS.map((g) => (
        <div key={g.label} className="tags__group">
          <span>{g.label}</span>
          <div className="tags__list">
            {g.tags.map((tag) => {
              const on = value.includes(tag);
              return (
                <button key={tag} type="button" className="tag-btn" aria-pressed={on} disabled={full && !on} onClick={() => onToggle(tag)}>
                  {tag}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <p className="said" role="status">
        {said}
      </p>
    </div>
  );
}

/* ───────── 낙산 성곽 선 그림 ───────── */

// 성벽이 왼쪽에서 낮게 이어지다가 오른쪽에서 계단처럼 올라 누각 앞을 지난다.
// 카드의 폭을 다 쓴다. 카드가 그림보다 좁으면 왼쪽이 잘리고 누각은 늘 오른쪽 끝에 남는다 (xMaxYMax slice).
const ART = { w: 1180, h: 190, seg: 48, merlon: 16 };
/** 성벽 조각마다 윗선의 높이 (왼쪽부터) */
const TOPS = [150, 146, 144, 145, 149, 154, 158, 160, 160, 158, 155, 151, 146, 140, 132, 123, 113, 103, 94, 86, 79, 74, 70, 70, 70, 70];

function Castle() {
  const segs = TOPS.map((y, k) => ({ x: k * ART.seg - 52, y }));
  const first = segs[0]!;
  // 성벽의 윤곽. 여장(성가퀴)을 따라 오르내린다. 안을 채워 뒤의 능선과 누각을 가린다
  const outline = `${segs.map(({ x, y }, k) => `${k === 0 ? `M${x} ${y}` : `V${y}`}H${x + 3}V${y - ART.merlon}H${x + 45}V${y}H${x + ART.seg}`).join("")}V${ART.h + 20}H${first.x}Z`;
  // 여장 아래의 윗선과 여장 위의 덮개돌
  const top = segs.map(({ x, y }) => `M${x + 3} ${y}H${x + 45}M${x + 3} ${y - ART.merlon + 3}H${x + 45}`).join("");
  // 여장마다 총안 셋
  const holes = segs.map(({ x, y }) => [9, 22, 35].map((dx) => `M${x + dx} ${y - 9}h4v4h-4z`).join("")).join("");
  return (
    <svg className="su-art" viewBox={`0 0 ${ART.w} ${ART.h}`} preserveAspectRatio="xMaxYMax slice" aria-hidden="true" focusable="false">
      {/* 먼 능선 */}
      <path className="su-art__hill" d="M0 122C70 92 130 78 200 92S330 132 400 126S560 84 650 92S780 108 860 104V190H0Z" />
      {/* 누각. 성벽 뒤에 서 있다 */}
      <g className="su-art__near">
        <path className="su-art__fill" d="M1047 28Q1064 24 1074 10H1120Q1130 24 1147 28Z" />
        <path d="M1055 28V32H1139V28M1069 32V66M1087 32V66M1107 32V66M1125 32V66M1063 47H1131" />
      </g>
      <path className="su-art__near su-art__fill" d={outline} />
      <path className="su-art__near" d={top} />
      <path className="su-art__far" d={holes} />
    </svg>
  );
}

/* ───────── 쪽 ───────── */

/** 알림이 붙는 자리. demo는 첫머리의 예시 학생 버튼, demo2는 맨 아래의 예시 학생 버튼이다 */
type Field = "id" | "whose" | "terms" | "track1" | "entry" | "track2" | "interests" | "demo" | "demo2";

/** 학번 셋째 자리로 짐작하는 입학 학부. 디자인대학(5)은 학부가 둘이라 짐작하지 않는다. 미리 골라 둘 뿐이고 학생이 고친다 */
const UNIT_HINT: Record<string, string> = { 1: "인문", 3: "사회", 7: "IT", 9: "상상력" };

/** 성적 PDF의 학과 칸이 트랙 이름이나 학부 이름과 똑같을 때만 그 트랙이나 학부를 고른다. gone은 지금 목록에 없는 트랙의 이름이다 */
function readDept(dept: string | undefined, entryYear: number): { track?: string; entry?: string; gone?: string } {
  const name = dept?.replace(/\s/g, "");
  if (!name) return {};
  const track = TRACK_GROUPS.flatMap((g) => g.refs.map((r) => r.track)).find((t) => t.name.replace(/\s/g, "") === name && t.name !== FREE_ENTRY && t.id !== ONLY_TRACK2);
  if (track) return { track: track.id };
  const entry = entryUnits(entryYear).find((e) => e.name.replace(/\s/g, "") === name)?.id;
  return entry ? { entry } : name.endsWith("트랙") ? { gone: dept } : {};
}

export function Setup() {
  const { app, setup } = useRoot();
  /** 고치는 중인 내 자료. 예시 학생은 고치지 않고 새로 시작한다 */
  const mine = app && !app.saved.demo ? app : null;
  const uid = useId();
  const ids = { id: `${uid}-id`, whose: `${uid}-who`, terms: `${uid}-terms`, track1: `${uid}-t1`, entry: `${uid}-en`, track2: `${uid}-t2`, interests: `${uid}-in`, error: `${uid}-err` };
  /** 이번 학기. 오늘 날짜로 정한다 */
  const [now] = useState(() => calIndex(upcomingCalendar()));
  const [studentId, setStudentId] = useState(mine?.saved.studentId ?? "");
  /** 저장된 계획에서 읽은 다닌 학기 */
  const savedTerms = (): Attended => (mine ? attendedOf(mine.student.entryYear, mine.plans, mine.calOf, mine.current, now, mine.student.admission) : { base: 0, off: [] });
  const [attended, setAttended] = useState(savedTerms);
  /** 다닌 학기를 고쳤는지. 고치지 않았으면 저장된 휴학과 지금 학기를 그대로 둔다 */
  const [termsMoved, setTermsMoved] = useState(!mine);
  /** 쉰 학기 없이 다녔다고 확인했는지 */
  const [sure, setSure] = useState(!!mine);
  const [track1, setTrack1] = useState(mine?.saved.track1 ?? "");
  /** 트랙 미정으로 할지. 직접 고르기 전에는 1학년이면 미정이다 */
  const [openMode, setOpenMode] = useState<boolean | null>(mine ? !mine.saved.track1 : null);
  const [entry, setEntry] = useState<string | null>(mine?.saved.entry ?? (mine?.saved.track1 ? "" : null));
  const [track2, setTrack2] = useState(mine?.saved.track2 ?? "");
  const [minor, setMinor] = useState(!!mine?.saved.minor);
  const [interests, setInterests] = useState<string[]>(mine?.saved.interests ?? []);
  const [sheet, setSheet] = useState<GradeSheet | null>(null);
  /** 성적 PDF의 과목으로 짐작한 두 트랙 */
  const [guess, setGuess] = useState<[TrackGuess | null, TrackGuess | null]>([null, null]);
  /** PDF의 학번이 저장된 학번과 다를 때 학생이 고른 까닭 */
  const [whose, setWhose] = useState<Whose | null>(null);
  const [error, setError] = useState<{ at: Field; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const clearError = (...at: Field[]) => error && at.includes(error.at) && setError(null);

  // 앞 두 자리가 올해보다 뒤면 잘못 넣은 학번이라 졸업요건을 고르지 않는다 (99학번을 2099년 입학으로 읽지 않게)
  const entryYear = /^\d{2}/.test(studentId) && entryYearOf(studentId) <= calFrom(now).year ? entryYearOf(studentId) : null;
  const standing = entryYear === null ? null : standingOf(entryYear, attended, now);
  const units = entryUnits(entryYear ?? calFrom(now).year);
  const undecided = openMode ?? (standing !== null && standing.step < 2 && !track1);
  const unit = entry ?? UNIT_HINT[studentId[2] ?? ""] ?? "";
  const ref1 = undecided ? undefined : trackOf(track1);
  const ref2 = ref1 && trackOf(track2);
  const dept = !!ref1 && isDept(ref1);
  /** 제2트랙을 부전공으로 들을 수 있는지와 골랐는지 */
  const asksMinor = !!ref2 && ref2 !== ref1 && canMinor({ track1: ref1, admission: standing?.save?.admission });
  const byMinor = asksMinor && minor;
  /** 트랙을 정한 학생에게 상상력인재학부로 입학했는지 묻는다. 25학번부터 필수교양 한 과목이 다르다 */
  const asksFree = !!ref1 && entryYear !== null && entryYear >= FREE_ENTRY_SINCE && !!entryOf(FREE_ENTRY_ID, entryYear)?.refs.some((r) => r.track.id === ref1.track.id);
  const fromFree = asksFree && unit === FREE_ENTRY_ID;
  /** 저장할 입학 학부 */
  const entryNow = undecided ? unit : fromFree ? FREE_ENTRY_ID : entry && (entry !== FREE_ENTRY_ID || (entryYear ?? 0) < FREE_ENTRY_SINCE) ? entry : undefined;

  const toggle = (tag: string) => {
    setInterests((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : prev.length >= MAX_INTERESTS ? prev : [...prev, tag]));
    clearError("interests");
  };
  const typeId = (value: string) => {
    const id = value.replace(/\D/g, "");
    // 입학년도가 바뀌면 쉰 학기를 다시 고른다
    if (id.slice(0, 2) !== studentId.slice(0, 2)) {
      const year = /^\d{2}/.test(id) && entryYearOf(id) <= calFrom(now).year ? entryYearOf(id) : null;
      setAttended(sheet && year !== null ? attendedFrom(year, sheetSlots(sheet), now) : { base: 0, off: [] });
      setTermsMoved(true);
      setSure(false);
    }
    setStudentId(id);
    clearError("id", "terms");
  };

  /** PDF에서 읽거나 짐작한 칸만 채운다. 없는 칸은 학생이 고른 것을 그대로 둔다. 다른 학생이면(other) 앞 학생의 것을 모두 비우고 채운다 */
  const readSheet = (got: GradeSheet, who: Whose | null = null) => {
    const id = got.studentId ?? studentId;
    const year = /^\d{7}$/.test(id) ? entryYearOf(id) : null;
    const other = who === "other";
    // 다른 학생이면 빈 칸에서, 내 성적표라고 고르면 저장된 값에서, 아니면 지금 고른 값에서 채운다
    const old = who && mine?.saved;
    const from1 = other ? "" : old ? (old.track1 ?? "") : track1;
    const from2 = other ? "" : old ? (old.track2 ?? "") : track2;
    setSheet(got);
    setWhose(who);
    setStudentId(id);
    setError(null);
    if (who) setInterests(other || !mine ? [] : mine.saved.interests);
    if (year === null || year > calFrom(now).year) return;
    // 이미 쓰던 내 자료면 적어 둔 다닌 학기와 트랙을 앞세운다. PDF와 다르면 과목을 확인하는 화면에서 알린다
    const same = mine?.saved.studentId === id;
    const was = other || id.slice(0, 2) !== (old?.studentId ?? studentId).slice(0, 2) ? undefined : old ? savedTerms() : attended;
    const next = attendedFrom(year, sheetSlots(got), now, was, same);
    if (!same || next.off.join() !== attended.off.join()) {
      setAttended(next);
      setTermsMoved(true);
    }
    setSure(true);
    const tracks = guessTracks(got, TRACK_GROUPS.flatMap((g) => g.refs));
    setGuess(tracks);
    if (same && track1) return;
    const from = readDept(got.dept, year);
    const found = from.track ?? (from.gone ? undefined : tracks[0]?.ref.track.id);
    const first = found ?? from1;
    const second = tracks[1]?.ref.track.id ?? from2;
    setTrack1(first);
    setTrack2(second !== first ? second : "");
    if (found || who) setOpenMode(first ? false : null);
    if (from.entry || who) setEntry(from.entry ?? (other ? null : (old?.entry ?? null)));
  };
  // 다른 화면에서 고른 PDF를 넘겨받는다
  useEffect(() => {
    const got = takeSheet();
    if (!got) return;
    readSheet(got.sheet, got.whose);
    toForm();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 잘못된 칸에 알림을 달고 그 칸으로 간다. 화면은 아래의 효과가 알림이 보이는 자리로 옮긴다 */
  const fail = (at: Exclude<Field, "demo" | "demo2">, text: string) => {
    setError({ at, text });
    document.getElementById(ids[at])?.focus({ preventScroll: true });
  };
  // 관심 분야 칸은 핸드폰 화면보다 길어서 칸에 맞춰 옮기면 알림이 화면 밖에 놓인다. 알림을 가운데에 맞춘다.
  useEffect(() => {
    if (error) document.getElementById(ids.error)?.scrollIntoView({ block: error.at === "demo" || error.at === "demo2" ? "nearest" : "center" });
  }, [error, ids.error]);

  /** 저장된 내 자료와 학번이 다른 PDF를 골랐는지. 학번만 고칠지 새로 시작할지 학생이 정한다 */
  const strange = !!mine && !!sheet?.studentId && sheet.studentId !== mine.saved.studentId && studentId === sheet.studentId;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{7}$/.test(studentId)) return fail("id", "학번 7자리를 숫자로 입력하시기 바랍니다.");
    if (entryYear === null || !standing) return fail("id", `학번 앞 두 자리(입학년도)가 ${calFrom(now).year}년보다 뒤입니다.`);
    if (strange && !whose) return fail("whose", "내 성적표인지 다른 학생의 성적표인지 고르시기 바랍니다.");
    if (termsMoved && (!standing.save || (standing.step >= REGULAR && !sure))) return fail("terms", `휴학 없이 세면 ${standing.step + 1}학기째입니다. 휴학한 학기를 눌러 빼시기 바랍니다.`);
    if (undecided ? !units.some((u) => u.id === unit) : !ref1) return undecided ? fail("entry", "입학한 학부를 선택하시기 바랍니다.") : fail("track1", "제1트랙을 선택하시기 바랍니다.");
    if (ref1 && track1 === track2) return fail("track2", "제1트랙과 제2트랙은 서로 달라야 합니다.");
    if (interests.length < MIN_INTERESTS) return fail("interests", `관심 분야를 ${MIN_INTERESTS}개 이상 선택하시기 바랍니다.`);
    setError(null);
    const input = { studentId, track1: ref1 ? track1 : null, entry: entryNow, track2: (ref1 && track2) || null, minor: byMinor, interests };
    if (mine && !(strange && whose === "other")) mine.reopen({ ...input, attended: termsMoved ? standing.save : null });
    else if (standing.save) {
      if (mine) {
        const why = await wipeRest(false);
        if (why) return fail("whose", why);
      }
      setup({ ...input, attended: standing.save });
    }
    if (sheet) keepSheet(studentId, sheet);
    go(sheet ? "import" : "home");
  };

  const demo = (at: "demo" | "demo2") => {
    setBusy(true);
    setError(null);
    demoPlans(DEMO)
      .then((plans) => {
        setup(DEMO, plans, true);
        go("home");
      })
      .catch(() => {
        setBusy(false);
        setError({ at, text: "예시 자료를 만들지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도하시기 바랍니다." });
      });
  };
  /** 첫머리의 「학번으로 시작하기」. 아래의 학번 칸으로 간다 */
  const toForm = () => {
    const el = document.getElementById(ids.id);
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
  };
  const demoText = busy ? "예시 자료 준비 중" : "예시 학생으로 둘러보기";

  const alertAt = (at: Field) =>
    error?.at === at && (
      <p className="error" role="alert" id={ids.error}>
        {error.text}
      </p>
    );
  const bad = (at: Field) => (error?.at === at ? ids.error : undefined);
  const demo1 = trackOf(DEMO.track1)?.track.name ?? DEMO.track1;
  const demo2 = trackOf(DEMO.track2)?.track.name ?? DEMO.track2;
  const lastSlot = calFrom(now - 1);
  const gone = sheet && entryYear !== null ? readDept(sheet.dept, entryYear).gone : undefined;
  /** 성적 PDF로 골라 둔 트랙의 근거 */
  const why = (slot: 1 | 2, id: string) => {
    const hit = sheet && guess[slot - 1];
    return hit && hit.ref.track.id === id && <Note>성적 PDF의 제{slot}트랙 과목 {hit.of}개 가운데 {hit.hit}개가 이 트랙의 교육과정에 있습니다. 다르면 고칩니다.</Note>;
  };

  return (
    <>
      <section className="su-hero" aria-label="낙산 네비 소개">
        <div className="su-hero__in">
          {/* 이름과 심벌은 바로 위의 머리글에 있다 */}
          <p className="su-hero__brand">한성대학교 학업 설계 지원</p>
          {/* 처음 온 사람이 무엇을 하는 곳인지 이 한 문장으로 안다 */}
          <p className="su-hero__lead">
            <span>졸업요건을 확인하고</span> <span>남은 학기를 설계합니다</span>
          </p>
          <ul className="su-hero__list">
            <li>졸업요건 판정</li>
            <li>학기별 학업계획</li>
            <li>자동 설계</li>
            <li>트랙 비교</li>
          </ul>
          <div className="su-hero__btns">
            {app ? (
              <a className="btn btn--pri btn--lg" href="#/home">
                {mine ? "내 자료로 계속" : "예시 계속 보기"}
              </a>
            ) : (
              <button type="button" className="btn btn--pri btn--lg" onClick={() => demo("demo")} disabled={busy}>
                {demoText}
              </button>
            )}
            <button type="button" className="btn btn--soft btn--lg" onClick={toForm} disabled={busy}>
              {mine ? "학번과 트랙 고치기" : "학번으로 시작하기"}
            </button>
          </div>
          {alertAt("demo")}
          {mine ? (
            <p className="su-hero__note">아래에서 고치고 저장해도 담은 과목은 남습니다. 고치기 전 설계도 따로 보관합니다.</p>
          ) : (
            <p className="su-hero__note">
              <b>
                <span>
                  예시 학생 {DEMO.studentId.slice(0, 2)}학번 · {demo1} · {demo2}
                </span>
                <span>
                  {stepName(DEMO.attended.current)} ({DEMO.attended.anchor.year}년 {DEMO.attended.anchor.term}학기)
                </span>
              </b>
              ※ 지난 학기 과목은 자동 설계로 채운 예시입니다.
            </p>
          )}
        </div>
        <Castle />
      </section>

      <form className="su-body" onSubmit={submit} noValidate>
        <div className="cols cols--7-5 su-cols">
          <Panel title="학생 정보">
            <div className="su-form">
              <div className="su-row">
                <label className="su-k" htmlFor={ids.id}>
                  학번
                </label>
                <div className="su-v field">
                  <div className="su-line">
                    <input
                      id={ids.id}
                      className="su-id"
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={7}
                      placeholder="예: 2571234"
                      value={studentId}
                      aria-invalid={error?.at === "id" || undefined}
                      aria-describedby={bad("id")}
                      onChange={(e) => typeId(e.target.value)}
                    />
                    <SheetPick onRead={(got) => readSheet(got)} onFail={() => setSheet(null)}>
                      성적 PDF로 채우기
                    </SheetPick>
                  </div>
                  {alertAt("id")}
                  {sheet ? (
                    <p className="su-read" role="status">
                      <b>
                        성적 PDF에서 {sheet.terms.length}학기 {sheet.terms.reduce((acc, t) => acc + t.rows.length, 0)}과목을 읽었습니다.
                      </b>{" "}
                      {interests.length < MIN_INTERESTS ? "관심 분야를 고르고" : "아래를 확인하고"} 「{mine ? "저장" : "시작"}」을 누르면 과목을 확인하고 담습니다.
                    </p>
                  ) : (
                    <Note>종합정보시스템에서 저장한 성적 PDF가 있으면 학번과 휴학, 트랙, 지난 과목까지 채웁니다. 파일은 이 기기 안에서만 읽습니다.</Note>
                  )}
                  {strange && (
                    <div id={ids.whose} tabIndex={-1} className="su-whose" role="group" aria-label="저장된 학번과 다른 성적 PDF">
                      {alertAt("whose")}
                      <b>저장된 학번({mine!.saved.studentId})과 다른 성적 PDF입니다</b>
                      <Seg
                        label="누구의 성적표인지"
                        value={whose ?? ""}
                        options={[
                          { value: "typo", label: "내 성적표" },
                          { value: "other", label: "다른 학생" },
                        ]}
                        onChange={(v) => v && readSheet(sheet!, v)}
                      />
                      {whose && <Note>{whose === "typo" ? "학번을 고치고 다닌 학기와 트랙은 PDF에 맞춥니다. 담은 과목과 앞으로의 계획은 그대로 둡니다." : "지금 이 기기에 저장된 과목과 계획, 저장한 설계를 모두 지우고 이 PDF로 새로 시작합니다."}</Note>}
                    </div>
                  )}
                </div>
              </div>

              {entryYear !== null && (
                <div className="su-row">
                  <span className="su-k">다닌 학기</span>
                  <div className="su-v field">
                    {alertAt("terms")}
                    <AttendedPicker
                      id={ids.terms}
                      entryYear={entryYear}
                      now={now}
                      value={attended}
                      describedBy={bad("terms")}
                      onChange={(next) => {
                        setAttended(next);
                        setTermsMoved(true);
                        setSure(true);
                        clearError("terms");
                      }}
                    />
                    {standing && standing.step >= REGULAR && standing.save && !sure && (
                      <button
                        type="button"
                        className="btn btn--sm su-sure"
                        onClick={() => {
                          setSure(true);
                          clearError("terms");
                        }}
                      >
                        휴학 없이 다녔습니다
                      </button>
                    )}
                    {sheet && entryYear * 2 < now && !sheetSlots(sheet).includes(now - 1) && !attended.off.includes(now - 1) && (
                      <Note>
                        성적 PDF에 {lastSlot.year}년 {lastSlot.term}학기가 없습니다. 휴학했으면 눌러서 뺍니다.
                      </Note>
                    )}
                  </div>
                </div>
              )}

              <div className="su-row">
                <span className="su-k">
                  제1트랙
                  <small>입학한 학과 · 트랙</small>
                </span>
                <div className="su-v field">
                  <Seg
                    label="제1트랙을 정했는지"
                    value={undecided}
                    options={[
                      { value: false, label: "정했음" },
                      { value: true, label: "아직 미정" },
                    ]}
                    onChange={(v) => {
                      setOpenMode(v);
                      clearError("track1", "entry", "track2");
                    }}
                  />
                  {undecided ? (
                    <>
                      <select
                        id={ids.entry}
                        aria-label="입학한 학부"
                        value={unit}
                        aria-invalid={error?.at === "entry" || undefined}
                        aria-describedby={bad("entry")}
                        onChange={(e) => {
                          setEntry(e.target.value);
                          clearError("entry");
                        }}
                      >
                        <option value="">입학한 학부 선택</option>
                        {units.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                            {u.note ? ` (${u.note})` : ""}
                          </option>
                        ))}
                      </select>
                      {alertAt("entry")}
                      <Note>트랙은 2학년에 올라갈 때 고릅니다. 1학년 2학기 11월에 신청합니다. 학과나 예술학부 전공으로 입학했으면 「정했음」에서 고릅니다.</Note>
                    </>
                  ) : (
                    <>
                      <TrackPicker
                        id={ids.track1}
                        title="제1트랙"
                        value={track1}
                        empty="단과대학과 트랙 선택"
                        required
                        blocked={(t) => (t === ONLY_TRACK2 ? "제2트랙으로만 선택" : t === FREE_ENTRY ? "「아직 미정」에서 선택" : null)}
                        invalid={error?.at === "track1"}
                        describedBy={bad("track1")}
                        onChange={(v) => {
                          setTrack1(v);
                          setOpenMode(false);
                          clearError("track1", "track2");
                        }}
                      />
                      {alertAt("track1")}
                      {why(1, track1)}
                      {gone && <Note>성적 PDF에 적힌 {gone}은 지금 목록에 없습니다. 이어진 트랙을 고르시기 바랍니다.</Note>}
                      {asksFree && (
                        <>
                          <label className="check">
                            <input type="checkbox" checked={fromFree} onChange={(e) => setEntry(e.target.checked ? FREE_ENTRY_ID : "")} />
                            {FREE_ENTRY}(자율전공)로 입학
                          </label>
                          {fromFree && <Note>필수교양에서 한성 이마기난스 대신 AI+X 전공탐색을 듣습니다.</Note>}
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>

              {!undecided && (
                <div className="su-row">
                  <label className="su-k" htmlFor={ids.track2}>
                    제2트랙
                    <small>{dept ? "없어도 졸업" : "미정이면 비워 둠"}</small>
                  </label>
                  <div className="su-v field">
                    <TrackPicker
                      id={ids.track2}
                      title="제2트랙"
                      value={track2}
                      empty={dept ? "없음 (심화전공)" : "아직 없음"}
                      blocked={(t) => (t === track1 ? "제1트랙으로 선택함" : t === FREE_ENTRY ? "트랙이 아님" : null)}
                      note={(t) => track2Note(trackOf(t), trackOf(track1), entryYear)}
                      invalid={error?.at === "track2"}
                      describedBy={bad("track2")}
                      onChange={(v) => {
                        setTrack2(v);
                        clearError("track2");
                      }}
                    />
                    {alertAt("track2")}
                    {why(2, track2)}
                    {!track2 && !!sheet?.terms.some((t) => t.rows.some((r) => r.slot === 2)) && <Note>성적 PDF에 제2트랙 과목이 있습니다. 제2트랙을 고르면 전공으로 셉니다.</Note>}
                    {dept && !ref2 && <Note>학과나 전공으로 입학했으면 제2트랙 없이 전공 78학점으로 졸업합니다. 제2트랙을 고르면 39학점씩 두 곳이나 57학점과 부전공 21학점으로 나눕니다.</Note>}
                    {asksMinor && <MajorWay value={minor} main={ref1!.track.name} second={ref2!.track.name} onChange={setMinor} />}
                  </div>
                </div>
              )}
            </div>
          </Panel>

          <Panel level="sub" title="적용 졸업요건" meta={entryYear !== null && ref1 ? <CourseName name={ref1.track.name} /> : undefined}>
            {entryYear === null ? (
              <p className="su-wait">학번을 적으면 그 학번의 졸업요건을 보입니다.</p>
            ) : (
              <MySpec student={{ entryYear, track1: ref1, track2: ref2, entry: entryOf(entryNow, entryYear), admission: standing?.save?.admission, minor: byMinor }} />
            )}
          </Panel>
        </div>

        <Panel title="관심 분야" meta={`선택 ${interests.length} / ${MAX_INTERESTS} · ${MIN_INTERESTS}개 이상`}>
          {/* 알림은 위에 둔다. 아래에 두면 핸드폰에서 이 칸으로 왔을 때 화면 밖에 놓인다 */}
          {alertAt("interests")}
          <InterestPicker id={ids.interests} value={interests} onToggle={toggle} />
          <Note>요건이 같은 과목 가운데 관심 분야 과목을 자동 설계가 먼저 배정합니다.</Note>
        </Panel>

        {alertAt("demo2")}
        {app && !mine && <p className="su-swap">시작하면 예시 자료를 지우고 새로 시작합니다.</p>}
        <div className="su-go">
          <button type="submit" className="btn btn--pri btn--lg" disabled={busy}>
            {mine ? "저장" : "시작"}
          </button>
          {app ? (
            <a className="btn btn--lg" href="#/home">
              취소
            </a>
          ) : (
            <button type="button" className="btn btn--lg" onClick={() => demo("demo2")} disabled={busy}>
              {demoText}
            </button>
          )}
        </div>
      </form>
    </>
  );
}
