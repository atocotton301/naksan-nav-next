// 커뮤니티의 글쓰기 창. 쓰던 글은 창을 닫아도 남고, 올리면 비운다.
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { decodeShare, encodeShare, shareOf } from "../lib/share";
import { addPost, courseGroups, KIND_LABEL, LIMIT, problemOf, type Kind, type Room } from "../lib/talk";
import { useApp } from "../state/store";
import { Icon } from "../ui/icons";
import { Note, Seg } from "../ui/kit";
import { useWriter } from "./talk-post";

export interface WriteDraft {
  kind: Kind;
  course: string;
  title: string;
  body: string;
  /** 아직 고치지 않았으면 null. 마지막에 쓴 별명이나 「25학번」이 들어간다 */
  nick: string | null;
  road: boolean;
}
export const blankDraft = (): WriteDraft => ({ kind: "review", course: "", title: "", body: "", nick: null, road: false });

type Field = "title" | "body" | "nick";

export function WriteDialog({ room, draft, setDraft, onClose, onPosted }: { room: Room; draft: WriteDraft; setDraft: (d: WriteDraft) => void; onClose: () => void; onPosted: (id: string) => void }) {
  const app = useApp();
  const me = useWriter();
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  /** 창 바깥에서 누르기 시작했는지. 내용의 글자를 끌어 고르다가 밖에서 놓아도 창이 닫히지 않는다 */
  const outside = useRef(false);
  const [wrong, setWrong] = useState<Partial<Record<Field | "all", string>>>({});
  const groups = useMemo(() => courseGroups(room), [room]);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  const nick = draft.nick ?? me.nick;
  // 다른 창구에서 고른 과목이면 비운다
  const course = groups.some((g) => g.courses.some((c) => c.name === draft.course)) ? draft.course : "";
  const hasRoad = app.plans.some((p) => p.courseIds.length > 0);
  const put = (more: Partial<WriteDraft>) => setDraft({ ...draft, ...more });

  const send = (e: FormEvent) => {
    e.preventDefault();
    const found = { title: problemOf("제목", draft.title), body: problemOf("내용", draft.body), nick: problemOf("별명", nick) };
    const first = (Object.keys(found) as Field[]).find((k) => found[k]);
    if (first) {
      setWrong(Object.fromEntries(Object.entries(found).filter(([, v]) => v)));
      document.getElementById(`${id}-${first}`)?.focus();
      return;
    }
    const road = draft.road && hasRoad ? encodeShare(shareOf(app, nick, "")) : undefined;
    // 붙인 것처럼 보이고 빠지지 않게 다시 열리는지 먼저 본다
    if (road && !decodeShare(road)) return setWrong({ all: "이 로드맵은 붙일 수 없습니다. 「내 로드맵 첨부」를 끄면 글만 올릴 수 있습니다." });
    const got = addPost({
      ...me,
      nick,
      room: room.key,
      kind: draft.kind,
      course: (draft.kind === "review" && course) || undefined,
      title: draft.title,
      body: draft.body,
      road,
    });
    if ("why" in got) return setWrong({ all: got.why });
    onPosted(got.id);
  };

  /** 입력 칸에 붙이는 것. 틀렸으면 이유를 함께 읽는다 */
  const at = (name: Field) => ({ id: `${id}-${name}`, "aria-invalid": !!wrong[name], "aria-describedby": wrong[name] ? `${id}-${name}-why` : undefined });
  const why = (name: Field) =>
    wrong[name] && (
      <p id={`${id}-${name}-why`} className="error" role="alert">
        {wrong[name]}
      </p>
    );

  return (
    <dialog
      ref={ref}
      className="dlg tk-dlg noprint"
      aria-labelledby={`${id}-h`}
      onClose={onClose}
      onPointerDown={(e) => (outside.current = e.target === ref.current)}
      onClick={(e) => {
        if (outside.current && e.target === ref.current) ref.current?.close();
      }}
    >
      <form className="dlg__in" onSubmit={send} noValidate>
        <div className="dlg__hd">
          <h2 id={`${id}-h`}>글쓰기</h2>
          <button type="button" className="dlg__x" aria-label="닫기" onClick={() => ref.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <p className="tk-dlg__room">
          <span>{room.label}</span>
          <b>{room.refs.map((r) => r.track.name).join(" + ")}</b>
        </p>
        <Seg
          label="글 종류"
          value={draft.kind}
          onChange={(kind) => put({ kind })}
          options={(["review", "ask"] as const).map((value) => ({ value, label: KIND_LABEL[value] }))}
        />
        {draft.kind === "review" && (
          <label className="field">
            과목 (선택)
            <select value={course} onChange={(e) => put({ course: e.target.value })}>
              <option value="">고르지 않음</option>
              {groups.map((g) => (
                <optgroup key={g.name} label={g.name}>
                  {g.courses.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                      {c.note && ` (${c.note})`}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        <div className="field tk-field">
          <label htmlFor={`${id}-title`}>제목</label>
          <input {...at("title")} maxLength={LIMIT.title} value={draft.title} autoComplete="off" onChange={(e) => put({ title: e.target.value })} />
          {why("title")}
        </div>
        <div className="field tk-field">
          <label htmlFor={`${id}-body`}>
            내용
            <small className="num">
              {[...draft.body].length} / {LIMIT.body}
            </small>
          </label>
          <textarea {...at("body")} rows={5} maxLength={LIMIT.body} value={draft.body} onChange={(e) => put({ body: e.target.value })} />
          {why("body")}
        </div>
        <div className="field tk-field">
          <label htmlFor={`${id}-nick`}>
            별명
            <small>실명과 연락처 제외</small>
          </label>
          <input {...at("nick")} maxLength={LIMIT.nick} value={nick} autoComplete="off" onChange={(e) => put({ nick: e.target.value })} />
          {why("nick")}
        </div>
        <label className="check tk-check">
          <input type="checkbox" checked={draft.road && hasRoad} disabled={!hasRoad} onChange={(e) => put({ road: e.target.checked })} />
          <span>
            내 로드맵 첨부
            <small>{hasRoad ? "입학년도와 트랙, 학기별 과목이 담깁니다." : "담은 과목 없음"}</small>
          </span>
        </label>
        {wrong.all && (
          <p className="error" role="alert">
            {wrong.all}
          </p>
        )}
        <Note>지금은 이 기기에만 저장됩니다. 다른 학생에게 보이려면 서버 연결이 필요합니다.</Note>
        <div className="dlg__btns">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            취소
          </button>
          <button type="submit" className="btn btn--pri">
            올리기
          </button>
        </div>
      </form>
    </dialog>
  );
}
