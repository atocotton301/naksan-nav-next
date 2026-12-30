// 커뮤니티의 글 하나. 제목을 누르면 그 자리에서 펼쳐 읽고 공감, 답글, 지우기를 한다. 팀원 모집은 남은 날과 구하는 역할을, 포트폴리오는 붙인 카드를 함께 보인다.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  addReply,
  closePost,
  daysLeft,
  isOpen,
  isOver,
  KIND_LABEL,
  LIMIT,
  newId,
  problemOf,
  publishPost,
  removePost,
  removeReply,
  replyDrafts,
  toggleLike,
  useNick,
  type Post,
  type Team,
  type Writer,
} from "../lib/talk";
import { UNDECIDED } from "../lib/chartData";
import { HAS_SERVER } from "../lib/talkServer";
import { entryText } from "../lib/share";
import { hostOf } from "../lib/text";
import { trackOf, useApp } from "../state/store";
import { Icon } from "../ui/icons";
import { Button } from "../ui/kit";
import { CourseName } from "../ui/words";
import { FolioView } from "./folio-card";

const two = (n: number) => String(n).padStart(2, "0");

/** 글쓴이로 적을 것. 학번은 앞 두 자리만 쓴다 */
export function useWriter(): Writer {
  const { student } = useApp();
  const nick = useNick();
  const entry = student.entryYear % 100;
  return { nick: nick || entryText(entry), entry, tracks: [student.track1?.track.id ?? null, student.track2?.track.id ?? null] };
}

/** 오늘이면 시각, 아니면 날짜 */
function whenText(at: number): string {
  const [d, now] = [new Date(at), new Date()];
  const day = `${d.getMonth() + 1}월 ${d.getDate()}일`;
  if (d.toDateString() === now.toDateString()) return `오늘 ${two(d.getHours())}:${two(d.getMinutes())}`;
  return d.getFullYear() === now.getFullYear() ? day : `${d.getFullYear()}년 ${day}`;
}

/** 쓴 때. 예시에는 날짜를 지어내지 않고 「예시 글」을 적는다 */
function When({ at, what }: { at: number | null; what: "글" | "답글" }) {
  return at === null ? <span className="badge">예시 {what}</span> : <time dateTime={new Date(at).toISOString()}>{whenText(at)}</time>;
}

/** 별명, 학번, 트랙 조합 */
function By({ by, children }: { by: Writer; children?: ReactNode }) {
  const entry = entryText(by.entry);
  return (
    <p className="tk-by">
      <span className="tk-by__who">
        <b>{by.nick}</b>
        {by.nick !== entry && <span>{entry}</span>}
      </span>
      <span className="tk-by__tracks">
        <CourseName name={by.tracks.flatMap((id) => trackOf(id)?.track.name ?? []).join(" + ") || UNDECIDED} />
      </span>
      {children}
    </p>
  );
}

/** 남은 날. 달력 한 칸처럼 날짜를 함께 적는다. 사흘 안이면 진하다 */
function Due({ team }: { team: Team }) {
  const open = isOpen(team);
  const left = team.due ? daysLeft(team.due) : null;
  return (
    <p className={`tk-due ${open ? (left !== null && left <= 3 ? "is-soon" : "") : "is-over"}`}>
      <b>{!open ? "마감" : left === null ? "모집 중" : left === 0 ? "오늘" : `D-${left}`}</b>
      {open && team.due && (
        <span>
          {Number(team.due.slice(5, 7))}월 {Number(team.due.slice(8))}일<span className="sr"> 마감</span>
        </span>
      )}
    </p>
  );
}

/** 구하는 인원과 역할 */
function Want({ team }: { team: Team }) {
  return (
    <div className="tk-want">
      <b>{team.need}명 모집</b>
      {team.roles.length > 0 && (
        <ul aria-label="구하는 역할">
          {team.roles.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 한 일을 알리는 한 줄. 하지 못했으면 이유를 붉은 글로 적는다 */
interface Said {
  text: string;
  bad?: boolean;
}
const NONE: Said = { text: "" };
function SaidLine({ said }: { said: Said }) {
  return (
    <p className={said.bad ? "error" : "said"} role="status">
      {said.text}
    </p>
  );
}

/** 지운 것과 함께 초점이 사라졌는지. 답을 기다리는 동안 다른 칸에 쓰고 있으면 초점을 빼앗지 않는다 */
export const focusLost = () => document.activeElement === document.body;

/** 지우기. 한 번 누르면 무엇이 지워지는지 적고 다시 묻는다 */
function Remove({ what, more, onRemove }: { what: string; more?: string; onRemove: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<"idle" | "ask" | "back">("idle");
  if (step !== "ask")
    return (
      // 취소하면 초점이 이 버튼으로 돌아온다
      <button type="button" className="btn btn--sm btn--quiet tk-del" autoFocus={step === "back"} onClick={() => setStep("ask")}>
        {what} 지우기
      </button>
    );
  return (
    <div className="confirm tk-confirm" role="group" aria-label={`${what} 지우기 확인`}>
      <b>
        {more ?? `이 ${what}을 지웁니다.`} 되돌릴 수 없습니다.
      </b>
      <div className="confirm__btns">
        <button
          type="button"
          className="btn btn--danger"
          aria-busy={busy}
          onClick={() => {
            if (busy) return;
            setBusy(true);
            void onRemove().finally(() => setBusy(false));
          }}
        >
          {busy ? "지우는 중" : "지우기"}
        </button>
        <button type="button" className="btn" autoFocus disabled={busy} onClick={() => setStep("back")}>
          취소
        </button>
      </div>
    </div>
  );
}

export function TalkPost({
  post,
  like,
  open,
  focus,
  onToggle,
  onGone,
}: {
  post: Post;
  like: { n: number; mine: boolean };
  open: boolean;
  /** 방금 올린 글이면 초점을 받는다 */
  focus: boolean;
  onToggle: () => void;
  /** 지웠거나 거르는 조건에서 벗어나 목록에서 빠졌다. 목록 위에 적을 말을 준다 */
  onGone: (text: string) => void;
}) {
  const id = useId();
  const row = useRef<HTMLLIElement>(null);
  const title = useRef<HTMLButtonElement>(null);
  const { team, work } = post;
  /** 글에 한 일(공감, 올리기, 지우기)과 답글에 한 일. 누른 자리 가까이에 적는다 */
  const [act, setAct] = useState(NONE);
  const [note, setNote] = useState(NONE);
  useEffect(() => {
    if (focus) title.current?.focus();
  }, [focus]);
  /** 서버의 답을 기다리는 단추. 두 번 눌러도 한 번만 보낸다 */
  const [busy, setBusy] = useState<"like" | "up" | "close" | null>(null);
  const run = async (what: "like" | "up" | "close", go: () => Promise<string | null>, done: string) => {
    if (busy) return;
    setBusy(what);
    const why = await go();
    setAct({ text: why ?? done, bad: !!why });
    setBusy(null);
  };
  const close = async () => {
    const text = team!.closed ? "모집을 다시 열었습니다." : "모집을 마감했습니다.";
    await run("close", () => closePost(post.id, !team!.closed), text);
    // 「모집 중」만 보고 있었으면 이 글이 목록에서 빠진다
    if (!row.current) onGone(text);
  };

  return (
    <li ref={row} className={`tk-post ${team ? "tk-post--team" : ""} ${open ? "is-open" : ""}`}>
      <div className="tk-post__hd">
        {team && <Due team={team} />}
        <div className="tk-post__kind">
          {team ? <b className="tk-contest">{team.contest}</b> : work ? <By by={post} /> : <b className={`badge is-${post.kind}`}>{KIND_LABEL[post.kind]}</b>}
          {post.course && (
            <span>
              <CourseName name={post.course} />
            </span>
          )}
          {post.local ? <span className="badge">이 기기에만 있음</span> : <When at={post.at} what="글" />}
        </div>
        <h3>
          <button
            ref={title}
            type="button"
            aria-expanded={open}
            aria-controls={open ? id : undefined}
            onClick={(e) => {
              // 두 번 누르기에 펼쳤다가 바로 접히지 않게 한다
              if (e.detail > 1) return;
              setAct(NONE);
              setNote(NONE);
              onToggle();
            }}
          >
            {/* 포트폴리오의 제목은 붙인 카드에 있어서 한마디를 제목 자리에 둔다 */}
            {work ? <span className="tk-word">{post.body}</span> : post.title}
          </button>
        </h3>
        {!open && (work ? <FolioView card={work} compact /> : <p className="tk-post__peek">{post.body}</p>)}
        {team && <Want team={team} />}
        {!(work && open) && (
          <div className="tk-post__ft">
            {!work && <By by={post} />}
            {/* 펼치면 바로 아래의 공감 버튼과 답글이 같은 수를 보인다 */}
            {!open && (
              <p className="tk-post__n">
                <span>
                  공감 <b>{like.n}</b>
                </span>
                <span>
                  답글 <b>{post.replies.length}</b>
                </span>
              </p>
            )}
          </div>
        )}
        <Icon name="down" />
      </div>
      {open && (
        <div id={id} className="tk-post__in">
          {work ? <FolioView card={work} /> : <p className="tk-text">{post.body}</p>}
          <div className="tk-acts">
            {/* 글만 올라가고 답글이 남았을 때도 다시 올릴 수 있다 */}
            {(post.local || post.replies.some((r) => r.local)) && (
              <button type="button" className="btn btn--sm btn--soft" aria-busy={busy === "up"} onClick={() => void run("up", () => publishPost(post.id), post.local ? "글을 올렸습니다." : "답글을 올렸습니다.")}>
                {busy === "up" ? "올리는 중" : post.local ? "모두에게 올리기" : "남은 답글 올리기"}
              </button>
            )}
            {!post.local && (
              <button type="button" className={`btn btn--sm ${like.mine ? "btn--soft" : ""}`} aria-pressed={like.mine} aria-busy={busy === "like"} onClick={(e) => e.detail < 2 && void run("like", () => toggleLike(post.id), "")}>
                {like.mine && <Icon name="check" />}
                공감 {like.n}
              </button>
            )}
            {post.road && (
              <Button size="sm" icon="map" href={`#/r/${post.road}`}>
                로드맵 비교
              </Button>
            )}
            {team?.link && (
              <a className="btn btn--sm tk-link" href={team.link} target="_blank" rel="noreferrer nofollow">
                <span>대회 안내 ({hostOf(team.link)})</span>
                <Icon name="external" />
                <span className="sr">새 창</span>
              </a>
            )}
            {/* 마감일이 지난 것은 다시 열 수 없다 */}
            {team && post.mine && !post.local && !isOver(team) && (
              <button type="button" className="btn btn--sm" aria-busy={busy === "close"} onClick={(e) => e.detail < 2 && void close()}>
                {team.closed ? "다시 모집" : "모집 마감"}
              </button>
            )}
            {post.mine && (
              <Remove
                what="글"
                more={post.replies.length ? `이 글과 답글 ${post.replies.length}개를 지웁니다.` : undefined}
                onRemove={async () => {
                  const why = await removePost(post.id);
                  if (why) return setAct({ text: why, bad: true });
                  onGone("글을 지웠습니다.");
                }}
              />
            )}
          </div>
          <SaidLine said={act} />
          <div className="tk-replies">
            {post.replies.length > 0 && (
              <ul aria-label={`답글 ${post.replies.length}개`}>
                {post.replies.map((r) => (
                  <li key={r.id}>
                    <By by={r}>
                      {r.local ? <span className="badge">이 기기에만 있음</span> : <When at={r.at} what="답글" />}
                    </By>
                    <p className="tk-text">{r.body}</p>
                    {r.mine && (
                      <Remove
                        what="답글"
                        onRemove={async () => {
                          const why = await removeReply(r.id);
                          setNote({ text: why ?? "답글을 지웠습니다.", bad: !!why });
                          if (!why && focusLost()) title.current?.focus({ preventScroll: true });
                        }}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
            {post.local ? <p className="note">※ 올린 뒤에 다른 학생이 보고 답글을 달 수 있습니다.</p> : <ReplyForm postId={post.id} join={team && !post.mine && isOpen(team) ? team.roles : undefined} onSaid={(text) => setNote({ text })} />}
            <SaidLine said={note} />
          </div>
        </div>
      )}
    </li>
  );
}

/** 같이 하자는 답글의 첫 문장. 역할이 없으면 역할을 빼고 적는다 */
const joinText = (role: string) => (role ? `${role} 역할로 같이 하고 싶습니다.` : "같이 하고 싶습니다.");

/** 답글 쓰기. 쓰던 것은 글을 접거나 화면을 옮겨도 남고, 올리면 지운다 */
function ReplyForm({ postId, join, onSaid }: { postId: string; /** 모집 중인 남의 글이면 구하는 역할. 누르면 첫 문장을 채운다 */ join?: string[]; onSaid: (text: string) => void }) {
  const id = useId();
  const me = useWriter();
  const [body, setBody] = useState(() => replyDrafts.get(postId)?.body ?? "");
  const [busy, setBusy] = useState(false);
  /** 이 칸의 답글 id. 올리는 중에 글을 접었다 펴서 새로 그린 칸도 같은 id로 이어 쓴다 */
  const mine = useRef(replyDrafts.get(postId)?.id ?? newId());
  const put = (text: string) => {
    replyDrafts.set(postId, { id: mine.current, body: text });
    setBody(text);
    // 고치기 시작하면 이유를 거둔다
    setWhy((now) => (now?.at === "body" ? null : now));
  };
  /** 올린 때. 「답글 올리기」를 두 번 누르면 두 번째는 빈 답글이라서 넘긴다 */
  const sent = useRef(0);
  const [nick, setNick] = useState(me.nick);
  const [why, setWhy] = useState<{ at: "body" | "nick"; text: string } | null>(null);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!body && Date.now() - sent.current < 800) return;
    const wrong = [{ at: "body" as const, text: problemOf("답글을", body) }, { at: "nick" as const, text: problemOf("별명을", nick) }].find((x) => x.text);
    if (wrong?.text) {
      setWhy({ at: wrong.at, text: wrong.text });
      document.getElementById(`${id}-${wrong.at}`)?.focus();
      return;
    }
    setWhy(null);
    setBusy(true);
    const got = await addReply(mine.current, postId, { ...me, nick, body });
    setBusy(false);
    if ("why" in got) return setWhy({ at: "body", text: got.why });
    // 올리는 사이 접었다 펴서 이어 쓴 것이 있으면 남긴다
    if (replyDrafts.get(postId)?.body === body) replyDrafts.delete(postId);
    mine.current = newId();
    setBody("");
    sent.current = Date.now();
    onSaid(HAS_SERVER ? "답글을 올렸습니다." : "답글을 이 기기에 저장했습니다.");
  };
  const roles = join?.length ? join : [""];
  const picked = join && roles.find((r) => body.startsWith(joinText(r)));
  /** 첫 문장만 바꾸고 이미 적은 글은 남긴다 */
  const fill = (role: string) => {
    if (busy) return;
    const rest = picked === undefined ? body : body.slice(joinText(picked).length);
    const text = `${joinText(role)} ${rest.trimStart()}`;
    if (text.length > LIMIT.reply) return setWhy({ at: "body", text: `첫 문장을 넣으면 ${LIMIT.reply}자를 넘습니다. 답글을 줄인 뒤 누릅니다.` });
    put(text);
    onSaid("");
    const box = document.getElementById(`${id}-body`) as HTMLTextAreaElement | null;
    // 채운 글이 칸에 들어간 뒤에 이어 쓸 자리로 간다
    requestAnimationFrame(() => {
      box?.focus();
      box?.setSelectionRange(box.value.length, box.value.length);
    });
  };
  return (
    <form className="tk-reply" onSubmit={send} noValidate>
      {join && (
        <div className="tk-join" role="group" aria-label="같이 하기">
          <b>같이 하기</b>
          <div className="tk-chips">
            {roles.map((r) => (
              <button key={r} type="button" aria-pressed={picked === r} onClick={() => fill(r)}>
                {r || "첫 문장 채우기"}
              </button>
            ))}
          </div>
        </div>
      )}
      <label className="field tk-field">
        답글
        <textarea
          id={`${id}-body`}
          rows={2}
          maxLength={LIMIT.reply}
          value={body}
          readOnly={busy}
          aria-invalid={why?.at === "body"}
          aria-describedby={why ? `${id}-why` : undefined}
          onChange={(e) => {
            put(e.target.value);
            onSaid("");
          }}
        />
      </label>
      {why && (
        <p id={`${id}-why`} className="error" role="alert">
          {why.text}
        </p>
      )}
      <div className="tk-reply__ft">
        <label>
          별명
          <input id={`${id}-nick`} maxLength={LIMIT.nick} value={nick} autoComplete="off" aria-invalid={why?.at === "nick"} onChange={(e) => setNick(e.target.value)} />
        </label>
        <button type="submit" className="btn btn--pri" aria-busy={busy}>
          {busy ? "올리는 중" : "답글 올리기"}
        </button>
      </div>
    </form>
  );
}
