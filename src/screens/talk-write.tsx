// 커뮤니티의 글쓰기 창. 글의 종류에 맞는 칸만 보인다. 쓰던 글은 창을 닫거나 다른 화면에 다녀와도 남고, 올리면 비운다.
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { FOLIO_KINDS, FOLIO_LABEL, readCard, useFolio, type FolioCard } from "../lib/folio";
import { decodeShare, encodeShare, shareOf } from "../lib/share";
import {
  addPost,
  ALL,
  cardProblem,
  courseGroups,
  dayAfter,
  daysLeft,
  doneDraft,
  KIND_LABEL,
  LIMIT,
  linkProblem,
  problemOf,
  useDraft,
  type Place,
  type PostInput,
  type Room,
  type WriteDraft,
} from "../lib/talk";
import { HAS_SERVER } from "../lib/talkServer";
import { line, safeLink } from "../lib/text";
import { useApp } from "../state/store";
import { Icon } from "../ui/icons";
import { Empty, Note, Seg } from "../ui/kit";
import { FolioView } from "./folio-card";
import { useWriter } from "./talk-post";

/** 이유를 적을 수 있는 칸. 창에 놓인 순서다 */
const FIELDS = ["contest", "link", "due", "role", "work", "title", "body", "nick"] as const;
type Field = (typeof FIELDS)[number];
type Wrong = Partial<Record<Field | "all", string | null>>;

const HEAD: Record<Place, string> = { track: "글쓰기", team: "팀원 모집", work: "포트폴리오 올리기" };
/** 마감일은 1년 안에서 고른다. 연도를 잘못 적은 것을 거른다 */
const DUE_MAX = 365;

export function WriteDialog({ place, room, onClose, onPosted }: { place: Place; /** 트랙 창구일 때만 */ room?: Room; onClose: () => void; onPosted: (id: string) => void }) {
  const app = useApp();
  const me = useWriter();
  const folio = useFolio();
  const [draft, setDraft] = useDraft(place);
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  /** 창 바깥에서 누르기 시작했는지. 내용의 글자를 끌어 고르다가 밖에서 놓아도 창이 닫히지 않는다 */
  const outside = useRef(false);
  const [wrong, setWrong] = useState<Wrong>({});
  const [busy, setBusy] = useState(false);
  const groups = useMemo(() => (room ? courseGroups(room) : []), [room]);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  const { kind } = draft;
  const nick = draft.nick ?? me.nick;
  // 다른 창구에서 고른 과목이면 비운다
  const course = groups.some((g) => g.courses.some((c) => c.name === draft.course)) ? draft.course : "";
  const card = folio.find((x) => x.id === draft.work);
  const nothing = kind === "work" && folio.length === 0;
  const hasRoad = app.plans.some((p) => p.courseIds.length > 0);
  // 올리는 중에 고친 것은 올라가지 않으므로 받지 않는다
  const put = (more: Partial<WriteDraft>) => {
    if (busy) return;
    setDraft(more);
    // 고치기 시작한 칸의 이유는 거둔다
    setWrong((now) => ({ ...now, ...Object.fromEntries(Object.keys(more).map((k) => [k === "roles" ? "role" : k, null])) }));
  };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    // 적어 두고 「추가」를 누르지 않은 역할도 넣는다
    const role = line(draft.role, LIMIT.role);
    const roles = [...new Set([...draft.roles, ...(role ? [role] : [])])];
    const due = document.getElementById(`${id}-due`) as HTMLInputElement | null;
    const found: Wrong = {
      nick: problemOf("별명을", nick),
      body: problemOf(kind === "work" ? "한마디를" : "내용을", draft.body),
      ...(kind === "work" ? { work: card ? cardProblem(card) : "올릴 것을 골라야 합니다." } : { title: problemOf("제목을", draft.title) }),
      ...(kind === "team" && {
        contest: problemOf("대회 이름을", draft.contest),
        link: linkProblem(draft.link),
        // 날짜를 덜 적으면 값이 빈 글자로 온다
        due: due?.validity.badInput
          ? "마감일을 끝까지 적거나 비워야 합니다."
          : draft.due && !(daysLeft(draft.due) >= 0 && daysLeft(draft.due) <= DUE_MAX)
            ? "마감일은 오늘부터 1년 안에서 고를 수 있습니다."
            : null,
        role: roles.length > LIMIT.roles ? `역할은 ${LIMIT.roles}개까지 고를 수 있습니다.` : role ? problemOf("역할을", role) : null,
      }),
    };
    const first = FIELDS.find((k) => found[k]);
    if (first) {
      setWrong(found);
      document.getElementById(`${id}-${first}`)?.focus();
      return;
    }
    const road = kind !== "work" && draft.road && hasRoad ? encodeShare(shareOf(app, nick, "")) : undefined;
    // 붙인 것처럼 보이고 빠지지 않게 다시 열리는지 먼저 본다
    if (road && !decodeShare(road)) return setWrong({ all: "이 로드맵은 붙일 수 없습니다. 「내 로드맵 첨부」를 끄면 글만 올릴 수 있습니다." });
    const input: PostInput = {
      ...me,
      nick,
      room: room?.key ?? ALL,
      kind,
      course: (kind === "review" && course) || undefined,
      // 포트폴리오는 붙인 것의 제목이 글의 제목이다
      title: kind === "work" ? card!.title : draft.title,
      body: draft.body,
      road,
      team: kind === "team" ? { contest: draft.contest, link: safeLink(draft.link) ?? undefined, due: draft.due || undefined, need: draft.need, roles } : undefined,
      work: (kind === "work" && readCard(card)) || undefined,
    };
    setWrong({});
    setBusy(true);
    const got = await addPost(draft.id, input);
    setBusy(false);
    if ("why" in got) return setWrong({ all: got.why });
    doneDraft(place, draft);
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
  /** 이름과 이유가 붙은 한 칸 */
  const field = (name: Field, label: string, small: ReactNode, input: ReactNode) => (
    <div className="field tk-field">
      <label htmlFor={`${id}-${name}`}>
        {label}
        {small && <small className="num">{small}</small>}
      </label>
      {input}
      {why(name)}
    </div>
  );
  const text = (name: "contest" | "title", label: string) =>
    field(name, label, null, <input {...at(name)} maxLength={LIMIT[name]} value={draft[name]} autoComplete="off" onChange={(e) => put({ [name]: e.target.value })} />);
  const bodyMax = kind === "work" ? LIMIT.word : LIMIT.body;

  return (
    <dialog
      ref={ref}
      className="dlg tk-dlg noprint"
      aria-labelledby={`${id}-h`}
      // 올리는 중에는 닫지 않는다. 올라갔는지 알 수 없게 된다. 브라우저가 억지로 닫으면(Esc 두 번, 뒤로 가기) 다시 연다
      onKeyDown={(e) => busy && e.key === "Escape" && e.preventDefault()}
      onCancel={(e) => busy && e.preventDefault()}
      onClose={() => (busy ? ref.current?.showModal() : onClose())}
      onPointerDown={(e) => (outside.current = e.target === ref.current)}
      onClick={(e) => {
        if (!busy && outside.current && e.target === ref.current) ref.current?.close();
      }}
    >
      <form className="dlg__in" onSubmit={send} noValidate>
        <div className="dlg__hd">
          <h2 id={`${id}-h`}>{HEAD[place]}</h2>
          <button type="button" className="dlg__x" aria-label="닫기" disabled={busy} onClick={() => ref.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        {nothing ? (
          <Empty title="포트폴리오 없음">
            <p>한 건을 적어 두면 여기에서 골라 올릴 수 있습니다.</p>
            <a className="btn btn--pri" href="#/folio">
              포트폴리오 적기
            </a>
          </Empty>
        ) : (
          <>
            {room && (
              <>
                <p className="tk-dlg__room">
                  <span className={`badge is-${room.slot}`}>{room.label}</span>
                  <b>{room.refs.map((r) => r.track.name).join(" + ")}</b>
                </p>
                <Seg label="글 종류" value={kind} onChange={(next) => put({ kind: next })} options={(["review", "ask"] as const).map((value) => ({ value, label: KIND_LABEL[value] }))} />
              </>
            )}
            {kind === "review" && (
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
            {kind === "team" && (
              <>
                {text("contest", "대회나 공모전 이름")}
                {field(
                  "link",
                  "안내 링크 (선택)",
                  null,
                  <input {...at("link")} type="url" inputMode="url" maxLength={300} value={draft.link} placeholder="https://" autoComplete="off" autoCapitalize="off" onChange={(e) => put({ link: e.target.value })} />,
                )}
                <div className="pair">
                  {field("due", "마감일 (선택)", null, <input {...at("due")} type="date" min={dayAfter(0)} max={dayAfter(DUE_MAX)} value={draft.due} onChange={(e) => put({ due: e.target.value })} />)}
                  <label className="field">
                    더 구하는 인원
                    <select value={draft.need} onChange={(e) => put({ need: Number(e.target.value) })}>
                      {Array.from({ length: LIMIT.need }, (_, i) => (
                        <option key={i} value={i + 1}>
                          {i + 1}명
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <Roles
                  id={`${id}-role`}
                  draft={draft}
                  put={put}
                  input={at("role")}
                  why={why("role")}
                  onWrong={(role) => {
                    setWrong((now) => ({ ...now, role }));
                    document.getElementById(`${id}-role`)?.focus();
                  }}
                />
              </>
            )}
            {kind === "work" && (
              <div className="field tk-field">
                <label htmlFor={`${id}-work`}>내 포트폴리오</label>
                <select {...at("work")} value={card?.id ?? ""} onChange={(e) => put({ work: e.target.value })}>
                  <option value="">고르지 않음</option>
                  {FOLIO_KINDS.map((k) => {
                    const of = folio.filter((x) => x.kind === k);
                    return (
                      of.length > 0 && (
                        <optgroup key={k} label={FOLIO_LABEL[k]}>
                          {of.map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.title}
                            </option>
                          ))}
                        </optgroup>
                      )
                    );
                  })}
                </select>
                {why("work")}
                {/* 올라가는 것을 그대로 보인다 */}
                {card && <Attached card={card} bad={!!wrong.work} />}
              </div>
            )}
            {kind !== "work" && text("title", "제목")}
            {field(
              "body",
              kind === "work" ? "한마디" : "내용",
              `${[...draft.body].length} / ${bodyMax}`,
              <textarea {...at("body")} rows={kind === "work" ? 3 : 5} maxLength={bodyMax} value={draft.body} onChange={(e) => put({ body: e.target.value })} />,
            )}
            {field("nick", "별명", "실명과 연락처 제외", <input {...at("nick")} maxLength={LIMIT.nick} value={nick} autoComplete="off" onChange={(e) => put({ nick: e.target.value })} />)}
            {kind !== "work" && (
              <label className="check tk-check">
                <span>
                  내 로드맵 첨부
                  <small>{hasRoad ? "입학년도, 트랙, 학기별 과목, 휴학, 교환학생, 학점교류, 계절학기가 담깁니다. 질병휴학과 출산·육아휴학은 「휴학」으로 담깁니다." : "담은 과목 없음"}</small>
                </span>
                <input type="checkbox" checked={draft.road && hasRoad} disabled={!hasRoad} onChange={(e) => put({ road: e.target.checked })} />
              </label>
            )}
            {wrong.all && (
              <p className="error" role="alert">
                {wrong.all}
              </p>
            )}
            <Note>
              {kind === "team" && "연락은 답글로 주고받습니다. "}
              {HAS_SERVER
                ? "이 사이트를 여는 누구에게나 보입니다. 별명, 학번 두 자리, 트랙이 함께 올라가며 지금 쓰는 브라우저에서만 지울 수 있습니다."
                : "지금은 이 기기에만 저장됩니다. 다른 학생에게 보이려면 서버 연결이 필요합니다."}
            </Note>
            <div className="dlg__btns">
              <button type="button" className="btn" disabled={busy} onClick={() => ref.current?.close()}>
                취소
              </button>
              <button type="submit" className="btn btn--pri" aria-busy={busy}>
                {busy ? "올리는 중" : "올리기"}
              </button>
            </div>
          </>
        )}
      </form>
    </dialog>
  );
}

function Attached({ card, bad }: { card: FolioCard; bad: boolean }) {
  return (
    <div className="tk-attached">
      <FolioView card={card} />
      {bad && (
        <a className="btn btn--sm btn--soft" href="#/folio">
          포트폴리오에서 고치기
        </a>
      )}
    </div>
  );
}

const ROLES = ["기획", "개발", "디자인", "데이터 분석", "영상", "발표"];

/** 구하는 역할. 자주 찾는 것은 누르고 없는 것은 적어서 더한다 */
function Roles({ id, draft, put, input, why, onWrong }: { id: string; draft: WriteDraft; put: (more: Partial<WriteDraft>) => void; input: object; why: ReactNode; onWrong: (why: string) => void }) {
  const { roles } = draft;
  /** 적어서 더한 역할. 다시 눌러 빼도 초점이 사라지지 않게 창이 열려 있는 동안 자리에 둔다 */
  const [own, setOwn] = useState(() => roles.filter((r) => !ROLES.includes(r)));
  const full = roles.length >= LIMIT.roles;
  const add = () => {
    const name = line(draft.role, LIMIT.role);
    if (!name) return onWrong("더할 역할을 적어야 합니다.");
    const wrong = problemOf("역할을", name) ?? (full && !roles.includes(name) ? `역할은 ${LIMIT.roles}개까지 고를 수 있습니다.` : null);
    if (wrong) return onWrong(wrong);
    if (!ROLES.includes(name) && !own.includes(name)) setOwn([...own, name]);
    put({ roles: [...new Set([...roles, name])], role: "" });
    onWrong("");
  };
  return (
    <div className="field tk-field">
      <label htmlFor={id}>
        구하는 역할 (선택)
        <small className="num">
          {roles.length} / {LIMIT.roles}
        </small>
      </label>
      <div className="tk-chips" role="group" aria-label="구하는 역할">
        {[...ROLES, ...own].map((r) => {
          const on = roles.includes(r);
          return (
            <button key={r} type="button" aria-pressed={on} disabled={full && !on} onClick={() => put({ roles: on ? roles.filter((x) => x !== r) : [...roles, r] })}>
              {on && <Icon name="check" />}
              {r}
            </button>
          );
        })}
      </div>
      <div className="tk-add">
        <input
          {...input}
          maxLength={LIMIT.role}
          value={draft.role}
          placeholder="다른 역할"
          autoComplete="off"
          onChange={(e) => put({ role: e.target.value })}
          onKeyDown={(e) => {
            // Enter로 글이 올라가지 않고 역할이 더해진다. 한글을 조합하는 중의 Enter는 글자를 끝내는 것이다
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (!e.nativeEvent.isComposing && e.keyCode !== 229) add();
          }}
        />
        <button type="button" className="btn" onClick={add}>
          추가
        </button>
      </div>
      {why}
    </div>
  );
}
