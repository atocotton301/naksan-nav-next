// 졸업 후 5년. 희망 진로를 고르면 재학 중부터 졸업 후 5년까지 단계마다 준비할 것을 보이고, 담거나 직접 적어 내 계획으로 만든다.
// 놓는 순서: 희망 진로 → 단계별 계획(내 계획이 먼저, 추천 준비는 펼쳐서) → 가까운 공고 → 기관별 기준.
import "./after.css";
import { useEffect, useMemo, useState } from "react";
import type * as CareerPlan from "../data/careerPlan";
import { addItem, dropItem, setPath, TEXT_MAX, toggleItem, useAfter } from "../lib/afterStore";
import { rangeText } from "../lib/calendar";
import { daysBetween, isDay, todayOf } from "../lib/days";
import { useApp } from "../state/store";
import { Icon } from "../ui/icons";
import { Button, Empty, Note, PageTools, Panel } from "../ui/kit";

type Data = typeof CareerPlan;
/** 재학 중인 학기를 단계로: 1~2학년, 3학년, 4학년부터 */
const stageOf = (semester: number) => (semester < 4 ? 0 : semester < 6 ? 1 : 2);
const NEAR = 6;

function Write({ stage, label }: { stage: number; label: string }) {
  const [text, setText] = useState("");
  return (
    <form
      className="af-write noprint"
      onSubmit={(e) => {
        e.preventDefault();
        addItem(stage, text);
        setText("");
      }}
    >
      <input type="text" value={text} maxLength={TEXT_MAX} autoComplete="off" aria-label={`${label} 계획 직접 적기`} placeholder="직접 적기" onChange={(e) => setText(e.target.value)} />
      <button type="submit" className="btn btn--sm" disabled={!text.trim()}>
        더하기
      </button>
    </form>
  );
}

function Stages({ data, path, now }: { data: Data; path: number; now: number }) {
  const { items } = useAfter();
  return (
    <ol className="af-line">
      {data.STAGES.map((name, stage) => {
        const mine = items.filter((i) => i.stage === stage);
        const texts = new Set(mine.map((i) => i.text));
        const steps = data.STEPS.filter((s) => s[1] === stage && (s[0] === path || s[0] === data.COMMON_PATH)).sort((a, b) => a[0] - b[0]);
        return (
          <li key={name} className={stage === now ? "is-now" : stage < now ? "is-past" : undefined}>
            <h3>
              {name}
              {stage === now && <span className="badge">지금</span>}
            </h3>
            {mine.length > 0 && (
              <ul className="af-mine">
                {mine.map((i) => (
                  <li key={i.id} className={i.done ? "is-done" : undefined}>
                    <label>
                      <input type="checkbox" checked={i.done} onChange={() => toggleItem(i.id)} />
                      <span>{i.text}</span>
                    </label>
                    <button type="button" className="af-x noprint" aria-label={`${i.text} 빼기`} onClick={() => dropItem(i.id)}>
                      <Icon name="close" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Write stage={stage} label={name} />
            <details className="af-more noprint" open={stage === now}>
              <summary>
                추천 준비 {steps.length}개
                <Icon name="down" />
              </summary>
              <ul className="af-steps">
                {steps.map(([p, , title, detail, from]) => (
                  <li key={title}>
                    <div>
                      <b>{title}</b>
                      {p === data.COMMON_PATH && <span className="badge">공통</span>}
                      <p>{detail}</p>
                      <small>
                        {from.length === 0
                          ? "제안. 정해진 기준이 아닙니다"
                          : from.map((k, n) => (
                              <span key={k}>
                                {n > 0 && ", "}
                                <a href={data.SOURCES[k]![1]} target="_blank" rel="noreferrer">
                                  {data.SOURCES[k]![0]}
                                </a>
                              </span>
                            ))}
                      </small>
                    </div>
                    <Button size="sm" variant="soft" disabled={texts.has(title)} label={`${title} 담기`} onClick={() => addItem(stage, title)}>
                      {texts.has(title) ? "담음" : "담기"}
                    </Button>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        );
      })}
    </ol>
  );
}

function Notices({ data, path }: { data: Data; path: number }) {
  const [all, setAll] = useState(false);
  const today = todayOf();
  const list = data.NOTICES.filter(([p, , , opens, closes]) => (p === path || p === data.COMMON_PATH) && (isDay(closes) ? closes >= today : opens >= today))
    .map((n) => ({ n, day: isDay(n[3]) && n[3] > today ? n[3] : n[4], open: !(isDay(n[3]) && n[3] > today) }))
    .sort((a, b) => a.day.localeCompare(b.day));
  const shown = all ? list : list.slice(0, NEAR);
  return (
    <Panel title="가까운 접수 일정" meta={`${data.CHECKED} 확인`} className="noprint">
      {list.length === 0 ? (
        <Empty title="남은 일정 없음">
          <p>확인한 뒤에 나온 공고는 기관 홈페이지에서 봅니다.</p>
        </Empty>
      ) : (
        <ul className="af-notices">
          {shown.map(({ n: [, org, title, opens, closes, more, url], day, open }) => (
            <li key={org + title}>
              <b className={open && daysBetween(today, day) <= 7 ? "is-soon" : undefined}>
                {open ? "마감" : "시작"} {rangeText({ from: day, to: day })}
              </b>
              <span>
                <a href={url} target="_blank" rel="noreferrer">
                  {org} {title}
                </a>
                <small>{[isDay(opens) && isDay(closes) && `접수 ${opens} ~ ${closes}`, more].filter(Boolean).join(" · ")}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
      {list.length > NEAR && (
        <Button size="sm" expanded={all} onClick={() => setAll(!all)}>
          {all ? "접기" : `모두 보기 (${list.length}개)`}
        </Button>
      )}
    </Panel>
  );
}

function Criteria({ data, path }: { data: Data; path: number }) {
  const list = data.CRITERIA.filter((c) => c[0] === path || c[0] === data.COMMON_PATH);
  const topics = [...new Set(list.map((c) => c[2]))].sort((a, b) => list.filter((c) => c[2] === b).length - list.filter((c) => c[2] === a).length);
  return (
    <Panel title="기관별 기준" meta={`${list.length}개 · ${data.CHECKED} 확인`} lead="공고와 시험 안내에 적힌 기준입니다. 해마다 바뀌므로 지원하기 전에 원문을 봅니다." className="noprint">
      {topics.map((t) => {
        const rows = list.filter((c) => c[2] === t);
        return (
          <details key={t} className="af-more">
            <summary>
              {t} {rows.length}개
              <Icon name="down" />
            </summary>
            <ul className="af-crit">
              {rows.map(([, org, , who, text, year, url], i) => (
                <li key={i}>
                  <a href={url} target="_blank" rel="noreferrer">
                    {org}
                  </a>
                  <small>{[year, who].filter(Boolean).join(" · ")}</small>
                  <p>{text}</p>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </Panel>
  );
}

export function After() {
  const app = useApp();
  const plan = useAfter();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [ask, setAsk] = useState(0);
  // 진로 자료는 커서 이 화면을 열 때만 받는다
  useEffect(() => {
    let live = true;
    setFailed(false);
    import("../data/careerPlan").then(
      (m) => live && setData(m),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [ask]);
  const now = stageOf(app.saved.current);
  const done = useMemo(() => plan.items.filter((i) => i.done).length, [plan.items]);

  if (!data)
    return (
      <Panel>
        {failed ? (
          <Empty title="진로 자료를 받지 못했습니다">
            <Button onClick={() => setAsk(ask + 1)}>다시 받기</Button>
          </Empty>
        ) : (
          <p className="text" role="status">
            진로 자료를 받는 중입니다.
          </p>
        )}
      </Panel>
    );
  const { path } = plan;
  return (
    <>
      <PageTools>
        {plan.items.length > 0 && (
          <p className="pg__fact">
            내 계획 <b>{plan.items.length}</b>개<span>완료 {done}개</span>
          </p>
        )}
      </PageTools>
      <Panel title="희망 진로" lead={path === null ? "진로를 고르면 지금부터 졸업 후 5년까지 준비할 것을 보여 드립니다." : "진로를 바꿔도 적어 둔 계획은 남습니다."}>
        <div className="af-paths" role="group" aria-label="희망 진로">
          {data.PATHS.map((name, i) => (
            <button key={name} type="button" aria-pressed={i === path} onClick={() => setPath(i)}>
              {name}
            </button>
          ))}
        </div>
      </Panel>
      {path !== null && (
        <>
          <Panel title={`${data.PATHS[path]} 단계별 계획`} lead="추천 준비에서 담거나 직접 적습니다. 끝낸 것은 체크합니다.">
            <Stages key={path} data={data} path={path} now={now} />
          </Panel>
          <Notices data={data} path={path} />
          <Criteria data={data} path={path} />
          <Note>합격을 보장하는 기준이 아닙니다. 기관과 기업, 대학원, 시험 주관사가 공개한 자료를 {data.CHECKED}에 읽고 짧게 옮겼습니다.</Note>
        </>
      )}
    </>
  );
}
