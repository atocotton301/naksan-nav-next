// 비교할 로드맵 고르기. 예시 로드맵은 내 트랙과 가까운 것부터 몇 개만 보이고, 공유받은 로드맵은 따로 둔다.
import { useMemo, useState } from "react";
import { PEERS } from "../lib/peers";
import { roadData, type Road } from "../lib/roadmapData";
import type { SharedRoadmap } from "../lib/share";
import { TRACK_GROUPS, trackOf, useApp } from "../state/store";
import { Icon } from "../ui/icons";
import { Button, Empty, Note, PageTools, Panel } from "../ui/kit";
import { CourseName } from "../ui/words";
import { SAMPLE_NOTE } from "./peers-compare";
import { AreaTotals, StackKey, TermStack } from "./peers-charts";
import { closeLabel, Dots, ENTRIES, entryText, pairRoads, rankPeers, refsOf, roadOf, whenText, type Ranked } from "./peers-data";
import { ShareButton } from "./ShareDialog";

const FIRST = 5;
const MORE = 10;

/** 고른 조건. 비교를 보고 돌아와도 그대로 있게 Peers가 들고 있다 */
export interface Pickers {
  /** 학번. 0이면 전체 */
  entry: number;
  /** 트랙 id. 비어 있으면 내 트랙과 가까운 순 */
  track: string;
  shown: number;
}
export const NO_PICK: Pickers = { entry: 0, track: "", shown: FIRST };

function Row({ peer, mine, onDrop }: { peer: SharedRoadmap; mine: Road; onDrop?: () => void }) {
  const { student } = useApp();
  const road = roadOf(peer);
  const same = useMemo(() => pairRoads(mine, road).both.length, [mine, road]);
  const mineIds = [student.track1.track.id, student.track2?.track.id];
  const refs = refsOf(peer);
  const name = peer.name || entryText(peer);
  return (
    <li className="pr-row">
      <p className="pr-row__who">
        <b>{entryText(peer)}</b>
        <span>{whenText(peer)}</span>
        {name !== entryText(peer) && <small>{name}</small>}
      </p>
      <div className="pr-row__what">
        <p className="pr-row__tracks">
          {refs.map((r, i) => (
            <span key={r.track.id} className={mineIds.includes(r.track.id) ? "is-mine" : undefined}>
              {i > 0 && <i aria-hidden="true">+</i>}
              <CourseName name={r.track.name} />
            </span>
          ))}
        </p>
        {peer.sample && (
          <p className="pr-row__sub">
            관심 분야 <Dots parts={peer.sample.interests} />
          </p>
        )}
        {peer.note && <p className="pr-row__sub">“{peer.note}”</p>}
        <AreaTotals road={road} />
      </div>
      <TermStack road={road} />
      <p className="pr-row__same">
        <span>같은 과목</span>
        <b>{same}개</b>
      </p>
      <div className="pr-row__act">
        <a className="btn btn--sm btn--soft" href={`#/road/peers/${peer.id}`} aria-label={`${name === entryText(peer) ? "" : `${name}, `}${entryText(peer)} ${refs.map((r) => r.track.name).join(", ")} 로드맵과 비교`}>
          비교
          <Icon name="right" />
        </a>
        {onDrop && (
          <button type="button" className="btn btn--sm btn--icon" aria-label={`${name} 지우기`} onClick={onDrop}>
            <Icon name="trash" />
          </button>
        )}
      </div>
    </li>
  );
}

/** 목록의 머리. 작은 그래프의 색 설명은 줄마다 되풀이하지 않고 여기에 한 번만 둔다 */
function RowHead() {
  return (
    <div className="pr-hd" aria-hidden="true">
      <p className="pr-hd__name">학기별 학점</p>
      <StackKey areas={["lib", "t1", "t2", "gen"]} states={["done", "now", "plan"]} />
      <p className="pr-row pr-row--hd">
        <span>학번</span>
        <span>트랙과 관심 분야</span>
        <span>학기별 학점</span>
        <span>같은 과목</span>
        <span />
      </p>
    </div>
  );
}

function Received({ list, mine, onDrop }: { list: SharedRoadmap[]; mine: Road; onDrop: (id: string) => void }) {
  return (
    <Panel title="받은 로드맵" meta={list.length > 0 ? `${list.length}개 · 이 기기에 저장` : undefined}>
      {list.length > 0 ? (
        <div>
          <RowHead />
          <ul>
            {list.map((p) => (
              <Row key={p.id} peer={p} mine={mine} onDrop={() => onDrop(p.id)} />
            ))}
          </ul>
        </div>
      ) : (
        <Empty title="받은 로드맵 없음">
          <span>친구가 보낸 공유 링크를 열면 여기에 저장할 수 있습니다.</span>
        </Empty>
      )}
    </Panel>
  );
}

export function PeerList({ received, onDrop, picked, onPick }: { received: SharedRoadmap[]; onDrop: (id: string) => void; picked: Pickers; onPick: (next: Pickers) => void }) {
  const app = useApp();
  const { student } = app;
  const mine = useMemo(() => roadData(app), [app]);
  const [ranked] = useState(() => rankPeers(student, PEERS));
  const { entry, track, shown } = picked;

  const ofTrack = track ? ranked.filter((r) => r.peer.track1 === track || r.peer.track2 === track) : ranked;
  const list = entry ? ofTrack.filter((r) => r.peer.entry === entry) : ofTrack;
  const view = list.slice(0, shown);
  const count = (e: number) => ofTrack.filter((r) => r.peer.entry === e).length;
  // 가까운 정도마다 한 묶음. 트랙을 골랐으면 그 트랙이 묶음 이름이다
  const groups: { label: string; total: number; rows: Ranked[] }[] = track
    ? [{ label: trackOf(track)!.track.name, total: list.length, rows: view }]
    : [3, 2, 1, 0].map((level) => ({ label: closeLabel(level, student), total: list.filter((r) => r.level === level).length, rows: view.filter((r) => r.level === level) }));
  // 자료에 없는 트랙은 고르기에 두지 않는다
  const tracks = useMemo(() => new Set(PEERS.flatMap((p) => [p.track1, p.track2])), []);

  const got = <Received list={received} mine={mine} onDrop={onDrop} />;
  return (
    <>
      <PageTools>
        <div className="pg__acts">
          <ShareButton />
        </div>
      </PageTools>
      {received.length > 0 && got}
      <Panel title="우수 로드맵 예시">
        <Note>{SAMPLE_NOTE}</Note>
        <div className="pr-pick">
          <div className="field" role="group" aria-label="학번">
            <span aria-hidden="true">학번</span>
            <div className="pr-years">
              {[0, ...ENTRIES].map((e) => {
                const n = e ? count(e) : ofTrack.length;
                return (
                  <button key={e} type="button" aria-pressed={entry === e} aria-label={`${e ? `${e}학번` : "전체"} ${n}개`} onClick={() => onPick({ ...picked, entry: e, shown: FIRST })}>
                    <b>{e ? `${e}학번` : "전체"}</b>
                    <small>{n}개</small>
                  </button>
                );
              })}
            </div>
          </div>
          <label className="field">
            트랙
            <select value={track} onChange={(e) => onPick({ ...picked, track: e.target.value, shown: FIRST })}>
              <option value="">내 트랙과 가까운 순</option>
              {TRACK_GROUPS.map((g) => {
                const refs = g.refs.filter((r) => tracks.has(r.track.id));
                return refs.length === 0 ? null : (
                  <optgroup key={g.name} label={g.name}>
                    {refs.map((r) => (
                      <option key={r.track.id} value={r.track.id}>
                        {r.track.name}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </label>
        </div>
        {list.length === 0 ? (
          <Empty title={`${entry ? `${entry}학번 ` : ""}예시 없음`}>
            <ShareButton />
          </Empty>
        ) : (
          <div>
            <RowHead />
            {groups
              .filter((g) => g.rows.length > 0)
              .map((g) => (
                <section key={g.label} aria-label={g.label}>
                  <h3 className="pr-grp">
                    {g.label} <span>{g.total}개</span>
                  </h3>
                  <ul>
                    {g.rows.map((r) => (
                      <Row key={r.peer.id} peer={r.peer} mine={mine} />
                    ))}
                  </ul>
                </section>
              ))}
          </div>
        )}
        {list.length > view.length && (
          <div className="pr-more">
            <Button onClick={() => onPick({ ...picked, shown: shown + MORE })}>
              더 보기
              <Icon name="down" />
            </Button>
            <span>
              전체 {list.length}개 가운데 {view.length}개
            </span>
          </div>
        )}
      </Panel>
      {received.length === 0 && got}
    </>
  );
}
