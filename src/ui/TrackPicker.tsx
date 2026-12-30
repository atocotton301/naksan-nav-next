// 트랙 고르기. 누르면 창이 열리고 단과대학을 고른 뒤 학부별로 묶인 트랙을 누른다. 이름을 알면 찾기 칸에 적어 바로 찾는다.
// 시작 화면, 내 정보, 트랙 비교, 로드맵 비교가 같이 쓴다. 창은 body에 그린다. 입력 양식 안에 두면 찾기 칸의 Enter가 양식을 보낸다.
import "./track-picker.css";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { normName } from "../data/hansung";
import { TRACK_GROUPS, trackOf } from "../state/store";
import type { TrackRef } from "../types";
import { Icon } from "./icons";
import { Empty } from "./kit";
import { CourseName } from "./words";

export interface TrackPickerProps {
  id?: string;
  /** 칸의 이름. 창의 제목은 「제1트랙 선택」이 된다 */
  title: string;
  /** 고른 트랙의 id. 없으면 빈 글자 */
  value: string;
  onChange: (trackId: string) => void;
  /** 고르지 않은 상태의 글 */
  empty: string;
  /** 고르지 않은 상태로 되돌리는 줄을 두지 않는다 */
  required?: boolean;
  /** 목록에 둘 트랙. 없으면 모두 */
  include?: (ref: TrackRef) => boolean;
  /** 고를 수 없는 트랙이면 그 까닭 (예: 제1트랙으로 선택함) */
  blocked?: (trackId: string) => string | null | undefined;
  /** 이름 아래의 작은 글 (예: 예시 4개) */
  note?: (trackId: string) => string | null | undefined;
  invalid?: boolean;
  describedBy?: string;
}

/** 긴 단과대학 이름은 뜻이 나뉘는 자리에서 줄을 바꾼다 */
function CollegeName({ name }: { name: string }) {
  const at = name.search(/(인문예술|사회과학)대학$/);
  if (at < 2) return <>{name}</>;
  return (
    <>
      {name.slice(0, at)}
      <wbr />
      {name.slice(at)}
    </>
  );
}

export function TrackPicker({ id, title, value, onChange, empty, required, include, blocked, note, invalid, describedBy }: TrackPickerProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const ref = value ? trackOf(value) : undefined;
  const where = ref && (ref.unit === ref.track.name ? ref.college : `${ref.college} · ${ref.unit}`);
  return (
    <>
      <button
        ref={button}
        id={id}
        type="button"
        className={`tp ${invalid ? "tp--bad" : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${title} ${ref ? `${ref.track.name}, ${where}` : empty}${invalid ? ", 확인 필요" : ""}`}
        aria-describedby={describedBy}
        onClick={() => setOpen(true)}
      >
        <span className="tp__now">
          {ref ? (
            <>
              <b>
                <CourseName name={ref.track.name} />
              </b>
              <small>{where}</small>
            </>
          ) : (
            <span className="tp__none">{empty}</span>
          )}
        </span>
        <Icon name="down" />
      </button>
      {open && (
        <PickDialog
          title={`${title} 선택`}
          value={value}
          empty={required ? null : empty}
          include={include}
          blocked={blocked}
          note={note}
          onPick={(next) => {
            if (next !== value) onChange(next);
          }}
          onClose={() => {
            setOpen(false);
            button.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </>
  );
}

interface Unit {
  /** 학과 하나가 학부인 곳은 묶어서 「학과」로 둔다 */
  name: string;
  refs: TrackRef[];
}
const unitsOf = (refs: TrackRef[]): Unit[] => {
  const out = new Map<string, TrackRef[]>();
  for (const r of refs) {
    const name = r.unit === r.track.name ? "학과" : r.unit;
    out.set(name, [...(out.get(name) ?? []), r]);
  }
  return [...out].map(([name, list]) => ({ name, refs: list }));
};

function PickDialog({
  title,
  value,
  empty,
  include,
  blocked,
  note,
  onPick,
  onClose,
}: Pick<TrackPickerProps, "title" | "value" | "include" | "blocked" | "note"> & { empty: string | null; onPick: (trackId: string) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const groups = useMemo(() => TRACK_GROUPS.map((g) => ({ name: g.name, refs: include ? g.refs.filter(include) : g.refs })).filter((g) => g.refs.length > 0), [include]);
  const [college, setCollege] = useState(() => (value && groups.find((g) => g.refs.some((r) => r.track.id === value))?.name) || groups[0]?.name || "");
  const [query, setQuery] = useState("");

  useEffect(() => {
    const el = box.current;
    if (!el || el.open) return;
    el.showModal();
    // 폰에서 자판이 먼저 올라오지 않게 찾기 칸 대신 지금 고른 단과대학에 초점을 둔다
    el.querySelector<HTMLElement>(".tp-col[aria-pressed='true']")?.focus();
  }, []);

  const key = normName(query).toLowerCase();
  const found = key
    ? groups
        .map((g) => ({ name: g.name, refs: g.refs.filter((r) => [r.track.name, r.unit].some((t) => normName(t).toLowerCase().includes(key))) }))
        .filter((g) => g.refs.length > 0)
        .flatMap((g) => unitsOf(g.refs).map((u) => ({ ...u, name: u.name === "학과" ? g.name : `${g.name} · ${u.name}` })))
    : unitsOf(groups.find((g) => g.name === college)?.refs ?? []);

  const pick = (next: string) => {
    onPick(next);
    box.current?.close();
  };

  return createPortal(
    <dialog
      ref={box}
      className="dlg tp-dlg noprint"
      aria-labelledby={`${id}-h`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === box.current) box.current?.close();
      }}
    >
      <div className="dlg__in">
        <div className="tp-top">
          <div className="dlg__hd">
            <h2 id={`${id}-h`}>{title}</h2>
            <button type="button" className="dlg__x" aria-label="닫기" onClick={() => box.current?.close()}>
              <Icon name="close" />
            </button>
          </div>
          <label className="tp-find">
            <span className="sr">트랙 이름 검색</span>
            <Icon name="search" />
            <input
              type="text"
              enterKeyHint="search"
              autoComplete="off"
              placeholder="트랙 이름 검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                // 핸드폰 자판의 「검색」을 누르면 자판을 내려 목록을 보인다
                if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
              }}
            />
          </label>
        </div>
        <div className={`tp-body ${key ? "tp-body--find" : ""}`}>
          {!key && (
            <div className="tp-cols" role="group" aria-label="단과대학">
              {groups.map((g) => (
                <button
                  key={g.name}
                  type="button"
                  className="tp-col"
                  aria-pressed={g.name === college}
                  onClick={() => {
                    setCollege(g.name);
                    list.current?.scrollTo(0, 0);
                  }}
                >
                  <span>
                    <CollegeName name={g.name} />
                  </span>
                </button>
              ))}
            </div>
          )}
          <div className="tp-list" ref={list} role="group" aria-label={key ? "검색 결과" : `${college} 트랙`}>
            {empty && !key && (
              <button type="button" className="tp-opt tp-opt--none" aria-pressed={value === ""} onClick={() => pick("")}>
                <span>{empty}</span>
                {value === "" && <Icon name="check" />}
              </button>
            )}
            {found.map((u) => (
              <section key={u.name} aria-label={u.name}>
                <h3>{u.name}</h3>
                <div className="tp-opts">
                  {u.refs.map(({ track }) => {
                    const why = blocked?.(track.id);
                    // 개편이나 모집 중지를 앞둔 트랙은 고르기 전에 알린다
                    const small = why || [note?.(track.id), track.note].filter(Boolean).join(" · ");
                    return (
                      <button key={track.id} type="button" className="tp-opt" aria-pressed={track.id === value} disabled={!!why} onClick={() => pick(track.id)}>
                        <span>
                          <CourseName name={track.name} />
                          {small && (
                            <>
                              {" "}
                              <small>{small}</small>
                            </>
                          )}
                        </span>
                        {track.id === value && <Icon name="check" />}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
            {found.length === 0 && <Empty title="검색 결과 없음" />}
          </div>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
