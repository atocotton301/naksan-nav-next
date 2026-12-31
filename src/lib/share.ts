// 로드맵 공유. 서버가 없어서 로드맵 하나를 주소 하나에 모두 담는다. 주소를 받은 사람은 같은 계산으로 다시 그려 본다.
// 주소에 담는 것은 입학년도 두 자리, 트랙, 학기별 과목과 일정(휴학, 교환학생, 학점교류, 계절학기, 조기졸업), 별명, 한마디뿐이다. 학번 전체와 관심 분야, 신청 한도는 담지 않는다.
import { buildCatalog, commonCourses, FREE_ENTRY_COURSE, sharedTrack2Courses, takesFreeEntry } from "../data/curriculum";
import { entryOf, FREE_ENTRY_ID, minorOf } from "../data/entries";
import { normName } from "../data/hansung";
import { calIndex, trackOf, type App, type SemesterPlan } from "../state/store";
import type { Admission, Category, Course, Student } from "../types";
import { planView, REGULAR, type PlanView } from "./planView";
import { REQ, withRequirement } from "./requirements";
import { roadData, type AreaKey, type Road } from "./roadmapData";
import { AWAY_LABEL, EARLY_AT, RECORD_MAX, REST_LABEL, REST_MAX, withEarly, type AwayKind, type Rest, type RestKind } from "./termPlan";

export interface SharedRoadmap {
  id: string;
  /** 입학년도 두 자리. 25 */
  entry: number;
  track1: string;
  track2: string | null;
  /** 지금 학기 (0 = 1-1). 8이면 정규 학기를 마친 것이다 */
  current: number;
  /** 1-1이 열린 달력 학기 (calIndex). 휴학이 끼면 졸업하는 달이 달라져서 함께 담는다 */
  firstCal: number;
  plans: SemesterPlan[];
  /** 편입생이면 편입 구분과 학년. 졸업요건이 달라서 함께 담는다 */
  admission?: Admission;
  /** 제2트랙을 부전공으로 듣는지 (융합전공Ⅱ) */
  minor?: true;
  /** 교육과정에 없는 과목 (트랙을 바꾸면서 일반선택이 된 과목, 직접 적은 과목). plans에는 `x:순번`으로 들어간다 */
  extra: SharedExtra[];
  name: string;
  note: string;
  /** 자동 설계로 만든 예시 */
  sample?: { interests: string[] };
}

/** 일반선택이면 이름과 학점만 있다 */
export interface SharedExtra {
  name: string;
  credits: number;
  category?: Category;
  trackSlot?: 1 | 2;
  group?: string;
}
const CATEGORIES: Category[] = ["일반선택", "전공기초", "전공필수", "전공선택", "필수교양", "선택필수교양"];
const AWAYS = Object.keys(AWAY_LABEL) as AwayKind[];
/** 주소에는 순번으로 적는다. 새 구분은 뒤에만 더한다 */
const ENTERS: Admission[] = [
  { kind: "일반편입", transferGrade: 2 },
  { kind: "일반편입", transferGrade: 3 },
  { kind: "학사편입", transferGrade: 2 },
  { kind: "학사편입", transferGrade: 3 },
];
const RESTS = Object.keys(REST_LABEL) as RestKind[];

/** 「25학번」. 입학년도 두 자리로 적는다 (2009년 입학은 09학번) */
export const entryText = (entry: number) => `${String(entry % 100).padStart(2, "0")}학번`;

export const NAME_MAX = 12;
export const NOTE_MAX = 80;
const EXTRA = "x:";
/** 공유 코드의 길이. 서버도 이만큼까지 받는다 (server/talk.sql) */
const ROAD_MAX = 6000;

/** 질병휴학과 출산·육아휴학은 종류를 가리고 「휴학」으로만 담는다. 두 가지를 이어 쉰 것이 모두 가려지면 하나로 합친다 */
function openRest({ n, kind, then }: Rest): Rest {
  const show = (k: RestKind): RestKind => (k === "sick" || k === "care" ? "hidden" : k);
  return then && show(then.kind) !== show(kind) ? { n, kind: show(kind), then: { n: then.n, kind: show(then.kind) } } : { n, kind: show(kind) };
}

/** 내 계획에서 공유할 것만 꺼낸다. 트랙을 정하지 않았으면 열리지 않는 코드가 되므로 부르기 전에 막는다 */
export function shareOf(app: App, name: string, note: string): SharedRoadmap {
  const extra: SharedRoadmap["extra"] = [];
  // 입학 학부는 담지 않으므로 받는 쪽이 학번과 트랙만으로 아는 과목이 아니면 이름을 함께 담는다
  const known = new Set([...buildCatalog({ ...app.student, entry: undefined }).courses, ...sharedTrack2Courses(app.student), ...commonCourses(app.student)].map((c) => c.id));
  const idsOf = (ids: string[]) =>
    ids.flatMap((id) => {
      if (known.has(id)) return [id];
      const c = app.byId.get(id);
      if (!c) return [];
      const more = c.category === "일반선택" && !c.group ? {} : { category: c.category, trackSlot: c.trackSlot, group: c.group };
      return [`${EXTRA}${extra.push({ name: clip(c.name, 40), credits: c.credits, ...more }) - 1}`];
    });
  const base = withRequirement(app.student.entryYear, () => REQ.baseCreditsPerSemester);
  // 교환학생으로 간 학교 이름은 담지 않는다. 한도는 학사경고나 성적우수를 드러내서 담은 학점이 기본 한도를 넘을 때 그 학점만 적는다
  const plans = app.plans.map((p, i) => ({
    free: p.free,
    courseIds: idsOf(p.courseIds),
    cap: app.loadOf(i) > base ? app.loadOf(i) : undefined,
    rest: p.rest && openRest(p.rest),
    away: p.away && { kind: p.away.kind, credits: p.away.credits },
    season: p.season && { free: p.season.free, courseIds: idsOf(p.season.courseIds) },
    early: (app.early && i === EARLY_AT) || undefined,
  }));
  const body = {
    entry: app.student.entryYear % 100,
    track1: app.student.track1?.track.id ?? "",
    track2: app.student.track2?.track.id ?? null,
    current: app.current,
    firstCal: calIndex(app.calOf(0)),
    plans,
    extra,
    name: clip(name, NAME_MAX),
    note: clip(note, NOTE_MAX),
    ...(app.student.admission && { admission: app.student.admission }),
    ...(minorOf(app.student) && { minor: true as const }),
  };
  return { id: idOf(body), ...body };
}

/** 두 트랙이 지금 트랙 목록에 있는지 */
export const normTrack = (track1: string, track2: string | null) => !!trackOf(track1) && (track2 === null || (!!trackOf(track2) && track1 !== track2));

const clip = (text: string, max: number) => [...text.replace(/\s+/g, " ").trim()].slice(0, max).join("");

/** 내용으로 정하는 이름. 같은 로드맵을 두 번 받아도 하나로 남는다 */
function idOf(body: Omit<SharedRoadmap, "id">): string {
  let h = 5381;
  for (const ch of JSON.stringify(body)) h = ((h * 33) ^ ch.codePointAt(0)!) >>> 0;
  return `s${h.toString(36)}`;
}

/* ───────── 주소에 담고 꺼내기 ───────── */

// 과목 id의 긴 앞머리를 한 글자로 줄인다
const HEADS: [string, string][] = [
  ["js-1-", "1"],
  ["js-2-", "2"],
  ["js-lib-", "3"],
  ["js-gen-", "4"],
];
const pack = (id: string) => {
  const head = HEADS.find(([long]) => id.startsWith(long));
  return head ? `${head[1]}${id.slice(head[0].length)}` : `_${id}`;
};
const unpack = (text: string) => (text[0] === "_" ? text.slice(1) : (HEADS.find(([, short]) => short === text[0])?.[0] ?? "") + text.slice(1));

export function encodeShare(s: SharedRoadmap): string {
  const terms = s.plans.map((p) => [p.free, ...p.courseIds.map(pack)].join(","));
  // 한도, 휴학, 교환학생, 계절학기, 조기졸업이 있는 학기만 맨 뒤에 따로 적는다. 없으면 예전 주소와 똑같다
  const more = s.plans.flatMap((p, i) =>
    p.cap || p.rest || p.away || p.season || p.early
      ? [[i, p.cap ?? 0, p.rest ? [p.rest.n, RESTS.indexOf(p.rest.kind), ...(p.rest.then ? [p.rest.then.n, RESTS.indexOf(p.rest.then.kind)] : [])] : 0, p.away ? [AWAYS.indexOf(p.away.kind), p.away.credits] : 0, p.season ? [p.season.free, ...p.season.courseIds.map(pack)] : 0, ...(p.early ? [1] : [])]]
      : [],
  );
  const extra = s.extra.map((e) => (e.category ? [e.name, e.credits, CATEGORIES.indexOf(e.category), e.trackSlot ?? 0, e.group ?? ""] : [e.name, e.credits]));
  const json = JSON.stringify([1, s.entry, s.track1, s.track2, s.current, s.firstCal, terms, extra, s.name, s.note, ...(more.length || s.admission || s.minor ? [more] : []), ...(s.admission || s.minor ? [ENTERS.findIndex((a) => a.kind === s.admission?.kind && a.transferGrade === s.admission.transferGrade)] : []), ...(s.minor ? [1] : [])]);
  const bytes = new TextEncoder().encode(json);
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

const int = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** 주소에서 꺼낸 값은 남이 만든 것이라 모양과 크기를 모두 확인한다. 하나라도 어긋나면 null */
export function decodeShare(code: string): SharedRoadmap | null {
  try {
    if (code.length > ROAD_MAX) return null;
    const bytes = Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const v = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown[];
    if (!Array.isArray(v) || v[0] !== 1) return null;
    const [, entry, track1, track2, current, firstCal, terms, extra, name, note, more = [], enter = -1, minor] = v;
    if (!int(entry, 0, 99) || !int(current, 0, 12) || !int(firstCal, 4000, 4200)) return null;
    if (typeof track1 !== "string" || !trackOf(track1)) return null;
    if (track2 !== null && (typeof track2 !== "string" || !trackOf(track2) || track2 === track1)) return null;
    if (!int(enter, -1, ENTERS.length - 1) || (minor !== undefined && (minor !== 1 || track2 === null))) return null;
    if (!Array.isArray(terms) || terms.length < REGULAR || terms.length > REGULAR + 4) return null;
    if (!Array.isArray(extra) || extra.length > 120) return null;
    let plans = terms.map((t): SemesterPlan => {
      const [free, ...ids] = String(t).split(",");
      const n = Number(free);
      if (!int(n, 0, 24) || ids.length > 40) throw new Error("모양이 다름");
      return { free: n, courseIds: [...new Set(ids.filter(Boolean).map(unpack))] };
    });
    if (!Array.isArray(more) || more.length > plans.length) return null;
    for (const row of more as unknown[]) {
      const [i, cap, rest, away, season, early] = row as [number, unknown, unknown, unknown, unknown, unknown];
      const p = int(i, 0, plans.length - 1) ? plans[i] : undefined;
      if (!p || !int(cap, 0, RECORD_MAX)) return null;
      if (cap) p.cap = cap as number;
      if (Array.isArray(rest)) {
        if (!int(rest[0], 1, REST_MAX) || !int(rest[1], 0, RESTS.length - 1)) return null;
        p.rest = { n: rest[0], kind: RESTS[rest[1]]! };
        if (rest.length > 2) {
          if (!int(rest[2], 1, rest[0] - 1) || !int(rest[3], 0, RESTS.length - 1) || rest[3] === rest[1]) return null;
          p.rest.then = { n: rest[2], kind: RESTS[rest[3]]! };
        }
      }
      if (Array.isArray(away)) {
        if (!int(away[0], 0, AWAYS.length - 1) || !int(away[1], 0, RECORD_MAX)) return null;
        p.away = { kind: AWAYS[away[0]]!, credits: away[1] };
      }
      if (Array.isArray(season)) {
        if (!int(season[0], 0, RECORD_MAX) || season.length > 10) return null;
        p.season = { free: season[0], courseIds: [...new Set(season.slice(1).map((id) => unpack(String(id))))] };
      }
      if (early !== undefined) {
        if (early !== 1 || i !== EARLY_AT) return null;
        p.early = true;
      }
    }
    if (plans[EARLY_AT]!.early) plans = withEarly(plans, true);
    const body = {
      entry: entry as number,
      track1,
      track2: track2 as string | null,
      current: current as number,
      firstCal: firstCal as number,
      plans,
      extra: extra.map((e) => {
        const [n, c, cat, slot, group] = e as unknown[];
        if (typeof n !== "string" || !int(c, 0, RECORD_MAX)) throw new Error("모양이 다름");
        const base = { name: clip(n, 40), credits: c as number };
        if (cat === undefined) return base;
        if (!int(cat, 0, CATEGORIES.length - 1) || !int(slot, 0, 2)) throw new Error("모양이 다름");
        return { ...base, category: CATEGORIES[cat as number]!, trackSlot: (slot || undefined) as 1 | 2 | undefined, group: group ? clip(String(group), 20) : undefined };
      }),
      name: clip(String(name ?? ""), NAME_MAX),
      note: clip(String(note ?? ""), NOTE_MAX),
      ...(enter !== -1 && { admission: ENTERS[enter as number]! }),
      ...(minor === 1 && { minor: true as const }),
    };
    return { id: idOf(body), ...body };
  } catch {
    return null;
  }
}

/** 공유 주소. 지금 열려 있는 사이트 주소의 # 뒤에 붙인다 */
export const shareUrl = (s: SharedRoadmap) => `${window.location.href.split("#")[0]}#/r/${encodeShare(s)}`;

/* ───────── 다시 그리기 ───────── */

const views = new Map<string, PlanView>();

/** 공유받은 로드맵을 내 계획과 같은 모양으로 푼다. 졸업요건은 그 학번의 기준으로 센다 */
export function viewOfShare(s: SharedRoadmap): PlanView {
  const hit = views.get(s.id);
  if (hit) return hit;
  const student: Student = { studentId: String(s.entry), entryYear: 2000 + s.entry, track1: trackOf(s.track1)!, track2: trackOf(s.track2), interests: s.sample?.interests ?? [], admission: s.admission, minor: s.minor };
  // 한성 이마기난스 대신 AI+X 전공탐색을 담았으면 상상력인재학부로 입학한 학생이다. 졸업요건의 과목 이름을 그쪽으로 맞춘다
  if (s.extra.some((e) => e.category === "필수교양" && normName(e.name) === "AI+X전공탐색") || s.plans.some((p) => p.courseIds.includes(FREE_ENTRY_COURSE.id) || p.season?.courseIds.includes(FREE_ENTRY_COURSE.id))) student.entry = entryOf(FREE_ENTRY_ID, student.entryYear);
  const free = takesFreeEntry(student);
  const extra = s.extra.map((e, i): Course => ({ id: `${EXTRA}${i}`, name: e.name, credits: e.credits, category: e.category ?? "일반선택", trackSlot: e.trackSlot, group: e.group, grade: 0, tags: [] }));
  const byId = new Map([...buildCatalog(student).courses, ...sharedTrack2Courses(student), ...commonCourses(student), ...extra].map((c) => [c.id, c]));
  const view = withRequirement(student, () => planView({ student, byId, plans: s.plans, current: s.current, firstCal: s.firstCal }), free);
  views.set(s.id, view);
  return view;
}

export const roadOfShare = (s: SharedRoadmap): Road => withRequirement(viewOfShare(s).student, () => roadData(viewOfShare(s)), takesFreeEntry(viewOfShare(s).student));

/* ───────── 내 로드맵과 비교 ───────── */

export interface PairedCourse {
  name: string;
  credits: number;
  area: AreaKey;
  /** 듣는 학기. 없으면 그쪽에는 없는 과목이다 */
  mine?: number;
  theirs?: number;
}

export interface RoadPair {
  both: PairedCourse[];
  onlyMine: PairedCourse[];
  onlyTheirs: PairedCourse[];
}

/** 두 로드맵의 과목을 이름으로 맞춘다. 자유 선택 학점은 과목이 아니라서 뺀다 */
export function pairRoads(mine: Road, theirs: Road): RoadPair {
  const map = new Map<string, PairedCourse>();
  const put = (road: Road, side: "mine" | "theirs") => {
    for (const s of road.stops)
      for (const g of s.groups)
        for (const b of g.bars) {
          if (b.id.startsWith("free")) continue;
          const key = normName(b.name);
          const old = map.get(key);
          if (old) old[side] ??= s.index;
          else map.set(key, { name: b.name, credits: b.credits, area: g.area, [side]: s.index });
        }
  };
  put(mine, "mine");
  put(theirs, "theirs");
  const all = [...map.values()];
  return {
    both: all.filter((c) => c.mine !== undefined && c.theirs !== undefined),
    onlyMine: all.filter((c) => c.theirs === undefined),
    onlyTheirs: all.filter((c) => c.mine === undefined),
  };
}

/** 트랙이 얼마나 겹치는지. 3 두 트랙이 같음 (순서는 상관없음), 2 한 트랙이 같음, 1 같은 단과대학, 0 그 밖 */
export function closeness(student: Student, s: SharedRoadmap): number {
  const mine = [student.track1, student.track2].flatMap((r) => (r ? [r] : []));
  const theirs = [s.track1, s.track2].flatMap((id) => trackOf(id) ?? []);
  const same = theirs.filter((r) => mine.some((m) => m.track.id === r.track.id)).length;
  if (same > 0) return same === mine.length && same === theirs.length ? 3 : 2;
  return theirs.some((r) => mine.some((m) => m.college === r.college)) ? 1 : 0;
}

/* ───────── 받은 로드맵 보관 (이 기기) ───────── */

const KEY = "naksan-nav-next:shared";
const LIMIT = 30;

export function loadReceived(): SharedRoadmap[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(list) ? list.flatMap((code) => (typeof code === "string" ? (decodeShare(code) ?? []) : [])) : [];
  } catch {
    return [];
  }
}
function saveReceived(list: SharedRoadmap[]): SharedRoadmap[] {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.map(encodeShare)));
  } catch {
    // 저장하지 못한 것을 저장된 것처럼 보이지 않는다
    return loadReceived();
  }
  return list;
}
/** 맨 앞에 넣는다. 이미 있으면 앞으로 옮긴다 */
export const addReceived = (s: SharedRoadmap) => saveReceived([s, ...loadReceived().filter((x) => x.id !== s.id)].slice(0, LIMIT));
export const removeReceived = (id: string) => saveReceived(loadReceived().filter((x) => x.id !== id));
export function clearReceived() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // 막혀 있으면 지울 것도 없다.
  }
}
