// 로드맵 비교. 주소로 나뉜다: #/road/peers 목록, #/road/peers/<id> 비교, #/r/<코드> 공유 주소로 들어온 로드맵.
import "./peers.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { PEERS } from "../lib/peers";
import { useHashParts } from "../lib/route";
import { addReceived, loadReceived, removeReceived, type SharedRoadmap } from "../lib/share";
import { Button, Empty, Note, Panel } from "../ui/kit";
import { CourseName } from "../ui/words";
import { PeerCompare } from "./peers-compare";
import { Dots, entryText, readCode, refsOf, roadOf, useQuick, whenText } from "./peers-data";
import { NO_PICK, PeerList, type Pickers } from "./peers-list";
import { flowLead, RoadFlow, RoadKey } from "./road-flow";

const NOT_KEPT = "이 기기의 저장 공간을 쓸 수 없어 저장하지 못했습니다.";
/** 받은 로드맵에 넣는다. 저장하지 못했으면 kept가 false다 */
const keep = (s: SharedRoadmap) => {
  const list = addReceived(s);
  return { list, kept: list.some((x) => x.id === s.id) };
};

export function Peers() {
  const [head, second, third] = useHashParts();
  const shared = head === "r";
  const [received, setReceived] = useState(loadReceived);
  const [picked, setPicked] = useState<Pickers>(NO_PICK);
  const [said, setSaid] = useState("");
  /** 목록에서 방금 지운 것. 되돌릴 수 있게 들고 있다 */
  const [dropped, setDropped] = useState<SharedRoadmap | null>(null);
  /** 받은 로드맵이 가득 차서 밀려난 것 */
  const [pushed, setPushed] = useState<SharedRoadmap | null>(null);
  const quick = useQuick();
  const incoming = useMemo(() => (shared ? readCode(second) : null), [shared, second]);
  const id = shared ? incoming?.id : third;
  const peer: SharedRoadmap | undefined = shared ? (incoming ?? undefined) : id ? (PEERS.find((p) => p.id === id) ?? received.find((p) => p.id === id)) : undefined;
  const lost = (shared && !incoming) || (!shared && !!id && !peer);

  // 열지 못한 주소는 까닭을 적고 목록으로 보낸다. 뒤로 가기에 깨진 주소가 남지 않게 바꿔 끼운다
  useEffect(() => {
    if (!lost) return;
    // 방금 지운 로드맵의 주소면 잘못된 주소가 아니다. 목록에 「지움」과 「되돌리기」가 있다
    if (!dropped || dropped.id !== id) setSaid(shared ? "공유 주소가 잘렸거나 잘못되어 로드맵을 열지 못했습니다." : "지운 로드맵이거나 없는 주소입니다.");
    window.location.replace("#/road/peers");
  }, [lost, shared, dropped, id]);
  // 비교를 보고 목록으로 돌아오면 보던 줄로 간다. 주소가 바뀔 때 틀이 맨 위로 올린 다음에 옮긴다
  const seen = useRef("");
  useEffect(() => {
    setPushed(null);
    if (peer) {
      setSaid("");
      setDropped(null);
      seen.current = peer.id;
      return;
    }
    const id = seen.current;
    seen.current = "";
    if (!id) return;
    const frame = requestAnimationFrame(() => {
      const link = document.querySelector<HTMLElement>(`.pr-row__act a[href="#/road/peers/${id}"]`);
      link?.focus({ preventScroll: true });
      link?.closest("li")?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [peer]);
  // 누른 버튼이 사라지면 뒤이은 버튼으로 초점을 옮긴다. 키보드로 쓰는 사람이 자리를 잃지 않는다
  const focusAt = useRef("");
  useEffect(() => {
    const next = focusAt.current && document.querySelector<HTMLElement>(focusAt.current);
    if (!next) return;
    focusAt.current = "";
    next.focus();
  });
  const drop = (id: string) => {
    if (quick("받은 로드맵")) return false;
    focusAt.current = ".pr-said .btn";
    setDropped(received.find((p) => p.id === id) ?? null);
    setReceived(removeReceived(id));
    return true;
  };

  if (peer) {
    const sample = !!peer.sample;
    return (
      <>
        {pushed && (
          <p className="said" role="status">
            받은 로드맵은 {received.length}개까지 저장됩니다. 가장 먼저 받은 {pushed.name || entryText(pushed)} 로드맵을 지웠습니다.
          </p>
        )}
        {said && (
          <p className="error" role="alert">
            {said}
          </p>
        )}
        <PeerCompare
          key={peer.id}
          peer={peer}
          kept={sample ? null : received.some((p) => p.id === peer.id)}
          onKeep={() => {
            if (quick("받은 로드맵")) return;
            const { list: next, kept } = keep(peer);
            setSaid(kept ? "" : NOT_KEPT);
            if (!kept) return;
            focusAt.current = ".pr-drop";
            setPushed(received.find((p) => !next.some((x) => x.id === p.id)) ?? null);
            setReceived(next);
          }}
          onDrop={() => {
            if (drop(peer.id)) window.location.hash = "/road/peers";
          }}
        />
      </>
    );
  }
  return (
    <>
      {said && (
        <p className="error" role="alert">
          {said}
        </p>
      )}
      {dropped && (
        <div className="said pr-said" role="status">
          {dropped.name || entryText(dropped)} 로드맵 지움
          <Button
            size="sm"
            onClick={() => {
              if (quick("받은 로드맵")) return;
              const { list, kept } = keep(dropped);
              setSaid(kept ? "" : NOT_KEPT);
              if (!kept) return;
              focusAt.current = ".pr-row__act .btn";
              setReceived(list);
              setDropped(null);
            }}
          >
            되돌리기
          </Button>
        </div>
      )}
      <PeerList received={received} onDrop={drop} picked={picked} onPick={setPicked} />
    </>
  );
}

/** 학생 정보를 넣지 않은 사람이 공유 주소로 들어왔을 때. 받은 로드맵만 보이고 남겨 두어 나중에 비교할 수 있게 한다 */
export function SharedOnly() {
  const [, code] = useHashParts();
  const peer = useMemo(() => readCode(code), [code]);
  const [kept, setKept] = useState(true);
  useEffect(() => {
    if (peer) setKept(keep(peer).kept);
  }, [peer]);

  if (!peer)
    return (
      <Panel>
        <Empty title="공유 주소를 열지 못함">
          <span>주소가 잘렸거나 잘못되었습니다.</span>
          <Button variant="pri" href="#/home">
            내 로드맵 만들기
          </Button>
        </Empty>
      </Panel>
    );
  const road = roadOf(peer);
  const { split } = road;
  return (
    <>
      <Panel className="pr-hello">
        <div className="pr-hello__in">
          <div className="pr-hello__who">
            <h2>{peer.name || entryText(peer)}의 로드맵</h2>
            <p>
              <Dots parts={[entryText(peer), whenText(peer)]} />
            </p>
            <p className="pr-hello__track">
              <CourseName
                name={refsOf(peer)
                  .map((r) => r.track.name)
                  .join(" + ")}
              />
            </p>
            {peer.note && <p className="pr-hello__note">“{peer.note}”</p>}
          </div>
          <Button variant="pri" icon="map" className="btn--lg" href="#/home">
            내 로드맵 만들기
          </Button>
        </div>
        <Note>{kept ? "이 로드맵은 이 기기에 저장되며 내 로드맵을 만든 뒤 비교할 수 있습니다." : `${NOT_KEPT} 내 로드맵을 만든 뒤 이 주소를 다시 열면 비교할 수 있습니다.`}</Note>
      </Panel>
      <Panel title="졸업까지의 로드맵" meta={`배정 ${split.total} / ${split.need}학점`} lead={flowLead(road)} className="rd-panel">
        <RoadFlow road={road} />
        <RoadKey road={road} />
      </Panel>
    </>
  );
}
