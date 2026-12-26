// 커뮤니티의 글 하나. 제목을 누르면 그 자리에서 펼쳐 읽고 공감, 답글, 지우기를 한다.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { addReply, KIND_LABEL, LIMIT, newId, problemOf, publishPost, removePost, removeReply, toggleLike, useNick, type Post, type Writer } from "../lib/talk";
import { HAS_SERVER } from "../lib/talkServer";
import { entryText } from "../lib/share";
import { trackOf, useApp } from "../state/store";
import { Icon } from "../ui/icons";
import { Button } from "../ui/kit";
import { CourseName } from "../ui/words";

const two = (n: number) => String(n).padStart(2, "0");

/** 글쓴이로 적을 것. 학번은 앞 두 자리만 쓴다 */
export function useWriter(): Writer {
  const { student } = useApp();
  const nick = useNick();
  const entry = student.entryYear % 100;
  return { nick: nick || entryText(entry), entry, tracks: [student.track1.track.id, student.track2?.track.id ?? null] };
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
        <CourseName name={by.tracks.flatMap((id) => trackOf(id)?.track.name ?? []).join(" + ")} />
      </span>
      {children}
    </p>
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
const focusLost = () => document.activeElement === document.body;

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
  onRemoved,
}: {
  post: Post;
  like: { n: number; mine: boolean };
  open: boolean;
  /** 방금 올린 글이면 초점을 받는다 */
  focus: boolean;
  onToggle: () => void;
  onRemoved: () => void;
}) {
  const id = useId();
  const title = useRef<HTMLButtonElement>(null);
  /** 글에 한 일(공감, 올리기, 지우기)과 답글에 한 일. 누른 자리 가까이에 적는다 */
  const [act, setAct] = useState(NONE);
  const [note, setNote] = useState(NONE);
  useEffect(() => {
    if (focus) title.current?.focus();
  }, [focus]);
  /** 서버의 답을 기다리는 단추. 두 번 눌러도 한 번만 보낸다 */
  const [busy, setBusy] = useState<"like" | "up" | null>(null);
  const run = async (what: "like" | "up", go: () => Promise<string | null>, done: string) => {
    if (busy) return;
    setBusy(what);
    const why = await go();
    setAct({ text: why ?? done, bad: !!why });
    setBusy(null);
  };

  return (
    <li className={`tk-post ${open ? "is-open" : ""}`}>
      <div className="tk-post__hd">
        <p className="tk-post__kind">
          <b className={`badge is-${post.kind}`}>{KIND_LABEL[post.kind]}</b>
          {post.course && (
            <span>
              <CourseName name={post.course} />
            </span>
          )}
          {post.local ? <span className="badge">이 기기에만 있음</span> : <When at={post.at} what="글" />}
        </p>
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
            {post.title}
          </button>
        </h3>
        {!open && <p className="tk-post__peek">{post.body}</p>}
        <div className="tk-post__ft">
          <By by={post} />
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
        <Icon name="down" />
      </div>
      {open && (
        <div id={id} className="tk-post__in">
          <p className="tk-text">{post.body}</p>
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
            {post.mine && (
              <Remove
                what="글"
                more={post.replies.length ? `이 글과 답글 ${post.replies.length}개를 지웁니다.` : undefined}
                onRemove={async () => {
                  const why = await removePost(post.id);
                  if (why) return setAct({ text: why, bad: true });
                  onRemoved();
                  if (focusLost()) document.getElementById("main")?.focus({ preventScroll: true });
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
            {post.local ? <p className="note">※ 올린 뒤에 다른 학생이 보고 답글을 달 수 있습니다.</p> : <ReplyForm postId={post.id} onSaid={(text) => setNote({ text })} />}
            <SaidLine said={note} />
          </div>
        </div>
      )}
    </li>
  );
}

/** 쓰던 답글과 그 id. 글을 접거나 창구를 옮겨도 남고, 올리면 지운다 */
const drafts = new Map<string, { id: string; body: string }>();

function ReplyForm({ postId, onSaid }: { postId: string; onSaid: (text: string) => void }) {
  const id = useId();
  const me = useWriter();
  const [body, setBody] = useState(() => drafts.get(postId)?.body ?? "");
  const [busy, setBusy] = useState(false);
  /** 이 칸의 답글 id. 올리는 중에 글을 접었다 펴서 새로 그린 칸도 같은 id로 이어 쓴다 */
  const mine = useRef(drafts.get(postId)?.id ?? newId());
  const put = (text: string) => {
    drafts.set(postId, { id: mine.current, body: text });
    setBody(text);
  };
  /** 올린 때. 「답글 올리기」를 두 번 누르면 두 번째는 빈 답글이라서 넘긴다 */
  const sent = useRef(0);
  const [nick, setNick] = useState(me.nick);
  const [why, setWhy] = useState<{ at: "body" | "nick"; text: string } | null>(null);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!body && Date.now() - sent.current < 800) return;
    const wrong = [{ at: "body" as const, text: problemOf("답글", body) }, { at: "nick" as const, text: problemOf("별명", nick) }].find((x) => x.text);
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
    drafts.delete(postId);
    mine.current = newId();
    setBody("");
    sent.current = Date.now();
    onSaid(HAS_SERVER ? "답글을 올렸습니다." : "답글을 이 기기에 저장했습니다.");
  };
  return (
    <form className="tk-reply" onSubmit={send} noValidate>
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
