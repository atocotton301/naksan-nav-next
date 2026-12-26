// 커뮤니티의 글 하나. 제목을 누르면 그 자리에서 펼쳐 읽고 공감, 답글, 지우기를 한다.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { addReply, KIND_LABEL, LIMIT, problemOf, removePost, removeReply, toggleLike, useTalk, type Post, type Writer } from "../lib/talk";
import { entryText } from "../lib/share";
import { trackOf, useApp } from "../state/store";
import { Icon } from "../ui/icons";
import { Button } from "../ui/kit";
import { CourseName } from "../ui/words";

const two = (n: number) => String(n).padStart(2, "0");

/** 글쓴이로 적을 것. 학번은 앞 두 자리만 쓴다 */
export function useWriter(): Writer {
  const { student } = useApp();
  const { nick } = useTalk();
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

/** 지우기. 한 번 누르면 무엇이 지워지는지 적고 다시 묻는다 */
function Remove({ what, more, onRemove }: { what: string; more?: string; onRemove: () => void }) {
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
        <button type="button" className="btn btn--danger" onClick={onRemove}>
          지우기
        </button>
        <button type="button" className="btn" autoFocus onClick={() => setStep("back")}>
          취소
        </button>
      </div>
    </div>
  );
}

export function TalkPost({
  post,
  likes,
  open,
  focus,
  onToggle,
  onRemoved,
}: {
  post: Post;
  likes: number;
  open: boolean;
  /** 방금 올린 글이면 초점을 받는다 */
  focus: boolean;
  onToggle: () => void;
  onRemoved: () => void;
}) {
  const id = useId();
  const title = useRef<HTMLButtonElement>(null);
  /** 답글과 공감에서 한 일. 누른 자리 가까이에 적는다 */
  const [note, setNote] = useState("");
  useEffect(() => {
    if (focus) title.current?.focus();
  }, [focus]);
  const mine = !post.sample;

  return (
    <li className={`tk-post ${open ? "is-open" : ""}`}>
      <div className="tk-post__hd">
        <p className="tk-post__kind">
          <b className={`is-${post.kind}`}>{KIND_LABEL[post.kind]}</b>
          {post.course && (
            <span>
              <CourseName name={post.course} />
            </span>
          )}
          <When at={post.at} what="글" />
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
              setNote("");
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
                공감 <b>{likes}</b>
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
            <button type="button" className={`btn btn--sm ${likes ? "btn--soft" : ""}`} aria-pressed={likes > 0} onClick={(e) => e.detail < 2 && setNote(toggleLike(post.id) ?? "")}>
              {likes > 0 && <Icon name="check" />}
              공감 {likes}
            </button>
            {post.road && (
              <Button size="sm" icon="map" href={`#/r/${post.road}`}>
                로드맵 비교
              </Button>
            )}
            {mine && (
              <Remove
                what="글"
                more={post.replies.length ? `이 글과 답글 ${post.replies.length}개를 지웁니다.` : undefined}
                onRemove={() => {
                  const why = removePost(post.id);
                  if (why) return setNote(why);
                  onRemoved();
                  document.getElementById("main")?.focus({ preventScroll: true });
                }}
              />
            )}
          </div>
          <div className="tk-replies">
            {post.replies.length > 0 && (
              <ul aria-label={`답글 ${post.replies.length}개`}>
                {post.replies.map((r) => (
                  <li key={r.id}>
                    <By by={r}>
                      <When at={r.at} what="답글" />
                    </By>
                    <p className="tk-text">{r.body}</p>
                    {r.at !== null && (
                      <Remove
                        what="답글"
                        onRemove={() => {
                          setNote(removeReply(r.id) ?? "답글을 지웠습니다.");
                          title.current?.focus({ preventScroll: true });
                        }}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
            <ReplyForm postId={post.id} onSaid={setNote} />
            <p className="said" role="status">
              {note}
            </p>
          </div>
        </div>
      )}
    </li>
  );
}

/** 쓰던 답글. 글을 접거나 창구를 옮겨도 남고, 올리면 지운다 */
const drafts = new Map<string, string>();

function ReplyForm({ postId, onSaid }: { postId: string; onSaid: (text: string) => void }) {
  const id = useId();
  const me = useWriter();
  const [body, setBody] = useState(() => drafts.get(postId) ?? "");
  const put = (text: string) => {
    drafts.set(postId, text);
    setBody(text);
  };
  /** 올린 때. 「답글 올리기」를 두 번 누르면 두 번째는 빈 답글이라서 넘긴다 */
  const sent = useRef(0);
  const [nick, setNick] = useState(me.nick);
  const [why, setWhy] = useState<{ at: "body" | "nick"; text: string } | null>(null);
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (!body && Date.now() - sent.current < 800) return;
    const wrong = [{ at: "body" as const, text: problemOf("답글", body) }, { at: "nick" as const, text: problemOf("별명", nick) }].find((x) => x.text);
    if (wrong?.text) {
      setWhy({ at: wrong.at, text: wrong.text });
      document.getElementById(`${id}-${wrong.at}`)?.focus();
      return;
    }
    const got = addReply(postId, { ...me, nick, body });
    if ("why" in got) return setWhy({ at: "body", text: got.why });
    setWhy(null);
    put("");
    sent.current = Date.now();
    onSaid("답글을 이 기기에 저장했습니다.");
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
        <button type="submit" className="btn">
          답글 올리기
        </button>
      </div>
    </form>
  );
}
