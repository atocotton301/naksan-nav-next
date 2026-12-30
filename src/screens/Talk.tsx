// 커뮤니티. 탭 셋으로 나뉜다. 트랙 창구(#/talk/1, /2, /both)는 후기와 질문, 팀원 모집(#/talk/team)과 포트폴리오(#/talk/work)는 트랙과 상관없이 모두 함께 쓴다.
// 글은 서버에서 읽고, 서버 주소가 없으면 이 기기에만 저장된다 (lib/talk). 창구가 비어 보이지 않게 둔 글은 「예시 글」이다 (data/talkSamples).
import "./talk.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { samplesOf, sharedSamples } from "../data/talkSamples";
import { ALL, KIND_LABEL, roomFor, roomsOf, useDraft, useTalk, type Kind, type Post, type Room, type TalkView } from "../lib/talk";
import { useHashParts } from "../lib/route";
import { useApp } from "../state/store";
import type { TrackRef } from "../types";
import { Note, Notes, Panel, Seg, Tabs } from "../ui/kit";
import { Board, Pick, TallyBars, tallyOf } from "./talk-board";
import { TalkMap } from "./talk-map";
import { TeamBoard, WorkBoard } from "./talk-shared";

export function Talk() {
  const { student } = useApp();
  const [, slot = ""] = useHashParts();
  const { track1, track2, entry } = student;
  /** 트랙을 정하기 전에는 입학한 학부의 후보 트랙 창구를 하나씩 본다 */
  const [look, setLook] = useState("");
  const cand = entry?.refs.find((r) => r.track.id === look) ?? entry?.refs[0];
  const rooms = useMemo(() => (track1 ? roomsOf(track1, track2) : cand ? [roomFor(cand)] : []), [track1, track2, cand]);
  // 탭을 옮길 때마다 다시 읽지 않게 창구를 모두 한 번에 읽는다
  const talk = useTalk([...rooms.map((r) => r.key), ALL]);
  // 기본은 마지막 창구 (두 트랙이면 함께, 하나면 제1트랙)
  const room = rooms.find((r) => r.slot === slot) ?? rooms[rooms.length - 1]!;
  const posts = rooms.map((r) => talk.postsOf(r.key, samplesOf(r)));
  const shared = talk.postsOf(ALL, sharedSamples());
  const tab = slot === "team" || slot === "work" ? slot : "track";
  /** 트랙 창구로 돌아올 때 마지막에 본 창구 */
  const [last, setLast] = useState("");
  useEffect(() => {
    if (tab === "track") setLast(slot);
  }, [tab, slot]);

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
      <nav className="tabs tk-tabs noprint" aria-label="커뮤니티">
        {(
          [
            ["track", "트랙 창구", last && `/${last}`],
            ["team", KIND_LABEL.team, "/team"],
            ["work", KIND_LABEL.work, "/work"],
          ] as const
        ).map(([id, label, path]) => (
          <a key={id} href={`#/talk${path}`} aria-current={id === tab ? "page" : undefined}>
            {label}
          </a>
        ))}
      </nav>
      {tab === "track" && (
        <>
          <Panel title="트랙 창구" meta="글 수에 예시 글 포함">
            {track1 ? (
              <TalkMap rooms={rooms} counts={posts.map((p) => p.length)} now={room} onPick={() => (keep.current = window.scrollY)} />
            ) : (
              <div className="field">
                <label htmlFor="tk-look">둘러볼 트랙</label>
                <select id="tk-look" value={cand?.track.id} onChange={(e) => setLook(e.target.value)}>
                  {entry?.refs.map((r) => (
                    <option key={r.track.id} value={r.track.id}>
                      {r.track.name}
                    </option>
                  ))}
                </select>
                <Note>{entry?.name}에서 고를 수 있는 트랙입니다. 트랙을 정하면 내 트랙 창구가 바로 열립니다.</Note>
              </div>
            )}
          </Panel>
          <TrackBoard key={room.key} room={room} posts={posts[rooms.indexOf(room)]!} talk={talk} />
        </>
      )}
      {tab === "team" && <TeamBoard posts={shared.filter((p) => p.kind === "team")} talk={talk} />}
      {tab === "work" && <WorkBoard posts={shared.filter((p) => p.kind === "work")} talk={talk} />}
      <Notes items={["「예시 글」은 화면을 보이려고 넣은 글이며 실제 학생이 쓴 글이 아닙니다."]} />
    </>
  );
}

type Filter = "all" | Kind;

/** 트랙 창구 하나. 곁에 과목별 후기 그래프와 사무실을 둔다 */
function TrackBoard({ room, posts, talk }: { room: Room; posts: Post[]; talk: TalkView }) {
  const [draft, setDraft] = useDraft("track");
  const [kind, setKind] = useState<Filter>("all");
  const [course, setCourse] = useState("");
  const [sort, setSort] = useState<"new" | "like">("new");
  // 과목마다 후기 수. 많은 것부터
  const tally = useMemo(() => tallyOf(posts.flatMap((p) => p.course ?? [])), [posts]);
  const picked = tally.some((t) => t.name === course) ? course : "";

  // 탭의 수는 지금 고른 과목 안에서 센다. 목록에 보이는 글 수와 늘 같다
  const listOf = (k: Filter) => posts.filter((p) => (k === "all" || p.kind === k) && (!picked || p.course === picked));
  const shown = listOf(kind);
  // 공감이 같으면 새것부터인 순서가 그대로 남는다
  if (sort === "like") shown.sort((a, b) => talk.likesOf(b.id).n - talk.likesOf(a.id).n);

  const pickKind = (k: Filter) => {
    setKind(k);
    // 과목은 후기에만 있다
    if (k === "ask") setCourse("");
  };
  const pickCourse = (name: string) => {
    setCourse(name);
    if (name && kind === "ask") setKind("review");
  };

  return (
    <Board
      place="track"
      room={room}
      title={room.slot === "both" ? room.label : room.refs[0]!.track.name}
      posts={posts}
      shown={shown}
      empty={`${kind === "all" ? "글" : KIND_LABEL[kind]} 없음`}
      talk={talk}
      onWrite={() => {
        // 아직 쓰지 않은 글이면 보고 있던 종류와 과목으로 연다
        if (!draft.title && !draft.body) setDraft({ ...(kind !== "all" && { kind }), ...(picked && { kind: "review", course: picked }) });
      }}
      onAll={() => {
        setKind("all");
        setCourse("");
        setSort("new");
      }}
      tools={
        <>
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
            <Pick label="과목" all="모든 과목" tally={tally} value={picked} onChange={pickCourse} />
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
        </>
      }
      side={(toList) => (
        <>
          {tally.length > 0 && (
            <Panel title="과목별 후기" level="sub" meta="예시 글 포함" lead="막대가 길수록 후기가 많은 과목입니다. 누르면 그 과목의 후기만 보입니다.">
              <TallyBars
                tally={tally.slice(0, 6)}
                what="후기"
                picked={picked}
                onPick={(name) => {
                  pickCourse(name);
                  toList();
                }}
              />
            </Panel>
          )}
          <Offices refs={room.refs} />
        </>
      )}
    />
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
