// 로드맵. 입학부터 졸업까지를 한 화면에 그린다. 위는 학기를 잇는 길, 아래는 영역별 표다.
// 보기만 하는 화면이다. 과목을 담고 옮기는 일은 학업계획에서, 남은 학기를 채우는 일은 자동 설계에서 한다.
import "./road.css";
import { useMemo } from "react";
import { studentFacts } from "../lib/chartData";
import { AREA_LABEL, roadData } from "../lib/roadmapData";
import { useApp } from "../state/store";
import { Button, Notes, PageTools, Panel } from "../ui/kit";
import { RoadLanes } from "./road-lanes";
import { RoadPath } from "./road-path";

export function Road() {
  const app = useApp();
  const road = useMemo(() => roadData(app), [app]);
  const { idText } = studentFacts(app);
  const { split, grad, areas } = road;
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
        </div>
      </PageTools>

      <Panel title="졸업까지의 로드맵" icon="map" className="rd-panel">
        <RoadPath road={road} entry={idText} />
        <ul className="rd-key" aria-label="영역 색">
          {areas.map((a) => (
            <li key={a.key} className={`rd-g--${a.key}`}>
              <i aria-hidden="true" />
              {AREA_LABEL[a.key]}
              {a.note && <small>{a.note}</small>}
            </li>
          ))}
        </ul>
      </Panel>

      {split.total > 0 && (
        <Panel title="영역별 로드맵" icon="columns" className="rl-panel">
          <RoadLanes road={road} />
          <ul className="rd-key" aria-label="막대 모양">
            <li>
              <i className="is-fill" aria-hidden="true" />
              이수 · 수강 중
            </li>
            <li>
              <i className="is-dash" aria-hidden="true" />
              계획
            </li>
            <li>
              <i className="is-mark" aria-hidden="true" />
              졸업요건 충족
            </li>
          </ul>
        </Panel>
      )}

      <Notes items={["비교과 포인트와 트랙별 졸업요건(졸업작품 등)은 포함하지 않습니다."]} />
    </>
  );
}
