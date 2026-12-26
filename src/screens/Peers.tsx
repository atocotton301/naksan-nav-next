// 로드맵 비교. 주소로 나뉜다: #/road/peers 목록, #/road/peers/<id> 비교, #/r/<코드> 공유 주소로 들어온 로드맵.
import "./peers.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { PEERS } from "../lib/peers";
import { useHashParts } from "../lib/route";
import { addReceived, decodeShare, loadReceived, removeReceived, type SharedRoadmap } from "../lib/share";
import { Button, Empty, Note, Panel } from "../ui/kit";
import { PeerCompare } from "./peers-compare";
import { entryText, refsOf, roadOf, whenText } from "./peers-data";
import { NO_PICK, PeerList, type Pickers } from "./peers-list";
import { RoadKey } from "./Road";
import { RoadFlow } from "./road-flow";

/** 메신저가 주소 뒤에 붙인 글자는 떼고 읽는다 */
const readCode = (text: string | undefined) => decodeShare(/^[\w-]*/.exec(text ?? "")![0]);

export function Peers() {
  const [head, second, third] = useHashParts();
  const shared = head === "r";
  const [received, setReceived] = useState(loadReceived);
  const [picked, setPicked] = useState<Pickers>(NO_PICK);
  const [said, setSaid] = useState("");
  /** 목록에서 방금 지운 것. 되돌릴 수 있게 들고 있다 */
  const [dropped, setDropped] = useState<SharedRoadmap | null>(null);
  const incoming = useMemo(() => (shared ? readCode(second) : null), [shared, second]);
  const id = shared ? incoming?.id : third;
  const peer: SharedRoadmap | undefined = shared ? (incoming ?? undefined) : id ? (PEERS.find((p) => p.id === id) ?? received.find((p) => p.id === id)) : undefined;
  const lost = (shared && !incoming) || (!shared && !!id && !peer);

  // 열지 못한 주소는 까닭을 적고 목록으로 보낸다. 뒤로 가기에 깨진 주소가 남지 않게 바꿔 끼운다
  useEffect(() => {
    if (!lost) return;
    setSaid(shared ? "공유 주소가 잘렸거나 잘못되어 로드맵을 열지 못했습니다." : "지운 로드맵이거나 없는 주소입니다.");
    window.location.replace("#/road/peers");
  }, [lost, shared]);
  useEffect(() => {
    if (peer) setSaid("");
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
    focusAt.current = ".pr-said .btn";
    setDropped(received.find((p) => p.id === id) ?? null);
    setReceived(removeReceived(id));
  };

  if (peer) {
    const sample = !!peer.sample;
    return (
      <PeerCompare
        key={peer.id}
        peer={peer}
        kept={sample ? null : received.some((p) => p.id === peer.id)}
        onKeep={() => {
          focusAt.current = ".pr-drop";
          setReceived(addReceived(peer));
        }}
        onDrop={() => {
          drop(peer.id);
          window.location.hash = "/road/peers";
        }}
      />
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
              focusAt.current = ".pr-row__act .btn";
              setReceived(addReceived(dropped));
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
  useEffect(() => {
    if (peer) addReceived(peer);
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
          <div>
            <h2>{peer.name || entryText(peer)}의 로드맵</h2>
            <p>
              {entryText(peer)} · {whenText(peer)} · {refsOf(peer)
                .map((r) => r.track.name)
                .join(" + ")}
            </p>
            {peer.note && <p className="pr-hello__note">“{peer.note}”</p>}
          </div>
          <Button variant="pri" icon="map" href="#/home">
            내 로드맵 만들기
          </Button>
        </div>
        <Note>이 로드맵은 이 기기에 저장되며 내 로드맵을 만든 뒤 비교할 수 있습니다.</Note>
      </Panel>
      <Panel title="졸업까지의 로드맵" icon="route" meta={`배정 ${split.total} / ${split.need}학점`} className="rd-panel">
        <RoadFlow road={road} />
        <RoadKey road={road} />
      </Panel>
    </>
  );
}
