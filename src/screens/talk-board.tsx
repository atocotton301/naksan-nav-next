// 창구 하나의 판. 글 목록과 글쓰기 창, 알림 문구를 트랙 창구, 팀원 모집, 포트폴리오가 같이 쓴다. 거르는 칸과 곁은 창구마다 다르다.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { FEED_MAX, reloadTalk, type Place, type Post, type Room, type TalkView } from "../lib/talk";
import { HAS_SERVER } from "../lib/talkServer";
import { Button, Empty, Note, Panel } from "../ui/kit";
import { CourseName } from "../ui/words";
import { focusLost, TalkPost } from "./talk-post";
import { WriteDialog } from "./talk-write";

export function Board({
  place,
  room,
  title,
  posts,
  shown,
  empty,
  filtered = false,
  talk,
  tools,
  side,
  start = false,
  onWrite,
  onAll,
}: {
  place: Place;
  /** 트랙 창구일 때만 */
  room?: Room;
  title: string;
  /** 거르기 전의 글 */
  posts: Post[];
  /** 거르고 줄을 세운 글 */
  shown: Post[];
  /** 거른 글이 없을 때의 제목 */
  empty: string;
  /** 고르기 칸으로 거르고 있는지. 글이 없으면 조건을 푸는 단추를 둔다 */
  filtered?: boolean;
  talk: TalkView;
  tools: ReactNode;
  /** 곁의 판. 거기서 거르면 toList로 목록의 처음을 보인다 */
  side: (toList: () => void) => ReactNode;
  /** 글쓰기 창을 연 채로 보인다 */
  start?: boolean;
  /** 글쓰기를 눌러 창을 열기 전에 */
  onWrite?: () => void;
  /** 거른 것을 모두 푼다. 글을 올린 뒤에도 불러 그 글이 보이게 한다 */
  onAll: () => void;
}) {
  /** 펼친 글. 하나를 펼쳐도 다른 글을 접지 않는다 (위의 글이 접히면 누른 글이 화면 밖으로 밀린다) */
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [writing, setWriting] = useState(false);
  useEffect(() => {
    if (start) setWriting(true);
  }, [start]);
  /** 방금 올린 글. 목록이 그려지면 초점을 옮긴다 */
  const [fresh, setFresh] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const state = useRef<HTMLDivElement>(null);

  /** 목록을 내려 보고 있었거나 한 열로 쌓여 목록이 위에 있으면 목록의 처음으로 간다. 60은 위에 붙은 머리의 높이다 */
  const toList = () => {
    setSaid("");
    const el = list.current;
    if (el && el.getBoundingClientRect().top < 60) el.scrollIntoView({ block: "start" });
  };
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="tk">
      <Panel
        title={title}
        className="tk-main"
        aside={
          <Button
            variant="pri"
            icon="edit"
            onClick={() => {
              onWrite?.();
              setWriting(true);
            }}
          >
            글쓰기
          </Button>
        }
      >
        <div ref={state} role="status" tabIndex={-1}>
          {talk.state === "fail" ? (
            <p className="error">
              {talk.why} {posts.some((p) => !p.sample && !p.local) ? "앞서 읽은 글을 보여 줍니다." : posts.some((p) => p.local) ? "예시 글과 이 기기에만 있는 글이 보입니다." : "예시 글만 보입니다."}
            </p>
          ) : (
            <Note>
              {!HAS_SERVER
                ? "지금은 이 기기에만 저장됩니다. 다른 학생에게 보이려면 서버 연결이 필요합니다."
                : talk.state === "wait"
                  ? "글을 불러오는 중입니다."
                  : "올린 글은 이 사이트를 여는 누구에게나 보입니다."}
            </Note>
          )}
        </div>
        {talk.state === "fail" && (
          <Button
            className="tk-again"
            onClick={() => {
              // 버튼이 없어지므로 초점을 상태 문구로 옮긴다
              state.current?.focus({ preventScroll: true });
              reloadTalk();
            }}
          >
            다시 불러오기
          </Button>
        )}
        {/* 거르면 앞서 한 일을 알리는 말을 거둔다 */}
        <div ref={list} className="tk-tools" onClick={() => setSaid("")} onChange={() => setSaid("")}>
          {tools}
        </div>
        <p className="said" role="status">
          {said}
        </p>
        {shown.length === 0 ? (
          <Empty title={filtered ? "조건에 맞는 글 없음" : empty}>
            {filtered && (
              <Button
                variant="soft"
                onClick={() => {
                  // 버튼이 없어지므로 초점을 상태 문구로 옮긴다
                  state.current?.focus({ preventScroll: true });
                  onAll();
                }}
              >
                전체 보기
              </Button>
            )}
          </Empty>
        ) : (
          <ul className="tk-list">
            {shown.map((p) => (
              <TalkPost
                key={p.id}
                post={p}
                like={talk.likesOf(p.id)}
                open={open.has(p.id)}
                focus={fresh === p.id}
                onToggle={() => toggle(p.id)}
                onGone={(text) => {
                  toList();
                  setSaid(text);
                  if (focusLost()) document.getElementById("main")?.focus({ preventScroll: true });
                }}
              />
            ))}
          </ul>
        )}
        {posts.filter((p) => !p.sample && !p.local).length >= FEED_MAX && <Note>최근 글 {FEED_MAX}개까지 보입니다.</Note>}
      </Panel>

      <div className="stack tk-side">{side(toList)}</div>

      {writing && (
        <WriteDialog
          place={place}
          room={room}
          onClose={() => setWriting(false)}
          onPosted={(id) => {
            setWriting(false);
            onAll();
            setOpen(new Set([id]));
            setFresh(id);
            setSaid(HAS_SERVER ? "글을 올렸습니다." : "글을 이 기기에 저장했습니다.");
          }}
        />
      )}
    </div>
  );
}

export interface Tally {
  name: string;
  n: number;
}
/** 이름마다 센다. 많은 것부터 */
export function tallyOf(names: string[]): Tally[] {
  const map = new Map<string, number>();
  for (const name of names) map.set(name, (map.get(name) ?? 0) + 1);
  return [...map].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "ko"));
}

/** 이름마다의 글 수. 막대를 누르면 그 글만 보인다 */
export function TallyBars({ tally, what, picked, onPick }: { tally: Tally[]; /** 세는 것 (후기, 모집) */ what: string; picked: string; onPick: (name: string) => void }) {
  // 한 개짜리만 있을 때 막대가 꽉 차 보이지 않게 한다
  const max = Math.max(3, ...tally.map((t) => t.n));
  return (
    <ul className="tk-bars">
      {tally.map((t) => (
        <li key={t.name}>
          <button type="button" aria-pressed={t.name === picked} aria-label={`${t.name} ${what} ${t.n}개만 보기`} onClick={(e) => e.detail < 2 && onPick(t.name === picked ? "" : t.name)}>
            <span>
              <CourseName name={t.name} />
            </span>
            <b className="num">{t.n}</b>
            <svg className="bar" role="img" aria-label={`${what} ${t.n}개`}>
              <rect className="st-rest" width="100%" height="8" />
              <rect className="tk-bar" width={`${(t.n / max) * 100}%`} height="8" rx="4" />
            </svg>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** 거르는 고르기 칸. 고를 것이 없으면 두지 않는다 */
export function Pick({ label, all, tally, value, onChange }: { label: string; all: string; tally: Tally[]; value: string; onChange: (name: string) => void }) {
  if (!tally.length) return null;
  return (
    <div className="field">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{all}</option>
        {tally.map((t) => (
          <option key={t.name} value={t.name}>
            {t.name} ({t.n})
          </option>
        ))}
      </select>
    </div>
  );
}
