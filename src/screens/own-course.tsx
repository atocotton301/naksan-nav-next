// 목록에 없는 과목을 직접 적는 양식. 과목 담기 창에서 목록 자리에 놓인다.
// 이수구분과 트랙, 분야를 고르게 해서 졸업요건에 바로 세어진다. 담을 수 있는지는 스토어(addOwn)가 판정한다.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { basicGroupOf, GENERAL_LIBERAL, REQ } from "../lib/requirements";
import type { App, OwnCourse } from "../state/store";
import type { Category } from "../types";
import { Seg } from "../ui/kit";
import { PICK_ORDER } from "./roadmap-bits";

/** 스토어가 받는 이름 길이 */
const NAME_MAX = 40;
const CREDITS = [1, 2, 3, 4, 5, 6].map((value) => ({ value, label: String(value) }));
/** 영역이나 분야가 요즘 것과 맞지 않는 옛 과목 */
const NO_GROUP = "none";

/** 양식을 열 때 미리 채워 두는 값. 찾던 이름과 고른 탭에서 온다 */
export interface OwnDraft {
  name: string;
  category?: Category;
  slot?: 1 | 2;
}

export function OwnForm({
  app,
  draft,
  room,
  awayCredits,
  said,
  limit,
  backLabel,
  onBack,
  onAdd,
}: {
  app: App;
  draft: OwnDraft;
  /** 그 학기에 더 담을 수 있는 학점 */
  room: number;
  /** 다른 학교에서 받기로 잡아 둔 학점. 적은 과목만큼 여기서 뺄지 묻는다 */
  awayCredits: number;
  /** 방금 담은 과목 */
  said: ReactNode;
  /** 남은 학점을 넘을 때 보이는 것 (한도 늘리기) */
  limit: ReactNode;
  backLabel: string;
  onBack: () => void;
  /** cut은 인정 예정 학점에서 뺄 학점이다. 담지 못하면 이유를 돌려준다 */
  onAdd: (input: OwnCourse, cut: number) => string | null;
}) {
  const id = useId();
  const { track1, track2 } = app.student;
  const [name, setName] = useState(draft.name.slice(0, NAME_MAX));
  /** 이름만으로 필수교양인 것을 알 수 있으면 그 묶음 */
  const basic = basicGroupOf(name);
  const [category, setCategory] = useState(basic ? "필수교양" : draft.category);
  const [slot, setSlot] = useState(draft.slot ?? 1);
  const [group, setGroup] = useState(basic ?? "");
  const [credits, setCredits] = useState(3);
  const [fromAway, setFromAway] = useState(true);
  const [error, setError] = useState<{ at: "name" | "category" | "group" | "store"; text: string } | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const nameBox = useRef<HTMLInputElement>(null);

  // 열리면 적을 자리로 간다. 핸드폰에서는 자판이 양식을 가리지 않게 양식의 처음에 초점을 둔다
  useEffect(() => {
    (window.matchMedia("(max-width: 719px)").matches ? body.current : nameBox.current)?.focus();
  }, []);

  /** 이수구분과 영역을 골라 준다. 일반선택으로 담으면 자동 설계가 같은 필수교양을 다시 넣는다 */
  const pickBasic = (text: string) => {
    const hit = basicGroupOf(text);
    if (!hit) return;
    setCategory("필수교양");
    setGroup(hit);
  };
  const major = category?.startsWith("전공");
  // 트랙을 정하기 전에는 전공으로 셀 곳이 없다
  const kinds = track1 ? PICK_ORDER : PICK_ORDER.filter((c) => !c.startsWith("전공"));
  const groups =
    category === "필수교양"
      ? { label: "필수교양 영역", options: REQ.liberalBasic.map((g) => ({ value: g.group, label: g.label })) }
      : category === "선택필수교양"
        ? { label: "선택필수교양 분야", options: REQ.liberalAreas.map((a) => ({ value: a, label: a })) }
        : category === "일반선택" && !REQ.liberalOpen
          ? { label: "교양 여부", options: [{ value: GENERAL_LIBERAL, label: "일반교양 (교양 합계에 셈)" }] }
          : null;
  const cut = fromAway ? Math.min(awayCredits, credits) : 0;
  const bad = (at: string) => (error?.at === at ? { "aria-invalid": true, "aria-describedby": `${id}-why` } : {});

  const submit = () => {
    const miss =
      name.trim() === ""
        ? ({ at: "name", text: "과목명을 입력합니다." } as const)
        : !category
          ? ({ at: "category", text: "이수구분을 선택합니다." } as const)
          : groups && group === ""
            ? ({ at: "group", text: `${groups.label}${category === "필수교양" ? "을" : "를"} 선택합니다.` } as const)
            : null;
    if (miss || !category) {
      setError(miss);
      body.current?.querySelector<HTMLElement>(miss?.at === "name" ? "input[type=text]" : miss?.at === "group" ? "select" : "input[type=radio]")?.focus();
      return;
    }
    const why = onAdd({ name, credits, category, trackSlot: major ? (track2 ? slot : 1) : undefined, group: groups && group !== NO_GROUP ? group : undefined }, cut);
    setError(why ? { at: "store", text: why } : null);
    // 교환학생 학기는 이 양식만 있다. 다음 과목을 이어서 적게 이름만 비운다
    if (!why) setName("");
    body.current?.scrollTo(0, 0);
    body.current?.focus();
  };

  const radios = <T extends string | number>(field: string, value: T | undefined, options: { value: T; label: ReactNode }[], onPick: (value: T) => void) =>
    options.map((o) => (
      <label key={o.value} className={o.value === value ? "is-on" : ""}>
        <input type="radio" name={`${id}-${field}`} checked={o.value === value} onChange={() => onPick(o.value)} {...bad(field)} />
        <span>{o.label}</span>
      </label>
    ));

  return (
    <form
      className="rm-own"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="rm-pick__list rm-own__body" ref={body} tabIndex={-1}>
        <div className="rm-pick__msg">
          {error && (
            <p className="error" role="alert" id={`${id}-why`}>
              {error.text}
            </p>
          )}
          {said}
        </div>
        <label className="field">
          과목명
          <input
            ref={nameBox}
            type="text"
            autoComplete="off"
            maxLength={NAME_MAX}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
              pickBasic(e.target.value);
            }}
            {...bad("name")}
          />
          {basic && <small className="note">필수교양 「{REQ.liberalBasic.find((g) => g.group === basic)?.label}」로 셉니다.</small>}
        </label>
        <fieldset className="rm-opts">
          <legend>이수구분</legend>
          {radios(
            "category",
            category,
            kinds.map((c) => ({ value: c, label: c })),
            (value) => {
              setCategory(value);
              setGroup("");
              setError(null);
            },
          )}
        </fieldset>
        {major && track1 && track2 && (
          <fieldset className="rm-opts rm-opts--2">
            <legend>전공 트랙</legend>
            {radios<1 | 2>(
              "slot",
              slot,
              [track1, track2].map((ref, i) => ({
                value: i === 0 ? 1 : 2,
                label: (
                  <>
                    제{i + 1}트랙 <small>{ref.track.name}</small>
                  </>
                ),
              })),
              setSlot,
            )}
          </fieldset>
        )}
        {groups && (
          <label className="field">
            {groups.label}
            <select
              value={group}
              onChange={(e) => {
                setGroup(e.target.value);
                setError(null);
              }}
              {...bad("group")}
            >
              <option value="">선택</option>
              {groups.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
              <option value={NO_GROUP}>해당 없음 (졸업학점만 계산)</option>
            </select>
          </label>
        )}
        <div className="field">
          <span>학점</span>
          <Seg label="학점" value={credits} options={CREDITS} onChange={setCredits} />
        </div>
        {awayCredits > 0 && (
          <label className="check">
            <input type="checkbox" checked={fromAway} onChange={(e) => setFromAway(e.target.checked)} />
            인정 예정 {awayCredits}학점에서 빼기
          </label>
        )}
        {credits - cut > room && limit}
      </div>
      <footer className="rm-pick__ft rm-own__ft">
        <button type="button" className="btn" onClick={onBack}>
          {backLabel}
        </button>
        <button type="submit" className="btn btn--pri">
          담기
        </button>
      </footer>
    </form>
  );
}
