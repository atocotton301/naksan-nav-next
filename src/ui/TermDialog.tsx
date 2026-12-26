// 지금 학기 변경 창. 학생 띠의 「학기 변경」이나 학기 칸을 누르면 열린다.
// 학기를 고르면 그 학기가 열리는 연도와 학기를 오늘 날짜로 맞춰 넣고, 휴학 등으로 다르면 직접 고친다.
import { useEffect, useId, useRef, useState } from "react";
import { STUDY_LABELS } from "../lib/terms";
import { calFrom, calIndex, upcomingCalendar, useApp } from "../state/store";
import { Icon } from "./icons";
import { Note } from "./kit";

/** 학기와 학기 사이(방학)인지. 방학에는 막 끝난 학기도 「지금 학기」로 부른다 */
function onBreak(today: Date): boolean {
  const m = today.getMonth() + 1;
  const late = today.getDate() >= 21;
  return m === 1 || m === 2 || m === 7 || m === 8 || ((m === 6 || m === 12) && late);
}

/**
 * 고른 학기가 열리는 달력 학기의 첫 값.
 * 곧 열릴 학기가 1학기인데 2학기를 골랐으면(또는 거꾸로) 방학 중에는 막 끝난 학기로 본다. 학기 중에는 엇학기로 보고 이번 학기를 그대로 둔다.
 */
export function guessCalendar(semester: number, today = new Date()): number {
  const next = calIndex(upcomingCalendar(today));
  return next % 2 !== semester % 2 && onBreak(today) ? next - 1 : next;
}

export function TermDialog({ start, onClose }: { start: number; onClose: () => void }) {
  const app = useApp();
  const { saved } = app;
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const nowCal = calIndex(app.calOf(saved.current));
  const [semester, setSemester] = useState(start);
  const [cal, setCal] = useState(() => (start === saved.current ? nowCal : guessCalendar(start)));

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  const pick = (s: number) => {
    setSemester(s);
    setCal(s === saved.current ? nowCal : guessCalendar(s));
  };
  const base = calIndex(upcomingCalendar());
  const [from, to] = [Math.min(base - 4, cal), Math.max(base + 3, cal)];
  const cals = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const same = semester === saved.current && cal === nowCal;

  return (
    <dialog
      ref={ref}
      className="dlg td noprint"
      aria-labelledby={`${id}-h`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
    >
      <form
        method="dialog"
        className="dlg__in"
        onSubmit={() => {
          if (same) return;
          app.setCurrent(semester);
          app.setAnchor(calFrom(cal));
        }}
      >
        <div className="dlg__hd">
          <h2 id={`${id}-h`}>지금 학기 변경</h2>
          <button type="button" className="dlg__x" aria-label="닫기" onClick={() => ref.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <fieldset className="td__terms">
          <legend>학년과 학기</legend>
          {STUDY_LABELS.map((label, i) => {
            const [grade, half] = label.split("-");
            return (
              <label key={label} className={i === semester ? "is-on" : ""}>
                <input type="radio" name={`${id}-term`} value={i} checked={i === semester} onChange={() => pick(i)} />
                <span>
                  {grade}학년 <b>{half}학기</b>
                </span>
              </label>
            );
          })}
        </fieldset>
        <div className="field td__cal">
          <label htmlFor={`${id}-cal`}>그 학기의 연도</label>
          <select id={`${id}-cal`} value={cal} onChange={(e) => setCal(Number(e.target.value))}>
            {cals.map((n) => {
              const c = calFrom(n);
              return (
                <option key={n} value={n}>
                  {c.year}년 {c.term}학기
                </option>
              );
            })}
          </select>
        </div>
        <Note>지금 학기보다 앞 학기의 과목은 이수로 계산합니다.</Note>
        <div className="dlg__btns">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            취소
          </button>
          <button type="submit" className="btn btn--pri" disabled={same}>
            변경
          </button>
        </div>
      </form>
    </dialog>
  );
}
