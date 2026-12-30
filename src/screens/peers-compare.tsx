// 내 로드맵과 다른 로드맵 하나를 나란히 본다. 겹치는 과목, 영역별 학점, 누적 학점, 학기별 과목, 상대만 담은 과목, 상대의 이수체계도 순서다.
import { useEffect, useMemo, useRef, useState } from "react";
import { requirementVersion } from "../lib/requirements";
import { roadData, type Road } from "../lib/roadmapData";
import { entryText as entryName, type SharedRoadmap } from "../lib/share";
import { idsOf } from "../lib/termPlan";
import { useApp, type App } from "../state/store";
import { Icon } from "../ui/icons";
import { Button, CatTag, countsAs, Empty, Note, Notes, Panel } from "../ui/kit";
import { CourseName } from "../ui/words";
import { AreaPairs, Overlap, PairLines } from "./peers-charts";
import {
  addAfterNow,
  areaRows,
  creditsIn,
  Dots,
  entryText,
  Events,
  lineOf,
  longTerm,
  pairRoads,
  picksOf,
  refsOf,
  roadOf,
  scheduleOf,
  shortTerm,
  sumCredits,
  termPairs,
  useQuick,
  viewOfShare,
  whenText,
  type Pick,
  type TermCourse,
  type TermEvent,
} from "./peers-data";
import { RoadFlow, RoadKey } from "./road-flow";

/** 담을 수 있는 과목을 처음에 보이는 수 */
const FIRST_PICKS = 5;

export const SAMPLE_NOTE = "예시 로드맵은 실제 졸업생의 기록이 아닙니다. 자동 설계로 짜서 졸업요건을 모두 채운 예시입니다.";

/** 한 사람. 이름, 학번과 학기, 트랙, 관심 분야와 학기 일정 */
function Side({
  who,
  name,
  when,
  tracks,
  interests,
  events,
  count,
  credits,
}: {
  who: "me" | "you";
  name: string;
  when: string[];
  tracks: string[];
  interests?: string[];
  events: TermEvent[];
  count: number;
  credits: number;
}) {
  return (
    <div className={`pr-side pr-side--${who}`}>
      <p className="pr-side__who">
        <i className={`pr-b--${who}`} aria-hidden="true" />
        {who === "me" ? "나" : "상대"}
      </p>
      <h3>{name}</h3>
      <p className="pr-side__when">
        <Dots parts={when} />
      </p>
      <ul>
        {tracks.map((t) => (
          <li key={t}>
            <CourseName name={t} />
          </li>
        ))}
      </ul>
      {/* 비어 있어도 자리를 둔다. 두 사람의 줄이 서로 맞게 놓인다 */}
      <div className="pr-side__extra">
        {interests && interests.length > 0 && (
          <p>
            관심 분야 <Dots parts={interests} />
          </p>
        )}
        <Events list={events} />
      </div>
      <p className="pr-side__n">
        <span>{who === "me" ? "나만" : "상대만"} 담은 과목</span> <b>{count}개</b> <small>{credits}학점</small>
      </p>
    </div>
  );
}

/** 한 학기에 한쪽만 듣는 과목. 다른 학기에 듣는 같은 과목은 겹친 색 칸에 하나씩 두고 다른 쪽이 듣는 학기를 적는다 */
function Alone({ list, who, none }: { list: TermCourse[]; who: "me" | "you"; none: boolean }) {
  const apart = list.filter((c) => c.other !== undefined);
  const only = list.filter((c) => c.other === undefined);
  return (
    <>
      {none && <p className="pr-none">담은 과목 없음</p>}
      {apart.length > 0 && (
        <ul className="pr-apart">
          {apart.map((c) => (
            <li key={c.id}>
              <span>
                <CourseName name={c.name} />
                {c.season && <small> {c.season}</small>}
              </span>
              <small>
                {who === "me" ? "상대" : "나"} {shortTerm(c.other!)}
              </small>
            </li>
          ))}
        </ul>
      )}
      {only.length > 0 && (
        <ul className={`pr-only is-${who}`}>
          {only.map((c) => (
            <li key={c.id}>
              <CourseName name={c.name} />
              {c.season && <small> {c.season}</small>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Terms({ mine, theirs, pairs }: { mine: Road; theirs: Road; pairs: ReturnType<typeof termPairs> }) {
  const has = (road: Road, i: number) => (road.stops[i]?.total ?? 0) > 0;
  return (
    <>
      <ul className="pr-key" aria-label="칸의 색과 모양">
        <li>
          <i className="is-both" aria-hidden="true" />
          같은 학기에 듣는 같은 과목
        </li>
        <li>
          <i className="is-apart" aria-hidden="true" />
          다른 학기에 듣는 같은 과목
        </li>
        <li>
          <i className="is-me" aria-hidden="true" />
          나만
        </li>
        <li>
          <i className="is-you" aria-hidden="true" />
          상대만
        </li>
      </ul>
      <div className="pr-terms">
        {pairs.map((t) => (
          <table key={t.index} className="pr-term">
            <caption>{longTerm(t.index)}</caption>
            <thead>
              <tr>
                <th scope="col">
                  <i className="pr-b--me" aria-hidden="true" />나 <b>{t.mineCredits}</b>학점
                </th>
                <th scope="col">
                  <i className="pr-b--you" aria-hidden="true" />
                  상대 <b>{t.theirCredits}</b>학점
                </th>
              </tr>
            </thead>
            <tbody>
              {t.mineEvents.length + t.theirEvents.length > 0 && (
                <tr>
                  <td>
                    <Events list={t.mineEvents} />
                  </td>
                  <td>
                    <Events list={t.theirEvents} />
                  </td>
                </tr>
              )}
              {t.both.length > 0 && (
                <tr>
                  <td colSpan={2}>
                    <div className="pr-both">
                      <p>
                        <Icon name="check" />
                        같은 과목 {t.both.length}개
                      </p>
                      <ul>
                        {t.both.map((c) => (
                          <li key={c.id}>
                            <CourseName name={c.name} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  </td>
                </tr>
              )}
              {!has(mine, t.index) && !has(theirs, t.index) && (
                <tr>
                  <td colSpan={2}>
                    <p className="pr-none">두 로드맵 모두 담은 과목 없음</p>
                  </td>
                </tr>
              )}
              {(t.mine.length + t.theirs.length > 0 || has(mine, t.index) !== has(theirs, t.index)) && (
                <tr>
                  <td>
                    <Alone list={t.mine} who="me" none={!has(mine, t.index)} />
                  </td>
                  <td>
                    <Alone list={t.theirs} who="you" none={!has(theirs, t.index)} />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        ))}
      </div>
    </>
  );
}

/** 상대만 담은 과목 가운데 내가 들을 수 있는 것을 지금 학기 뒤에 담는다 */
function Picks({ app, picks, others, added, onAdded }: { app: App; picks: Pick[]; others: number; added: ReadonlySet<string>; onAdded: (next: Set<string>) => void }) {
  const [all, setAll] = useState(false);
  const [why, setWhy] = useState<Record<string, string>>({});
  const [said, setSaid] = useState("");
  const shown = all ? picks : picks.slice(0, FIRST_PICKS);
  const listRef = useRef<HTMLUListElement>(null);
  const quick = useQuick();
  /** 지금 학기 뒤에 담을 학기가 있는지 */
  const room = app.termCount - 1 > app.current;
  // 「더 보기」는 누르면 사라지므로 새로 나온 첫 과목으로 초점을 옮긴다
  useEffect(() => {
    if (all) listRef.current?.children[FIRST_PICKS]?.querySelector<HTMLElement>(".btn")?.focus();
  }, [all]);
  const placed = (p: Pick) => app.plans.findIndex((t) => idsOf(t).includes(p.course.id));

  const add = (p: Pick) => {
    if (quick(p.key)) return;
    const result = addAfterNow(app, p);
    if ("why" in result) {
      setWhy({ ...why, [p.key]: result.why });
      setSaid(`${p.course.name} 담지 못함. ${result.why}`);
      return;
    }
    const { [p.key]: _, ...rest } = why;
    setWhy(rest);
    onAdded(new Set(added).add(p.key));
    setSaid(`${p.course.name} ${longTerm(result.semester)}에 담음`);
  };
  const undo = (p: Pick, at: number) => {
    if (quick(p.key)) return;
    app.removeCourse(at, p.course.id);
    const next = new Set(added);
    next.delete(p.key);
    onAdded(next);
    setSaid(`${p.course.name} 담기 되돌림`);
  };

  return (
    <Panel title="상대만 담은 과목" meta={picks.length > 0 ? `내 트랙과 교양에서 들을 수 있는 과목 ${picks.filter((p) => !added.has(p.key)).length}개` : undefined}>
      {picks.length === 0 ? (
        <Empty title={others > 0 ? "담을 수 있는 과목 없음" : "상대만 담은 과목 없음"}>{others > 0 && <span>상대만 담은 과목 {others}개는 내 트랙과 교양 목록에 없습니다.</span>}</Empty>
      ) : (
        <ul className="pr-picks" ref={listRef}>
          {shown.map((p) => {
            const at = added.has(p.key) ? placed(p) : -1;
            const c = p.course;
            const as = countsAs(c);
            const facts = [`${c.credits}학점`, `상대 ${shortTerm(p.theirs)}`, ...(as === c.category ? [] : [as.replace("선택필수교양 · ", "").replace(` ${c.category}`, "")]), ...(c.term ? [`${c.term}학기 개설`] : [])];
            return (
              <li key={p.key}>
                <CatTag category={c.category} short />
                <p className="pr-picks__name">
                  <b>
                    <CourseName name={c.name} />
                  </b>
                  <small>
                    <Dots parts={facts} />
                  </small>
                </p>
                <span className={`pr-picks__act ${at >= 0 ? "is-done" : ""}`}>
                  {at >= 0 && (
                    <span className="pr-picks__ok">
                      <Icon name="check" />
                      {longTerm(at)}에 담음
                    </span>
                  )}
                  {/* 두 버튼을 같은 자리에 두어 누른 뒤에도 초점이 남는다 */}
                  {at >= 0 ? (
                    <Button size="sm" label={`${c.name} 담기 되돌리기`} onClick={() => undo(p, at)}>
                      되돌리기
                    </Button>
                  ) : (
                    room && (
                      <Button size="sm" variant="soft" icon="add" label={`${c.name} 내 계획에 담기`} onClick={() => add(p)}>
                        <span>
                          <span className="only-w">내 계획에 </span>담기
                        </span>
                      </Button>
                    )
                  )}
                </span>
                {why[p.key] && at < 0 && <p className="pr-picks__why">{why[p.key]}</p>}
              </li>
            );
          })}
        </ul>
      )}
      <p className="sr" role="status">
        {said}
      </p>
      {picks.length > 0 && !room && <Note>지금 학기 뒤에 남은 학기가 없습니다. {app.early ? "조기졸업 계획을 빼면" : "학업계획에서 초과학기를 추가하면"} 담을 수 있습니다.</Note>}
      {(picks.length > shown.length || added.size > 0 || (picks.length > 0 && !room)) && (
        <div className="pr-more">
          {picks.length > shown.length && (
            <Button onClick={() => setAll(true)}>
              {picks.length - shown.length}개 더 보기
              <Icon name="down" />
            </Button>
          )}
          {(added.size > 0 || !room) && (
            <Button icon="plan" href="#/plan">
              {room ? "학업계획에서 확인" : "학업계획"}
            </Button>
          )}
        </div>
      )}
    </Panel>
  );
}

export function PeerCompare({ peer, kept, onKeep, onDrop }: { peer: SharedRoadmap; /** 받은 로드맵에 저장되어 있는지. 예시는 null */ kept: boolean | null; onKeep: () => void; onDrop: () => void }) {
  const app = useApp();
  const mine = useMemo(() => roadData(app), [app]);
  const theirs = roadOf(peer);
  const pair = useMemo(() => pairRoads(mine, theirs), [mine, theirs]);
  const terms = useMemo(() => termPairs(mine, theirs, pair, { mine: app.plans, theirs: peer.plans }), [mine, theirs, pair, app.plans, peer.plans]);
  // 이 화면에서 담은 과목의 이름. 담은 줄이 목록에 남아 있어야 되돌릴 수 있다
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const picks = useMemo(() => picksOf(app, pair, added), [app, pair, added]);
  const [flow, setFlow] = useState(false);

  const { student } = app;
  const [myRule, theirRule] = [requirementVersion(student.entryYear), requirementVersion(2000 + peer.entry)];
  const sameTerm = pair.both.filter((c) => c.mine === c.theirs).length;
  const [bothMine, bothTheirs] = [creditsIn(mine, pair.both), creditsIn(theirs, pair.both)];
  const view = viewOfShare(peer);
  const [lineMine, lineTheirs] = [lineOf(mine, app), lineOf(theirs, view)];
  const notes = [...(peer.sample ? [SAMPLE_NOTE] : []), ...(myRule === theirRule ? [] : [`졸업요건 기준이 서로 다릅니다. 나는 ${myRule}, 상대는 ${theirRule} 기준입니다.`])];
  const planned = [lineMine, lineTheirs].some((s) => s.values.length - 1 > s.now);
  const rested = lineMine.rests.length + lineTheirs.rests.length > 0;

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

      <Panel title="겹치는 과목" lead="두 원이 겹친 곳이 둘 다 담은 과목 수이고 바깥쪽은 한쪽만 담은 과목 수입니다." className="pr-cmp">
        <div className="pr-duo">
          <Side
            who="me"
            name="내 로드맵"
            when={[entryName(student.entryYear), longTerm(app.current)]}
            tracks={[student.track1, student.track2].flatMap((r) => (r ? [r.track.name] : []))}
            interests={peer.sample && student.interests}
            events={scheduleOf(mine)}
            count={pair.onlyMine.length}
            credits={sumCredits(pair.onlyMine)}
          />
          <div className="pr-duo__mid">
            {pair.both.length + pair.onlyMine.length + pair.onlyTheirs.length > 0 && <Overlap mine={pair.onlyMine.length} both={pair.both.length} theirs={pair.onlyTheirs.length} />}
            <p className="pr-same">
              <i className="pr-b--both" aria-hidden="true" />
              같은 과목 <b>{pair.both.length}개</b> <span>{bothMine === bothTheirs ? `${bothMine}학점` : `나 ${bothMine}학점 · 상대 ${bothTheirs}학점`}</span>
              {pair.both.length > 0 && <small>같은 학기에 듣는 과목 {sameTerm}개</small>}
            </p>
          </div>
          <Side
            who="you"
            name={peer.name && peer.name !== entryText(peer) ? peer.name : "받은 로드맵"}
            when={[entryText(peer), whenText(peer)]}
            tracks={refsOf(peer).map((r) => r.track.name)}
            interests={peer.sample?.interests}
            events={scheduleOf(theirs)}
            count={pair.onlyTheirs.length}
            credits={sumCredits(pair.onlyTheirs)}
          />
        </div>
        {peer.note && (
          <p className="pr-word">
            <small>상대의 한마디</small> “{peer.note}”
          </p>
        )}
        {notes.length > 0 && <Notes items={notes} />}
      </Panel>

      <div className="cols pr-charts">
        <Panel title="영역별 학점" level="sub" lead="영역마다 두 사람이 담은 학점입니다. 세로 금까지 차면 졸업요건을 채운 것입니다." className="pr-cmp">
          <AreaPairs rows={areaRows(mine, theirs)} />
          <ul className="pr-key">
            <li>
              <i className="is-need" aria-hidden="true" />
              졸업요건 기준
            </li>
          </ul>
        </Panel>
        <Panel title="누적 학점" level="sub" lead="입학부터 학기마다 쌓인 학점입니다. 선이 위에 있는 쪽이 그 학기까지 학점을 더 들었습니다." className="pr-cmp">
          <PairLines mine={lineMine} theirs={lineTheirs} count={terms.length} />
          {(planned || rested) && (
            <ul className="pr-key">
              {planned && (
                <li>
                  <i className="is-dash" aria-hidden="true" />
                  계획
                </li>
              )}
              {rested && (
                <li>
                  <i className="is-rest" aria-hidden="true" />
                  휴학
                </li>
              )}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="학기별 과목" className="pr-cmp">
        <Terms mine={mine} theirs={theirs} pairs={terms} />
      </Panel>

      <Picks app={app} picks={picks} others={pair.onlyTheirs.length} added={added} onAdded={setAdded} />

      <Panel
        title="상대의 이수체계도"
        className={flow ? "rd-panel" : "pr-shut"}
        aside={
          <Button size="sm" expanded={flow} controls="pr-flow" className="pr-fold" onClick={() => setFlow(!flow)}>
            {flow ? "접기" : "펼치기"}
            <Icon name="down" />
          </Button>
        }
      >
        <div id="pr-flow" hidden={!flow}>
          {flow && (
            <>
              <RoadFlow road={theirs} />
              <RoadKey road={theirs} />
            </>
          )}
        </div>
      </Panel>

      <Notes items={["이름이 같은 과목을 같은 과목으로 셉니다. 자유 선택 학점은 과목 수에서 뺐습니다."]} />
    </>
  );
}
