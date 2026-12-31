// 학기 일정. 입학에서 졸업까지를 달력 학기마다 한 칸으로 놓고 휴학, 교환학생, 학점교류, 계절학기, 초과학기, 조기졸업을 넣고 고친다.
// 휴학은 실제로 쉬는 칸을 차지한다. 그래서 뒤 학기가 밀린 만큼과 엇학기가 칸의 자리로 보인다.
// 규정에 걸리는 일정도 막지 않고 알리기만 한다 (lib/termRules).
import "./term-schedule.css";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { eventIn } from "../lib/calendar";
import { useCalendar } from "../lib/calendarStore";
import { requirementItems, TERM_STATE_LABEL, verdictCounts } from "../lib/chartData";
import { planView, REGULAR, type PlanView } from "../lib/planView";
import { AWAY_LABEL, cutByEarly, EARLY_AT, emptyTerm, idsOf, isAbroad, isFilled, isOwn, PLACE_MAX, REST_KINDS, REST_LABEL, REST_PICK, restParts, SEASON_MAX, seasonName, type Away, type AwayKind, type Rest, type RestKind, type SemesterPlan, withEarly } from "../lib/termPlan";
import { REQ } from "../lib/requirements";
import { isFreshman, type SchoolKept } from "../lib/schoolLink";
import { AWAY_MAX, EARLY_SEASONS, RULES, scheduleIssues, seasonCount, type Issue } from "../lib/termRules";
import { calFrom, calIndex, MAX_EXTRA, upcomingCalendar, type App } from "../state/store";
import { TableView } from "../ui/charts";
import { Icon, type IconName } from "../ui/icons";
import { TermDialog } from "../ui/TermDialog";
import { Note, Panel, Stat, useNarrow, usePrinting } from "../ui/kit";
import { periodText } from "./Calendar";

/** 곧 열리는 달력 학기 */
const soon = () => calIndex(upcomingCalendar());

type Kind = "rest" | AwayKind | "season" | "extra" | "early";
const KINDS: { kind: Kind; name: string; hint: string; icon: IconName }[] = [
  { kind: "rest", name: "휴학", hint: "쉬는 학기", icon: "pause" },
  { kind: "exchange", name: "교환학생", hint: "해외 대학", icon: "plane" },
  { kind: "domestic", name: "학점교류", hint: "국내 대학", icon: "school" },
  { kind: "season", name: "계절학기", hint: "여름·겨울 방학", icon: "sun" },
  { kind: "extra", name: "초과학기", hint: `${MAX_EXTRA}개까지`, icon: "add" },
  { kind: "early", name: "조기졸업", hint: "7학기에 졸업", icon: "cap" },
];
const kindOf = (kind: Kind) => KINDS.find((k) => k.kind === kind)!;

/* ───────── 달력과 졸업 달 ───────── */

const calText = (n: number) => {
  const c = calFrom(n);
  return `${c.year}년 ${c.term}학기`;
};
const upTo = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/** 일정을 바꾼 계획을 저장하지 않고 센다. now는 지금 학기의 달력이고 없으면 그대로다 */
const viewOf = (app: App, plans: SemesterPlan[], now?: number): PlanView =>
  planView({ student: app.student, byId: app.byId, plans, current: app.current, anchor: now === undefined ? app.saved.anchor : calFrom(now) });

interface End {
  /** 요건을 다 채운 계획인지. 학업계획의 요약 카드가 「졸업 예정」을 적는 조건과 같다 */
  met: boolean;
  label: string;
  month: string;
  basis: string;
}
/** 요건을 다 채웠으면 졸업하는 학기, 아니면 계획의 마지막 학기를 마치는 달 */
function endOf(view: PlanView): End {
  const { lack } = verdictCounts(requirementItems(view));
  const met = lack === 0;
  const at = met ? view.gradAt : view.termCount - 1;
  const name = view.labelOf(at);
  const last = view.labelOf(view.lastPlanned);
  return {
    met,
    label: met ? "졸업 예정" : `${name}까지 마치면`,
    month: view.gradOf(at),
    basis: !met ? `졸업요건 미충족 ${lack}건` : view.early ? `조기졸업 · ${name}까지 ${at + 1}학기` : view.lastPlanned < at ? `요건은 ${last}에 충족. 졸업은 ${at + 1}학기 등록 뒤` : `과목을 담은 마지막 학기(${name}) 기준`,
  };
}

/** 실제로 다니는 학기에 열리지 않는 과목 수. 휴학을 한 학기만 넣으면 뒤 과목의 개설 학기가 모두 어긋난다 */
const closedCount = (view: PlanView) =>
  view.plans.reduce((acc, _, i) => acc + (i < view.current ? 0 : view.mainOf(i).filter((c) => c.term && c.term !== view.calOf(i).term).length), 0);

/** 두 학기 가는 교환학생처럼 같은 알림이 이어지면 한 줄로 묶는다 */
function groupIssues(view: PlanView, issues: Issue[]): { text: string; where: string }[] {
  const out = new Map<string, string[]>();
  for (const { text, semester } of issues) out.set(text, [...(out.get(text) ?? []), view.labelOf(semester)]);
  return [...out].map(([text, at]) => ({ text, where: [...new Set(at)].join(", ") }));
}

function Issues({ items }: { items: { text: string; where: string }[] }) {
  return (
    <ul className="ts-issues">
      {items.map((it) => (
        <li key={it.text}>
          <Icon name="alert" />
          <span>
            <b>{it.where}</b> {it.text}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ───────── 흐름 ───────── */

interface Cell {
  at: number;
  /** 달력 학기 (연도 × 2 + 학기 - 1) */
  slot: number;
  span: 1 | 2;
  /** 휴학 한 가지와 시작하는 달력 학기 */
  rest?: { n: number; kind: RestKind; from: number };
  /** 해를 넘겨 이어지는 휴학 */
  more?: boolean;
}

/** 해마다 한 묶음. 한 해에 1학기와 2학기 두 자리가 있다 */
function flowOf(app: App): { year: number; cells: Cell[] }[] {
  const cells: Cell[] = [];
  app.plans.slice(0, app.termCount).forEach((p, at) => {
    const slot = calIndex(app.calOf(at));
    let from = slot - (p.rest?.n ?? 0);
    for (const part of p.rest && at > 0 ? restParts(p.rest) : []) {
      for (let s = from; s < from + part.n; s++) {
        const last = cells[cells.length - 1];
        if (s > from && s % 2 === 1 && last) last.span = 2;
        else cells.push({ at, slot: s, span: 1, rest: { ...part, from }, more: s > from });
      }
      from += part.n;
    }
    cells.push({ at, slot, span: 1 });
  });
  const years = new Map<number, Cell[]>();
  for (const c of cells) years.set(Math.floor(c.slot / 2), [...(years.get(Math.floor(c.slot / 2)) ?? []), c]);
  return [...years].map(([year, list]) => ({ year, cells: list }));
}

/** 창을 여는 값. at은 미리 골라 둘 학기, edit면 그 학기의 일정을 고친다 */
interface Form {
  kind: Kind | null;
  at?: number;
  edit?: boolean;
}
type Said = { text: string; detail?: string; auto?: boolean; kept?: boolean };

export function Schedule({ app }: { app: App }) {
  const printing = usePrinting();
  const narrow = useNarrow() && !printing;
  const { plans, current, labelOf, student } = app;
  const [form, setForm] = useState<Form | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const [pastOpen, setPastOpen] = useState(false);
  /** 다닌 학기를 고치는 창 */
  const [terms, setTerms] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const addBtn = useRef<HTMLButtonElement>(null);
  const flowId = useId();

  const years = useMemo(() => flowOf(app), [app]);
  const end = useMemo(() => endOf(app), [app]);
  const issues = useMemo(() => scheduleIssues(app, soon()), [app]);
  const off = plans.findIndex((_, i) => app.offbeat(i));
  const offNow = plans.findIndex((_, i) => i >= current && app.offbeat(i));
  const none = off < 0 && plans.length <= REGULAR && !app.early && !plans.some((p, i) => (i > 0 && p.rest) || p.away || p.season);

  // 핸드폰에서는 지난 해를 접어 둔다
  const nowYear = app.calOf(current).year;
  const past = narrow ? years.filter((y) => y.year < nowYear) : [];
  const shown = past.length > 1 && !pastOpen ? years.slice(past.length) : years;

  const open = (next: Form, from: HTMLElement) => {
    opener.current = from;
    setSaid(null);
    setForm(next);
  };
  // 첫 일정을 넣으면 위에 그래프 카드가 새로 생겨 알림이 화면 밖으로 밀린다. 그래프는 폭을 잰 뒤에 키가 정해져서 그다음에 옮긴다
  const saidBox = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!said) return;
    const timer = window.setTimeout(() => saidBox.current?.scrollIntoView({ block: "center" }), 80);
    return () => window.clearTimeout(timer);
  }, [said]);
  const close = () => {
    setForm(null);
    // 지우거나 옮긴 일정은 누른 칸이 없어진다
    (opener.current?.isConnected ? opener.current : addBtn.current)?.focus({ preventScroll: true });
  };

  // 학번의 입학년도와 1-1의 연도가 다르면 지난 휴학을 아직 넣지 않은 것일 수 있다. 까닭은 단정하지 않는다
  const first = calIndex(app.calOf(0));
  const gap = first - student.entryYear * 2;
  const odd = gap > 0 ? current > 0 : gap < 0 && plans.some((p, i) => i > 0 && i <= current && p.rest);

  return (
    <Panel
      title="학기 일정"
      className="ts"
      aside={
        <button ref={addBtn} type="button" className="btn btn--sm btn--soft" aria-haspopup="dialog" onClick={(e) => open({ kind: null }, e.currentTarget)}>
          <Icon name="add" />
          일정 추가
        </button>
      }
    >
      <p ref={saidBox} className="said ts-said" role="status">
        {said && (
          <>
            <b>{said.text}</b>
            {said.detail && <span>{said.detail}</span>}
            {(said.auto || said.kept) && (
              <span className="ts-said__go">
                {said.auto && <a href="#/auto">자동 설계</a>}
                {said.kept && <a href="#/me">내 정보에서 복원</a>}
              </span>
            )}
          </>
        )}
      </p>

      {/* 핸드폰에서 일정이 없으면 두 칸으로 줄여 과목 배치를 아래로 밀지 않는다 */}
      {none && narrow ? (
        <div className="stats ts-short">
          <Stat label="지금 학기" value={labelOf(current)} sub={calText(calIndex(app.calOf(current)))} />
          <Stat label={end.label} value={end.month} sub={end.basis} />
        </div>
      ) : (
        <>
          {past.length > 1 && (
            <button type="button" className="tv__btn ts-past" aria-expanded={pastOpen} aria-controls={flowId} onClick={() => setPastOpen(!pastOpen)}>
              지난 학기 ({past[0]!.year}~{past[past.length - 1]!.year}년)
              <Icon name="down" />
            </button>
          )}
          <ol className="ts-flow" id={flowId}>
            {shown.map((y) => (
              <li key={y.year} className="ts-yr">
                <h3>{y.year}년</h3>
                <ul className="ts-cells">
                  {y.cells.map((c) => (
                    <FlowCell key={`${c.at}${c.rest ? `r${c.slot}` : ""}`} app={app} c={c} off={c.at === off} warn={issues.some((x) => x.semester === c.at)} onOpen={open} />
                  ))}
                </ul>
              </li>
            ))}
            <li className="ts-end">
              <h3>
                <Icon name="flag" />
                {end.label}
              </h3>
              <p>
                <b>{end.month}</b>
                <small>{end.basis}</small>
                {app.early && (
                  <button type="button" className="btn btn--sm ts-early noprint" aria-haspopup="dialog" onClick={(e) => open({ kind: "early", at: EARLY_AT, edit: true }, e.currentTarget)}>
                    <Icon name="cap" />
                    조기졸업 조건
                    {issues.some((x) => x.semester === EARLY_AT) && <span className="sr"> 규정 확인</span>}
                  </button>
                )}
              </p>
            </li>
          </ol>
        </>
      )}

      {issues.length > 0 && <Issues items={groupIssues(app, issues)} />}
      {odd && (
        <div className="ts-odd">
          <p>
            {gap > 0
              ? `1-1이 ${calText(first)}로 계산됩니다. ${student.entryYear}년 1학기부터 다녔다면 다닌 학기를 고칩니다.`
              : `1-1이 입학년도보다 앞선 ${calText(first)}로 계산됩니다. 휴학과 지금 학기를 확인하시기 바랍니다.`}
          </p>
          <button type="button" className="btn btn--sm" aria-haspopup="dialog" onClick={() => setTerms(true)}>
            다닌 학기 고치기
          </button>
        </div>
      )}
      {offNow >= 0 && <Note>{labelOf(offNow)}부터 엇학기입니다. 과목은 실제로 다니는 학기에 열리는 것만 담을 수 있습니다.</Note>}

      <div className="ts-rules noprint">
        <TableView label="학교 규정">
          <dl>
            {RULES.map((r) => (
              <div key={r.topic}>
                <dt>{r.topic}</dt>
                <dd>
                  {r.text}
                  <a href={r.url} target="_blank" rel="noreferrer">
                    {r.source}
                    <Icon name="external" />
                    <span className="sr"> 새 창</span>
                  </a>
                </dd>
              </div>
            ))}
          </dl>
          <Note>2026-12-31에 확인한 규정입니다. 신청 전에 학교 안내를 다시 확인하시기 바랍니다.</Note>
        </TableView>
      </div>

      {terms && <TermDialog onClose={() => setTerms(false)} />}
      {form && (
        <Editor
          app={app}
          form={form}
          onSaid={(next, at) => {
            setSaid(next);
            // 지난 학기에 넣은 것이 접힌 채로 있지 않게 한다
            if (at <= current) setPastOpen(true);
          }}
          onClose={close}
        />
      )}
    </Panel>
  );
}

function FlowCell({ app, c, off, warn, onOpen }: { app: App; c: Cell; off: boolean; warn: boolean; onOpen: (form: Form, from: HTMLElement) => void }) {
  const p = app.plans[c.at]!;
  const { term } = calFrom(c.slot);
  const col = { gridColumn: `${term} / span ${c.span}`, gridRow: 1 };
  const alert = warn && (
    <span className="ts-warn">
      <Icon name="alert" />
      <span className="sr">규정 확인</span>
    </span>
  );
  if (c.rest) {
    return (
      <li className="ts-cell is-rest" style={col}>
        <b>
          <Icon name="pause" />
          {REST_LABEL[c.rest.kind]}
        </b>
        <span>
          {!c.more && c.rest.n > c.span ? (
            <>
              {term}학기부터 <span className="ts-cr">{c.rest.n}개 학기</span>
            </>
          ) : c.span === 2 ? (
            "1·2학기"
          ) : (
            `${term}학기`
          )}
          {!p.away && !c.more && alert}
        </span>
        <button type="button" aria-haspopup="dialog" aria-label={`${REST_LABEL[c.rest.kind]} ${calText(c.rest.from)}부터 ${c.rest.n}개 학기, 수정`} onClick={(e) => onOpen({ kind: "rest", at: c.at, edit: true }, e.currentTarget)} />
      </li>
    );
  }
  const extra = c.at >= REGULAR;
  const state = c.at < app.current ? "done" : c.at === app.current ? "now" : "plan";
  const edit: Kind | null = p.away ? p.away.kind : extra ? "extra" : null;
  const name = app.labelOf(c.at);
  const season = p.season && app.creditsOf(c.at) - app.loadOf(c.at);
  return (
    <>
      <li className={`ts-cell is-${state} ${extra ? "is-extra" : ""}`} style={col}>
        <b>{extra ? `초과${c.at - REGULAR + 1}` : name}</b>
        <small>{term}학기</small>
        <span>
          {extra ? "초과학기" : TERM_STATE_LABEL[state]}
          {off && <em>엇학기</em>}
          {p.away && alert}
        </span>
        {p.away && (
          <span className="ts-away">
            <Icon name={kindOf(p.away.kind).icon} />
            <span>
              {AWAY_LABEL[p.away.kind]} <span className="ts-cr">{p.away.credits}학점</span>
            </span>
            {p.away.place && <i>{p.away.place}</i>}
          </span>
        )}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={`${name} ${calText(c.slot)}, ${edit ? `${kindOf(edit).name} 수정` : "일정 추가"}`}
          onClick={(e) => onOpen(edit ? { kind: edit, at: c.at, edit: true } : { kind: null, at: c.at }, e.currentTarget)}
        />
      </li>
      {p.season && (
        <li className={`ts-season ${state === "done" ? "is-done" : ""}`} style={{ gridColumn: term, gridRow: 2 }}>
          <Icon name="sun" />
          <span>
            {seasonName(term)} <span className="ts-cr">{season ? `${season}학점` : "학점 미정"}</span>
          </span>
          <button type="button" aria-haspopup="dialog" aria-label={`${calFrom(c.slot).year}년 ${seasonName(term)}, 수정`} onClick={(e) => onOpen({ kind: "season", at: c.at, edit: true }, e.currentTarget)} />
        </li>
      )}
    </>
  );
}

/* ───────── 휴학 자리 ───────── */

/** 휴학을 넣을 수 있는 자리. 같은 학기 앞이라도 이미 쉰 것과 앞으로 쉴 것은 지금 학기의 달력이 달라진다 */
interface Spot {
  key: string;
  at: number;
  start: number;
  /** 넣은 뒤 지금 학기의 달력 */
  now: number;
  past: boolean;
}

/**
 * 휴학을 넣을 자리들과 고치던 휴학을 뺀 계획.
 * 지금 학기의 달력(anchor)은 학생이 정한 사실이다. 지난 휴학은 그 앞 학기를 앞으로 당기고, 앞으로의 휴학은 뒤 학기를 민다.
 * 지금 학기부터 쉬면 지금 학기의 달력이 쉬는 만큼 밀린다. 달력을 정하지 않은 옛 저장 자료는 입학년도에서 세므로 늘 뒤로 밀린다.
 */
function restSpots(app: App, n: number, old?: { at: number; rest: Rest }): { plans: SemesterPlan[]; now: number; spots: Spot[] } {
  const { current } = app;
  const pinned = !!app.saved.anchor;
  const plans = old ? app.plans.map((p, i) => (i === old.at ? { ...p, rest: undefined } : p)) : app.plans;
  const was = calIndex(app.calOf(current));
  // 고치는 휴학이 아직 시작하지 않았으면 빼는 만큼 지금 학기를 되돌린다
  const ahead = !!old && old.at === current && was - old.rest.n >= soon();
  const now = pinned ? was - (ahead ? old!.rest.n : 0) : calIndex(viewOf(app, plans).calOf(current));
  const base = viewOf(app, plans, now);
  const spots: Spot[] = [];
  for (let at = 1; at < app.termCount; at++) {
    if (plans[at]?.rest) continue;
    const open = calIndex(base.calOf(at));
    if (pinned && at <= current) spots.push({ key: `p${at}`, at, start: open - n, now, past: true });
    // 지금까지 쉬고 있는 휴학을 늘릴 때: 시작은 그대로 두고 복학을 미룬다
    if (pinned && old && at === current && old.at === at && !ahead && old.rest.n !== n) spots.push({ key: "keep", at, start: now - old.rest.n, now: now - old.rest.n + n, past: true });
    if (!pinned || at >= current) spots.push({ key: `n${at}`, at, start: open, now: at <= current ? now + n : now, past: at < current });
  }
  return { plans, now, spots };
}

/* ───────── 창 ───────── */

/** 같은 곳으로 이어서 가는 학기들. 두 학기 교환학생을 한 번에 고친다 */
function runOf(plans: SemesterPlan[], at: number): number[] {
  const a = plans[at]?.away;
  const same = (i: number) => {
    const b = plans[i]?.away;
    return !!a && !!b && a.kind === b.kind && a.credits === b.credits && (a.place ?? "") === (b.place ?? "");
  };
  let from = at;
  let to = at;
  while (same(from - 1)) from -= 1;
  while (same(to + 1)) to += 1;
  return upTo(from, to);
}

/** 조기졸업 조건. 계획에서 셀 수 있는 것은 세어 적고 성적처럼 앱이 모르는 것은 학생이 확인하게 둔다 */
function EarlyChecks({ view, school }: { view: PlanView; school?: SchoolKept }) {
  const { lack } = verdictCounts(requirementItems(view));
  const seasons = seasonCount(view.plans);
  // 학교 시스템에서 옮긴 값이 있으면 그것으로 확인한다
  const { gpa, failed, admission } = school?.record ?? {};
  const have = school?.points?.recognized;
  const check = { text: "직접 확인" };
  const rows: { name: string; ok?: boolean; text: string }[] = [
    { name: "교과 졸업요건", ok: lack === 0, text: lack === 0 ? `${view.labelOf(EARLY_AT)}까지 충족` : `미충족 ${lack}건` },
    { name: `계절학기 ${EARLY_SEASONS}회 이내`, ok: seasons <= EARLY_SEASONS, text: `${seasons}회` },
    { name: "신입학", ...(admission ? { ok: isFreshman(admission), text: admission } : check) },
    { name: "전체 평점 4.0 이상", ...(gpa !== undefined ? { ok: gpa >= 4, text: `지금 ${gpa}` } : check) },
    { name: "F와 Non-pass 없음", ...(failed !== undefined ? { ok: !failed, text: failed ? "있음" : "없음" } : check) },
    ...(REQ.extraPoints > 0 ? [{ name: "비교과 포인트", ...(have !== undefined ? { ok: have >= REQ.extraPoints, text: `지금 ${have} / ${REQ.extraPoints}` } : check) }] : []),
    { name: "트랙 졸업요건", ...check },
  ];
  return (
    <ul className="ts-checks" aria-label="조기졸업 조건">
      {rows.map((r) => (
        <li key={r.name} className={r.ok === undefined ? undefined : r.ok ? "is-ok" : "is-lack"}>
          <Icon name={r.ok === undefined ? "help" : r.ok ? "check" : "alert"} />
          <span>{r.name}</span>
          <b>{r.text}</b>
        </li>
      ))}
    </ul>
  );
}

/** 고른 일정을 넣은 계획. 창의 미리 보기와 저장이 같은 값에서 나온다 */
interface Next {
  plans: SemesterPlan[];
  now?: number;
  touched: number[];
  rows: { label: string; value: ReactNode }[];
  /** 빠지는 본교 과목 수와 자유 선택 학점, 일정 */
  lost: { courses: number; free: number; plans?: string[] };
  save: () => void;
}

function Editor({ app, form, onSaid, onClose }: { app: App; form: Form; onSaid: (said: Said, at: number) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const chips = useRef<HTMLFieldSetElement>(null);
  const id = useId();
  const { plans, current, labelOf } = app;
  // 저장하는 동안 계획이 바뀌어도 창을 열 때의 값을 고치던 것으로 본다
  const [old] = useState(() => {
    const p = form.edit ? plans[form.at!] : undefined;
    return { rest: form.kind === "rest" && p?.rest ? { at: form.at!, rest: p.rest } : undefined, away: p?.away, terms: p?.away ? runOf(plans, form.at!) : [], season: form.kind === "season" ? p?.season : undefined };
  });
  const [kind, setKind] = useState(form.kind);
  const [restKind, setRestKind] = useState<RestKind>(old.rest?.rest.kind ?? "leave");
  const [n1, setN1] = useState(old.rest ? restParts(old.rest.rest)[0]!.n : 1);
  // 복학하지 않고 이어서 쉬는 다른 휴학
  const [thenKind, setThenKind] = useState<RestKind | "">(old.rest?.rest.then?.kind ?? "");
  const [n2, setN2] = useState(old.rest?.rest.then?.n ?? 1);
  const n = n1 + (thenKind ? n2 : 0);
  const [spotKey, setSpotKey] = useState(() => {
    const at = Math.max(1, form.at ?? current + 1);
    if (!app.saved.anchor) return `n${at}`;
    if (!form.edit) return at < current ? `p${at}` : `n${at}`;
    const start = calIndex(app.calOf(at)) - (old.rest?.rest.n ?? 0);
    return at > current || (at === current && start >= soon()) ? `n${at}` : `p${at}`;
  });
  const [terms, setTerms] = useState<number[]>(() => (form.edit ? old.terms : form.at !== undefined && !plans[form.at]?.away ? [form.at] : []));
  const [credits, setCredits] = useState<Record<AwayKind, number>>(() => ({ exchange: 15, domestic: 3, ...(old.away && { [old.away.kind]: old.away.credits }) }));
  const [place, setPlace] = useState(old.away?.place ?? "");
  const seasonAts = plans.map((_, i) => i).filter((i) => i < app.termCount && (!plans[i]?.season || (form.edit && i === form.at)));
  const [seasonAt, setSeasonAt] = useState(() => (form.at !== undefined && seasonAts.includes(form.at) ? form.at : (seasonAts.find((i) => i >= current) ?? seasonAts[0] ?? -1)));
  const [free, setFree] = useState(old.season?.free ?? 0);
  const [error, setError] = useState("");

  useEffect(() => {
    const el = box.current;
    if (el && !el.open) el.showModal();
  }, []);

  const extras = plans.length - REGULAR;
  const seasonCredits = (at: number) => app.seasonOf(at).reduce((acc, c) => acc + c.credits, 0);
  const { plans: restBase, now: restNow, spots } = useMemo(() => restSpots(app, n, old.rest), [app, n, old]);
  // 고른 자리가 없어졌거나 이미 휴학이 있으면 같은 쪽의 가까운 자리로 간다
  const spot = spots.find((s) => s.key === spotKey) ?? (spotKey.startsWith("n") ? spots.find((s) => !s.past) : spots.filter((s) => s.past).pop()) ?? spots[0];

  const next = useMemo<Next | null>(() => {
    const none = { courses: 0, free: 0 };
    if (kind === "rest" && spot) {
      const rest: Rest = { n, kind: restKind, ...(thenKind && { then: { n: n2, kind: thenKind } }) };
      return {
        plans: restBase.map((p, i) => (i === spot.at ? { ...p, rest } : p)),
        now: app.saved.anchor ? spot.now : undefined,
        touched: [spot.at],
        rows: [
          { label: "쉬는 학기", value: n > 1 ? `${calText(spot.start)} ~ ${calText(spot.start + n - 1)}` : calText(spot.start) },
          { label: "복학", value: `${calText(spot.start + n)} ${labelOf(spot.at)}` },
        ],
        lost: none,
        save: () => {
          if (old.rest && old.rest.at !== spot.at) app.setRest(old.rest.at, null);
          app.setRest(spot.at, rest);
          if (app.saved.anchor) app.setAnchor(calFrom(spot.now));
        },
      };
    }
    if ((kind === "exchange" || kind === "domestic") && terms.length) {
      const away: Away = { kind, credits: credits[kind], place: place.replace(/\s+/g, " ").trim().slice(0, PLACE_MAX) || undefined };
      const lost = { ...none };
      const gone = old.terms.filter((i) => !terms.includes(i));
      return {
        plans: plans.map((p, i) => {
          if (gone.includes(i)) return { ...p, away: undefined };
          if (!terms.includes(i)) return p;
          // 스토어의 setAway와 같다: 앞으로의 학기를 교환학생으로 바꾸면 본교 과목을 뺀다
          if (kind !== "exchange" || i < current || isAbroad(p)) return { ...p, away };
          const kept = p.courseIds.filter(isOwn);
          lost.courses += p.courseIds.length - kept.length;
          lost.free += p.free;
          return { ...p, away, courseIds: kept, free: 0 };
        }),
        touched: terms,
        rows: terms.length > 1 ? [{ label: "인정 예정 합계", value: `${terms.length * away.credits}학점` }] : [],
        lost,
        save: () => {
          if (gone.length) app.setAway(gone, null);
          app.setAway(terms, away);
        },
      };
    }
    if (kind === "season" && seasonAt >= 0) {
      const from = old.season && form.at !== seasonAt ? form.at : undefined;
      return {
        plans: plans.map((p, i) => (i === seasonAt ? { ...p, season: { courseIds: p.season?.courseIds ?? [], free } } : i === from ? { ...p, season: undefined } : p)),
        touched: [seasonAt],
        rows: [],
        lost: none,
        save: () => {
          if (from !== undefined) app.setSeason(from, false);
          app.setSeason(seasonAt, true);
          app.setFree(seasonAt, free, true);
        },
      };
    }
    if (kind === "early") {
      const all = withEarly(plans, true);
      const cut = app.early ? [] : plans.slice(EARLY_AT + 1);
      const lost = { courses: cut.reduce((acc, p) => acc + idsOf(p).length, 0), free: cut.reduce((acc, p) => acc + p.free, 0), plans: app.early ? [] : cutByEarly(plans) };
      return { plans: all, touched: [EARLY_AT], rows: [{ label: "마지막 학기", value: `${calText(calIndex(app.calOf(EARLY_AT)))} ${labelOf(EARLY_AT)}` }], lost, save: () => app.setEarly(true) };
    }
    if (kind === "extra" && !form.edit && extras < MAX_EXTRA) {
      const all = [...plans, emptyTerm()];
      const view = viewOf(app, all);
      return { plans: all, touched: [], rows: [{ label: "추가할 학기", value: `${calText(calIndex(view.calOf(plans.length)))} ${view.labelOf(plans.length)}` }], lost: none, save: app.addSemester };
    }
    return null;
  }, [app, kind, spot, n, n2, restKind, thenKind, restBase, terms, credits, place, seasonAt, free, extras, form, old, plans, current, labelOf]);

  const seen = useMemo(() => {
    if (!next) return null;
    const view = viewOf(app, next.plans, next.now);
    const had = new Set(scheduleIssues(app, soon()).map((x) => `${x.semester}${x.text}`));
    const issues = scheduleIssues(view, soon()).filter((x) => next.touched.includes(x.semester) || !had.has(`${x.semester}${x.text}`));
    if (kind === "domestic") {
      for (const i of next.touched) {
        if (i >= current && view.loadOf(i) > view.capOf(i)) issues.push({ semester: i, text: `본교 과목과 합쳐 ${view.loadOf(i)}학점입니다. 신청 한도는 ${view.capOf(i)}학점입니다.` });
      }
    }
    return { view, end: endOf(view), issues: groupIssues(view, issues), closed: Math.max(0, closedCount(view) - closedCount(app)) };
  }, [app, next, kind, current]);
  const before = useMemo(() => endOf(app), [app]);
  /** 학사일정에 있는 신청 기간. 학교가 아직 내지 않은 학기면 그렇게 적는다 */
  const { events } = useCalendar();
  const periods: { label: string; value: string }[] = [];
  const period = (label: string, n: number, name: RegExp) => n >= soon() && periods.push({ label, value: periodText(eventIn(events, calFrom(n), name)) });
  if (seen && kind === "early") period("신청 기간", calIndex(seen.view.calOf(EARLY_AT)), /조기졸업/);
  if (kind === "rest" && spot) {
    period("휴학 신청", spot.start, /휴·복학/);
    period("복학 신청", spot.start + n, /휴·복학/);
  }
  if (kind === "season" && seasonAt >= 0) {
    period("개강", calIndex(app.calOf(seasonAt)), /계절학기.*개강/);
    period("종강", calIndex(app.calOf(seasonAt)), /계절학기 종강/);
  }

  const name = !kind ? "일정" : kind === "extra" && form.edit ? labelOf(form.at!) : kindOf(kind).name;
  const lostText = next ? [...(next.lost.plans ?? []), next.lost.courses > 0 && `${kind === "early" ? `${labelOf(EARLY_AT + 1)}부터 담은` : "본교"} 과목 ${next.lost.courses}개`, next.lost.free > 0 && `${kind === "early" ? "과목 없이 잡아 둔" : "자유 선택"} ${next.lost.free}학점`].filter(Boolean).join(", ") : "";

  const save = () => {
    if (!next || !seen) return;
    const detail = [lostText && `빠진 것: ${lostText}`, seen.closed > 0 && `개설 학기가 다른 과목 ${seen.closed}개`].filter(Boolean).join(" · ");
    next.save();
    onSaid({ text: `${name} ${form.edit ? "수정" : "추가"} 완료`, detail, auto: !!lostText || seen.closed > 0 || (kind === "early" && !seen.end.met) || (kind === "exchange" && terms.some((i) => i >= current)), kept: !!lostText }, next.touched[0] ?? plans.length);
  };

  // 지우기. 계절학기에 담은 과목은 함께 빠지므로 설계를 먼저 저장한다
  const seasonCourses = old.season?.courseIds.length ?? 0;
  const lastExtra = form.edit && kind === "extra" ? plans[plans.length - 1] : undefined;
  const canDrop = !lastExtra || (form.at === plans.length - 1 && !isFilled(lastExtra) && !lastExtra.season && !lastExtra.rest);
  const remove = () => {
    if (old.rest) {
      app.setRest(old.rest.at, null);
      if (app.saved.anchor) app.setAnchor(calFrom(restNow));
    } else if (kind === "season") {
      if (seasonCourses) app.saveVersion("계절학기 삭제 전");
      app.setSeason(form.at!, false);
    } else if (kind === "early") app.setEarly(false);
    else if (kind === "extra") app.removeLastSemester();
    else app.setAway(old.terms, null);
    onSaid({ text: `${name} 삭제 완료`, detail: seasonCourses ? `빠진 것: 과목 ${seasonCourses}개` : undefined, kept: seasonCourses > 0 }, form.at!);
    box.current?.close();
  };

  const field = (key: string, label: string, control: (id: string) => ReactNode, more?: ReactNode) => (
    <div className="field">
      <label htmlFor={`${id}-${key}`}>{label}</label>
      {control(`${id}-${key}`)}
      {more}
    </div>
  );
  const rests = thenKind ? [restKind, thenKind] : [restKind];
  const rule = RULES.find((r) =>
    kind === "rest" ? (rests.some((k) => k === "care" || k === "startup") ? r.topic.startsWith("출산") : rests.some((k) => k !== "army") && r.topic === "일반휴학") : kind === "early" ? r.topic === "조기졸업 신청" : kind !== null && r.topic === kindOf(kind).name,
  );

  return (
    <dialog
      ref={box}
      className="dlg ts-dlg noprint"
      aria-labelledby={`${id}-h`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === box.current) box.current?.close();
      }}
    >
      <form
        method="dialog"
        className="dlg__in"
        onSubmit={(e) => {
          if (next) return save();
          e.preventDefault();
          setError("학기를 하나 이상 고릅니다.");
          chips.current?.querySelector<HTMLElement>("input:not(:disabled)")?.focus();
        }}
      >
        <div className="dlg__hd">
          <h2 id={`${id}-h`}>{form.edit ? (kind === "extra" || kind === "early" ? name : `${name} 수정`) : "일정 추가"}</h2>
          <button type="button" className="dlg__x" aria-label="닫기" onClick={() => box.current?.close()}>
            <Icon name="close" />
          </button>
        </div>

        {!form.edit && (
          <fieldset className="ts-kinds">
            <legend className="sr">일정 종류</legend>
            {KINDS.map((k) => (
              <label key={k.kind}>
                <input
                  type="radio"
                  name={`${id}-kind`}
                  checked={kind === k.kind}
                  disabled={(k.kind === "extra" && (extras >= MAX_EXTRA || app.early)) || (k.kind === "early" && (app.early || current > EARLY_AT))}
                  onChange={() => {
                    setKind(k.kind);
                    setError("");
                  }}
                />
                <Icon name={k.icon} />
                <b>{k.name}</b>
                <small>{k.hint}</small>
              </label>
            ))}
          </fieldset>
        )}

        {kind === "rest" && (
          <div className="ts-form">
            {field("rk", "휴학 종류", (key) => (
              <select
                id={key}
                value={restKind}
                onChange={(e) => {
                  setRestKind(e.target.value as RestKind);
                  if (e.target.value === thenKind) setThenKind("");
                }}
              >
                {REST_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {REST_LABEL[k]}
                  </option>
                ))}
              </select>
            ))}
            {field("rn", "쉬는 학기 수", (key) => (
              <select id={key} value={n1} onChange={(e) => setN1(Number(e.target.value))}>
                {upTo(1, Math.max(n1, REST_PICK - (n - n1))).map((k) => (
                  <option key={k} value={k}>
                    {k}개 학기
                  </option>
                ))}
              </select>
            ))}
            <div className={thenKind ? undefined : "ts-wide"}>
              {field("rk2", "이어서 쉬는 휴학 (선택)", (key) => (
                <select
                  id={key}
                  value={thenKind}
                  onChange={(e) => {
                    setThenKind(e.target.value as RestKind | "");
                    if (n1 === REST_PICK) setN1(REST_PICK - 1);
                    setN2(1);
                  }}
                >
                  <option value="">없음</option>
                  {REST_KINDS.filter((k) => k !== restKind).map((k) => (
                    <option key={k} value={k}>
                      {REST_LABEL[k]}
                    </option>
                  ))}
                </select>
              ))}
            </div>
            {thenKind &&
              field("rn2", "이어서 쉬는 학기 수", (key) => (
                <select id={key} value={n2} onChange={(e) => setN2(Number(e.target.value))}>
                  {upTo(1, Math.max(n2, REST_PICK - n1)).map((k) => (
                    <option key={k} value={k}>
                      {k}개 학기
                    </option>
                  ))}
                </select>
              ))}
            <div className="ts-wide">
              {field("rs", "시작하는 학기", (key) => (
                <select id={key} value={spot?.key} onChange={(e) => setSpotKey(e.target.value)}>
                  {[
                    { label: "지난 휴학", list: spots.filter((s) => s.past) },
                    { label: "앞으로의 휴학", list: spots.filter((s) => !s.past) },
                  ].map(
                    (g) =>
                      g.list.length > 0 && (
                        <optgroup key={g.label} label={g.label}>
                          {g.list.map((s) => (
                            <option key={s.key} value={s.key}>
                              {calText(s.start)}부터 ({labelOf(s.at - 1)} 다음)
                            </option>
                          ))}
                        </optgroup>
                      ),
                  )}
                </select>
              ))}
            </div>
          </div>
        )}

        {(kind === "exchange" || kind === "domestic") && (
          <div className="ts-form">
            <fieldset ref={chips} className="ts-terms ts-wide" aria-describedby={error ? `${id}-err` : undefined}>
              <legend>{kind === "exchange" ? "가는 학기" : "듣는 학기"}</legend>
              {plans.slice(0, app.termCount).map((p, i) => {
                const taken = p.away && !old.terms.includes(i);
                return (
                  <label key={i}>
                    <input
                      type="checkbox"
                      checked={terms.includes(i)}
                      disabled={taken}
                      onChange={(e) => {
                        setTerms(e.target.checked ? [...terms, i].sort((a, b) => a - b) : terms.filter((x) => x !== i));
                        setError("");
                      }}
                    />
                    <b>{labelOf(i)}</b>
                    <small>{taken ? AWAY_LABEL[p.away!.kind] : calText(calIndex(app.calOf(i)))}</small>
                  </label>
                );
              })}
            </fieldset>
            {error && (
              <p className="error ts-wide" role="alert" id={`${id}-err`}>
                {error}
              </p>
            )}
            {field("ac", terms.length > 1 ? "학기마다 인정 예정 학점" : "인정 예정 학점", (key) => (
              <select id={key} value={credits[kind]} onChange={(e) => setCredits({ ...credits, [kind]: Number(e.target.value) })}>
                {upTo(0, Math.max(AWAY_MAX[kind], old.away?.credits ?? 0)).map((k) => (
                  <option key={k} value={k}>
                    {k}학점
                  </option>
                ))}
              </select>
            ))}
            {field(
              "ap",
              kind === "exchange" ? "학교나 나라 (선택)" : "학교 이름 (선택)",
              (key) => (
                <input id={key} type="text" autoComplete="off" maxLength={PLACE_MAX} value={place} aria-describedby={`${key}-n`} onChange={(e) => setPlace(e.target.value)} />
              ),
              <small id={`${id}-ap-n`}>이 기기에만 저장합니다.</small>,
            )}
          </div>
        )}

        {kind === "season" && seasonAt >= 0 && (
          <div className="ts-form ts-form--season">
            <div className="ts-wide">
              {field("sa", "듣는 방학", (key) => (
                // 담은 과목이 있으면 옮기지 않는다. 옮기면 과목이 빠진다
                <select id={key} value={seasonAt} disabled={seasonCourses > 0} onChange={(e) => setSeasonAt(Number(e.target.value))}>
                  {seasonAts.map((i) => {
                    const c = app.calOf(i);
                    return (
                      <option key={i} value={i}>
                        {c.year}년 {seasonName(c.term)} ({labelOf(i)} 다음)
                      </option>
                    );
                  })}
                </select>
              ))}
            </div>
            {field(
              "sf",
              "미리 잡아 둘 학점",
              (key) => (
                <select id={key} value={free} aria-describedby={`${key}-n`} onChange={(e) => setFree(Number(e.target.value))}>
                  {upTo(0, Math.max(free, SEASON_MAX - seasonCredits(seasonAt))).map((k) => (
                    <option key={k} value={k}>
                      {k === 0 ? "정하지 않음" : `${k}학점`}
                    </option>
                  ))}
                </select>
              ),
              <small id={`${id}-sf-n`}>{seasonCourses ? `담은 과목 ${seasonCourses}개는 따로 셉니다.` : "과목은 학기별 과목 배치의 계절학기 칸에서 담습니다."}</small>,
            )}
          </div>
        )}
        {kind === "season" && seasonAt < 0 && <Note>모든 학기에 계절학기가 있습니다.</Note>}

        {kind === "early" && seen && <EarlyChecks view={seen.view} school={app.saved.school} />}

        {lastExtra && (
          <dl className="ts-sum">
            <div>
              <dt>다니는 학기</dt>
              <dd>{calText(calIndex(app.calOf(form.at!)))}</dd>
            </div>
          </dl>
        )}
        {lastExtra && !canDrop && <Note>마지막 초과학기부터 과목과 일정을 모두 뺀 뒤에 삭제할 수 있습니다.</Note>}

        {next && seen && (
          <div className="ts-next">
            <dl className="ts-sum">
              {next.rows.map((r) => (
                <div key={r.label}>
                  <dt>{r.label}</dt>
                  <dd>{r.value}</dd>
                </div>
              ))}
              {periods.map((r) => (
                <div key={r.label}>
                  <dt>{r.label}</dt>
                  <dd>{r.value}</dd>
                </div>
              ))}
              <div className="ts-sum__end">
                <dt>{seen.end.label}</dt>
                <dd role="status">
                  {before.month !== seen.end.month && (
                    <>
                      <span>{before.month}</span>
                      <Icon name="go" />
                      <span className="sr">에서</span>
                    </>
                  )}
                  <b>{seen.end.month}</b>
                </dd>
              </div>
              {before.met && !seen.end.met && (
                <div>
                  <dt>졸업요건</dt>
                  <dd>충족에서 미충족으로 바뀜</dd>
                </div>
              )}
              {lostText && (
                <div>
                  <dt>빠지는 것</dt>
                  <dd>{lostText}</dd>
                </div>
              )}
              {seen.closed > 0 && (
                <div>
                  <dt>개설 학기가 다른 과목</dt>
                  <dd>{seen.closed}개</dd>
                </div>
              )}
            </dl>
            {(lostText || seen.closed > 0) && <Note>{lostText ? "이전 설계는 저장한 설계에 보관합니다. " : ""}저장한 뒤 자동 설계로 다시 배치할 수 있습니다.</Note>}
            {kind === "early" && !seen.end.met && !lostText && <Note>{form.edit ? "" : "저장한 뒤 "}자동 설계로 {labelOf(EARLY_AT)}까지 다시 배치할 수 있습니다.</Note>}
            {kind === "extra" && seen.end.met && <Note>초과학기에 과목을 담으면 졸업 예정 달이 바뀝니다.</Note>}
            {seen.issues.length > 0 && <Issues items={seen.issues} />}
          </div>
        )}
        {rule && (
          <Note>
            {kind === "early" ? rule.topic : `${rule.topic} 규정`}: {rule.text}
          </Note>
        )}
        {form.edit && seasonCourses > 0 && <Note>삭제하면 담은 과목 {seasonCourses}개도 빠집니다.</Note>}

        <div className="dlg__btns">
          {form.edit ? (
            <button type="button" className="btn btn--danger" disabled={!canDrop} onClick={remove}>
              삭제
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => box.current?.close()}>
              취소
            </button>
          )}
          {lastExtra || (kind === "early" && form.edit) ? (
            <button type="button" className="btn" onClick={() => box.current?.close()}>
              닫기
            </button>
          ) : (
            <button type="submit" className="btn btn--pri" disabled={!next && kind !== "exchange" && kind !== "domestic"}>
              {form.edit ? "저장" : "추가"}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}
