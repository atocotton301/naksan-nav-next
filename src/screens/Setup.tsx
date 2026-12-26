// 시작 화면. 학사 DB와 이어져 있지 않아서 학번과 트랙을 직접 고른다.
// 놓는 순서: 첫머리(하는 일 한 문장, 예시 학생, 성곽 선 그림) → 학생 정보 입력 목록과 적용 졸업요건 → 관심 분야 → 시작.
// 예시 학생으로 둘러보면 자동 설계로 지난 학기를 채운 상태에서 시작한다.
// 입력 목록의 고르기 부품(TrackSelect, TermPair, InterestPicker)은 내 정보 화면도 같이 쓴다.
import "./setup.css";
import { useEffect, useId, useState, type FormEvent } from "react";
import { INTEREST_GROUPS, MAX_INTERESTS, MIN_INTERESTS } from "../data/interests";
import { buildCatalog, sharedTrack2Courses } from "../data/curriculum";
import { autoPlan } from "../lib/autoPlan";
import { loadSolver } from "../lib/highsSolver";
import { STUDY_LABELS } from "../lib/terms";
import { applyRequirementVersion, entryYearOf, REQ, requirementVersion } from "../lib/requirements";
import { calFrom, calIndex, REGULAR, TRACK_GROUPS, trackOf, upcomingCalendar, useRoot, type Calendar, type SemesterPlan, type SetupInput } from "../state/store";
import { Mark } from "../ui/icons";
import { Note, Panel } from "../ui/kit";
import { SpecBars } from "./Basis";

// 예시 학생은 지어낸 학번이다. 25학번이 휴학 없이 다니면 2027년 1학기가 3-1이다.
const DEMO: SetupInput = {
  studentId: "2591234",
  track1: "빅데이터트랙",
  track2: "웹공학트랙",
  interests: ["인공지능", "데이터분석", "웹개발"],
  current: 4,
  anchor: { year: 2027, term: 1 },
};

/** 휴학 없이 다녔다면 그 달력 학기에 듣는 학기 (0 = 1-1) */
const studyAt = (entryYear: number, cal: Calendar) => Math.max(0, Math.min(REGULAR - 1, calIndex(cal) - entryYear * 2));

/** 예시 학생의 지난 학기와 이번 학기를 자동 설계로 채운다. 남은 학기는 비워 둔다. */
async function demoPlans(input: SetupInput): Promise<SemesterPlan[]> {
  const track1 = trackOf(input.track1)!;
  const track2 = trackOf(input.track2);
  const entryYear = entryYearOf(input.studentId);
  applyRequirementVersion(entryYear);
  const student = { track1, track2, entryYear };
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
    },
    solver,
  );
  return result.semesters.map((s) => (s.semester <= input.current ? { courseIds: s.courseIds, free: s.free } : { courseIds: [], free: 0 }));
}

/** "3-1" → "3학년 1학기" */
const studyName = (i: number) => {
  const [year, term] = (STUDY_LABELS[i] ?? "").split("-");
  return `${year}학년 ${term}학기`;
};

/* ───────── 고르기 부품 (내 정보 화면도 쓴다) ───────── */

/** 트랙 고르기. 단과대학과 학부로 묶어 보여 준다. disabledId는 고를 수 없는 트랙(다른 쪽에서 이미 고른 트랙)이다 */
export function TrackSelect({
  id,
  value,
  onChange,
  empty,
  disabledId,
  invalid,
  describedBy,
}: {
  id?: string;
  value: string;
  onChange: (trackId: string) => void;
  /** 고르지 않은 상태의 글 */
  empty: string;
  disabledId?: string | null;
  invalid?: boolean;
  describedBy?: string;
}) {
  return (
    <select id={id} value={value} aria-invalid={invalid || undefined} aria-describedby={describedBy} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty}</option>
      {TRACK_GROUPS.map((g) => (
        <optgroup key={g.name} label={g.name}>
          {g.refs.map((r) => (
            <option key={r.track.id} value={r.track.id} disabled={r.track.id === disabledId}>
              {r.track.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/** 지금 학기 고르기: 학년과 학기, 그 학기가 열리는 연도와 학기. cals는 고를 수 있는 달력 학기(calIndex)다 */
export function TermPair({
  current,
  onCurrent,
  cal,
  cals,
  onCal,
}: {
  current: number;
  onCurrent: (semester: number) => void;
  cal: number;
  cals: number[];
  onCal: (cal: Calendar) => void;
}) {
  return (
    <div className="pair">
      <select aria-label="지금 학년과 학기" value={current} onChange={(e) => onCurrent(Number(e.target.value))}>
        {STUDY_LABELS.map((label, i) => (
          <option key={label} value={i}>
            {studyName(i)}
          </option>
        ))}
      </select>
      <select aria-label="지금 학기의 연도와 학기" value={cal} onChange={(e) => onCal(calFrom(Number(e.target.value)))}>
        {cals.map((index) => {
          const c = calFrom(index);
          return (
            <option key={index} value={index}>
              {c.year}년 {c.term}학기
            </option>
          );
        })}
      </select>
    </div>
  );
}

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
const ART = { w: 1180, h: 190, seg: 48, merlon: 16, course: 16 };
/** 성벽 조각마다 윗선의 높이 (왼쪽부터) */
const TOPS = [150, 146, 144, 145, 149, 154, 158, 160, 160, 158, 155, 151, 146, 140, 132, 123, 113, 103, 94, 86, 79, 74, 70, 70, 70, 70];

function Castle() {
  const segs = TOPS.map((y, k) => ({ x: k * ART.seg - 52, y }));
  const first = segs[0]!;
  // 성벽의 윤곽. 여장(성가퀴)을 따라 오르내린다. 안을 채워 뒤의 능선과 누각과 나무를 가린다
  const outline = `${segs.map(({ x, y }, k) => `${k === 0 ? `M${x} ${y}` : `V${y}`}H${x + 3}V${y - ART.merlon}H${x + 45}V${y}H${x + ART.seg}`).join("")}V${ART.h + 20}H${first.x}Z`;
  // 여장 아래의 윗선과 여장 위의 덮개돌
  const top = segs.map(({ x, y }) => `M${x + 3} ${y}H${x + 45}M${x + 3} ${y - ART.merlon + 3}H${x + 45}`).join("");
  // 여장마다 총안 셋
  const holes = segs.map(({ x, y }) => [9, 22, 35].map((dx) => `M${x + dx} ${y - 9}h4v4h-4z`).join("")).join("");
  // 성돌: 윗선 아래 세 켜만 그린다. 가로줄과 엇갈린 세로줄
  const stones = segs
    .map(({ x, y }) => {
      let d = "";
      for (let row = 0, y0 = y; row < 3 && y0 < ART.h; row++, y0 += ART.course) {
        d += `M${x} ${y0 + ART.course}H${x + ART.seg}`;
        d += (row % 2 === 0 ? [12, 36] : [0, 24]).map((dx) => `M${x + dx} ${y0}v${ART.course}`).join("");
      }
      return d;
    })
    .join("");
  return (
    <svg className="su-art" viewBox={`0 0 ${ART.w} ${ART.h}`} preserveAspectRatio="xMaxYMax slice" aria-hidden="true" focusable="false">
      {/* 먼 능선과 나무 */}
      <g className="su-art__far">
        <path d="M0 122C70 92 130 78 200 92S330 132 400 126S560 84 650 92S780 108 860 104" />
        <circle cx="1004" cy="58" r="11" />
        <circle cx="1025" cy="46" r="14" />
        <circle cx="1166" cy="42" r="13" />
        <path d="M1004 69V84M1025 60V78M1166 55V66" />
      </g>
      {/* 누각. 성벽 뒤에 서 있다 */}
      <g className="su-art__near">
        <path className="su-art__fill" d="M1047 28Q1064 24 1074 10H1120Q1130 24 1147 28Z" />
        <path d="M1055 28V32H1139V28M1069 32V66M1087 32V66M1107 32V66M1125 32V66M1063 47H1131" />
      </g>
      <path className="su-art__near su-art__fill" d={outline} />
      <path className="su-art__near" d={top} />
      <path className="su-art__far" d={holes + stones} />
    </svg>
  );
}

/* ───────── 쪽 ───────── */

/** 알림이 붙는 자리. demo는 첫머리의 예시 학생 버튼, demo2는 맨 아래의 예시 학생 버튼이다 */
type Field = "id" | "track1" | "track2" | "interests" | "demo" | "demo2";

export function Setup() {
  const { setup } = useRoot();
  const uid = useId();
  const ids = { id: `${uid}-id`, term: `${uid}-term`, track1: `${uid}-t1`, track2: `${uid}-t2`, interests: `${uid}-in`, error: `${uid}-err` };
  const [studentId, setStudentId] = useState("");
  const [track1, setTrack1] = useState("");
  const [track2, setTrack2] = useState("");
  const [current, setCurrent] = useState(0);
  // 지금 학기가 실제로 열리는 연도와 학기. 오늘 날짜로 미리 고른다.
  const [anchor, setAnchor] = useState<Calendar>(upcomingCalendar);
  const [around] = useState(() => calIndex(upcomingCalendar()));
  // 지금 학기를 직접 고르기 전까지는 학번에 맞춰 미리 골라 둔다
  const [picked, setPicked] = useState(false);
  const [interests, setInterests] = useState<string[]>([]);
  const [error, setError] = useState<{ at: Field; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = (tag: string) => {
    setInterests((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : prev.length >= MAX_INTERESTS ? prev : [...prev, tag]));
    if (error?.at === "interests") setError(null);
  };

  /** 잘못된 칸에 알림을 달고 그 칸으로 간다. 화면은 아래의 효과가 알림이 보이는 자리로 옮긴다 */
  const fail = (at: "id" | "track1" | "track2" | "interests", text: string) => {
    setError({ at, text });
    document.getElementById(ids[at])?.focus({ preventScroll: true });
  };
  // 관심 분야 칸은 핸드폰 화면보다 길어서 칸에 맞춰 옮기면 알림이 화면 밖에 놓인다. 알림을 가운데에 맞춘다.
  useEffect(() => {
    if (error) document.getElementById(ids.error)?.scrollIntoView({ block: error.at === "demo" || error.at === "demo2" ? "nearest" : "center" });
  }, [error, ids.error]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!/^\d{7}$/.test(studentId)) return fail("id", "학번 7자리를 숫자로 입력하시기 바랍니다.");
    if (version === null) return fail("id", `학번 앞 두 자리(입학년도)가 ${anchor.year}년보다 뒤입니다.`);
    if (!track1) return fail("track1", "제1트랙을 선택하시기 바랍니다.");
    if (track1 === track2) return fail("track2", "제1트랙과 제2트랙은 서로 달라야 합니다.");
    if (interests.length < MIN_INTERESTS) return fail("interests", `관심 분야를 ${MIN_INTERESTS}개 이상 선택하시기 바랍니다.`);
    setError(null);
    setup({ studentId, track1, track2: track2 || null, interests, current, anchor });
  };

  const demo = (at: "demo" | "demo2") => {
    setBusy(true);
    setError(null);
    demoPlans(DEMO)
      .then((plans) => setup(DEMO, plans, true))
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

  /** 학번으로 읽은 입학년도. 앞 두 자리가 지금 학기의 연도보다 뒤면 잘못 넣은 학번이라 졸업요건을 고르지 않는다 (99학번을 2099년 입학으로 읽지 않게) */
  const entryOf = (id: string, cal: Calendar) => (/^\d{2}/.test(id) && entryYearOf(id) <= cal.year ? entryYearOf(id) : null);
  const entryYear = entryOf(studentId, anchor);
  const version = entryYear === null ? null : requirementVersion(entryYear);
  const typeId = (value: string) => {
    const id = value.replace(/\D/g, "");
    setStudentId(id);
    if (error?.at === "id") setError(null);
    const year = entryOf(id, anchor);
    if (!picked && year !== null) setCurrent(studyAt(year, anchor));
  };
  const pickAnchor = (cal: Calendar) => {
    setAnchor(cal);
    if (error?.at === "id") setError(null);
    const year = entryOf(studentId, cal);
    if (!picked && year !== null) setCurrent(studyAt(year, cal));
  };

  const alertAt = (at: Field) =>
    error?.at === at && (
      <p className="error" role="alert" id={ids.error}>
        {error.text}
      </p>
    );
  const demo1 = trackOf(DEMO.track1)?.track.name ?? DEMO.track1;
  const demo2 = trackOf(DEMO.track2)?.track.name ?? DEMO.track2;

  return (
    <>
      <section className="su-hero" aria-label="낙산 네비 소개">
        <div className="su-hero__in">
          <p className="su-hero__brand">
            <Mark />
            <b>낙산 네비</b>
            <span>한성대학교 학업 설계 지원</span>
          </p>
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
            <button type="button" className="btn btn--pri btn--lg" onClick={() => demo("demo")} disabled={busy}>
              {demoText}
            </button>
            <button type="button" className="btn btn--soft btn--lg" onClick={toForm} disabled={busy}>
              학번으로 시작하기
            </button>
          </div>
          {alertAt("demo")}
          <p className="su-hero__note">
            <b>
              <span>
                예시 학생 {DEMO.studentId.slice(0, 2)}학번 · {demo1} · {demo2}
              </span>
              <span>
                {studyName(DEMO.current)}
                {DEMO.anchor ? ` (${DEMO.anchor.year}년 ${DEMO.anchor.term}학기)` : ""}
              </span>
            </b>
            ※ 지난 학기 과목은 자동 설계로 채운 예시입니다.
          </p>
        </div>
        <Castle />
      </section>

      <form className="su-body" onSubmit={submit} noValidate>
        <div className="cols cols--7-5">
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
                      placeholder="예: 2591234"
                      value={studentId}
                      aria-invalid={error?.at === "id" || undefined}
                      aria-describedby={error?.at === "id" ? ids.error : undefined}
                      onChange={(e) => typeId(e.target.value)}
                    />
                    {version && (
                      <span className="su-fact">
                        <b>{version}</b> 졸업요건 적용
                      </span>
                    )}
                  </div>
                  {alertAt("id")}
                </div>
              </div>

              <div className="su-row">
                <span className="su-k" id={ids.term}>
                  지금 학기
                </span>
                <div className="su-v field" role="group" aria-labelledby={ids.term}>
                  <TermPair
                    current={current}
                    onCurrent={(i) => {
                      setPicked(true);
                      setCurrent(i);
                    }}
                    cal={calIndex(anchor)}
                    cals={[-2, -1, 0, 1, 2].map((d) => around + d)}
                    onCal={pickAnchor}
                  />
                  <Note>{entryYear !== null && !picked ? "학번과 오늘 날짜로 선택했습니다. 휴학한 경우 수정하시기 바랍니다." : "지금 학기보다 앞 학기는 이수한 학기로 계산합니다."}</Note>
                </div>
              </div>

              <div className="su-row">
                <label className="su-k" htmlFor={ids.track1}>
                  제1트랙
                  <small>입학한 학과 · 트랙</small>
                </label>
                <div className="su-v field">
                  <TrackSelect
                    id={ids.track1}
                    value={track1}
                    empty="선택"
                    invalid={error?.at === "track1"}
                    describedBy={error?.at === "track1" ? ids.error : undefined}
                    onChange={(v) => {
                      setTrack1(v);
                      if (error?.at === "track1" || error?.at === "track2") setError(null);
                    }}
                  />
                  {alertAt("track1")}
                </div>
              </div>

              <div className="su-row">
                <label className="su-k" htmlFor={ids.track2}>
                  제2트랙
                  <small>없으면 비워 둠</small>
                </label>
                <div className="su-v field">
                  <TrackSelect
                    id={ids.track2}
                    value={track2}
                    empty="아직 없음"
                    disabledId={track1}
                    invalid={error?.at === "track2"}
                    describedBy={error?.at === "track2" ? ids.error : undefined}
                    onChange={(v) => {
                      setTrack2(v);
                      if (error?.at === "track2") setError(null);
                    }}
                  />
                  {alertAt("track2")}
                </div>
              </div>
            </div>
          </Panel>

          <Panel level="sub" title="적용 졸업요건">
            <SpecBars mine={version} table="fold" compact />
          </Panel>
        </div>

        <Panel title="관심 분야" meta={`선택 ${interests.length} / ${MAX_INTERESTS} · ${MIN_INTERESTS}개 이상`}>
          {/* 알림은 위에 둔다. 아래에 두면 핸드폰에서 이 칸으로 왔을 때 화면 밖에 놓인다 */}
          {alertAt("interests")}
          <InterestPicker id={ids.interests} value={interests} onToggle={toggle} />
          <Note>요건이 같은 과목 가운데 관심 분야 과목을 자동 설계가 먼저 배정합니다.</Note>
        </Panel>

        {alertAt("demo2")}
        <div className="su-go">
          <button type="submit" className="btn btn--pri btn--lg" disabled={busy}>
            시작
          </button>
          <button type="button" className="btn btn--lg" onClick={() => demo("demo2")} disabled={busy}>
            {demoText}
          </button>
        </div>
      </form>
    </>
  );
}
