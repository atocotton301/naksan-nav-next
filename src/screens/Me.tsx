// 내 정보와 저장한 설계. 학사 DB가 없어서 학생이 직접 고친다.
import { useState } from "react";
import { go } from "../App";
import { INTEREST_GROUPS, MAX_INTERESTS, MIN_INTERESTS } from "../data/interests";
import { STUDY_LABELS } from "../lib/leave";
import { requirementVersion } from "../lib/requirements";
import { calFrom, calIndex, TRACK_GROUPS, trackOf, useApp, useRoot } from "../state/store";
import { Card, CatTag, Empty, InfoTable, Notice } from "../ui/kit";
import "./me.css";

export function Me() {
  const app = useApp();
  const { reset } = useRoot();
  const { saved, student } = app;
  const [pick, setPick] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const current2 = saved.track2 ?? "";
  const nowCal = calIndex(app.calOf(saved.current));
  const pending = pick !== null && pick !== current2;
  const toggle = (tag: string) => {
    const has = saved.interests.includes(tag);
    if (has && saved.interests.length <= MIN_INTERESTS) return;
    if (!has && saved.interests.length >= MAX_INTERESTS) return;
    app.setInterests(has ? saved.interests.filter((t) => t !== tag) : [...saved.interests, tag]);
  };
  const credits = (plans: { courseIds: string[]; free: number }[]) =>
    plans.reduce((acc, p) => acc + p.free + p.courseIds.reduce((a, id) => a + (app.byId.get(id)?.credits ?? 0), 0), 0);

  return (
    <>
      <Card title="내 정보" sub="이 기기에만 저장돼요">
        <InfoTable
          caption="학번과 제1트랙"
          rows={[
            { label: "학번", value: `${saved.studentId.slice(0, 2)}학번` },
            { label: "적용 졸업요건", value: `${requirementVersion(student.entryYear)} 기준` },
            {
              label: "제1트랙",
              value: (
                <>
                  {student.track1.track.name}
                  <small>
                    {student.track1.college} · {student.track1.unit}
                  </small>
                </>
              ),
            },
          ]}
        />
        <div className="me__grid">
          <div className="field">
            지금 학기
            <div className="pair">
              <select aria-label="지금 학년과 학기" value={saved.current} onChange={(e) => app.setCurrent(Number(e.target.value))}>
                {STUDY_LABELS.map((label, i) => (
                  <option key={label} value={i}>
                    {label}
                  </option>
                ))}
              </select>
              <select aria-label="지금 학기의 연도와 학기" value={nowCal} onChange={(e) => app.setAnchor(calFrom(Number(e.target.value)))}>
                {[-3, -2, -1, 0, 1, 2, 3].map((d) => {
                  const cal = calFrom(nowCal + d);
                  return (
                    <option key={d} value={nowCal + d}>
                      {cal.year}년 {cal.term}학기
                    </option>
                  );
                })}
              </select>
            </div>
            <small>이보다 앞 학기는 이미 들은 학기로 봐요. 휴학했다면 연도와 학기를 고쳐 주세요.</small>
          </div>
          <label className="field">
            제2트랙
            <select value={pick ?? current2} onChange={(e) => setPick(e.target.value)}>
              <option value="">아직 없음</option>
              {TRACK_GROUPS.map((g) => (
                <optgroup key={g.name} label={g.name}>
                  {g.refs.map((r) => (
                    <option key={r.track.id} value={r.track.id} disabled={r.track.id === saved.track1}>
                      {r.track.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <small>졸업 시기까지 견주려면 트랙 비교를 써요.</small>
          </label>
        </div>
        {pending && (
          <div className="confirm" role="group" aria-label="제2트랙 바꾸기 확인">
            <p>
              제2트랙을 {pick ? trackOf(pick)?.track.name : "없음"}(으)로 바꿔요. 담아 둔 계획은 그대로 둬요. 이전 제2트랙 과목은 새 트랙에 같은 과목이 있으면 인정되고 없으면
              일반선택으로 남아요. 바꾸기 전 설계는 버전으로 저장해 둬요.
            </p>
            <div className="confirm__btns">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  app.changeTrack2(pick || null);
                  setPick(null);
                }}
              >
                제2트랙만 바꾸기
              </button>
              <button type="button" className="btn" onClick={() => go("compare")}>
                트랙 비교에서 먼저 보기
              </button>
              <button type="button" className="btn btn--quiet" onClick={() => setPick(null)}>
                취소
              </button>
            </div>
          </div>
        )}
        <p className="text">제1트랙이나 학번을 바꾸려면 아래에서 처음부터 다시 시작해요.</p>
      </Card>

      <Card title="관심사" sub={`${saved.interests.length}/${MAX_INTERESTS}개 골랐어요 · ${MIN_INTERESTS}개 이상`}>
        <p className="text">요건이 같은 과목 중에서는 관심사와 겹치는 과목을 자동 설계가 먼저 넣어요.</p>
        <div className="tags">
          {INTEREST_GROUPS.map((g) => (
            <div key={g.label} className="tags__group">
              <span>{g.label}</span>
              <div className="tags__list">
                {g.tags.map((tag) => (
                  <button key={tag} type="button" className="tag-btn" aria-pressed={saved.interests.includes(tag)} onClick={() => toggle(tag)}>
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="저장한 설계" sub="자동 설계를 넣거나 트랙을 바꾸기 전 설계가 여기 남아요">
        <form
          className="me__save"
          onSubmit={(e) => {
            e.preventDefault();
            app.saveVersion(name.trim() || "직접 저장");
            setName("");
            setDone("지금 설계를 저장했어요.");
          }}
        >
          <label className="field">
            이름
            <input value={name} maxLength={30} placeholder="예: 웹공학으로 가는 안" onChange={(e) => setName(e.target.value)} />
          </label>
          <button type="submit" className="btn">
            지금 설계 저장
          </button>
        </form>
        {/* 한 일을 알리는 줄. 학업계획 화면과 같은 모양이고 비어 있으면 보이지 않는다 */}
        <p className="said" role="status">
          {done}
        </p>
        {saved.versions.length === 0 ? (
          <Empty title="저장한 설계가 아직 없어요" />
        ) : (
          <div className="table-wrap">
            <table className="table me__versions">
              <caption className="sr">저장한 설계 목록</caption>
              <thead>
                <tr>
                  <th scope="col">이름</th>
                  <th scope="col">제2트랙</th>
                  <th scope="col" className="num">
                    학점
                  </th>
                  <th scope="col">
                    <span className="sr">되돌리기와 지우기</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...saved.versions].reverse().map((v) => (
                  <tr key={v.id}>
                    <th scope="row">{v.name}</th>
                    <td>{v.data.track2 ? (trackOf(v.data.track2)?.track.name ?? v.data.track2) : "없음"}</td>
                    <td className="num">{credits(v.data.plans)}</td>
                    <td className="me__acts">
                      <button
                        type="button"
                        className="btn btn--sm"
                        aria-label={`${v.name} 되돌리기`}
                        onClick={() => {
                          app.restoreVersion(v.id);
                          setDone(`「${v.name}」(으)로 되돌렸어요. 되돌리기 전 설계도 저장해 뒀어요.`);
                        }}
                      >
                        되돌리기
                      </button>
                      <button type="button" className="btn btn--sm btn--quiet" aria-label={`${v.name} 지우기`} onClick={() => app.deleteVersion(v.id)}>
                        지우기
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {saved.extraCourses.length > 0 && (
        <Card title="일반선택으로 남은 과목" sub="트랙을 바꾸면서 전공으로 인정되지 않은 과목이에요">
          <table className="table">
            <caption className="sr">일반선택으로 남은 과목</caption>
            <thead>
              <tr>
                <th scope="col">이수구분</th>
                <th scope="col">과목명</th>
                <th scope="col" className="num">
                  학점
                </th>
              </tr>
            </thead>
            <tbody>
              {saved.extraCourses.map((c) => (
                <tr key={c.id}>
                  <td>
                    <CatTag category={c.category} />
                  </td>
                  <th scope="row">{c.name}</th>
                  <td className="num">{c.credits}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text">졸업학점에는 그대로 들어가요.</p>
        </Card>
      )}

      <Card title="지난 학기 과목" sub="성적 조회 표를 붙여 넣어 한 번에 담아요">
        <p className="text">종합정보시스템의 성적 조회 표를 복사해 붙여 넣으면 과목을 찾아 학기별로 담아요. 담기 전에 줄마다 확인해요.</p>
        <div className="confirm__btns">
          <button type="button" className="btn" onClick={() => go("import")}>
            지난 학기 과목 담기
          </button>
        </div>
      </Card>

      <Card title="처음부터 다시">
        <p className="text">학번과 트랙을 다시 고르고 학업계획을 비워요. 저장한 설계도 모두 지워져요.</p>
        {asking ? (
          <div className="confirm" role="group" aria-label="처음부터 다시 확인">
            <p>정말 모두 지우고 다시 시작할까요? 되돌릴 수 없어요.</p>
            <div className="confirm__btns">
              <button type="button" className="btn btn--danger" onClick={reset}>
                모두 지우고 다시 시작
              </button>
              <button type="button" className="btn" onClick={() => setAsking(false)}>
                취소
              </button>
            </div>
          </div>
        ) : (
          <div>
            <button type="button" className="btn" onClick={() => setAsking(true)}>
              처음부터 다시 시작
            </button>
          </div>
        )}
      </Card>

      <Notice>입력한 정보는 이 기기의 브라우저에만 저장돼요. 서버로 보내지 않아요.</Notice>
    </>
  );
}
