// 첫 화면. 학사 DB와 이어져 있지 않아서 학번과 트랙을 직접 고른다.
// 예시 학생으로 둘러보면 자동 설계로 지난 학기를 채운 상태에서 시작한다.
import { useState } from "react";
import { INTEREST_GROUPS, MAX_INTERESTS, MIN_INTERESTS } from "../data/interests";
import { buildCatalog, sharedTrack2Courses } from "../data/curriculum";
import { autoPlan } from "../lib/autoPlan";
import { loadSolver } from "../lib/highsSolver";
import { STUDY_LABELS } from "../lib/leave";
import { applyRequirementVersion, entryYearOf, REQ, requirementVersion } from "../lib/requirements";
import { calFrom, calIndex, REGULAR, TRACK_GROUPS, trackOf, upcomingCalendar, useRoot, type Calendar, type SemesterPlan, type SetupInput } from "../state/store";
import { Card, Notice } from "../ui/kit";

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

export function Setup() {
  const { setup } = useRoot();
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
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = (tag: string) => setInterests((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : prev.length >= MAX_INTERESTS ? prev : [...prev, tag]));

  const submit = () => {
    if (!/^\d{7}$/.test(studentId)) return setError("학번 7자리를 숫자로 적어 주세요.");
    if (!track1) return setError("제1트랙을 골라 주세요.");
    if (track1 === track2) return setError("제1트랙과 제2트랙은 서로 달라야 해요.");
    if (interests.length < MIN_INTERESTS) return setError(`관심사를 ${MIN_INTERESTS}개 이상 골라 주세요.`);
    setError(null);
    setup({ studentId, track1, track2: track2 || null, interests, current, anchor });
  };

  const demo = () => {
    setBusy(true);
    setError(null);
    demoPlans(DEMO)
      .then((plans) => setup(DEMO, plans, true))
      .catch(() => {
        setBusy(false);
        setError("예시 데이터를 만들지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.");
      });
  };

  const entryYear = /^\d{2}/.test(studentId) ? entryYearOf(studentId) : null;
  const version = entryYear === null ? null : requirementVersion(entryYear);
  const typeId = (value: string) => {
    const id = value.replace(/\D/g, "");
    setStudentId(id);
    if (!picked && /^\d{2}/.test(id)) setCurrent(studyAt(entryYearOf(id), anchor));
  };
  const pickAnchor = (cal: Calendar) => {
    setAnchor(cal);
    if (!picked && entryYear !== null) setCurrent(studyAt(entryYear, cal));
  };

  return (
    <>
      <ol className="setup__steps">
        <li>
          <i>1단계</i>
          <b>내 정보 고르기</b>
          학번과 트랙과 관심사를 골라요.
        </li>
        <li>
          <i>2단계</i>
          <b>학기별로 과목 담기</b>
          직접 담거나 자동 설계를 써요.
        </li>
        <li>
          <i>3단계</i>
          <b>트랙 비교하기</b>
          바꾸면 졸업이 어떻게 달라지는지 봐요.
        </li>
      </ol>

      <Card title="기본 정보" sub="입력한 정보는 이 기기에만 저장돼요">
        <div className="setup__grid">
          <label className="field">
            학번
            <input inputMode="numeric" maxLength={7} placeholder="예: 2591234" value={studentId} onChange={(e) => typeId(e.target.value)} />
            <small>{version ? `${version} 졸업요건으로 계산해요.` : "앞 두 자리로 졸업요건 버전을 정해요."}</small>
          </label>
          <div className="field">
            지금 학기
            <div className="pair">
              <select
                aria-label="지금 학년과 학기"
                value={current}
                onChange={(e) => {
                  setPicked(true);
                  setCurrent(Number(e.target.value));
                }}
              >
                {STUDY_LABELS.map((label, i) => (
                  <option key={label} value={i}>
                    {label}
                  </option>
                ))}
              </select>
              <select aria-label="지금 학기의 연도와 학기" value={calIndex(anchor)} onChange={(e) => pickAnchor(calFrom(Number(e.target.value)))}>
                {[-2, -1, 0, 1, 2].map((d) => {
                  const cal = calFrom(around + d);
                  return (
                    <option key={d} value={around + d}>
                      {cal.year}년 {cal.term}학기
                    </option>
                  );
                })}
              </select>
            </div>
            <small>{entryYear !== null && !picked ? "학번과 오늘 날짜로 미리 골랐어요. 휴학했다면 고쳐 주세요." : "이보다 앞 학기는 이미 들은 학기로 봐요."}</small>
          </div>
          <label className="field">
            제1트랙 (입학한 학과·트랙)
            <select value={track1} onChange={(e) => setTrack1(e.target.value)}>
              <option value="">골라 주세요</option>
              {TRACK_GROUPS.map((g) => (
                <optgroup key={g.name} label={g.name}>
                  {g.refs.map((r) => (
                    <option key={r.track.id} value={r.track.id}>
                      {r.track.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="field">
            제2트랙 (아직 없으면 비워 두기)
            <select value={track2} onChange={(e) => setTrack2(e.target.value)}>
              <option value="">아직 없음</option>
              {TRACK_GROUPS.map((g) => (
                <optgroup key={g.name} label={g.name}>
                  {g.refs.map((r) => (
                    <option key={r.track.id} value={r.track.id} disabled={r.track.id === track1}>
                      {r.track.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        </div>
      </Card>

      <Card title="관심사" sub={`${interests.length}/${MAX_INTERESTS}개 골랐어요 · ${MIN_INTERESTS}개 이상`}>
        <p className="text">요건이 같은 과목 중에서는 관심사와 겹치는 과목을 자동 설계가 먼저 넣어요.</p>
        <div className="tags">
          {INTEREST_GROUPS.map((g) => (
            <div key={g.label} className="tags__group">
              <span>{g.label}</span>
              <div className="tags__list">
                {g.tags.map((tag) => (
                  <button key={tag} type="button" className="tag-btn" aria-pressed={interests.includes(tag)} onClick={() => toggle(tag)}>
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="setup__actions">
        <button type="button" className="btn btn--primary btn--lg" onClick={submit} disabled={busy}>
          시작하기
        </button>
        <button type="button" className="btn btn--lg" onClick={demo} disabled={busy}>
          {busy ? "예시 데이터를 만들고 있어요…" : "예시 학생으로 둘러보기"}
        </button>
      </div>

      <Notice>예시 학생은 25학번 빅데이터트랙과 웹공학트랙 3학년 1학기(2027년 1학기)예요. 지난 학기 과목은 실제 성적이 아니라 자동 설계로 채운 예시예요.</Notice>
    </>
  );
}
