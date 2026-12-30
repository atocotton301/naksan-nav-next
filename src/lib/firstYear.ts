// 트랙을 정하지 않은 1학년의 학기 설계. 남은 1학년 학기만 채우고 들은 학기는 건드리지 않는다.
// 근거: 2026학년도 2학기 「수강신청 안내 및 학업이수가이드」 14쪽 「1학년 교양 교육과정 이수 가이드」. 필수교양은 단과대학마다 듣는 학기가 정해져 일괄 등록되고
//       학생은 전공기초 1~2과목과 선택필수교양 1~2과목을 직접 신청해 학기당 17~18학점을 듣는다.
// 졸업까지의 설계(autoPlan)는 제1트랙이 있어야 풀 수 있어서 여기서는 쓰지 않는다. 담을 과목이 적어서 차례대로 놓기만 한다.
import { basicTerm, majorCourses } from "../data/curriculum";
import { normName } from "../data/hansung";
import type { Course, EntryUnit, TrackRef } from "../types";
import type { PlanView } from "./planView";
import { REQ } from "./requirements";
import { idsOf, isAbroad, isOwn } from "./termPlan";

export const FIRST_YEAR_GUIDE = { url: "https://www.hansung.ac.kr/bbs/hansung/2127/63121/download.do", source: "2026학년도 2학기 학업이수가이드" };
/** 1학년 학기 (1-1, 1-2) */
const FIRST_YEAR = [0, 1];
/** 가이드가 권하는 학기 학점의 아래쪽. 한도까지 1학점이 남아도 채운 것으로 본다 */
export const FIRST_TARGET = 17;
/** 한 학기에 직접 신청하는 전공기초와 선택필수교양은 각각 이만큼까지 */
export const PER_TERM = 2;

/** 놓은 까닭. kept는 담아 둔 과목, basic은 필수교양, major는 후보 트랙의 전공기초, area는 선택필수교양이다 */
export type FirstKind = "kept" | "basic" | "major" | "area";
export interface FirstItem {
  course: Course;
  kind: FirstKind;
  why: string;
}
export interface FirstTerm {
  semester: number;
  cal: { year: number; term: 1 | 2 };
  items: FirstItem[];
  /** 과목을 정하지 않은 학점까지 더한 그 학기의 학점 */
  load: number;
  cap: number;
}
export interface FirstYearPlan {
  terms: FirstTerm[];
  /** 놓지 못한 필수교양. 권장 학기가 이미 지났거나 그 학기에 남은 학점이 없다 */
  missed: Course[];
  /** 자리가 없거나 그 학기에 열리지 않아 놓지 못한 전공기초 */
  over: Course[];
}

type Source = PlanView & { courses: Course[]; byId: Map<string, Course> };

/** 설계할 1학년 학기. 다른 학교에 가는 학기는 뺀다 */
export const firstTermsLeft = (app: PlanView) => FIRST_YEAR.filter((i) => i >= app.current && !isAbroad(app.plans[i]));

/** 가이드에 1학년 이수표가 있는 학부인지. 글로벌인재대학은 한국어 과목으로 된 교양 교육과정이 따로 있다 */
export const hasFirstYearTable = (entry: EntryUnit) => REQ.liberalBasic.every((g) => basicTerm(g.group, { entryId: entry.id }));

/** 이 트랙의 전공기초. 자료가 없어 예시로 채운 과목은 빼고 준다 */
export const basicsOf = (ref: TrackRef) => majorCourses(ref, 1).filter((c) => c.category === "전공기초" && c.source !== "sample");

/** 이름이 관심 분야와 겹치는 그 트랙의 전공 과목 */
export function interestCourses(ref: TrackRef, interests: string[]): Course[] {
  const seen = new Set<string>();
  return majorCourses(ref, 1).filter((c) => {
    const key = normName(c.name);
    if (c.source === "sample" || seen.has(key) || !c.tags.some((t) => interests.includes(t))) return false;
    seen.add(key);
    return true;
  });
}

/** 계획에 담은 과목의 이름. except에 적은 학기의 옮길 수 있는 과목은 뺀다 */
function placedNames(app: Source, except: number[]): Set<string> {
  const names = new Set<string>();
  app.plans.forEach((p, i) => {
    const free = except.includes(i) ? new Set(p.courseIds.filter((id) => !isOwn(id))) : null;
    for (const id of idsOf(p)) {
      const c = app.byId.get(id);
      if (c && !free?.has(id)) names.add(normName(c.name));
    }
  });
  return names;
}

/** 처음 보일 후보 트랙. 이미 담은 전공기초를 빼고 관심 분야와 겹치는 전공 과목이 많은 트랙부터 고른다. 같은 전공기초를 쓰는 트랙은 하나만 고른다 */
export function firstPicks(app: Source, entry: EntryUnit, interests: string[], count: number): string[] {
  const used = placedNames(app, []);
  const rows = entry.refs.map((ref, at) => ({ ref, at, n: interestCourses(ref, interests).length })).sort((a, b) => b.n - a.n || a.at - b.at);
  const out: string[] = [];
  for (const { ref } of rows) {
    const keys = basicsOf(ref).map((c) => normName(c.name));
    if (out.length >= count) break;
    if (!keys.length || keys.some((k) => used.has(k))) continue;
    keys.forEach((k) => used.add(k));
    out.push(ref.track.id);
  }
  return out;
}

export interface FirstOpts {
  /** 후보 트랙의 id. 앞에 있는 것부터 놓는다 */
  tracks: string[];
  /** 남은 학기에 담아 둔 과목을 그대로 둘지. 직접 적은 과목은 늘 둔다 */
  keep: boolean;
  /** 「다른 과목」을 눌러 넘긴 선택필수교양의 id */
  skipped: string[];
}

export function designFirstYear(app: Source, entry: EntryUnit, interests: string[], { tracks, keep, skipped }: FirstOpts): FirstYearPlan {
  const left = firstTermsLeft(app);
  const taken = placedNames(app, keep ? [] : left);
  const terms: FirstTerm[] = left.map((semester) => {
    const items = app
      .mainOf(semester)
      .filter((c) => keep || isOwn(c.id))
      .map((course): FirstItem => ({ course, kind: "kept", why: "담아 둔 과목" }));
    const loose = app.loadOf(semester) - app.mainOf(semester).reduce((acc, c) => acc + c.credits, 0);
    return { semester, cal: app.calOf(semester), items, load: loose + items.reduce((acc, x) => acc + x.course.credits, 0), cap: app.capOf(semester) };
  });
  const put = (t: FirstTerm, course: Course, kind: FirstKind, why: string) => {
    t.items.push({ course, kind, why });
    t.load += course.credits;
    taken.add(normName(course.name));
  };
  const opens = (t: FirstTerm, c: Course) => !c.term || c.term === t.cal.term;
  const fits = (t: FirstTerm, c: Course) => opens(t, c) && t.load + c.credits <= t.cap;
  const count = (t: FirstTerm, category: Course["category"]) => t.items.filter((x) => x.course.category === category).length;
  const lightest = (list: FirstTerm[]) => [...list].sort((a, b) => a.load - b.load || a.semester - b.semester)[0];

  // 1. 필수교양은 학부마다 정해진 학기에 놓는다
  const missed: Course[] = [];
  const placed = app.plans.flatMap((p, i) => (keep || !left.includes(i) ? idsOf(p) : idsOf(p).filter(isOwn)).flatMap((id) => app.byId.get(id) ?? []));
  for (const { group } of REQ.liberalBasic) {
    if (placed.some((c) => c.category === "필수교양" && c.group === group)) continue;
    const course = app.courses.find((c) => c.category === "필수교양" && c.group === group);
    if (!course) continue;
    const term = basicTerm(group, { entryId: entry.id });
    // 휴학이 끼어 1학년에 그 학기가 없으면 열리는 학기 가운데 가벼운 쪽에 놓는다
    const has = FIRST_YEAR.some((i) => app.calOf(i).term === term);
    const at = lightest(terms.filter((t) => fits(t, course) && (!has || t.cal.term === term)));
    if (at) put(at, course, "basic", has ? `${term}학기 필수교양` : "필수교양");
    else missed.push(course);
  }

  // 2. 고른 후보 트랙의 전공기초. 학점이 적은 학기부터 놓아 두 학기를 고르게 한다
  const over: Course[] = [];
  for (const id of tracks) {
    const ref = entry.refs.find((r) => r.track.id === id);
    if (!ref) continue;
    for (const basic of basicsOf(ref)) {
      const key = normName(basic.name);
      if (taken.has(key)) continue;
      const course = app.courses.find((c) => c.forTracks && normName(c.name) === key);
      if (!course) continue;
      const at = lightest(terms.filter((t) => count(t, "전공기초") < PER_TERM && fits(t, course)));
      if (at) put(at, course, "major", `${course.forTracks!.join(" · ")} 전공기초`);
      else if (!over.includes(course)) over.push(course);
    }
  }

  // 3. 선택필수교양. 아직 없는 분야가 먼저고 그 안에서 관심 분야와 겹치는 과목이 먼저다
  const areas = new Set(placed.filter((c) => c.category === "선택필수교양").map((c) => c.group));
  // 봉사 과목과 캡스톤디자인은 먼저 고르지 않는다
  const pool = app.courses.filter((c) => c.category === "선택필수교양" && c.credits === 3 && c.open !== false && !/캡스톤|봉사/.test(c.name) && !skipped.includes(c.id));
  for (const t of terms) {
    while (count(t, "선택필수교양") < PER_TERM && t.load < Math.min(FIRST_TARGET, t.cap)) {
      let best: { course: Course; fresh: boolean; hits: string[] } | null = null;
      for (const course of pool) {
        if (taken.has(normName(course.name)) || !fits(t, course)) continue;
        const now = { course, fresh: !areas.has(course.group), hits: course.tags.filter((x) => interests.includes(x)) };
        if (!best || Number(now.fresh) - Number(best.fresh) > 0 || (now.fresh === best.fresh && now.hits.length > best.hits.length)) best = now;
      }
      if (!best) break;
      const { course, hits } = best;
      put(t, course, "area", [course.group, hits.length > 0 && `관심 분야 ${hits.join(", ")}`].filter(Boolean).join(" · "));
      areas.add(course.group);
    }
  }
  return { terms, missed, over };
}
