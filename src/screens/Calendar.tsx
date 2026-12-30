// 학사일정. 학교 홈페이지의 학부학사일정에서 내 계획에 걸린 것을 골라 날짜 순서로 보인다.
// 놓는 순서: 앞으로의 일정(내 일정, 전체) → 학사일정 맞추기(확인한 날, 학교 파일 고르기) → 캘린더 앱에 담기.
import "./calendar.css";
import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { myEvents, rangeText, toIcs, whenText, type CalEvent, type MyEvent } from "../lib/calendar";
import { resetCalendar, syncCalendar, useCalendar } from "../lib/calendarStore";
import { addDays, todayOf, weekday } from "../lib/days";
import { tracksSettled } from "../lib/planView";
import { SCHOOL, SYSTEMS } from "../lib/schoolLink";
import { useApp, type App } from "../state/store";
import { Icon } from "../ui/icons";
import { Button, Empty, Note, Panel, Seg } from "../ui/kit";

/** 이 학생에게 걸린 학사일정 */
export function useMyEvents(app: App): { list: MyEvent[]; today: string } {
  const { events } = useCalendar();
  const today = todayOf();
  const list = useMemo(() => myEvents(app, app.student.entryYear, tracksSettled(app.student), events), [app, events]);
  return { list, today };
}
/** 아직 끝나지 않은 내 일정 */
export const upcoming = (list: MyEvent[], today: string) => list.filter((e) => e.reach !== "other" && e.to >= today);

export function EventRows({ list, today }: { list: MyEvent[]; today: string }) {
  return (
    <ul className="cal-list">
      {list.map((e) => (
        <li key={e.id} className={e.from <= today ? "is-now" : undefined}>
          <span className="cal-date">
            {rangeText(e)}
            <small>{e.from === e.to ? weekday(e.from) : `${weekday(e.from)} ~ ${weekday(e.to)}`}</small>
          </span>
          <span className="cal-title">
            {e.title}
            {e.why && <small>{e.why}</small>}
          </span>
          <b className="cal-when">{whenText(e, today)}</b>
        </li>
      ))}
    </ul>
  );
}

/** 신청 기간 한 줄. 학교가 아직 일정을 내지 않은 학기면 그렇게 적는다 */
export const periodText = (e: CalEvent | undefined) => (e ? `${e.from.slice(0, 4)}년 ${rangeText(e)}` : "학사일정 발표 전");

const STEP = 6;
/** 2027-03에서 n달 뒤 */
const monthAfter = (m: string, n: number) => {
  const at = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`;
};
const dayText = (d: string) => `${Number(d.slice(0, 4))}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;

export function Calendar() {
  const app = useApp();
  const cal = useCalendar();
  const { list, today } = useMyEvents(app);
  const [all, setAll] = useState(false);
  const [months, setMonths] = useState(STEP);
  const [said, setSaid] = useState<{ bad?: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const acts = useRef<HTMLDivElement>(null);

  const ahead = all ? list.filter((e) => e.to >= today) : upcoming(list, today);
  const first = today.slice(0, 7);
  /** 지난달에 시작해 아직 안 끝난 일정은 이번 달에 적는다 */
  const monthOf = (e: MyEvent) => (e.from.slice(0, 7) < first ? first : e.from.slice(0, 7));
  const shown = ahead.filter((e) => monthOf(e) < monthAfter(first, months));
  const groups = [...new Set(shown.map(monthOf))].map((m) => ({ month: m, list: shown.filter((e) => monthOf(e) === m) }));
  const last = cal.events.reduce((acc, e) => (e.to > acc ? e.to : acc), "");

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0];
    e.target.value = "";
    if (!chosen) return;
    const done = syncCalendar(await chosen.slice(0, 2_000_000).text());
    if ("why" in done) return setSaid({ bad: true, text: done.why });
    const parts = [done.added > 0 && `추가 ${done.added}건`, done.changed > 0 && `변경 ${done.changed}건`, done.gone > 0 && `삭제 ${done.gone}건`].filter(Boolean);
    setSaid({ text: parts.length ? `학사일정을 맞췄습니다. ${parts.join(" · ")}` : "바뀐 일정이 없습니다." });
  };
  /** 이 기기에서 맞춘 일정은 사이트의 파일에 없어서 그 자리에서 만들어 준다 */
  const own = useMemo(() => (cal.own ? URL.createObjectURL(new Blob([toIcs(cal)], { type: "text/calendar" })) : null), [cal.own, cal.events]); // eslint-disable-line react-hooks/exhaustive-deps
  const site = new URL("calendar.ics", window.location.href.split("#")[0]);

  return (
    <div className="cal-cols">
      <Panel
        title="앞으로의 일정"
        meta={`오늘 ${rangeText({ from: today, to: today })}`}
        aside={
          <Seg
            label="보일 일정"
            value={all}
            options={[
              { value: false, label: "내 일정" },
              { value: true, label: "전체" },
            ]}
            onChange={setAll}
          />
        }
      >
        {groups.length === 0 ? (
          <Empty title={ahead.length > 0 ? "가까운 일정 없음" : last >= today ? "내 일정 없음" : "담긴 일정이 끝났습니다"}>
            {last < today && (
              <a className="btn" href={SYSTEMS.calendar.url} target="_blank" rel="noreferrer">
                학교 학사일정
                <Icon name="external" />
              </a>
            )}
          </Empty>
        ) : (
          groups.map((g) => (
            <section key={g.month} className="cal-month" aria-label={`${g.month.slice(0, 4)}년 ${Number(g.month.slice(5))}월`}>
              <h3>
                {Number(g.month.slice(5))}월<small>{g.month.slice(0, 4)}년</small>
              </h3>
              <EventRows list={g.list} today={today} />
            </section>
          ))
        )}
        {ahead.length > shown.length && (
          <Button block className="noprint" onClick={() => setMonths(months + STEP)}>
            {STEP}개월 더 보기
          </Button>
        )}
        <Note>학교 사정에 따라 일정이 바뀔 수 있습니다.</Note>
      </Panel>

      <div className="stack cal-side noprint">
        <Panel title="학사일정 맞추기" level="sub">
          <dl className="cal-facts">
            <div>
              <dt>출처</dt>
              <dd>
                <a href={SYSTEMS.calendar.url} target="_blank" rel="noreferrer">
                  한성대 학부학사일정
                  <Icon name="external" />
                  <span className="sr">새 창</span>
                </a>
              </dd>
            </div>
            <div>
              <dt>확인한 날</dt>
              <dd>{dayText(cal.checked)}</dd>
            </div>
            <div>
              <dt>담긴 기간</dt>
              <dd>{dayText(last).replace(/ \d+일$/, "")}까지</dd>
            </div>
          </dl>
          <p className="cal-how">{cal.missed ? "학교에서 새로 받지 못했습니다. 확인한 날의 일정을 보입니다." : SCHOOL.calendar ? "하루에 한 번 학교에서 새로 받아 맞춥니다. 받은 파일로 바로 맞출 수도 있습니다." : "학교 홈페이지의 「ICS 다운로드」로 받은 파일을 고르면 바뀐 일정만 고칩니다."}</p>
          <input ref={file} type="file" accept=".ics,text/calendar" hidden onChange={(e) => void pick(e)} />
          <div className="cal-btns" ref={acts}>
            <Button icon="calendar" onClick={() => file.current?.click()}>
              학교 파일로 맞추기
            </Button>
            {cal.own && (
              <Button
                className="btn--quiet"
                onClick={() => {
                  resetCalendar();
                  setSaid({ text: "앱에 담긴 일정으로 되돌렸습니다." });
                  // 누른 단추가 없어지므로 초점을 옆 단추로 옮긴다
                  acts.current?.querySelector("button")?.focus();
                }}
              >
                되돌리기
              </Button>
            )}
          </div>
          <p className={said?.bad ? "error" : "cal-said"} role="status">
            {said?.text}
          </p>
        </Panel>
        <Panel title="캘린더 앱에 담기" level="sub">
          <p className="cal-how">구독하면 이 사이트의 학사일정이 바뀔 때 휴대폰 캘린더도 따라 바뀝니다.</p>
          <div className="cal-btns">
            {site.protocol === "https:" && (
              <a className="btn btn--soft" href={site.href.replace(/^https:/, "webcal:")}>
                <Icon name="calendar" />
                구독
              </a>
            )}
            <a className="btn" href={own ?? site.href} download="hansung-calendar.ics">
              <Icon name="save" />
              파일 받기
            </a>
          </div>
        </Panel>
      </div>
    </div>
  );
}

/** 학업 현황에 두는 가까운 일정 몇 줄 */
export function NextEvents({ app, count = 4 }: { app: App; count?: number }) {
  const { list, today } = useMyEvents(app);
  const next = upcoming(list, today);
  // 멀리 있는 일정뿐이면 그것부터 보인다. 진행 중인 일정이 앞자리를 다 차지하지 않게 곧 시작하는 것과 섞는다
  const soon = next.filter((e) => e.from <= addDays(today, 180)).slice(0, count);
  return (
    <Panel title="다가오는 학사일정" level="sub" className="hm-cal">
      {soon.length > 0 ? <EventRows list={soon} today={today} /> : <Empty title="가까운 일정 없음" />}
      <Button size="sm" icon="calendar" href="#/calendar" className="noprint">
        학사일정
      </Button>
    </Panel>
  );
}
