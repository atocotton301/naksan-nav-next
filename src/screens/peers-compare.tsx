// 내 로드맵과 다른 로드맵 하나를 견준다. 모자라는 요건과 할 일, 담으면 좋은 과목, 상대가 누구인지, 자세히 견주기(접음), 상대의 이수체계도(접음) 순서다.
import { useMemo, useState } from "react";
import { roadData } from "../lib/roadmapData";
import type { SharedRoadmap } from "../lib/share";
import { useApp } from "../state/store";
import { Icon } from "../ui/icons";
import { Button, Notes, Panel, usePrinting } from "../ui/kit";
import { CourseName } from "../ui/words";
import { AreaPairs } from "./peers-charts";
import { areaRows, Dots, entryText, Events, itemsOfShare, longTerm, needRows, pairRoads, picksOf, refsOf, roadOf, scopeOf, shortTerm, termPairs, theirFigure, whenText, type AreaRow, type Pick, type TermPair, type TermSide } from "./peers-data";
import { Fold, Lead, Picks } from "./peers-lead";
import { RoadFlow, RoadKey } from "./road-flow";

export const SAMPLE_NOTE = "예시 로드맵은 실제 졸업생의 기록이 아닙니다. 자동 설계로 짜서 졸업요건을 모두 채운 예시입니다.";

const nameOf = (peer: SharedRoadmap) => (peer.name && peer.name !== entryText(peer) ? peer.name : "받은 로드맵");

/* ───────── 상대가 누구인지 ───────── */

function Who({ peer, same, only, why }: { peer: SharedRoadmap; /** 같은 과목 수 */ same: number; /** 상대만 담은 과목 수 */ only: number; why: string[] }) {
  return (
    <Panel className="pr-cmp pr-who">
      <p className="pr-who__line">
        <i className="pr-b--you" aria-hidden="true" />
        상대 <b>{nameOf(peer)}</b>
        {peer.sample && <span className="badge">자동 설계로 짠 예시</span>}
      </p>
      <p>
        <Dots parts={[entryText(peer), whenText(peer), ...refsOf(peer).map((r) => r.track.name)]} />
      </p>
      <p className="pr-who__n">
        <Dots parts={[`같은 과목 ${same}개`, `상대만 ${only}개`]} />
      </p>
      {why.length > 0 && <p className="pr-who__why">{why.join(" ")}</p>}
      {peer.note && (
        <p className="pr-word">
          <small>상대의 한마디</small> “{peer.note}”
        </p>
      )}
    </Panel>
  );
}

/* ───────── 자세히 견주기 ───────── */

/** 한 학기의 한쪽. 둘 다 담은 과목에만 표시를 붙이고 다른 학기에 들으면 그 학기를 적는다 */
function TermRow({ who, index, side }: { who: "me" | "you"; index: number; side: TermSide }) {
  return (
    <div className="pr-term__side">
      <h4>
        <i className={`pr-b--${who}`} aria-hidden="true" />
        {who === "me" ? "나" : "상대"} <b>{side.credits}학점</b>
      </h4>
      <Events list={side.events} />
      {side.courses.length > 0 ? (
        <ul>
          {side.courses.map((c) => (
            <li key={c.id} className={c.other !== undefined ? "is-both" : undefined}>
              {c.other !== undefined && <Icon name="check" />}
              <span>
                <CourseName name={c.name} />
                {c.other !== undefined && <span className="sr">, 둘 다 담은 과목</span>}
                {c.other !== undefined && c.other !== index && (
                  <small>
                    {" "}
                    {who === "me" ? "상대" : "나"} {shortTerm(c.other)}
                  </small>
                )}
                {c.season && <small> {c.season}</small>}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="pr-term__none">담은 과목 없음</p>
      )}
    </div>
  );
}

/** 학기를 하나 골라 본다. 종이에는 고르는 버튼이 없으므로 모든 학기를 찍는다 */
function Terms({ pairs, next, all }: { pairs: TermPair[]; /** 처음에 고른 학기 */ next: number; all: boolean }) {
  const [picked, setPicked] = useState(next);
  const at = Math.min(picked, pairs.length - 1);
  const shown = pairs.filter((t) => all || t.index === at);
  return (
    <>
      <div className="pr-sems" role="group" aria-label="학기 고르기">
        {pairs.map((t) => (
          <button key={t.index} type="button" aria-pressed={t.index === at} aria-label={longTerm(t.index)} onClick={() => setPicked(t.index)}>
            {shortTerm(t.index)}
          </button>
        ))}
      </div>
      <div className="pr-terms">
        {shown.map((t) => (
          <section key={t.index} className="pr-term" aria-label={longTerm(t.index)}>
            {all && <p className="pr-term__name">{longTerm(t.index)}</p>}
            <TermRow who="me" index={t.index} side={t.mine} />
            <TermRow who="you" index={t.index} side={t.theirs} />
          </section>
        ))}
      </div>
      {shown.some((t) => [...t.mine.courses, ...t.theirs.courses].some((c) => c.other !== undefined)) && (
        <p className="pr-key">
          <span>
            <Icon name="check" />둘 다 담은 과목
          </span>
        </p>
      )}
    </>
  );
}

function Details({ areas, terms, next, printing }: { areas: AreaRow[]; terms: TermPair[]; next: number; printing: boolean }) {
  return (
    <div className="pr-deep">
      <section>
        <h3 className="h3">영역별 학점</h3>
        <p className="lead">세로 금까지 차면 졸업요건을 채운 것입니다.</p>
        <AreaPairs rows={areas} />
      </section>
      <section>
        <h3 className="h3">학기별 과목</h3>
        <Terms pairs={terms} next={next} all={printing} />
      </section>
    </div>
  );
}

/* ───────── 화면 ───────── */

export function PeerCompare({ peer, kept, onKeep, onDrop }: { peer: SharedRoadmap; /** 받은 로드맵에 저장되어 있는지. 예시는 null */ kept: boolean | null; onKeep: () => void; onDrop: () => void }) {
  const app = useApp();
  const mine = useMemo(() => roadData(app), [app]);
  const theirs = roadOf(peer);
  const pair = useMemo(() => pairRoads(mine, theirs), [mine, theirs]);
  const scope = useMemo(() => scopeOf(app.student, peer), [app.student, peer]);
  const items = useMemo(() => itemsOfShare(peer), [peer]);
  const rows = useMemo(() => needRows(app), [app]);
  // 이 화면에서 담은 과목. 담은 줄이 목록에 남아 있어야 되돌릴 수 있다
  const [added, setAdded] = useState<ReadonlyMap<string, Pick>>(new Map());
  const picks = useMemo(() => picksOf(app, pair, rows, added), [app, pair, rows, added]);
  const [deep, setDeep] = useState(false);
  const [flow, setFlow] = useState(false);
  const printing = usePrinting();

  return (
    <>
      <div className="pr-top">
        <a className="btn btn--quiet pr-back" href="#/road/peers">
          <Icon name="right" />
          목록
        </a>
        {kept !== null && (
          <>
            {kept ? (
              <span className="pr-kept">
                <Icon name="check" />
                저장됨
              </span>
            ) : (
              <Button size="sm" variant="pri" icon="save" onClick={onKeep}>
                받은 로드맵에 저장
              </Button>
            )}
            {kept && (
              <Button size="sm" icon="trash" className="pr-drop" onClick={onDrop}>
                지우기
              </Button>
            )}
          </>
        )}
      </div>

      <Lead app={app} vs={[nameOf(peer), entryText(peer)]} rows={rows} picks={picks} theirs={(row) => theirFigure(items, scope, row)} />
      <Picks app={app} picks={picks} rows={rows} onAdd={(p) => setAdded(new Map(added).set(p.key, p))} />
      <Who peer={peer} same={pair.both.length} only={pair.onlyTheirs.length} why={scope.why} />

      <Fold title="자세히 견주기" meta={<span className="only-w">영역별 학점과 학기별 과목</span>} id="pr-deep" open={deep || printing} onToggle={() => setDeep(!deep)} className="pr-cmp">
        <Details areas={areaRows(mine, theirs, scope)} terms={termPairs(mine, theirs, pair, { mine: app.plans, theirs: peer.plans })} next={app.current + 1} printing={printing} />
      </Fold>
      <Fold title="상대의 이수체계도" id="pr-flow" open={flow} onToggle={() => setFlow(!flow)} className="rd-panel">
        <RoadFlow road={theirs} />
        <RoadKey road={theirs} />
      </Fold>

      <Notes items={[...(peer.sample ? [SAMPLE_NOTE] : []), "이름이 같은 과목을 같은 과목으로 셉니다. 자유 선택 학점은 과목 수에서 뺐습니다."]} />
    </>
  );
}
