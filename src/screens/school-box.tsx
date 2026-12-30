// 학교 시스템의 자료. 내 정보에 놓고 비교과 포인트 창은 학업 현황에서도 연다.
// 학교가 주소를 열어 주면(lib/schoolLink의 SCHOOL) 「가져오기」 단추가 생기고, 그 전에는 옮겨 적거나 붙여 넣는다.
import "./school-box.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { readFolio, saveFolio } from "../lib/folio";
import { useCalendar } from "../lib/calendarStore";
import { getSchool, POINTS_MAX, readActivities, readPointsText, SCHOOL, SYSTEMS, type Activity, type Points } from "../lib/schoolLink";
import { REQ } from "../lib/requirements";
import { useApp } from "../state/store";
import { Icon } from "../ui/icons";
import { Button, Note, Panel } from "../ui/kit";

const comma = (n: number) => n.toLocaleString("ko-KR");
const dayText = (at: string) => `${Number(at.slice(5, 7))}월 ${Number(at.slice(8, 10))}일`;

export function SchoolBox() {
  const app = useApp();
  const cal = useCalendar();
  const [open, setOpen] = useState(false);
  const { points, record } = app.saved.school ?? {};
  return (
    <Panel level="sub" title="학교 시스템 자료" className="me-school">
      <ul className="sc-rows">
        <li>
          <span>
            <b>{SYSTEMS.records.name}</b>
            <small>{record ? [record.gpa !== undefined && `평점 ${record.gpa}`, `${dayText(record.at)} 확인`].filter(Boolean).join(" · ") : "성적 PDF로 지난 학기 담기"}</small>
          </span>
          <Button size="sm" href="#/import">
            {SCHOOL.records ? "가져오기" : "담기"}
          </Button>
        </li>
        {REQ.extraPoints > 0 && (
          <li>
            <span>
              <b>{SYSTEMS.activities.name}</b>
              <small>{points ? `비교과 ${comma(points.recognized)} / ${comma(REQ.extraPoints)}포인트 · ${dayText(points.at)} 확인` : "비교과 포인트"}</small>
            </span>
            <Button size="sm" onClick={() => setOpen(true)}>
              {points ? "고치기" : SCHOOL.activities ? "가져오기" : "입력"}
            </Button>
          </li>
        )}
        <li>
          <span>
            <b>학사일정</b>
            <small>{dayText(cal.checked)} 확인</small>
          </span>
          <Button size="sm" href="#/calendar">
            보기
          </Button>
        </li>
      </ul>
      {open && <PointsDialog onClose={() => setOpen(false)} />}
    </Panel>
  );
}

/** 비교과 포인트를 적거나 붙여 넣는 창. 학교와 이어져 있으면 바로 가져온다 */
export function PointsDialog({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const was = app.saved.school?.points;
  const box = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(was ? String(was.recognized) : "");
  const [text, setText] = useState("");
  const [read, setRead] = useState<Points | null>(null);
  const [items, setItems] = useState<Activity[]>([]);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; login?: boolean } | null>(null);
  useEffect(() => {
    if (box.current && !box.current.open) box.current.showModal();
  }, []);

  const paste = (t: string) => {
    setText(t);
    const got = readPointsText(t);
    setRead(got);
    if (got) setValue(String(got.recognized));
    setError(t.trim() && !got ? { text: "「졸업 인정 비교과 포인트」의 숫자를 읽지 못했습니다. 위 칸에 직접 적습니다." } : null);
  };
  const fetchNow = async () => {
    setBusy(true);
    setError(null);
    const got = await getSchool("activities");
    setBusy(false);
    if ("why" in got) return setError({ text: got.why, login: got.login });
    const data = readActivities(got.text);
    if ("why" in data) return setError({ text: data.why });
    setRead(data.points);
    setValue(String(data.points.recognized));
    // 이미 포트폴리오에 있는 활동은 다시 묻지 않는다
    const have = new Set(readFolio().map((x) => `${x.title}|${x.when ?? ""}`));
    setItems(data.items.filter((x) => !have.has(`${x.title}|${x.month ?? ""}`)));
    setPicked(new Set());
  };
  const n = Number(value);
  const ok = /^\d{1,5}$/.test(value.trim()) && n <= POINTS_MAX;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ok) return setError({ text: "0부터 99,999까지의 숫자로 적습니다." });
    for (const i of picked) {
      const x = items[i]!;
      const done = saveFolio({ kind: "activity", title: x.title, org: x.org, when: x.month, tags: x.skill ? [x.skill] : [] });
      if ("why" in done) return setError({ text: done.why });
    }
    app.setPoints({ ...(read?.recognized === n ? read : {}), recognized: n });
    box.current?.close();
  };
  return (
    <dialog ref={box} className="dlg sc-dlg" aria-labelledby="sc-title" onClose={onClose} onClick={(e) => e.target === e.currentTarget && box.current?.close()}>
      <form className="dlg__in" onSubmit={submit}>
        <div className="dlg__hd">
          <h2 id="sc-title">비교과 포인트</h2>
          <button type="button" className="dlg__x" aria-label="닫기" onClick={() => box.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        {SCHOOL.activities && (
          <Button variant="soft" icon="school" disabled={busy} onClick={() => void fetchNow()}>
            {busy ? "가져오는 중" : `${SYSTEMS.activities.name}에서 가져오기`}
          </Button>
        )}
        <label className="field">
          <span>졸업 인정 비교과 포인트</span>
          <input inputMode="numeric" value={value} placeholder={`기준 ${comma(REQ.extraPoints)}`} onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, "").slice(0, 5))} />
        </label>
        {!SCHOOL.activities && (
          <label className="field">
            <span>복사한 글로 채우기</span>
            <textarea rows={3} value={text} placeholder={`${SYSTEMS.activities.name} 첫 화면의 포인트를 복사해 붙여 넣기`} onChange={(e) => paste(e.target.value)} />
            <small>
              <a href={SYSTEMS.activities.url} target="_blank" rel="noreferrer">
                {SYSTEMS.activities.name} 열기
              </a>
            </small>
          </label>
        )}
        {items.length > 0 && (
          <fieldset className="sc-items">
            <legend>포트폴리오에 담을 활동</legend>
            {items.map((x, i) => (
              <label key={i}>
                <input
                  type="checkbox"
                  checked={picked.has(i)}
                  onChange={(e) =>
                    setPicked((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) next.add(i);
                      else next.delete(i);
                      return next;
                    })
                  }
                />
                <span>
                  {x.title}
                  <small>{[x.org, x.month && `${x.month.slice(0, 4)}년 ${Number(x.month.slice(5))}월`, x.points !== undefined && `${x.points}포인트`].filter(Boolean).join(" · ")}</small>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {error && (
          <p className="error" role="alert">
            {error.text}
            {error.login && (
              <>
                {" "}
                <a href={SYSTEMS.activities.url} target="_blank" rel="noreferrer">
                  로그인
                </a>
              </>
            )}
          </p>
        )}
        <Note>이 기기에만 저장합니다.</Note>
        <div className="dlg__btns">
          {was ? (
            <Button
              onClick={() => {
                app.setPoints(null);
                box.current?.close();
              }}
            >
              지우기
            </Button>
          ) : (
            <Button onClick={() => box.current?.close()}>취소</Button>
          )}
          <button type="submit" className="btn btn--pri" disabled={!value}>
            저장
          </button>
        </div>
      </form>
    </dialog>
  );
}

/** 학업 현황의 비교과 한 줄. 교과 판정과 섞이지 않게 따로 둔다 */
export function PointsLine() {
  const app = useApp();
  const [open, setOpen] = useState(false);
  if (REQ.extraPoints === 0) return null;
  const have = app.saved.school?.points?.recognized;
  const met = have !== undefined && have >= REQ.extraPoints;
  return (
    <div className="sc-line">
      <span className="sc-line__name">비교과 포인트</span>
      {have === undefined ? (
        <span className="sc-line__none">입력 전</span>
      ) : (
        <span className="sc-line__num">
          <b>{comma(have)}</b> / {comma(REQ.extraPoints)}
          <em className={met ? "is-ok" : "is-lack"}>{met ? "충족" : `${comma(REQ.extraPoints - have)} 부족`}</em>
        </span>
      )}
      <Button size="sm" className="noprint" onClick={() => setOpen(true)}>
        {have === undefined ? "입력" : "고치기"}
      </Button>
      {open && <PointsDialog onClose={() => setOpen(false)} />}
    </div>
  );
}
