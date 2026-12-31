// 다닌 학기 고르기. 입학한 해부터 이번 학기까지를 해마다 두 칸으로 놓고 쉰 학기를 눌러 뺀다. 지금 학년과 학기는 남은 칸에서 저절로 나온다 (lib/attended).
// 시작 화면과 학기 변경 창이 같이 쓴다.
import "./attended.css";
import { ENTRY_BASES, standingOf, type Attended } from "../lib/attended";
import { transferCredits } from "../lib/requirements";
import { STUDY_LABELS } from "../lib/terms";
import { calFrom, REGULAR } from "../state/store";
import { Seg } from "./kit";

const calText = (slot: number) => `${calFrom(slot).year}년 ${calFrom(slot).term}학기`;
/** 재학 학기의 이름. "4학년 1학기", 여덟 학기를 넘으면 "초과 1학기" */
export const stepName = (step: number) => {
  const [grade, half] = (STUDY_LABELS[step] ?? "").split("-");
  return half ? `${grade}학년 ${half}학기` : `초과 ${step - REGULAR + 1}학기`;
};
const stepShort = (step: number) => STUDY_LABELS[step] ?? `초과 ${step - REGULAR + 1}`;

export function AttendedPicker({
  id,
  entryYear,
  now,
  value,
  onChange,
  describedBy,
}: {
  id?: string;
  entryYear: number;
  /** 이번 학기 (calIndex) */
  now: number;
  value: Attended;
  onChange: (value: Attended) => void;
  describedBy?: string;
}) {
  const s = standingOf(entryYear, value, now);
  const years = [...new Set(s.slots.map((n) => calFrom(n).year))];
  const toggle = (slot: number) => onChange({ ...value, off: value.off.includes(slot) ? value.off.filter((n) => n !== slot) : [...value.off, slot] });
  return (
    <div className="at" id={id} role="group" aria-label="다닌 학기" aria-describedby={describedBy} tabIndex={-1}>
      <Seg label="입학 구분" value={value.base} options={ENTRY_BASES.map((e) => ({ value: e.base as number, label: e.name }))} onChange={(base) => onChange({ ...value, base, bachelor: base > 0 && value.bachelor })} />
      {value.base > 0 && (
        <>
          <Seg
            label="편입 구분"
            value={value.bachelor ? "bachelor" : "general"}
            options={[
              { value: "general", label: "일반편입" },
              { value: "bachelor", label: "학사편입" },
            ]}
            onChange={(kind) => onChange({ ...value, bachelor: kind === "bachelor" })}
          />
          <p className="at__how">
            {value.bachelor
              ? "학사편입은 학사학위를 받고 3학년에 들어온 편입입니다. 본교에서 듣는 학점만 셉니다."
              : `전적 대학에서 인정받은 ${transferCredits({ entryYear, admission: { kind: "일반편입", transferGrade: (value.base / 2 + 1) as 2 | 3 } })}학점을 편입하기 전 학기에 넣습니다.`}
          </p>
        </>
      )}
      <p className="at__how">
        휴학한 학기를 누르면 빠집니다.
        {value.off.length > 0 && (
          <button type="button" className="btn btn--sm btn--quiet" onClick={() => onChange({ ...value, off: [] })}>
            모두 다님
          </button>
        )}
      </p>
      <ol className="at__years">
        {years.map((year) => (
          <li key={year}>
            <b>{year}년</b>
            {[0, 1].map((half) => {
              const slot = year * 2 + half;
              if (!s.slots.includes(slot)) return <span key={half} />;
              const step = s.stepOf(slot);
              return (
                <button
                  key={half}
                  type="button"
                  className={slot === now ? "at__slot is-now" : "at__slot"}
                  aria-pressed={step !== undefined}
                  aria-label={`${calText(slot)}${slot === now ? "(이번 학기)" : ""} ${step === undefined ? "휴학" : `다님, ${stepName(step)}`}`}
                  onClick={() => toggle(slot)}
                >
                  <span>{half + 1}학기</span>
                  <b>{step === undefined ? "휴학" : stepShort(step)}</b>
                </button>
              );
            })}
          </li>
        ))}
      </ol>
      <p className={s.save && s.step < REGULAR ? "at__sum" : "at__sum at__sum--warn"} role="status">
        {!s.save ? (
          <>
            <b>{s.step + 1}학기를 다닌 것으로 되어 있습니다.</b> 휴학한 학기를 눌러 빼시기 바랍니다.
          </>
        ) : (
          <>
            <b>{s.resting ? `이번 학기는 쉬고 ${calText(s.slot)}에 ${stepName(s.step)}로 복학합니다.` : `${calText(s.slot)}는 ${stepName(s.step)}입니다.`}</b>
            {s.step >= REGULAR && " 휴학한 학기가 있으면 눌러서 뺍니다. 4-2까지는 이수로, 그 뒤는 초과학기로 계산합니다."}
            {s.rested > 0 && ` 휴학 ${s.rested}학기.`}
            {s.step < REGULAR && s.slot % 2 !== s.step % 2 && " 1학기 과정을 2학기에 다니거나 그 반대인 엇학기입니다."}
          </>
        )}
      </p>
    </div>
  );
}
