// 로드맵 비교의 자료. 공유 형식(lib/share)과 로드맵 자료(lib/roadmapData), 졸업요건 줄(lib/chartData)에서 꺼내기만 하고 새로 정한 기준은 없다.
import { Fragment, useRef } from "react";
import { takesFreeEntry } from "../data/curriculum";
import { minorOf, soloOf } from "../data/entries";
import { normName } from "../data/hansung";
import { requirementItems, type RequirementItem } from "../lib/chartData";
import { REGULAR } from "../lib/planView";
import { basicGroups, isLiberal, REQ, requirementVersion, withRequirement } from "../lib/requirements";
import type { AreaKey, Road, RoadBar, RoadStop } from "../lib/roadmapData";
import { closeness, decodeShare, encodeShare, entryText as entryName, pairRoads, roadOfShare, viewOfShare, type RoadPair, type SharedRoadmap } from "../lib/share";
import { privateText } from "../lib/talk";
import { AWAY_LABEL, idsOf, isAbroad, restText, type AwayKind, type SemesterPlan } from "../lib/termPlan";
import { clean } from "../lib/text";
import { trackOf, type App } from "../state/store";
import type { Category, Course, Student, TrackRef } from "../types";
import { Icon, type IconName } from "../ui/icons";
import { blockOf } from "./roadmap-bits";

/* ───────── 공유 주소 읽기 ───────── */

/** 연락처나 학번처럼 보이는 글은 받지 않는다 */
const cleanWords = (text: string) => (privateText(text) ? "" : clean(text));

/** 공유 주소의 코드를 읽는다. 메신저가 뒤에 붙인 글자는 떼고, 남이 적은 글에서 숨은 글자를 뺀다 */
export function readCode(text: string | undefined): SharedRoadmap | null {
  const s = decodeShare(/^[\w-]*/.exec(text ?? "")![0]);
  if (!s) return null;
  // 고친 내용으로 다시 만들어야 저장한 것과 id가 같다
  return decodeShare(encodeShare({ ...s, name: cleanWords(s.name), note: cleanWords(s.note), extra: s.extra.map((e) => ({ ...e, name: clean(e.name) || "이름 없는 과목" })) }));
}

/* ───────── 화면에서 같이 쓰는 것 ───────── */

/** 같은 단추를 바로 이어 누른 것인지. 「담기」 자리에 「되돌리기」가 들어서는 곳에서 두 번 누르기를 한 번으로 친다 */
export function useQuick(): (key: string) => boolean {
  const last = useRef({ key: "", at: 0 });
  return (key) => {
    const now = Date.now();
    const quick = last.current.key === key && now - last.current.at < 600;
    last.current = { key, at: now };
    return quick;
  };
}

/** 가운뎃점으로 잇는 짧은 말. 줄은 가운뎃점 뒤에서만 바뀐다 */
export function Dots({ parts }: { parts: string[] }) {
  return (
    <>
      {parts.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && " · "}
          <span className="pr-seg">{p}</span>
        </Fragment>
      ))}
    </>
  );
}

/* ───────── 로드맵 하나 ───────── */

const roads = new Map<string, Road>();
/** 상대의 로드맵. id가 내용으로 정해져서 한 번 만들면 그대로 쓴다 */
export function roadOf(s: SharedRoadmap): Road {
  const hit = roads.get(s.id);
  if (hit) return hit;
  const made = roadOfShare(s);
  // 여덟 학기를 모두 마친 로드맵은 졸업 예정 달이 없다. 졸업요건을 채웠으면 졸업 자리에 그렇게 적는다
  const road = made.grad === null && made.lackCount === 0 && made.split.lack === 0 ? { ...made, grad: "요건 충족" } : made;
  roads.set(s.id, road);
  return road;
}

export const refsOf = (s: SharedRoadmap): TrackRef[] => [s.track1, s.track2].flatMap((id) => trackOf(id) ?? []);
export const entryText = (s: SharedRoadmap) => entryName(s.entry);

/** 「3학년 1학기」「초과 1학기」 */
export const longTerm = (i: number) => (i < REGULAR ? `${Math.floor(i / 2) + 1}학년 ${(i % 2) + 1}학기` : `초과 ${i - REGULAR + 1}학기`);
/** 「3-1」「초과1」 */
export const shortTerm = (i: number) => (i < REGULAR ? `${Math.floor(i / 2) + 1}-${(i % 2) + 1}` : `초과${i - REGULAR + 1}`);

/** 지금 어디까지 왔는지. 예시는 졸업요건을 모두 채운 것만 남겨 두었으므로 여덟 학기를 마쳤으면 졸업이다 */
export function whenText(s: SharedRoadmap): string {
  if (s.current < s.plans.length) return longTerm(s.current);
  return s.sample ? "졸업" : `${s.plans.length}학기 이수`;
}

/* ───────── 학기 일정: 휴학, 교환학생, 학점교류, 계절학기 ───────── */

export interface TermEvent {
  kind: "rest" | AwayKind | "season" | "early";
  text: string;
}
const EVENT_ICON: Record<TermEvent["kind"], IconName> = { rest: "pause", exchange: "plane", domestic: "school", season: "sun", early: "cap" };

/** 그 학기의 일정. 휴학은 이 학기 바로 앞에, 계절학기는 바로 뒤에 붙는다 */
export const eventsOf = (s: RoadStop | undefined): TermEvent[] => [
  ...(s?.rest ? [{ kind: "rest" as const, text: `${restText(s.rest)} 뒤 복학` }] : []),
  ...(s?.away ? [{ kind: s.away.kind, text: `${AWAY_LABEL[s.away.kind]} ${s.away.credits}학점` }] : []),
  ...(s?.season?.credits ? [{ kind: "season" as const, text: `${s.season.name} ${s.season.credits}학점` }] : []),
  ...(s?.early ? [{ kind: "early" as const, text: "조기졸업" }] : []),
];

/** 로드맵 하나의 일정. 어느 학기인지 함께 적는다 */
export const scheduleOf = (road: Road): TermEvent[] =>
  road.stops.flatMap((s) => [
    ...(s.rest ? [{ kind: "rest" as const, text: `${s.short} 앞 ${restText(s.rest)}` }] : []),
    ...(s.away ? [{ kind: s.away.kind, text: `${s.short} ${AWAY_LABEL[s.away.kind]}` }] : []),
    ...(s.season?.credits ? [{ kind: "season" as const, text: `${s.short} 뒤 ${s.season.name}` }] : []),
    ...(s.early ? [{ kind: "early" as const, text: `${s.short} 조기졸업` }] : []),
  ]);

export function Events({ list }: { list: TermEvent[] }) {
  if (list.length === 0) return null;
  return (
    <ul className="pr-ev" aria-label="학기 일정">
      {list.map((e) => (
        <li key={e.text}>
          <Icon name={EVENT_ICON[e.kind]} />
          {e.text}
        </li>
      ))}
    </ul>
  );
}

/* ───────── 목록 ───────── */

/** 고르기에 늘 보이는 학번 */
export const ENTRIES = [22, 23, 24, 25, 26, 27, 28];
export const CLOSE_LABEL: Record<number, string> = { 3: "두 트랙이 같음", 2: "한 트랙이 같음", 1: "같은 단과대학", 0: "다른 단과대학" };
export const closeLabel = (level: number, student: Student) => (level === 3 && !student.track2 ? "트랙이 같음" : CLOSE_LABEL[level]!);

export interface Ranked {
  peer: SharedRoadmap;
  level: number;
}
/** 내 트랙과 가까운 순서. 같으면 학번이 가까운 것부터다 */
export function rankPeers(student: Student, list: SharedRoadmap[]): Ranked[] {
  const mine = student.entryYear % 100;
  return list
    .map((peer, at) => ({ peer, at, level: closeness(student, peer) }))
    .sort((a, b) => b.level - a.level || Math.abs(a.peer.entry - mine) - Math.abs(b.peer.entry - mine) || a.at - b.at)
    .map(({ peer, level }) => ({ peer, level }));
}

/* ───────── 비교: 무엇을 견주는지 ───────── */

/** 결론의 줄. 트랙마다 하나, 필수교양, 선택필수교양, 졸업학점 */
export type NeedKey = "t1" | "t2" | "basic" | "area" | "total";

export interface Scope {
  /** 조건이 달라서 견주지 않는 줄 */
  apart: ReadonlySet<NeedKey>;
  /** 무엇이 달라서 무엇을 견주지 않는지 */
  why: string[];
  /** 내 트랙이 상대에게 몇째 트랙인지. 상대에게 없으면 없다 */
  slot: { t1?: 1 | 2; t2?: 1 | 2 };
}
/** 트랙이 다르면 전공을, 졸업요건 기준이 다르면 교양을 견주지 않는다. 기준 학점이 달라 많고 적음을 말할 수 없다 */
export function scopeOf(student: Student, s: SharedRoadmap): Scope {
  const refs = refsOf(s);
  const at = (ref: TrackRef | undefined) => {
    const i = refs.findIndex((r) => r.track.id === ref?.track.id);
    return ref && i >= 0 ? ((i + 1) as 1 | 2) : undefined;
  };
  const slot = { t1: at(student.track1), t2: at(student.track2) };
  const apart = new Set<NeedKey>();
  const why: string[] = [];
  const other = viewOfShare(s).student;
  const [mineSolo, otherSolo] = [soloOf(student), soloOf(other)];
  const [mySolo, theirSolo] = [!!mineSolo, !!otherSolo];
  const two = (has: boolean) => (has ? "두 트랙이라" : "제2트랙을 정하지 않아");
  const major = (reason: string, ...keys: ("t1" | "t2")[]) => {
    for (const k of keys) apart.add(k);
    why.push(`${reason} ${keys.length === 2 ? "" : `제${keys[0] === "t1" ? 1 : 2}트랙 `}전공 학점은 견주지 않습니다.`);
  };
  if (!student.track1) major("나는 아직 트랙을 정하지 않아", "t1", "t2");
  else if (mySolo && !theirSolo) major(`나는 심화전공이고 상대는 ${two(refs.length === 2)}`, "t1", "t2");
  else if (!mySolo && theirSolo) major(`상대는 심화전공이고 나는 ${two(!!student.track2)}`, "t1", "t2");
  else if (mineSolo && otherSolo && mineSolo.total !== otherSolo.total) major("전공 기준이 달라", "t1", "t2");
  // 본 전공 57학점과 부전공 21학점은 39학점씩과 기준이 다르고, 둘 다 부전공이어도 서로 자리가 바뀌어 있으면 다르다
  else if ((minorOf(student) || minorOf(other)) && !(minorOf(student) && minorOf(other) && slot.t1 !== 2 && slot.t2 !== 1)) major("전공 이수 방식(39+39, 57+21)이 달라", "t1", "t2");
  else if (!slot.t1 && !slot.t2) major("트랙이 달라", "t1", "t2");
  else if (!slot.t1) major("제1트랙이 달라", "t1");
  else if (!slot.t2 && !mySolo) major(!student.track2 ? "나는 제2트랙을 정하지 않아" : refs.length < 2 ? "상대는 제2트랙을 정하지 않아" : "제2트랙이 달라", "t2");

  const [mine, theirs] = [student.entryYear, 2000 + s.entry];
  // 학번이 같아도 단과대학(글로벌인재대학, 미래플러스대학)과 학사편입은 교양 기준이 다르다
  const specOf = (who: Student) => withRequirement(who, () => ({ total: REQ.totalCredits, liberal: JSON.stringify([REQ.liberalBasic, REQ.liberalAreaCredits, REQ.liberalAreaMin, REQ.liberalCore, REQ.liberalTotal]) }));
  const [a, b] = [specOf(student), specOf(other)];
  const apartBy = requirementVersion(mine) !== requirementVersion(theirs) ? `졸업요건 기준이 달라(나 ${requirementVersion(mine)}, 상대 ${requirementVersion(theirs)})` : (student.admission?.kind === "학사편입") !== (other.admission?.kind === "학사편입") ? "한쪽이 학사편입이라" : "단과대학의 교양 기준이 달라";
  if (a.liberal !== b.liberal || a.total !== b.total) {
    const total = a.total !== b.total;
    for (const k of ["basic", "area", ...(total ? (["total"] as const) : [])] as const) apart.add(k);
    why.push(`${apartBy} 교양${total ? "과 졸업" : ""} 학점은 견주지 않습니다.`);
  }
  return { apart, why, slot };
}

/* ───────── 비교: 모자라는 요건 ───────── */

/** 한 요건에서 아직 비어 있는 몫과 그 몫에 세어지는 과목 */
interface Part {
  label: string;
  lack: number;
  unit: "학점" | "개";
  has: (c: Course) => boolean;
}
export interface NeedRow {
  key: NeedKey;
  label: string;
  /** 좁은 폭에서 한 줄에 들어가게 줄인 이름 */
  short?: string;
  /** 이 요건만 모자랄 때 큰 글에 적는 이름 */
  name: string;
  /** 숫자를 적는 요건. 전공 합계만 차면 되는지 전공필수나 전공기초가 남았는지에 따라 다르다 */
  items: RequirementItem[];
  open: boolean;
  /** 이 줄에서 더 들어야 하는 학점. 다른 줄과 겹치지 않는다. 분야 수만 모자라면 0이다 */
  credits: number;
  /** 줄의 숫자만으로는 큰 글의 학점이 나오지 않을 때 적는 말 */
  note?: string;
  /** 줄의 숫자에 이미 들어 있는 세부 요건 */
  within?: string;
  parts: Part[];
}

/** 줄의 숫자. 두 요건을 한 줄에 적을 때는 한쪽에서 넘친 학점이 다른 쪽을 채우지 못하므로 기준까지만 더한다 */
export function figureOf(items: RequirementItem[]): { total: number; need: number } {
  if (items.length === 1) return items[0]!;
  return { total: items.reduce((acc, it) => acc + Math.min(it.total, it.need), 0), need: items.reduce((acc, it) => acc + it.need, 0) };
}

/**
 * 계획까지 넣어도 모자라는 요건. 숫자는 요건 표와 같은 requirementItems에서 온다.
 * 전공필수를 들으면 전공 합계도 차므로 트랙마다 한 줄로 묶고, 졸업학점은 다른 요건을 채우고도 남는 몫만 센다.
 */
export function needRows(app: App): NeedRow[] {
  const items = new Map(requirementItems(app).map((it) => [it.key, it]));
  const plan = app.statusPlan;
  const rows: NeedRow[] = [];

  for (const slot of [1, 2] as const) {
    const key = `t${slot}` as const;
    const none = items.get(`${key}-none`);
    if (none) {
      rows.push({ key, label: none.fullLabel, name: none.fullLabel, items: [none], open: true, credits: none.lack, parts: [] });
      continue;
    }
    const total = items.get(`${key}-total`);
    if (!total) continue;
    const subs = [items.get(`${key}-required`), items.get(`${key}-basic`)].filter((it): it is RequirementItem => !!it && it.lack > 0);
    const under = subs.reduce((acc, it) => acc + it.lack, 0);
    const name = total.fullLabel.replace(" 합계", "");
    // 세부 요건을 채우면 합계도 차는 때에는 세부 요건을 적는다. 둘 다 모자라면 한 줄에 함께 적어야 하나가 빠져 보이지 않는다
    const whole = subs.length === 0 || total.lack > under;
    const both = !whole && subs.length === 2;
    const label = whole ? name : both ? `${subs[0]!.fullLabel}·${subs[1]!.label}` : subs[0]!.fullLabel;
    rows.push({
      key,
      label,
      short: both && !REQ.solo ? label.replace(/전공/g, "") : undefined,
      name: both ? name : label,
      items: whole ? [total] : subs,
      open: total.lack > 0 || under > 0,
      credits: Math.max(total.lack, under),
      within: whole && subs.length > 0 ? `${subs.map((it) => `${it.label} ${it.lack}학점`).join(" · ")} 포함` : undefined,
      parts: [
        ...subs.map((it): Part => ({ label: it.fullLabel, lack: it.lack, unit: "학점", has: (c) => c.trackSlot === slot && c.category === it.label })),
        { label: name, lack: total.lack - under, unit: "학점", has: (c) => c.trackSlot === slot },
      ],
    });
  }

  const basic = items.get("liberal-basic");
  if (basic) rows.push({
    key: "basic",
    label: basic.fullLabel,
    name: basic.fullLabel,
    items: [basic],
    open: basic.lack > 0,
    credits: basic.lack,
    // 필수교양은 묶음마다 따로 채운다
    parts: REQ.liberalBasic.map((g, i) => ({ label: basic.fullLabel, lack: g.need - (plan.liberalBasic[i]?.have ?? 0), unit: "학점", has: (c) => basicGroups(c).includes(g.group) })),
  });

  const [credits, count, core] = [items.get("area-credits"), items.get("area-count"), items.get("area-core")];
  if (credits) {
    const inArea = (c: Course) => c.category === "선택필수교양" && !!c.group && REQ.liberalAreas.includes(c.group);
    const fresh = plan.areas.filter((a) => a.credits === 0).map((a) => a.name);
    const onlyCount = credits.lack <= 0 && !!count && count.lack > 0;
    const label = onlyCount ? count.fullLabel : "선택필수교양";
    rows.push({
      key: "area",
      label,
      name: label,
      items: [onlyCount ? count : credits],
      open: credits.lack > 0 || (count?.lack ?? 0) > 0 || (core?.lack ?? 0) > 0,
      credits: Math.max(credits.lack, core?.lack ?? 0),
      within: !onlyCount ? [(core?.lack ?? 0) > 0 && `${core!.label} ${core!.lack}학점`, (count?.lack ?? 0) > 0 && `새 분야 ${count!.lack}개`].filter(Boolean).join(" · ").replace(/.$/, "$& 포함") || undefined : undefined,
      parts: [
        ...(core ? [{ label: core.fullLabel, lack: core.lack, unit: "학점" as const, has: (c: Course) => c.group === core.fullLabel }] : []),
        { label: "선택필수교양", lack: credits.lack, unit: "학점", has: inArea },
        { label: "선택필수교양 새 분야", lack: count?.lack ?? 0, unit: "개", has: (c) => inArea(c) && fresh.includes(c.group!) },
      ],
    });
  }

  // 18학번 이전은 선택필수교양 대신 교양 합계를 채운다
  const liberal = items.get("liberal-total");
  const more = liberal ? Math.max(0, liberal.lack - rows.reduce((acc, r) => acc + (r.key === "basic" || r.key === "area" ? r.credits : 0), 0)) : 0;
  if (liberal && !credits)
    rows.push({
      key: "area",
      label: liberal.fullLabel,
      name: liberal.fullLabel,
      items: [liberal],
      open: more > 0,
      credits: more,
      note: more > 0 && basic && basic.lack > 0 ? `필수교양 말고 ${more}학점` : undefined,
      parts: [{ label: liberal.fullLabel, lack: more, unit: "학점", has: (c) => isLiberal(c) }],
    });

  const total = items.get("total")!;
  const rest = Math.max(credits ? more : 0, total.lack - rows.reduce((acc, r) => acc + r.credits, 0));
  rows.push({
    key: "total",
    label: total.fullLabel,
    name: total.fullLabel,
    items: [total],
    open: rest > 0,
    credits: rest,
    note: rest > 0 && rows.some((r) => r.open) ? `위 요건 말고 ${rest}학점` : undefined,
    parts: [{ label: total.fullLabel, lack: rest, unit: "학점", has: () => true }],
  });
  return rows;
}

/** 큰 글 한 줄. [앞, 모자라는 만큼, 뒤] */
export function headline(rows: NeedRow[]): [string, string, string] {
  const open = rows.filter((r) => r.open);
  if (open.length === 0) return ["모자라는 졸업요건이 없습니다", "", ""];
  const total = rows.find((r) => r.key === "total")!.items[0]!;
  const sum = open.reduce((acc, r) => acc + r.credits, 0);
  // 분야 수만 모자란 줄은 학점을 알 수 없다. 졸업학점의 남는 몫이 있으면 그 안에서 채워진다
  const count = open.find((r) => r.items[0]!.unit === "개");
  const one = open.length === 1 && open[0]!.key !== "total" ? open[0]! : undefined;
  if (one && count) return [`${one.name} `, `${one.items[0]!.lack}개`, "가 모자랍니다"];
  if (one) return [`${one.name} `, `${sum}학점`, "이 모자랍니다"];
  const end = count && !open.some((r) => r.key === "total") ? " 이상 모자랍니다" : "이 모자랍니다";
  // 자유 선택이나 다른 과목으로 졸업학점을 먼저 채웠으면 요건마다 모자란 학점의 합이 더 크다. 「졸업까지」라고 적으면 학업 현황의 졸업학점과 어긋나 보인다
  return [sum === total.lack ? "졸업까지 " : `요건 ${open.length}개에 `, `${sum}학점`, end];
}

/** 상대가 같은 요건에 담은 학점. 견주지 않는 줄이면 null */
export function theirFigure(items: RequirementItem[], scope: Scope, row: NeedRow): { total: number; need: number } | null {
  if (scope.apart.has(row.key)) return null;
  const slot = row.key === "t1" || row.key === "t2" ? scope.slot[row.key] : undefined;
  const same = row.items.flatMap((mine) => items.find((it) => it.key === (slot ? mine.key.replace(/^t\d/, `t${slot}`) : mine.key)) ?? []);
  return same.length === row.items.length ? figureOf(same) : null;
}
/** 상대의 졸업요건 줄. 상대의 학번과 트랙의 기준으로 센다 */
export function itemsOfShare(s: SharedRoadmap): RequirementItem[] {
  const view = viewOfShare(s);
  return withRequirement(view.student, () => requirementItems(view), takesFreeEntry(view.student));
}

/* ───────── 비교: 영역별 학점과 학기별 과목 ───────── */

const isFree = (b: RoadBar) => b.id.startsWith("free");

export interface AreaSide {
  have: number;
  need?: number;
}
export interface AreaRow {
  key: string;
  label: string;
  /** 트랙 이름. 상대에게는 몇째 트랙인지 다르면 함께 적는다 */
  track?: string;
  mine: AreaSide;
  /** 견주지 않는 영역이면 null */
  theirs: AreaSide | null;
}

/** 영역마다 나와 상대의 학점과 기준. 트랙 순서가 서로 반대면 같은 트랙끼리 짝짓는다 */
export function areaRows(mine: Road, theirs: Road, scope: Scope): AreaRow[] {
  const area = (road: Road, key: AreaKey) => road.areas.find((a) => a.key === key);
  const lane = (road: Road, key: string): AreaSide => {
    const l = road.areas.flatMap((a) => a.lanes).find((x) => x.key === key);
    return { have: l?.total ?? 0, need: l?.need };
  };
  const side = (road: Road, key: AreaKey): AreaSide => ({ have: area(road, key)?.have ?? 0, need: area(road, key)?.need });
  const track = (key: "t1" | "t2"): AreaRow[] => {
    const a = area(mine, key);
    if (!a) return [];
    const slot = scope.apart.has(key) ? undefined : scope.slot[key];
    return [{ key, label: a.label, track: `${a.note}${slot && key !== `t${slot}` ? ` (상대는 제${slot}트랙)` : ""}`, mine: side(mine, key), theirs: slot ? side(theirs, `t${slot}`) : null }];
  };
  const liberal = (key: "basic" | "area", label: string, name: string): AreaRow => ({ key, label, mine: lane(mine, name), theirs: scope.apart.has(key) ? null : lane(theirs, name) });
  return [
    liberal("basic", "필수교양", "liberal-basic"),
    liberal("area", "선택필수교양", "area-credits"),
    ...track("t1"),
    ...track("t2"),
    { key: "gen", label: "일반선택", mine: side(mine, "gen"), theirs: side(theirs, "gen") },
  ];
}

export interface TermCourse {
  id: string;
  name: string;
  /** 다른 쪽이 이 과목을 듣는 학기. 없으면 이쪽에만 있다 */
  other?: number;
  /** 계절학기에 듣는 과목이면 「여름학기」 */
  season?: string;
}
export interface TermSide {
  courses: TermCourse[];
  credits: number;
  events: TermEvent[];
}
export interface TermPair {
  index: number;
  mine: TermSide;
  theirs: TermSide;
}

/** 학기마다 두 로드맵의 과목. 둘 다 담은 과목에는 다른 쪽이 듣는 학기를 함께 적고 앞에 둔다 */
export function termPairs(mine: Road, theirs: Road, pair: RoadPair, plans: { mine: SemesterPlan[]; theirs: SemesterPlan[] }): TermPair[] {
  const both = new Map(pair.both.map((c) => [normName(c.name), c]));
  const sideOf = (road: Road, i: number, side: "mine" | "theirs"): TermSide => {
    const stop = road.stops[i];
    const courses = (stop?.groups ?? [])
      .flatMap((g) => g.bars)
      // 교환학생과 계절학기의 학점은 일정(eventsOf)에 이미 적는다
      .filter((b) => !/^free-(away|season)-/.test(b.id))
      .map((b): TermCourse => {
        const hit = isFree(b) ? undefined : both.get(normName(b.name));
        return {
          id: b.id,
          name: isFree(b) ? `${b.name} ${b.credits}학점` : b.name,
          other: side === "mine" ? hit?.theirs : hit?.mine,
          season: plans[side][i]?.season?.courseIds.includes(b.id) ? stop?.season?.name : undefined,
        };
      });
    return { courses: [...courses.filter((c) => c.other !== undefined), ...courses.filter((c) => c.other === undefined)], credits: stop?.total ?? 0, events: eventsOf(stop) };
  };
  return Array.from({ length: Math.max(mine.stops.length, theirs.stops.length) }, (_, index) => ({ index, mine: sideOf(mine, index, "mine"), theirs: sideOf(theirs, index, "theirs") }));
}

/* ───────── 내 계획에 담기 ───────── */

const PICK_ORDER: Record<Category, number> = { 전공기초: 0, 전공필수: 1, 전공선택: 2, 선택필수교양: 3, 필수교양: 4, 일반선택: 5 };

export interface Pick {
  key: string;
  course: Course;
  /** 상대가 듣는 학기 */
  theirs: number;
  /** 모자란 요건을 채우는지, 이미 다 채운 요건의 과목인지 */
  list: "need" | "more";
  /** 채우는 요건. 「제1트랙 전공필수 3학점」 */
  fill?: { row: NeedKey; text: string };
  /** 남은 학기에는 열리지 않는 과목 */
  never: boolean;
  /** 이 화면에서 담아 둔 학기 */
  at?: number;
  /** 목록에서의 자리. 졸업학점만 채우는 과목이 뒤로 간다 */
  rank: number;
}

/** 이 과목이 채우는 요건. 더 좁은 요건이 먼저다 */
function fillOf(rows: NeedRow[], c: Course): Pick["fill"] {
  for (const row of rows)
    for (const part of row.parts) if (part.lack > 0 && part.has(c)) return { row: row.key, text: `${part.label} ${part.unit === "개" ? "1개" : `${Math.min(part.lack, c.credits)}학점`}` };
  return undefined;
}

/** 지금 학기 뒤에 담을 수 있는 학기 */
const termsAfter = (app: App) => app.plans.map((_, i) => i).filter((i) => i > app.current && i < app.termCount);
/** 지금 학기 뒤에 이 과목을 담을 학기가 있는지. 없으면 담기 버튼을 두지 않는다 */
export const fits = (app: App, c: Course) => termsAfter(app).some((i) => !blockOf(app, i, c));
/** 자유 선택 학점을 줄이면 이 과목을 담을 학기가 생기는지 */
export const fitsByFree = (app: App, c: Course) => termsAfter(app).some((i) => blockOf(app, i, c) === "한도 초과" && app.loadOf(i) - app.plans[i]!.free + c.credits <= app.limitOf(i));

/**
 * 상대만 담은 과목 가운데 내 트랙과 교양 목록에 있는 것. 모자란 요건을 채우는 과목이 먼저다.
 * kept는 이 화면에서 담은 과목이다. 담을 때의 자리에 그대로 두어야 누른 줄이 사라지거나 옮겨 다니지 않고 되돌릴 수 있다.
 */
export function picksOf(app: App, pair: RoadPair, rows: NeedRow[], kept: ReadonlyMap<string, Pick>): Pick[] {
  const mine = new Map<string, Course[]>();
  for (const c of app.courses) {
    if (!c.trackSlot && c.category !== "필수교양" && c.category !== "선택필수교양") continue;
    const key = normName(c.name);
    mine.set(key, [...(mine.get(key) ?? []), c]);
  }
  const after = termsAfter(app);
  const rank = (fill: Pick["fill"]) => (!fill ? 2 : fill.row === "total" ? 1 : 0);
  return [...pair.onlyTheirs, ...pair.both.filter((c) => kept.has(normName(c.name)))]
    .flatMap((c): Pick[] => {
      const key = normName(c.name);
      const held = kept.get(key);
      const at = held ? app.plans.findIndex((t) => idsOf(t).includes(held.course.id)) : -1;
      if (held && at >= 0) return [{ ...held, at }];
      // 두 트랙에 다 있는 과목은 모자란 쪽의 것으로 담는다
      const [best] = (mine.get(key) ?? []).map((course) => ({ course, fill: fillOf(rows, course) })).sort((a, b) => rank(a.fill) - rank(b.fill));
      if (!best || c.theirs === undefined || c.mine !== undefined) return [];
      const { course } = best;
      const never = after.length > 0 && !after.some((i) => !isAbroad(app.plans[i]) && (!course.term || course.term === app.calOf(i).term));
      const fill = never ? undefined : best.fill;
      return [{ key, course, theirs: c.theirs, never, fill, list: held?.list ?? (fill ? "need" : "more"), rank: held?.rank ?? rank(fill) }];
    })
    .sort((a, b) => a.rank - b.rank || PICK_ORDER[a.course.category] - PICK_ORDER[b.course.category] || a.theirs - b.theirs || a.course.name.localeCompare(b.course.name, "ko"));
}

/** 지금 학기 뒤의 학기에 담는다. 상대가 듣는 학기를 먼저 보고 안 되면 앞에서부터 찾는다 */
export function addAfterNow(app: App, pick: Pick): { semester: number } | { why: string } {
  const after = termsAfter(app);
  const order = [...after.filter((i) => i === pick.theirs), ...after.filter((i) => i !== pick.theirs)];
  let first = "";
  let full = "";
  for (const i of order) {
    const why = app.addCourse(i, pick.course.id);
    if (why === null) return { semester: i };
    first ||= why;
    // 열리는 학기인데 자리가 없는 것이 진짜 이유다
    if (!pick.course.term || pick.course.term === app.calOf(i).term) full ||= why;
  }
  return { why: full || first };
}

export { pairRoads };
