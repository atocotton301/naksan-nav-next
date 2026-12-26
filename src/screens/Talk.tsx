// 트랙 커뮤니티. 제1트랙, 제2트랙, 두 트랙 함께의 세 창구에서 후기와 질문을 주고받는다 (#/talk/1, #/talk/2, #/talk/both).
// 글은 서버에서 읽고, 서버 주소가 없으면 이 기기에만 저장된다 (lib/talk). 창구가 비어 보이지 않게 둔 글은 「예시 글」이다 (data/talkSamples).
import "./talk.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { samplesOf } from "../data/talkSamples";
import { FEED_MAX, KIND_LABEL, reloadTalk, roomsOf, useTalk, type Kind, type Post, type Room, type TalkView } from "../lib/talk";
import { HAS_SERVER } from "../lib/talkServer";
import { useHashParts } from "../lib/route";
import { useApp } from "../state/store";
import type { TrackRef } from "../types";
import { Button, Empty, Note, Notes, Panel, Seg, Tabs } from "../ui/kit";
import { CourseName } from "../ui/words";
import { TalkMap } from "./talk-map";
import { TalkPost } from "./talk-post";
import { blankDraft, WriteDialog, type WriteDraft } from "./talk-write";

export function Talk() {
  const { student } = useApp();
  const [, slot] = useHashParts();
  const { track1, track2 } = student;
  const rooms = useMemo(() => roomsOf(track1, track2), [track1, track2]);
  const talk = useTalk(rooms.map((r) => r.key));
  // 기본은 마지막 창구 (두 트랙이면 함께, 하나면 제1트랙)
  const room = rooms.find((r) => r.slot === slot) ?? rooms[rooms.length - 1]!;
  const posts = rooms.map((r) => talk.postsOf(r.key, samplesOf(r)));
  // 쓰던 글은 창을 닫아도, 창구를 옮겨도 남는다
  const [draft, setDraft] = useState<WriteDraft>(blankDraft);

  // 창구를 옮기면 틀이 맨 위로 올린다. 그림에서 고른 것이면 보던 자리로 되돌린다.
  const keep = useRef<number | null>(null);
  useEffect(() => {
    const y = keep.current;
    keep.current = null;
    if (y === null) return;
    const frame = requestAnimationFrame(() => window.scrollTo(0, y));
    return () => cancelAnimationFrame(frame);
  }, [slot]);

  return (
    <>
      <Panel title="트랙 창구" meta="글 수에 예시 글 포함">
        <TalkMap rooms={rooms} counts={posts.map((p) => p.length)} now={room} onPick={() => (keep.current = window.scrollY)} />
      </Panel>
      <Board key={room.key} room={room} posts={posts[rooms.indexOf(room)]!} talk={talk} draft={draft} setDraft={setDraft} />
      <Notes items={["「예시 글」은 화면을 보이려고 넣은 글이며 실제 학생이 쓴 글이 아닙니다."]} />
    </>
  );
}

type Filter = "all" | Kind;

/** 창구 하나의 글 목록과 곁의 그래프, 사무실 */
function Board({ room, posts, talk, draft, setDraft }: { room: Room; posts: Post[]; talk: TalkView; draft: WriteDraft; setDraft: (d: WriteDraft) => void }) {
  const [kind, setKind] = useState<Filter>("all");
  const [course, setCourse] = useState("");
  const [sort, setSort] = useState<"new" | "like">("new");
  /** 펼친 글. 하나를 펼쳐도 다른 글을 접지 않는다 (위의 글이 접히면 누른 글이 화면 밖으로 밀린다) */
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [writing, setWriting] = useState(false);
  /** 방금 올린 글. 목록이 그려지면 초점을 옮긴다 */
  const [fresh, setFresh] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const state = useRef<HTMLDivElement>(null);

  // 과목마다 후기 수. 많은 것부터
  const tally = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of posts) if (p.course) map.set(p.course, (map.get(p.course) ?? 0) + 1);
    return [...map].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "ko"));
  }, [posts]);
  const picked = tally.some((t) => t.name === course) ? course : "";

  // 탭의 수는 지금 고른 과목 안에서 센다. 목록에 보이는 글 수와 늘 같다
  const listOf = (k: Filter) => posts.filter((p) => (k === "all" || p.kind === k) && (!picked || p.course === picked));
  const shown = listOf(kind);
  // 공감이 같으면 새것부터인 순서가 그대로 남는다
  if (sort === "like") shown.sort((a, b) => talk.likesOf(b.id).n - talk.likesOf(a.id).n);

  /** 목록을 내려 보고 있었거나 한 열로 쌓여 목록이 위에 있으면 목록의 처음으로 간다. 60은 위에 붙은 머리의 높이다 */
  const toList = () => {
    const el = list.current;
    if (el && el.getBoundingClientRect().top < 60) el.scrollIntoView({ block: "start" });
  };
  const pickKind = (k: Filter) => {
    setKind(k);
    setSaid("");
    // 과목은 후기에만 있다
    if (k === "ask") setCourse("");
  };
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  /** 아직 쓰지 않은 글이면 보고 있던 종류와 과목으로 연다 */
  const write = () => {
    if (!draft.title && !draft.body) setDraft({ ...draft, kind: kind === "all" ? draft.kind : kind, ...(picked && { kind: "review", course: picked }) });
    setWriting(true);
  };
  const pickCourse = (name: string) => {
    setCourse(name);
    setSaid("");
    if (name && kind === "ask") setKind("review");
  };

  return (
    <div className="tk">
      <Panel
        title={room.slot === "both" ? room.label : room.refs[0]!.track.name}
        className="tk-main"
        aside={
          <Button variant="pri" icon="edit" onClick={write}>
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
        <div ref={list} className="tk-tools">
          <Tabs<Filter>
            label="글 종류"
            value={kind}
            onChange={pickKind}
            options={(["all", "review", "ask"] as const).map((k) => ({
              value: k,
              label: (
                <span>
                  {k === "all" ? "전체" : KIND_LABEL[k]} <span className="num">{listOf(k).length}</span>
                </span>
              ),
            }))}
          />
          <div className="tk-sort">
            {tally.length > 0 && (
              <div className="field">
                <select aria-label="과목" value={picked} onChange={(e) => pickCourse(e.target.value)}>
                  <option value="">모든 과목</option>
                  {tally.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name} ({t.n})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <Seg
              label="정렬"
              value={sort}
              onChange={setSort}
              options={[
                { value: "new", label: "최신" },
                { value: "like", label: "공감" },
              ]}
            />
          </div>
        </div>
        <p className="said" role="status">
          {said}
        </p>
        {shown.length === 0 ? (
          <Empty title={`${kind === "all" ? "글" : KIND_LABEL[kind]} 없음`} />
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
                onRemoved={() => {
                  setSaid("글을 지웠습니다.");
                  toList();
                }}
              />
            ))}
          </ul>
        )}
        {posts.filter((p) => !p.sample && !p.local).length >= FEED_MAX && <Note>최근 글 {FEED_MAX}개까지 보입니다.</Note>}
      </Panel>

      <div className="stack tk-side">
        {tally.length > 0 && (
          <Panel title="과목별 후기" level="sub" meta="예시 글 포함">
            <CourseBars
              tally={tally.slice(0, 6)}
              picked={picked}
              onPick={(name) => {
                pickCourse(name === picked ? "" : name);
                toList();
              }}
            />
          </Panel>
        )}
        <Offices refs={room.refs} />
      </div>

      {writing && (
        <WriteDialog
          room={room}
          draft={draft}
          setDraft={setDraft}
          onClose={() => setWriting(false)}
          onPosted={(id) => {
            setDraft(blankDraft());
            setWriting(false);
            setKind("all");
            setCourse("");
            setSort("new");
            setOpen(new Set([id]));
            setFresh(id);
            setSaid(HAS_SERVER ? "글을 올렸습니다." : "글을 이 기기에 저장했습니다.");
          }}
        />
      )}
    </div>
  );
}

/** 후기가 많은 과목. 막대를 누르면 그 과목의 후기만 보인다 */
function CourseBars({ tally, picked, onPick }: { tally: { name: string; n: number }[]; picked: string; onPick: (name: string) => void }) {
  // 한 개짜리만 있을 때 막대가 꽉 차 보이지 않게 한다
  const max = Math.max(3, ...tally.map((t) => t.n));
  return (
    <ul className="tk-bars">
      {tally.map((t) => (
        <li key={t.name}>
          <button type="button" aria-pressed={t.name === picked} aria-label={`${t.name} 후기 ${t.n}개만 보기`} onClick={(e) => e.detail < 2 && onPick(t.name)}>
            <span>
              <CourseName name={t.name} />
            </span>
            <b className="num">{t.n}</b>
            <svg className="bar" role="img" aria-label={`후기 ${t.n}개`}>
              <rect className="st-rest" width="100%" height="8" />
              <rect className="tk-bar" width={`${(t.n / max) * 100}%`} height="8" rx="4" />
            </svg>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** 「02-760-4438/5772」를 번호마다 나눈다. 뒤의 번호는 앞자리가 같다 */
const phonesOf = (phone: string) => {
  const [first = "", ...rest] = phone.split("/");
  return [first, ...rest.map((tail) => first.slice(0, first.length - tail.length) + tail)];
};

/** 졸업요건과 학사 문의의 답은 여기서 듣는다. 사무실이 같은 두 트랙은 한 줄로 묶는다 */
function Offices({ refs }: { refs: TrackRef[] }) {
  const rows = new Map<string, TrackRef[]>();
  for (const r of refs) {
    const key = `${r.track.room} ${r.track.phone}`;
    rows.set(key, [...(rows.get(key) ?? []), r]);
  }
  return (
    <Panel title="학과 사무실" level="sub">
      <p className="text">졸업요건과 학사 문의는 사무실의 답이 정확합니다.</p>
      <dl className="tk-office">
        {[...rows].map(([key, list]) => (
          <div key={key}>
            <dt>{list.map((r) => r.track.name).join(", ")}</dt>
            <dd>{list[0]!.track.room}</dd>
            <dd className="tk-office__tel">
              {phonesOf(list[0]!.track.phone).map((n) => (
                <a key={n} className="btn btn--sm btn--soft num" href={`tel:${n}`}>
                  {n}
                </a>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
