// 모두 함께 쓰는 창구의 두 화면. 팀원 모집(#/talk/team)과 포트폴리오(#/talk/work).
import { useEffect, useState } from "react";
import { FOLIO_KINDS, FOLIO_LABEL, readCard, takeWork, useFolio, type FolioKind } from "../lib/folio";
import { isOpen, useDraft, type Post, type TalkView } from "../lib/talk";
import { trackOf } from "../state/store";
import { Icon } from "../ui/icons";
import { Button, Panel, Seg, Tabs } from "../ui/kit";
import { FOLIO_ICON } from "./folio-card";
import { Board, Pick, TallyBars, tallyOf } from "./talk-board";

const opened = (p: Post) => !!p.team && isOpen(p.team);
/** 모집 중인 것부터 마감이 가까운 순서. 마감일이 없으면 뒤에 두고, 마감한 것은 새것부터인 순서 그대로 맨 뒤에 둔다 */
const byDue = (a: Post, b: Post) => Number(opened(b)) - Number(opened(a)) || (opened(a) ? (a.team!.due ?? "9").localeCompare(b.team!.due ?? "9") : 0);

export function TeamBoard({ posts, talk }: { posts: Post[]; talk: TalkView }) {
  const [only, setOnly] = useState<"all" | "open">("all");
  const [role, setRole] = useState("");
  const [track, setTrack] = useState("");
  const roles = tallyOf(posts.flatMap((p) => p.team?.roles ?? []));
  const tracks = tallyOf(posts.flatMap((p) => p.tracks.flatMap((id) => trackOf(id)?.track.name ?? [])));
  // 고른 것이 글과 함께 사라지면 거르지 않은 것으로 본다
  const [r, t] = [roles.some((x) => x.name === role) ? role : "", tracks.some((x) => x.name === track) ? track : ""];
  const picked = posts.filter((p) => (!r || p.team?.roles.includes(r)) && (!t || p.tracks.some((id) => id && trackOf(id)?.track.name === t)));
  const listOf = (k: "all" | "open") => (k === "open" ? picked.filter(opened) : picked);
  return (
    <Board
      place="team"
      title="팀원 모집"
      posts={posts}
      shown={listOf(only).sort(byDue)}
      empty={only === "open" ? "모집 중인 글 없음" : "모집 글 없음"}
      filtered={!!(r || t)}
      talk={talk}
      onAll={() => {
        setOnly("all");
        setRole("");
        setTrack("");
      }}
      tools={
        <>
          <Tabs
            label="모집 상태"
            value={only}
            onChange={setOnly}
            options={(["all", "open"] as const).map((k) => ({
              value: k,
              label: (
                <span>
                  {k === "all" ? "전체" : "모집 중"} <span className="num">{listOf(k).length}</span>
                </span>
              ),
            }))}
          />
          <div className="tk-sort">
            <Pick label="구하는 역할" all="모든 역할" tally={roles} value={r} onChange={setRole} />
            <Pick label="글쓴이의 트랙" all="모든 트랙" tally={tracks} value={t} onChange={setTrack} />
          </div>
        </>
      }
      side={(toList) =>
        roles.length > 0 && (
          <Panel title="찾는 역할" level="sub" meta="예시 글 포함">
            <TallyBars
              tally={roles.slice(0, 6)}
              what="모집"
              picked={r}
              onPick={(name) => {
                setRole(name);
                toList();
              }}
            />
          </Panel>
        )
      }
    />
  );
}

export function WorkBoard({ posts, talk }: { posts: Post[]; talk: TalkView }) {
  const folio = useFolio();
  const [, setDraft] = useDraft("work");
  const [kind, setKind] = useState("");
  const [tag, setTag] = useState("");
  const [sort, setSort] = useState<"new" | "like">("new");
  /** 내 포트폴리오에서 「커뮤니티에 올리기」로 넘어왔는지 */
  const [carried, setCarried] = useState(false);
  useEffect(() => {
    const card = takeWork();
    if (!card) return;
    const same = JSON.stringify(readCard(card));
    setDraft({ work: folio.find((x) => JSON.stringify(readCard(x)) === same)?.id ?? "" });
    setCarried(true);
    // 넘어온 것은 들어올 때 한 번만 가져간다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const kinds = tallyOf(posts.map((p) => FOLIO_LABEL[p.work!.kind]));
  const tags = tallyOf(posts.flatMap((p) => p.work!.tags));
  const [k, t] = [kinds.some((x) => x.name === kind) ? kind : "", tags.some((x) => x.name === tag) ? tag : ""];
  const shown = posts.filter((p) => (!k || FOLIO_LABEL[p.work!.kind] === k) && (!t || p.work!.tags.includes(t)));
  // 공감이 같으면 새것부터인 순서가 그대로 남는다
  if (sort === "like") shown.sort((a, b) => talk.likesOf(b.id).n - talk.likesOf(a.id).n);
  const countOf = (kind: FolioKind) => folio.filter((x) => x.kind === kind).length;
  return (
    <Board
      place="work"
      title="포트폴리오"
      posts={posts}
      shown={shown}
      empty="올라온 포트폴리오 없음"
      filtered={!!(k || t)}
      talk={talk}
      start={carried}
      onAll={() => {
        setKind("");
        setTag("");
        setSort("new");
      }}
      tools={
        <div className="tk-sort">
          <Pick label="종류" all="모든 종류" tally={kinds} value={k} onChange={setKind} />
          <Pick label="분야" all="모든 분야" tally={tags} value={t} onChange={setTag} />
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
      }
      side={(toList) => (
        <>
          <Panel title="내 포트폴리오" level="sub" meta="이 기기에 저장">
            <ul className="tk-mine">
              {FOLIO_KINDS.map((x) => (
                <li key={x}>
                  <Icon name={FOLIO_ICON[x]} />
                  <span>{FOLIO_LABEL[x]}</span>
                  <b className="num">{countOf(x)}</b>
                </li>
              ))}
            </ul>
            <Button block href="#/folio">
              {folio.length ? "포트폴리오 열기" : "포트폴리오 적기"}
            </Button>
          </Panel>
          {tags.length > 0 && (
            <Panel title="분야별 글" level="sub" meta="예시 글 포함">
              <TallyBars
                tally={tags.slice(0, 6)}
                what="글"
                picked={t}
                onPick={(name) => {
                  setTag(name);
                  toList();
                }}
              />
            </Panel>
          )}
        </>
      )}
    />
  );
}
