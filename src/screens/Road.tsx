// 로드맵. 「내 로드맵」은 입학부터 졸업까지를 한 화면에 그리고, 「로드맵 비교」는 예시나 공유받은 로드맵과 나란히 본다.
// 보기만 하는 화면이다. 과목을 담고 옮기는 일은 학업계획에서, 남은 학기를 채우는 일은 자동 설계에서 한다.
import "./road.css";
import { useMemo } from "react";
import { AREA_LABEL, roadData, type Road as RoadData } from "../lib/roadmapData";
import { useHashParts } from "../lib/route";
import { useApp } from "../state/store";
import { Button, Notes, PageTools, Panel } from "../ui/kit";
import { Peers } from "./Peers";
import { RoadFlow } from "./road-flow";
import { RoadLanes } from "./road-lanes";
import { ShareButton } from "./ShareDialog";

/** 상자 색과 모양의 뜻. 이수체계도와 영역별 표가 같이 쓴다 */
export function RoadKey({ road, marks }: { road: RoadData; marks?: boolean }) {
  return (
    <ul className="rd-key" aria-label="상자 색과 모양">
      {road.areas.map((a) => (
        <li key={a.key} className={`rd-g--${a.key}`}>
          <i aria-hidden="true" />
          {AREA_LABEL[a.key]}
        </li>
      ))}
      <li>
        <i className="is-dash" aria-hidden="true" />
        계획
      </li>
      {marks && (
        <li>
          <i className="is-mark" aria-hidden="true" />
          졸업요건 충족
        </li>
      )}
    </ul>
  );
}

export function Road() {
  const [head, sub] = useHashParts();
  const peers = head === "r" || sub === "peers";
  return (
    <>
      <nav className="tabs rd-tabs" aria-label="로드맵 보기">
        <a href="#/road" aria-current={peers ? undefined : "page"}>
          내 로드맵
        </a>
        <a href="#/road/peers" aria-current={peers ? "page" : undefined}>
          로드맵 비교
        </a>
      </nav>
      {peers ? <Peers /> : <MyRoad />}
    </>
  );
}

function MyRoad() {
  const app = useApp();
  const road = useMemo(() => roadData(app), [app]);
  const { split, grad } = road;
  const left = road.stops.some((s) => s.state === "plan" && s.total === 0);

  return (
    <>
      <PageTools>
        <p className="pg__fact">
          배정 <b>{split.total}</b> / {split.need}학점
          <span>{grad ? `졸업 예정 ${grad}` : split.lack > 0 ? `미배정 ${split.lack}학점` : `미충족 ${road.lackCount}건`}</span>
        </p>
        <div className="pg__acts">
          <Button variant={left || road.lackCount > 0 ? "pri" : "line"} icon="route" href="#/auto">
            자동 설계
          </Button>
          <Button icon="plan" href="#/plan">
            과목 담기
          </Button>
          <ShareButton />
        </div>
      </PageTools>

      <Panel title="졸업까지의 로드맵" icon="map" className="rd-panel">
        <RoadFlow road={road} />
        <RoadKey road={road} />
      </Panel>

      {split.total > 0 && (
        <Panel title="영역별 로드맵" icon="columns" className="rl-panel">
          <RoadLanes road={road} />
          <RoadKey road={road} marks />
        </Panel>
      )}

      <Notes items={["비교과 포인트와 트랙별 졸업요건(졸업작품 등)은 포함하지 않습니다."]} />
    </>
  );
}
