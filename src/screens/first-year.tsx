// 1학년 설계. 제1트랙을 정하기 전의 학생이 자동 설계에 오면 이 화면을 본다. 계산은 lib/firstYear.ts가 한다.
// 놓는 순서: 후보 트랙 → 학기별 과목과 담기 → 제1트랙 신청 → 근거.
import "./first-year.css";
import { useCallback, useId, useState } from "react";
import { go } from "../App";
import { designFirstYear, firstPicks, FIRST_TARGET, FIRST_YEAR_GUIDE, firstTermsLeft, basicsOf, hasFirstYearTable, PER_TERM, type FirstTerm } from "../lib/firstYear";
import { isOwn } from "../lib/termPlan";
import { REQ } from "../lib/requirements";
import { useApp, type App } from "../state/store";
import type { TrackRef } from "../types";
import { Button, CourseRow, Notes, OfficeNote, Panel, SemBox } from "../ui/kit";
import { PastHint } from "../ui/PastHint";
import { TrackPicker } from "../ui/TrackPicker";
import { ApplyFacts, Out } from "./track-choice";

export function FirstYear() {
  const app = useApp();
  const entry = app.student.entry!;
  const left = firstTermsLeft(app).length > 0;
  if (left && hasFirstYearTable(entry)) return <Design app={app} />;
  return (
    <Panel title="제1트랙 선택 필요">
      <p className="text">
        {left ? (
          <>
            {entry.name}은 교양 교육과정이 따로 있어 1학년만 먼저 설계하지 않습니다. 1학년 과목은 <Out href={FIRST_YEAR_GUIDE.url}>{FIRST_YEAR_GUIDE.source}</Out> 16쪽을 보고 학업계획에 담아 주시기 바랍니다.
          </>
        ) : (
          `2학년부터의 전공 과목은 제1트랙이 있어야 설계합니다. ${entry.name} 후보를 살펴보고 정하면 졸업까지 이어서 설계합니다.`
        )}
      </p>
      <ApplyFacts app={app} entry={entry} />
      <div className="fy-go">
        <Button variant="pri" className="btn--lg" icon="compare" href="#/compare">
          제1트랙 고르기
        </Button>
      </div>
    </Panel>
  );
}

function Design({ app }: { app: App }) {
  const { student, labelOf, plans } = app;
  const { interests } = student;
  const entry = student.entry!;
  const id = useId();
  const left = firstTermsLeft(app);
  const slots = left.length * PER_TERM;
  /** 유지할지 고를 수 있는 과목. 직접 적은 과목은 늘 남는다 */
  const movable = left.reduce((acc, i) => acc + app.mainOf(i).filter((c) => !isOwn(c.id)).length, 0);
  const [picks, setPicks] = useState<string[]>(() => {
    // 두 학기면 셋, 한 학기면 둘을 채워 학기당 17학점이 되게 한다. 이미 담은 전공기초는 뺀다
    const have = left.reduce((acc, i) => acc + app.mainOf(i).filter((c) => c.category === "전공기초").length, 0);
    const first = firstPicks(app, entry, interests, Math.max(0, (left.length > 1 ? 3 : 2) - have));
    return Array.from({ length: slots }, (_, k) => first[k] ?? "");
  });
  const [keep, setKeep] = useState(true);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [said, setSaid] = useState("");

  const plan = designFirstYear(app, entry, interests, { tracks: picks.filter(Boolean), keep, skipped });
  const changed = plan.terms.some((t) => t.items.map((x) => x.course.id).join() !== (plans[t.semester]?.courseIds ?? []).join());
  const include = useCallback((ref: TrackRef) => entry.refs.some((r) => r.track.id === ref.track.id), [entry]);
  const basicOf = (trackId: string) => {
    const ref = entry.refs.find((r) => r.track.id === trackId);
    return ref ? basicsOf(ref).map((c) => c.name).join(", ") : "";
  };
  const short = plan.terms.filter((t) => t.load < Math.min(FIRST_TARGET, t.cap));

  const pick = (slot: number, next: string) => setPicks((prev) => prev.map((x, k) => (k === slot ? next : x)));
  /** 이 과목을 넘기고 다음 과목을 놓는다. 다 넘겼으면 처음부터 다시 보인다 */
  const skip = (t: FirstTerm, courseId: string, name: string) => {
    const next = [...skipped, courseId];
    const after = designFirstYear(app, entry, interests, { tracks: picks.filter(Boolean), keep, skipped: next });
    const full = after.terms.find((x) => x.semester === t.semester)!.items.length >= t.items.length;
    setSkipped(full ? next : []);
    setSaid(`${name} 대신 다른 과목을 넣었습니다.`);
  };
  const apply = () => {
    app.applyFirstYear(plan.terms.map((t) => ({ semester: t.semester, courseIds: t.items.map((x) => x.course.id) })));
    go("plan", "1학년 과목을 학업계획에 담았습니다.");
  };

  return (
    <>
      <PastHint at="auto" />
      <Panel title="관심 있는 후보 트랙" level="sub" meta={`${entry.name} ${entry.refs.length}개`} className="noprint">
        <div className="fy-picks">
          {picks.map((value, slot) => (
            <div key={slot} className="field">
              <label htmlFor={`${id}-${slot}`}>후보 {slot + 1}</label>
              <TrackPicker
                id={`${id}-${slot}`}
                title={`후보 ${slot + 1}`}
                value={value}
                empty="선택 안 함"
                include={include}
                blocked={(t) => (t !== value && picks.includes(t) ? "다른 후보로 선택함" : null)}
                note={basicOf}
                onChange={(t) => pick(slot, t)}
              />
              {value && <small>전공기초 {basicOf(value) || "자료 없음"}</small>}
            </div>
          ))}
        </div>
        {movable > 0 && (
          <label className="check">
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
            담아 둔 과목 {movable}개 유지
          </label>
        )}
      </Panel>

      <Panel title="1학년 설계" meta="제1트랙을 정하기 전 학기">
        <div className="fy-terms">
          {plan.terms.map((t) => (
            <SemBox
              key={t.semester}
              name={
                <>
                  {labelOf(t.semester)}{" "}
                  <small>
                    {t.cal.year}년 {t.cal.term}학기
                  </small>
                </>
              }
              credit={
                <>
                  <b>{t.load}</b> / {t.cap}학점
                </>
              }
            >
              <ul className="sem__list">
                {t.items.map(({ course, kind, why }) => (
                  <CourseRow
                    key={course.id}
                    category={course.category}
                    name={course.name}
                    credits={course.credits}
                    sub={
                      kind === "area" ? (
                        <span className="fy-swap">
                          <span>{why}</span>
                          <Button size="sm" className="btn--quiet noprint" label={`${course.name} 대신 다른 과목`} onClick={() => skip(t, course.id, course.name)}>
                            다른 과목
                          </Button>
                        </span>
                      ) : (
                        why
                      )
                    }
                  />
                ))}
              </ul>
            </SemBox>
          ))}
        </div>
        <p className="sr" role="status">
          {said}
        </p>
        {(plan.missed.length > 0 || plan.over.length > 0 || short.length > 0) && (
          <Notes
            items={[
              ...(plan.missed.length > 0 ? [`담지 못한 필수교양: ${plan.missed.map((c) => c.name).join(", ")}. 이미 들었으면 지난 학기 담기에서 넣어 주시기 바랍니다.`] : []),
              ...(plan.over.length > 0 ? [`자리가 없어 넣지 못한 전공기초: ${plan.over.map((c) => c.name).join(", ")}`] : []),
              ...short.map((t) => `${labelOf(t.semester)}는 ${t.load}학점입니다. 후보 트랙을 더 고르면 전공기초로 채웁니다.`),
            ]}
          />
        )}
        <div className="apply noprint">
          <p>{changed ? "담으면 위 학기의 과목이 바뀌고 이전 계획은 내 정보의 저장한 설계에 남습니다." : "학업계획에 담겨 있는 과목과 같습니다."}</p>
          <Button variant="pri" className="btn--lg" icon="plan" onClick={apply} disabled={!changed}>
            계획에 담기
          </Button>
        </div>
      </Panel>

      <Panel
        title="트랙 신청"
        level="sub"
        aside={
          <Button size="sm" icon="compare" href="#/compare">
            후보 트랙 살펴보기
          </Button>
        }
      >
        <ApplyFacts app={app} entry={entry} />
      </Panel>

      <Panel title="설계 근거" level="sub">
        <Notes
          items={[
            <>
              필수교양을 듣는 학기와 학기당 {FIRST_TARGET}~{REQ.baseCreditsPerSemester}학점, 전공기초와 선택필수교양 각 1~{PER_TERM}과목은 <Out href={FIRST_YEAR_GUIDE.url}>{FIRST_YEAR_GUIDE.source}</Out> 14쪽 기준입니다.
            </>,
            "필수교양은 학교가 일괄 등록하고 전공기초와 선택필수교양은 직접 신청합니다.",
            "후보 트랙은 관심 분야와 이름이 겹치는 전공 과목이 많은 트랙을 먼저 넣어 두었습니다.",
            "선택필수교양은 아직 없는 분야에서 관심 분야와 겹치는 과목을 먼저 고른 예시입니다.",
            "트랙을 정하면 그 트랙의 전공기초는 전공으로, 나머지 전공기초는 일반선택으로 셉니다. 제2트랙의 전공기초도 전공으로 셉니다.",
            "개설 학기는 2026학년도와 같다고 보고 계산합니다.",
            <OfficeNote key="office" />,
          ]}
        />
      </Panel>
    </>
  );
}
