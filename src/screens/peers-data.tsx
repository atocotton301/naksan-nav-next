// 로드맵 비교의 자료. 공유 형식(lib/share)과 로드맵 자료(lib/roadmapData)에서 꺼내기만 하고 새로 정한 기준은 없다.
import { normName } from "../data/hansung";
import type { PlanView } from "../lib/planView";
import { REGULAR } from "../lib/planView";
import type { AreaKey, Road, RoadBar } from "../lib/roadmapData";
import { closeness, pairRoads, roadOfShare, viewOfShare, type RoadPair, type SharedRoadmap } from "../lib/share";
import { trackOf, type App } from "../state/store";
import type { Category, Course, Student, TrackRef } from "../types";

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
export const entryText = (s: SharedRoadmap) => `${s.entry}학번`;

/** 「3학년 1학기」「초과 1학기」 */
export const longTerm = (i: number) => (i < REGULAR ? `${Math.floor(i / 2) + 1}학년 ${(i % 2) + 1}학기` : `초과 ${i - REGULAR + 1}학기`);
/** 「3-1」「초과1」 */
export const shortTerm = (i: number) => (i < REGULAR ? `${Math.floor(i / 2) + 1}-${(i % 2) + 1}` : `초과${i - REGULAR + 1}`);

/** 지금 어디까지 왔는지. 예시는 졸업요건을 모두 채운 것만 남겨 두었으므로 여덟 학기를 마쳤으면 졸업이다 */
export function whenText(s: SharedRoadmap): string {
  if (s.current < s.plans.length) return longTerm(s.current);
  return s.sample ? "졸업" : `${s.plans.length}학기 이수`;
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

/* ───────── 비교 ───────── */

const isFree = (b: RoadBar) => b.id.startsWith("free");
export const sumCredits = (list: { credits: number }[]) => list.reduce((acc, c) => acc + c.credits, 0);

export interface AreaSide {
  /** 트랙 이름 */
  track?: string;
  have: number;
  need?: number;
}
export interface AreaRow {
  key: string;
  label: string;
  mine: AreaSide | null;
  theirs: AreaSide | null;
}

/** 영역마다 나와 상대의 학점과 기준. 트랙 순서가 서로 반대면 같은 트랙끼리 짝짓는다 */
export function areaRows(mine: Road, theirs: Road): AreaRow[] {
  const area = (road: Road, key: AreaKey) => road.areas.find((a) => a.key === key);
  const lane = (road: Road, key: string): AreaSide | null => {
    const l = road.areas.flatMap((a) => a.lanes).find((x) => x.key === key);
    return l ? { have: l.total, need: l.need } : null;
  };
  const track = (road: Road, key: "t1" | "t2"): AreaSide | null => {
    const a = area(road, key);
    return a ? { track: a.note, have: a.have, need: a.need } : null;
  };
  const [m1, m2, p1, p2] = [track(mine, "t1"), track(mine, "t2"), track(theirs, "t1"), track(theirs, "t2")];
  const straight = m1?.track === p1?.track || (!!m2 && m2.track === p2?.track);
  const crossed = !straight && ((!!p2 && m1?.track === p2.track) || (!!m2 && m2.track === p1?.track));
  const [q1, q2] = crossed ? [p2, p1] : [p1, p2];
  const gen = (road: Road): AreaSide => ({ have: area(road, "gen")?.have ?? 0 });
  return [
    { key: "basic", label: "필수교양", mine: lane(mine, "liberal-basic"), theirs: lane(theirs, "liberal-basic") },
    { key: "area", label: "선택필수교양", mine: lane(mine, "area-credits"), theirs: lane(theirs, "area-credits") },
    { key: "t1", label: "제1트랙", mine: m1, theirs: q1 },
    ...(m2 || q2 ? [{ key: "t2", label: "제2트랙", mine: m2, theirs: q2 }] : []),
    { key: "gen", label: "일반선택", mine: gen(mine), theirs: gen(theirs) },
  ];
}

export interface LineSide {
  /** 학기마다 그 학기까지의 학점. 담은 과목이 끝난 뒤의 학기는 넣지 않는다 */
  values: number[];
  /** 지나온 마지막 학기 (지금 학기 포함) */
  now: number;
  need: number;
}
export function lineOf(road: Road, view: PlanView): LineSide {
  const now = Math.min(view.current, road.stops.length - 1);
  const end = Math.max(now, view.lastPlanned);
  return { values: road.stops.slice(0, end + 1).map((s) => s.cumulative), now, need: road.split.need };
}

export interface TermCourse {
  id: string;
  name: string;
  /** 다른 쪽이 이 과목을 듣는 학기. 없으면 이쪽에만 있다 */
  other?: number;
}
export interface TermPair {
  index: number;
  /** 같은 학기에 둘 다 듣는 과목 */
  both: TermCourse[];
  mine: TermCourse[];
  theirs: TermCourse[];
  mineCredits: number;
  theirCredits: number;
}

/** 학기마다 두 로드맵의 과목. 다른 학기에 듣는 같은 과목은 그 학기를 함께 적는다 */
export function termPairs(mine: Road, theirs: Road, pair: RoadPair): TermPair[] {
  const both = new Map(pair.both.map((c) => [normName(c.name), c]));
  const listOf = (road: Road, i: number, side: "mine" | "theirs"): (TermCourse & { same: boolean })[] =>
    (road.stops[i]?.groups ?? [])
      .flatMap((g) => g.bars)
      .map((b) => {
        const hit = isFree(b) ? undefined : both.get(normName(b.name));
        const other = side === "mine" ? hit?.theirs : hit?.mine;
        return { id: b.id, name: isFree(b) ? `${b.name} ${b.credits}학점` : b.name, other, same: other === i };
      });
  // 어긋난 과목(같은 과목, 다른 학기)을 먼저 보인다
  const rest = (list: (TermCourse & { same: boolean })[]) => list.filter((c) => !c.same).sort((a, b) => Number(b.other !== undefined) - Number(a.other !== undefined));
  return Array.from({ length: Math.max(mine.stops.length, theirs.stops.length) }, (_, index) => {
    const [a, b] = [listOf(mine, index, "mine"), listOf(theirs, index, "theirs")];
    return {
      index,
      both: a.filter((c) => c.same),
      mine: rest(a),
      theirs: rest(b),
      mineCredits: mine.stops[index]?.total ?? 0,
      theirCredits: theirs.stops[index]?.total ?? 0,
    };
  });
}

/* ───────── 내 계획에 담기 ───────── */

const PICK_ORDER: Record<Category, number> = { 전공기초: 0, 전공필수: 1, 전공선택: 2, 선택필수교양: 3, 필수교양: 4, 일반선택: 5 };

export interface Pick {
  key: string;
  course: Course;
  /** 상대가 듣는 학기 */
  theirs: number;
}
/** 상대만 담은 과목 가운데 내 트랙과 교양 목록에 있는 것. kept에 든 이름은 이미 담았어도 남긴다 (방금 담은 줄이 사라지지 않게) */
export function picksOf(app: App, pair: RoadPair, kept: ReadonlySet<string>): Pick[] {
  const mine = new Map<string, Course>();
  for (const c of app.courses) {
    if (!c.trackSlot && c.category !== "필수교양" && c.category !== "선택필수교양") continue;
    const key = normName(c.name);
    if (!mine.has(key)) mine.set(key, c);
  }
  return [...pair.onlyTheirs, ...pair.both.filter((c) => kept.has(normName(c.name)))]
    .flatMap((c): Pick[] => {
      const key = normName(c.name);
      const course = mine.get(key);
      return course && c.theirs !== undefined ? [{ key, course, theirs: c.theirs }] : [];
    })
    .sort((a, b) => PICK_ORDER[a.course.category] - PICK_ORDER[b.course.category] || a.theirs - b.theirs || a.course.name.localeCompare(b.course.name, "ko"));
}

/** 스토어가 돌려주는 이유(해요체)를 화면의 합니다체로 바꾼다 */
const plain = (why: string) =>
  why
    .replace(/열려요/g, "열립니다")
    .replace(/있어요/g, "있습니다")
    .replace(/이에요/g, "입니다")
    .replace(/못했어요/g, "못했습니다");

/** 지금 학기 뒤의 학기에 담는다. 상대가 듣는 학기를 먼저 보고 안 되면 앞에서부터 찾는다 */
export function addAfterNow(app: App, pick: Pick): { semester: number } | { why: string } {
  const after = app.plans.map((_, i) => i).filter((i) => i > app.current);
  if (after.length === 0) return { why: "지금 학기 뒤에 남은 학기가 없습니다." };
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
  return { why: plain(full || first) };
}

export { pairRoads, viewOfShare };
