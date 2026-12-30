// 로드맵 비교의 앞부분. 내 계획에 모자라는 요건과 할 일을 먼저 말하고, 바로 아래에서 그 요건을 채우는 상대의 과목을 담는다.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { App } from "../state/store";
import { Icon } from "../ui/icons";
import { Button, CatTag, countsAs, Note, Panel } from "../ui/kit";
import { CourseName } from "../ui/words";
import { addAfterNow, Dots, figureOf, fits, fitsByFree, headline, longTerm, shortTerm, useQuick, type NeedRow, type Pick } from "./peers-data";

/** 담으면 좋은 과목을 처음에 보이는 수 */
const FIRST_PICKS = 5;

/** 지금 학기 뒤에 담을 학기가 있는지 */
const hasRoom = (app: App) => app.termCount - 1 > app.current;
const noRoom = (app: App) => `지금 학기 뒤에 남은 학기가 없습니다. ${app.early ? "조기졸업 계획을 빼면" : "학업계획에서 초과학기를 추가하면"} 담을 수 있습니다.`;

/** 제목 줄만 남기고 접어 두는 판. 종이에는 펼친 것만 찍는다 */
export function Fold({ title, meta, id, open, onToggle, className = "", children }: { title: string; meta?: ReactNode; id: string; open: boolean; onToggle: () => void; className?: string; children: ReactNode }) {
  return (
    <Panel
      title={title}
      meta={meta}
      className={open ? className : "pr-shut"}
      aside={
        <Button size="sm" expanded={open} controls={id} label={`${title} ${open ? "접기" : "펼치기"}`} className="pr-fold" onClick={onToggle}>
          {open ? "접기" : "펼치기"}
          <Icon name="down" />
        </Button>
      }
    >
      <div id={id} className="pr-fold__in" hidden={!open}>
        {open && children}
      </div>
    </Panel>
  );
}

/* ───────── 결론 ───────── */

type Figure = { total: number; need: number };
const have = (it: Figure) => `${it.total} / ${it.need}`;
/** 모자란 요건을 채우고 아직 담지 않은 과목인지 */
const toFill = (p: Pick) => p.at === undefined && p.list === "need" && !!p.fill;
/** 요건을 채우는 과목이 있어도 남은 학기의 신청 한도가 차서 담지 못할 때 할 일. 자유 선택을 줄여도 졸업학점은 채워지지 않으므로 그때는 학기를 늘린다 */
function whenFull(app: App, picks: Pick[]): string {
  const swap = picks.filter((p) => p.fill!.row !== "total");
  if (swap.some((p) => fitsByFree(app, p.course))) return "학업계획에서 자유 선택을 줄인 뒤 담기";
  return `학업계획에서 ${swap.length > 0 ? "다른 과목과 바꾸거나 " : ""}${app.early ? "조기졸업 계획 빼기" : "초과학기 추가하기"}`;
}

/** 숫자가 없는 칸 */
function None({ text }: { text: string }) {
  return (
    <>
      <span aria-hidden="true">–</span>
      <span className="sr">{text}</span>
    </>
  );
}

/** 모자라는 요건마다 한 줄. 이 화면에서 채운 줄은 사라지지 않고 「채움」이 된다 */
function Gaps({ rows, picks, theirs }: { rows: NeedRow[]; picks: Pick[]; theirs: (row: NeedRow) => Figure | null }) {
  return (
    <table className={`pr-gap ${rows.length > 3 ? "is-long" : ""}`}>
      <caption className="sr">모자라는 졸업요건과 상대가 담은 학점</caption>
      <thead>
        <tr>
          <th scope="col">요건</th>
          <th scope="col">내 계획</th>
          <th scope="col">상대</th>
          <th scope="col">채울 과목</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const other = theirs(r);
          return (
            <tr key={r.key}>
              <th scope="row">
                {r.short ? (
                  <>
                    <span className="only-w">{r.label}</span>
                    <span className="only-n">{r.short}</span>
                  </>
                ) : (
                  r.label
                )}
                {(r.note || r.within) && <small className={r.note ? undefined : "only-w"}>{r.note ?? r.within}</small>}
              </th>
              <td className={r.open ? "is-lack" : undefined}>{have(figureOf(r.items))}</td>
              <td>{other ? have(other) : <None text="견주지 않음" />}</td>
              <td>
                {r.items[0]!.pickTrack ? (
                  "트랙 미정"
                ) : r.open ? (
                  `${picks.filter((p) => toFill(p) && p.fill!.row === r.key).length}개`
                ) : (
                  <span className="pr-gap__ok">
                    <Icon name="check" />
                    채움
                  </span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** 맨 위의 판. 큰 글 한 줄과 할 일, 모자라는 요건 */
export function Lead({ app, vs, rows, picks, theirs }: { app: App; /** 누구와 견주는지 */ vs: string[]; rows: NeedRow[]; picks: Pick[]; theirs: (row: NeedRow) => Figure | null }) {
  const id = useId();
  // 처음에 모자라던 줄은 채운 뒤에도 남긴다. 줄이 사라지면 아래의 버튼이 손가락 밑에서 움직인다
  const [first] = useState(() => new Set(rows.filter((r) => r.open).map((r) => r.key)));
  const open = rows.filter((r) => r.open);
  const shown = rows.filter((r) => r.open || first.has(r.key));
  const [before, strong, after] = headline(rows);
  const fills = picks.filter(toFill);
  const left = picks.filter((p) => p.at === undefined);
  const added = picks.some((p) => p.at !== undefined);
  /** 알리는 말, 할 일, 할 일을 하러 가는 버튼 */
  const next: { say?: string; todo?: string; links?: ReactNode } =
    open.length === 0
      ? { say: `지금 계획으로 교과 졸업요건을 모두 채웁니다.${left.length === 0 ? " 상대에게서 더 담을 과목은 없습니다." : left.some((p) => fits(app, p.course)) ? " 과목을 더 담는 것은 선택입니다." : ""}` }
      : !hasRoom(app)
        ? {
            say: noRoom(app),
            links: (
              <Button icon="plan" href="#/plan">
                학업계획
              </Button>
            ),
          }
        : fills.some((p) => fits(app, p.course))
          ? { todo: `요건을 채우는 상대의 과목 ${fills.length === 1 ? "1개 담기" : `${fills.length}개에서 골라 담기`}` }
          : fills.length > 0
            ? {
                say: `요건을 채우는 상대의 과목이 ${added ? "더 " : ""}${fills.length}개 있지만 담으면 남은 학기의 신청 한도를 넘습니다.`,
                todo: whenFull(app, fills),
                links: (
                  <Button variant="pri" icon="plan" href="#/plan">
                    학업계획
                  </Button>
                ),
              }
            : open.every((r) => r.items[0]!.pickTrack)
              ? {
                  todo: `${app.student.track1 ? "제2트랙" : "트랙"} 고르기`,
                  links: (
                    <Button variant="pri" icon="compare" href="#/compare">
                      트랙 비교
                    </Button>
                  ),
                }
              : {
                  say: `상대가 담은 과목에는 이 요건을 채울 과목이 ${added ? "더 " : ""}없습니다.`,
                  todo: "자동 설계나 학업계획에서 담기",
                  links: (
                    <>
                      <Button variant="pri" icon="route" href="#/auto">
                        자동 설계
                      </Button>
                      <Button icon="plan" href="#/plan">
                        학업계획
                      </Button>
                    </>
                  ),
                };

  return (
    <section className="panel pr-cmp pr-ans" aria-labelledby={id}>
      <div className="pr-ans__say">
        <p className="pr-ans__vs">
          <i className="pr-b--you" aria-hidden="true" />
          상대 <Dots parts={vs} />
        </p>
        <h2 id={id} className={open.length === 0 ? "is-ok" : undefined}>
          {open.length === 0 && <Icon name="check" />}
          <span>
            {before}
            {strong && <b>{strong}</b>}
            {after}
          </span>
        </h2>
        {next.say && <p className="pr-ans__do">{next.say}</p>}
        {next.todo && (
          <p className="pr-ans__do">
            <b>할 일</b> {next.todo}
          </p>
        )}
        {next.links && <div className="pr-ans__btns">{next.links}</div>}
      </div>
      {shown.length > 0 && <Gaps rows={shown} picks={picks} theirs={theirs} />}
    </section>
  );
}

/* ───────── 담으면 좋은 과목 ───────── */

/** 과목 줄과 담기, 되돌리기. 「담으면 좋은 과목」과 「더 담을 수 있는 과목」이 같이 쓴다 */
function PickList({ app, picks, now, onAdd, first = Infinity }: { app: App; picks: Pick[]; /** 지금의 결론 */ now: string; onAdd: (pick: Pick) => void; first?: number }) {
  const [all, setAll] = useState(false);
  const [why, setWhy] = useState<Record<string, string>>({});
  const [said, setSaid] = useState<{ text: string; changed: boolean }>();
  const shown = all ? picks : picks.slice(0, first);
  const listRef = useRef<HTMLUListElement>(null);
  const quick = useQuick();
  const room = hasRoom(app);
  // 「더 보기」는 누르면 사라지므로 새로 나온 첫 과목으로 초점을 옮긴다. 담을 수 없는 과목에는 버튼이 없어 줄로 간다
  useEffect(() => {
    const row = all && listRef.current?.children[first];
    if (row) (row.querySelector<HTMLElement>(".btn") ?? (row as HTMLElement)).focus();
  }, [all, first]);

  const add = (p: Pick) => {
    if (quick(p.key)) return;
    const result = addAfterNow(app, p);
    if ("why" in result) {
      setWhy({ ...why, [p.key]: result.why });
      setSaid({ text: `${p.course.name} 담지 못함. ${result.why}`, changed: false });
      return;
    }
    const { [p.key]: _, ...rest } = why;
    setWhy(rest);
    onAdd(p);
    setSaid({ text: `${p.course.name} ${longTerm(result.semester)}에 담음.`, changed: true });
  };
  const undo = (p: Pick, at: number) => {
    if (quick(p.key)) return;
    app.removeCourse(at, p.course.id);
    setSaid({ text: `${p.course.name} 담기 되돌림.`, changed: true });
  };

  return (
    <>
      <ul className="pr-picks" ref={listRef}>
        {shown.map((p) => {
          const { at, course: c } = p;
          const as = countsAs(c);
          const need = p.list === "need" && p.fill;
          const can = fits(app, c);
          const facts = [
            // 채우는 학점이 과목의 학점과 다르거나 채우는 요건이 없으면 과목의 학점을 따로 적는다
            ...(need && need.text.endsWith(` ${c.credits}학점`) ? [] : [`${c.credits}학점`]),
            ...(need || as === c.category ? [] : [as.replace("선택필수교양 · ", "").replace(` ${c.category}`, "")]),
            `상대 ${shortTerm(p.theirs)}`,
            ...(c.term ? [`${c.term}학기 개설`] : []),
            ...(p.never ? ["남은 학기에 열리지 않음"] : room && !can ? ["신청 한도 초과"] : []),
          ];
          return (
            <li key={p.key} tabIndex={-1}>
              <CatTag category={c.category} short />
              <p className="pr-picks__name">
                <b>
                  <CourseName name={c.name} />
                </b>
                {need && <span className="pr-picks__for">{need.text} 채움</span>}
                {/* 담은 뒤에도 줄의 높이가 그대로여야 아래의 버튼이 움직이지 않는다 */}
                {at !== undefined ? (
                  <span className="pr-picks__ok">
                    <Icon name="check" />
                    {longTerm(at)}에 담음
                  </span>
                ) : (
                  <small>
                    <Dots parts={facts} />
                  </small>
                )}
              </p>
              {/* 두 버튼을 같은 자리에 두어 누른 뒤에도 초점이 남는다 */}
              {at !== undefined ? (
                <Button size="sm" label={`${c.name} 담기 되돌리기`} onClick={() => undo(p, at)}>
                  되돌리기
                </Button>
              ) : (
                can && (
                  <Button size="sm" variant="soft" icon="add" label={`${c.name} 내 계획에 담기`} onClick={() => add(p)}>
                    <span>
                      <span className="only-w">내 계획에 </span>담기
                    </span>
                  </Button>
                )
              )}
              {why[p.key] && at === undefined && <p className="pr-picks__why">{why[p.key]}</p>}
            </li>
          );
        })}
      </ul>
      {/* 위의 결론이 화면 밖에 있어도 바뀐 숫자를 듣게 함께 읽는다 */}
      <p className="sr" role="status">
        {said && `${said.text}${said.changed ? ` ${now}` : ""}`}
      </p>
      {(picks.length > shown.length || picks.some((p) => p.at !== undefined)) && (
        <div className="pr-more">
          {picks.length > shown.length && (
            <Button onClick={() => setAll(true)}>
              {picks.length - shown.length}개 더 보기
              <Icon name="down" />
            </Button>
          )}
          {picks.some((p) => p.at !== undefined) && (
            <Button icon="plan" href="#/plan">
              학업계획에서 확인
            </Button>
          )}
        </div>
      )}
    </>
  );
}

/** 모자란 요건을 채우는 과목과, 이미 채운 요건이라 접어 두는 과목 */
export function Picks({ app, picks, rows, onAdd }: { app: App; picks: Pick[]; rows: NeedRow[]; onAdd: (pick: Pick) => void }) {
  const [more, setMore] = useState(false);
  const need = picks.filter((p) => p.list === "need");
  const rest = picks.filter((p) => p.list === "more");
  const now = headline(rows).join("");
  return (
    <>
      {need.length > 0 && (
        <Panel title="내 계획에 담으면 좋은 과목">
          <PickList app={app} picks={need} now={now} onAdd={onAdd} first={FIRST_PICKS} />
        </Panel>
      )}
      {rest.length > 0 && (
        <Fold title={rest.some((p) => p.at !== undefined || fits(app, p.course)) ? "더 담을 수 있는 과목" : "지금은 담을 수 없는 과목"} meta={`${rest.filter((p) => p.at === undefined).length}개`} id="pr-rest" open={more} onToggle={() => setMore(!more)}>
          <PickList app={app} picks={rest} now={now} onAdd={onAdd} />
          {/* 모자라는 요건이 있으면 맨 위에 이미 적혀 있다 */}
          {!hasRoom(app) && !rows.some((r) => r.open) && <Note>{noRoom(app)}</Note>}
        </Fold>
      )}
    </>
  );
}
