// 신입생을 뽑는 모집단위. 1학년은 트랙 없이 학부로 입학하고 2학년에 올라갈 때 이 안에서 제1트랙을 고른다.
// 근거: 2026학년도 1학기 「수강신청 안내 및 학업이수가이드」 Ⅳ-1 트랙(학과·전공) 선택, 2027학년도 정시모집요강의 전공트랙제,
//       학사운영팀 공지 「2026학년도 2학기 트랙선택 안내」(2026-04-30).
// 예술학부의 전공과 학과는 입학할 때 이미 제1트랙이 정해져서 여기에 없다.
import type { EntryUnit, Student, TrackRef } from "../types";
import { COLLEGES } from "./majors";

const REFS: TrackRef[] = COLLEGES.flatMap((c) => c.units.flatMap((u) => u.tracks.filter((t) => !t.disabled).map((track) => ({ college: c.name, unit: u.name, track }))));

/** 자율전공으로 입학하는 학부. 2025학년도 신입생부터 한성 이마기난스 대신 AI+X 전공탐색을 듣는다 */
export const FREE_ENTRY = "상상력인재학부";
/** 그 모집단위의 id */
export const FREE_ENTRY_ID = "상상력";
export const FREE_ENTRY_SINCE = 2025;
/** 제2트랙으로만 고를 수 있는 트랙 */
export const ONLY_TRACK2 = "창업트랙";
/** 2027학년도 신입생부터 고를 수 없는 트랙 (data/majors의 note) */
const CLOSED_2027 = ["기계시스템디자인트랙", "AI로봇융합트랙"];
/** 상상력인재학부 학생이 제1트랙으로 고를 수 없는 곳 */
const NOT_FREE = (r: TrackRef) => r.unit === "예술학부" || r.college === "글로벌인재대학" || r.college === "미래플러스대학" || r.track.id === ONLY_TRACK2 || r.track.id === FREE_ENTRY;

interface Row {
  id: string;
  name: string;
  /** 2027학년도 신입생부터의 이름 */
  name27?: string;
  note?: string;
  has: (r: TrackRef) => boolean;
}
const ROWS: Row[] = [
  { id: "인문", name: "크리에이티브인문학부", has: (r) => r.unit === "크리에이티브인문학부" },
  { id: "사회", name: "미래융합사회과학대학", note: "사회과학부", has: (r) => r.unit === "사회과학부" },
  { id: "패션", name: "글로벌패션산업학부", name27: "AI패션학부", has: (r) => r.unit === "글로벌패션산업학부" },
  { id: "디자인", name: "ICT디자인학부", name27: "AI융합디자인학부", has: (r) => r.unit === "ICT디자인학부" },
  { id: "IT", name: "IT공과대학", note: "컴퓨터 · 전기전자 · 산업시스템", has: (r) => r.college === "IT공과대학" },
  { id: FREE_ENTRY_ID, name: FREE_ENTRY, note: "자율전공", has: (r) => !NOT_FREE(r) },
  { id: "글로벌", name: "글로벌인재대학", has: (r) => r.college === "글로벌인재대학" },
];

/** 그 학번이 입학한 모집단위 */
export function entryUnits(entryYear: number): EntryUnit[] {
  const late = entryYear >= 2027;
  return ROWS.map((r) => ({
    id: r.id,
    name: (late && r.name27) || r.name,
    note: r.note,
    refs: REFS.filter((x) => r.has(x) && !(late && CLOSED_2027.includes(x.track.id))),
  }));
}
export const entryOf = (id: string | null | undefined, entryYear: number) => (id ? entryUnits(entryYear).find((e) => e.id === id) : undefined);
/** 그 트랙이 속한 모집단위. 예술학부의 전공과 학과로 바로 입학하는 곳은 없다 */
export const entryWith = (trackId: string, entryYear: number) => entryUnits(entryYear).find((e) => e.id !== FREE_ENTRY_ID && e.refs.some((r) => r.track.id === trackId));

/** 학과나 전공으로 운영하는 곳인지. 트랙이 아니라서 혼자서도 전공 78학점을 채울 수 있다 */
export const isDept = (ref: TrackRef) => !ref.track.id.endsWith("트랙") && ref.track.id !== FREE_ENTRY;
export interface MajorNeed {
  basic: number;
  required: number;
  total: number;
}
export interface SoloMajor extends MajorNeed {
  /** 화면에 쓰는 이름. 「심화전공」 */
  name: string;
}
/**
 * 제2트랙 없이 졸업하는 학생의 전공 기준. 제2트랙을 고르면 두 곳을 듣는 융합전공이라 null이다. 근거는 2026-2 학업이수가이드의 쪽수다.
 * - 심화전공 (25쪽): 학과나 전공 하나로 78학점. 창의융합대학 학과는 전공필수가 21학점이고 나머지는 15학점이다. 16학번 이전은 이수구분을 따지지 않는다.
 * - 학사편입생 (28쪽): 한 곳에서 39학점. 트랙이어도 하나면 된다.
 * - 16학번 이전 일반편입생 (28쪽): 단일전공 72학점 (전공기초 6, 전공필수 12).
 */
export function soloOf({ track1, track2, entryYear = 2026, admission }: Pick<Student, "track1" | "track2"> & Partial<Pick<Student, "entryYear" | "admission">>): SoloMajor | null {
  if (!track1 || track2) return null;
  const old = entryYear <= OLD_MAJOR;
  if (admission?.kind === "학사편입") return { ...(old ? { basic: 0, required: 0 } : { basic: 3, required: 15 }), total: 39, name: "전공" };
  if (admission?.kind === "일반편입" && old) return { basic: 6, required: 12, total: 72, name: "단일전공" };
  if (!isDept(track1)) return null;
  return { ...(old ? { basic: 0, required: 0 } : { basic: 3, required: track1.college === "창의융합대학" ? 21 : 15 }), total: 78, name: "심화전공" };
}
/**
 * 제2트랙을 부전공으로 들을 수 있는지 (융합전공Ⅱ). 제1트랙이 학과나 전공이어야 한다. 부전공은 트랙이어도 된다.
 * 학사편입생은 전공 39학점 기준이 따로 있어서 넣지 않는다. 근거는 2026-2 학업이수가이드 25쪽
 */
export const canMinor = ({ track1, admission }: Pick<Student, "track1" | "admission">) => !!track1 && isDept(track1) && admission?.kind !== "학사편입";
/** 융합전공Ⅱ의 기준. 본 전공 57학점과 부전공 21학점이다. 16학번 이전은 이수구분을 따지지 않는다. 부전공으로 듣지 않으면 null */
export function minorOf(who: Pick<Student, "track1" | "track2"> & Partial<Pick<Student, "entryYear" | "admission" | "minor">>): { main: MajorNeed; minor: MajorNeed } | null {
  if (!who.minor || !who.track2 || !canMinor(who)) return null;
  const old = (who.entryYear ?? 2026) <= OLD_MAJOR;
  return { main: { basic: old ? 0 : 3, required: old ? 0 : 15, total: 57 }, minor: { basic: old ? 0 : 3, required: old ? 0 : 12, total: 21 } };
}
/** 전공기초와 전공필수를 따지지 않고 전공 합계만 보는 마지막 학번 (2026-2 학업이수가이드 25쪽) */
export const OLD_MAJOR = 2016;

/** 교양 교육과정이 따로 있는 단과대학. 유학생이 다니는 글로벌인재대학과 성인학습자가 다니는 미래플러스대학이다 */
export function liberalSide({ track1, entry }: Pick<Student, "track1" | "entry">): "global" | "plus" | undefined {
  if (!track1) return entry?.id === "글로벌" ? "global" : undefined;
  return track1.college === "글로벌인재대학" ? "global" : track1.college === "미래플러스대학" ? "plus" : undefined;
}

/**
 * 제1트랙으로 고르기 전에 갖춰야 하는 것. 2023학년도 신입생부터 컴퓨터공학부의 트랙은 전공기초 성적이 B0 이상이어야 한다.
 * 학업이수가이드 Ⅳ-1의 「예외 사항」. 과목은 그 트랙의 전공기초와 같다.
 */
export const gradeRule = (ref: TrackRef, entryYear: number) => (ref.unit === "컴퓨터공학부" && entryYear >= 2023 ? "B0 이상" : null);
/** 다른 모집단위로 입학한 학생이 고르면 인원이 제한되는 곳 (모집 인원의 30%). 창의융합대학의 학과만이고 창업트랙은 아니다 */
const limited = (ref: TrackRef) => ref.college === "창의융합대학" && isDept(ref);
export const quotaRule = (ref: TrackRef, entry: EntryUnit | undefined) => (limited(ref) && entry?.id === FREE_ENTRY_ID ? "선발 인원 제한" : null);
/**
 * 제2트랙을 고를 때 이름 아래에 적는 조건. 순수외국인 전형으로 입학했는지와 선발 인원은 앱이 알 수 없어서 막지 않고 알린다.
 * 학업이수가이드 Ⅳ-1의 「글로벌인재대학 및 타 단과대학 소속 학생의 트랙(전공) 선택」과 「선택 방법」.
 */
export function track2Note(ref: TrackRef | undefined, track1: TrackRef | undefined, entryYear: number | null): string | null {
  if (!ref || !track1 || ref.track.id === track1.track.id) return null;
  // 컴퓨터공학부 안에서 두 트랙을 골라도 트랙마다 전공기초 성적을 본다
  const grade = entryYear === null ? null : gradeRule(ref, entryYear);
  if (grade) return `전공기초 ${grade}`;
  if (ref.unit === track1.unit) return null;
  if (ref.college === "글로벌인재대학" && track1.college !== "글로벌인재대학") return "순수외국인 전형 입학생만 선택 가능";
  if (limited(ref)) return "선발 인원 제한 (모집 인원의 30%)";
  return null;
}
/** 앱이 먼저 권하거나 찾아 주는 제2트랙 후보에 넣는지. 직접 고를 수는 있다 */
export const offersTrack2 = (ref: TrackRef, track1: TrackRef) => ref.track.id !== FREE_ENTRY && !(ref.college === "글로벌인재대학" && track1.college !== "글로벌인재대학");
