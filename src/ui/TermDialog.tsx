// 학기 변경 창. 학생 띠의 「학기 변경」이나 학기 칸, 학기 일정의 안내에서 연다.
// 지금 학기를 직접 고르지 않고 휴학한 학기만 뺀다. 학년과 학기, 엇학기, 지난 휴학은 남은 학기에서 정해진다 (lib/attended).
import { useEffect, useId, useRef, useState } from "react";
import { attendedOf, standingOf } from "../lib/attended";
import { calIndex, upcomingCalendar, useApp } from "../state/store";
import { AttendedPicker } from "./AttendedPicker";
import { Icon } from "./icons";
import { Note } from "./kit";

export function TermDialog({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const { saved, student, plans, calOf } = app;
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [now] = useState(() => calIndex(upcomingCalendar()));
  const [value, setValue] = useState(() => attendedOf(student.entryYear, plans, calOf, saved.current, now, student.admission));
  const picked = standingOf(student.entryYear, value, now).save;

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="dlg noprint"
      aria-labelledby={`${id}-h`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
    >
      <form method="dialog" className="dlg__in" onSubmit={() => picked && app.setAttended(picked)}>
        <div className="dlg__hd">
          <h2 id={`${id}-h`}>다닌 학기</h2>
          <button type="button" className="dlg__x" aria-label="닫기" onClick={() => ref.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <AttendedPicker entryYear={student.entryYear} now={now} value={value} onChange={setValue} />
        <Note>지난 학기의 과목은 이수로 계산합니다. 군휴학 같은 휴학 종류와 앞으로의 휴학은 학업계획의 학기 일정에서 고칩니다.</Note>
        <div className="dlg__btns">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            취소
          </button>
          <button type="submit" className="btn btn--pri" disabled={!picked}>
            저장
          </button>
        </div>
      </form>
    </dialog>
  );
}
