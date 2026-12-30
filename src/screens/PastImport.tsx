// 지난 학기 과목 담기. 성적 조회 화면의 표를 복사해 붙여 넣으면 과목을 찾아 학기에 담는다.
// 읽기는 lib/pasteImport.ts가 한다. 과목코드나 이름이 정확히 같을 때만 맞추고 담기 전에 줄마다 확인한다.
// 붙여 넣은 글은 이 기기 안에서만 읽고 저장하지 않는다.
import { useMemo, useState } from "react";
import { go } from "../App";
import { normName } from "../data/hansung";
import { defaultTargets, parsePaste, TARGET_ASK, TARGET_SKIP, type PasteResult, type PasteRow } from "../lib/pasteImport";
import { useApp } from "../state/store";
import { Box, Card, CatTag, Notice } from "../ui/kit";
import "./pastimport.css";

const HOW: Record<PasteRow["how"], string> = { code: "과목코드", name: "과목 이름", level: "이름 (단계만 다름)" };
const OFF: Record<NonNullable<PasteRow["off"]>, string> = { fail: "성적이 F나 NP로 보여서 뺐어요", repeat: "뒤에 다시 들은 줄이 있어서 뺐어요" };

const rowKey = (r: PasteRow) => `${r.line}:${r.course.id}`;

export function PastImport() {
  const app = useApp();
  const { saved, courses, labelOf, calOf } = app;
  const [text, setText] = useState("");
  const [result, setResult] = useState<PasteResult | null>(null);
  /** 묶음마다 담을 학기. TARGET_ASK는 아직 고르지 않음, TARGET_SKIP은 담지 않기 */
  const [targets, setTargets] = useState<number[]>([]);
  /** 기본값과 다르게 고른 줄 (체크를 뒤집은 줄) */
  const [flipped, setFlipped] = useState<Set<string>>(new Set());
  const [done, setDone] = useState<{ added: number; skipped: number } | null>(null);

  /** 이미 어느 학기에든 담겨 있는 과목 이름 */
  const placed = useMemo(() => new Set(saved.plans.flatMap((p) => p.courseIds.map((id) => normName(app.byId.get(id)?.name ?? "")))), [saved.plans, app.byId]);

  const find = () => {
    const next = parsePaste(text, courses);
    setResult(next);
    setTargets(defaultTargets(next.groups, saved.current, calOf));
    setFlipped(new Set());
    setDone(null);
  };

  /** 예시 글. 이 학생의 1학년 권장 과목과 필수교양으로 표를 복사한 꼴을 만든다 */
  const example = () => {
    const used = new Set<string>();
    const pick = (term: 1 | 2) => {
      const real = courses.filter((c) => c.source !== "sample" && !c.id.startsWith("gen:") && !used.has(normName(c.name)));
      const list = [
        ...real.filter((c) => c.trackSlot === 1 && c.grade === 1 && (c.term ?? term) === term).slice(0, 3),
        ...real.filter((c) => c.category === "필수교양").slice(0, 2),
      ];
      for (const c of list) used.add(normName(c.name));
      return list;
    };
    const lines: string[] = [];
    for (const i of [0, 1]) {
      const cal = calOf(i);
      lines.push(`${cal.year}학년도 ${cal.term}학기`, "과목코드\t교과목명\t이수구분\t학점\t성적");
      for (const c of pick(cal.term)) lines.push([c.code ?? "", c.name, c.category, c.credits, "A0"].join("\t"));
      lines.push("");
    }
    setText(lines.join("\n"));
    setResult(null);
    setDone(null);
  };

  const isOn = (r: PasteRow) => !placed.has(normName(r.course.name)) && Boolean(r.off) === flipped.has(rowKey(r));
  const flip = (r: PasteRow) =>
    setFlipped((prev) => {
      const next = new Set(prev);
      if (!next.delete(rowKey(r))) next.add(rowKey(r));
      return next;
    });

  const rows = result?.groups.flatMap((g) => g.rows) ?? [];
  const chosen = result ? result.groups.flatMap((g, i) => (targets[i]! >= 0 ? g.rows.filter(isOn) : [])) : [];
  const needTarget = result ? result.groups.some((g, i) => targets[i] === TARGET_ASK && g.rows.some(isOn)) : false;

  const apply = () => {
    if (!result) return;
    const entries = result.groups.flatMap((g, i) => (targets[i]! >= 0 ? [{ semester: targets[i]!, courseIds: g.rows.filter(isOn).map((r) => r.course.id) }] : []));
    const want = entries.reduce((acc, e) => acc + e.courseIds.length, 0);
    const added = app.importCourses(entries);
    setDone({ added, skipped: want - added });
    setResult(null);
    setText("");
  };

  return (
    <>
      <Card title="글 붙여 넣기" sub="이 기기 안에서만 읽어요">
        <ul className="notes">
          <li>
            <b>복사할 곳</b> : 종합정보시스템의 성적 조회나 수강 내역 화면에서 표를 끌어서 복사해요.
          </li>
          <li>
            <b>필요한 것</b> : 줄마다 과목코드나 과목 이름이 있어야 해요. 「2025학년도 1학기」 같은 학기 줄이 있으면 학기별로 나눠 담아요.
          </li>
          <li>
            <b>맞추는 방법</b> : 과목코드가 같거나 이름이 정확히 같을 때만 맞춰요. 비슷한 이름으로 짐작하지 않아요.
          </li>
        </ul>
        <label className="pi__label" htmlFor="pi-text">
          복사한 글
        </label>
        <textarea
          id="pi-text"
          className="pi__text"
          rows={10}
          spellCheck={false}
          placeholder={"2025학년도 1학기\n과목코드\t교과목명\t이수구분\t학점\t성적\n…"}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setResult(null);
          }}
        />
        <div className="pi__actions">
          <button type="button" className="btn btn--primary" disabled={!text.trim()} onClick={find}>
            과목 찾기
          </button>
          <button type="button" className="btn" onClick={example}>
            예시 글 넣어 보기
          </button>
          {text && (
            <button
              type="button"
              className="btn btn--quiet"
              onClick={() => {
                setText("");
                setResult(null);
              }}
            >
              지우기
            </button>
          )}
        </div>
      </Card>

      {done && (
        <Card title="담았어요">
          <p className="pi__done" role="status">
            과목 {done.added}개를 학업계획에 담았어요.{done.skipped > 0 && ` 이미 담겨 있던 ${done.skipped}개는 건너뛰었어요.`} 담기 전 설계는 내 정보의 저장한 설계에 남겼어요.
          </p>
          <div className="pi__actions">
            <button type="button" className="btn btn--primary" onClick={() => go("plan")}>
              학업계획 보기
            </button>
            <button type="button" className="btn" onClick={() => go("home")}>
              학업 현황 보기
            </button>
          </div>
        </Card>
      )}

      {result && (
        <Card title="찾은 과목 확인" sub={`찾은 과목 ${rows.length}개 · 담을 과목 ${chosen.length}개 · 못 찾은 줄 ${result.unmatched.length}개`}>
          {rows.length === 0 ? (
            <Notice warn>과목을 하나도 찾지 못했어요. 줄마다 과목코드나 과목 이름이 들어 있는지 봐 주세요. 내 트랙과 교양 과목만 찾을 수 있어요.</Notice>
          ) : (
            <>
              <p className="text">체크한 과목만 담아요. 학기가 맞지 않으면 묶음마다 담을 학기를 고쳐 주세요.</p>
              {result.groups.map((g, i) => (
                <Box
                  key={g.cal ? `${g.cal.year}-${g.cal.term}` : "none"}
                  title={g.cal ? `${g.cal.year}년 ${g.cal.term}학기` : "학기를 읽지 못한 줄"}
                  sub={g.seasons.length ? `${g.seasons.join(", ")} 포함` : undefined}
                  aside={
                    <label className="pi__target">
                      담을 학기
                      <select value={targets[i]} onChange={(e) => setTargets((prev) => prev.map((t, k) => (k === i ? Number(e.target.value) : t)))}>
                        <option value={TARGET_ASK}>골라 주세요</option>
                        <option value={TARGET_SKIP}>담지 않기</option>
                        {saved.plans.slice(0, saved.current + 1).map((_, k) => (
                          <option key={k} value={k}>
                            {labelOf(k)}
                            {k === saved.current ? " (지금 학기)" : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                  }
                >
                  <div className="table-wrap">
                    <table className="table pi__table">
                      <caption className="sr">{g.cal ? `${g.cal.year}년 ${g.cal.term}학기에서 찾은 과목` : "학기를 읽지 못한 줄에서 찾은 과목"}</caption>
                      <thead>
                        <tr>
                          <th scope="col">담기</th>
                          <th scope="col">과목</th>
                          <th scope="col" className="num">
                            학점
                          </th>
                          <th scope="col">성적</th>
                          <th scope="col">맞춘 방법</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.rows.map((r) => {
                          const already = placed.has(normName(r.course.name));
                          return (
                            <tr key={rowKey(r)} className={isOn(r) ? undefined : "is-off"}>
                              <td>
                                <input type="checkbox" aria-label={`${r.course.name} 담기`} checked={isOn(r)} disabled={already} onChange={() => flip(r)} />
                              </td>
                              <td>
                                <span className="pi__course">
                                  <CatTag category={r.course.category} short />
                                  <b>{r.course.name}</b>
                                  {r.course.source === "sample" && <span className="badge">예시</span>}
                                </span>
                                {already ? <small>이미 학업계획에 담겨 있어요</small> : r.off && <small>{OFF[r.off]}</small>}
                              </td>
                              <td className="num">{r.course.credits}</td>
                              <td>{r.grade ?? ""}</td>
                              <td>{HOW[r.how]}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </Box>
              ))}
            </>
          )}

          {result.unmatched.length > 0 && (
            <>
              <h3 className="h3">못 찾은 줄</h3>
              <ul className="pi__raw">
                {result.unmatched.map((u) => (
                  <li key={u.line}>{u.raw}</li>
                ))}
              </ul>
              <ul className="notes">
                <li>내 트랙의 교육과정과 2026학년도 교양 과목에 없는 과목이에요. 이름이 바뀌었거나 다른 학과 과목일 수 있어요.</li>
                <li>학업계획에서 그 학기의 자유 선택 학점으로 넣으면 졸업학점에는 들어가요.</li>
              </ul>
            </>
          )}

          {result.ignored.length > 0 && (
            <details className="pi__ignored">
              <summary>과목 줄이 아니라고 보고 넘긴 줄 {result.ignored.length}개 보기</summary>
              <ul className="pi__raw">
                {result.ignored.map((u) => (
                  <li key={u.line}>{u.raw}</li>
                ))}
              </ul>
            </details>
          )}

          {rows.length > 0 && (
            <div className="apply">
              <button type="button" className="btn btn--primary btn--lg" disabled={chosen.length === 0 || needTarget} onClick={apply}>
                고른 과목 {chosen.length}개 담기
              </button>
              <p>{needTarget ? "담을 학기를 고르지 않은 묶음이 있어요." : "들은 기록이라 학기당 학점 한도는 따지지 않아요. 담기 전 설계는 버전으로 저장해 둬요."}</p>
            </div>
          )}
        </Card>
      )}

      <Notice>성적은 과목을 뺄지 정하는 데만 쓰고 저장하지 않아요. 붙여 넣은 글도 저장하지 않아요.</Notice>
    </>
  );
}
