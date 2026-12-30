// 시간표 짜기 검사: 모든 경우를 따져 본 답과 같은지, 실제 분반으로 겹치지 않게 짜는지, 얼마나 걸리는지 본다. 실행: npm run check:timetable
import { PEER_ROWS } from "../src/data/peers";
import { buildCatalog, commonCourses, sharedTrack2Courses } from "../src/data/curriculum";
import { COLLEGES } from "../src/data/majors";
import { SECTIONS_2026 } from "../src/data/sections2026";
import { applyRequirementVersion } from "../src/lib/requirements";
import { clash, costOf, makeTables, NO_PREFS, sectionsOf, WEEK, type Prefs, type Section, type Table, type Want } from "../src/lib/timetable";
import type { Course, Student } from "../src/types";

let failed = 0;
const check = (name: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed += 1;
  console.log(`${ok ? "통과" : "실패"}  ${name}${ok || detail === "" ? "" : `\n      ${JSON.stringify(detail).slice(0, 400)}`}`);
};
let seed = 7;
const rnd = (n: number) => ((seed = (seed * 48271) % 2147483647), seed % n);
const prefsOf = (): Prefs => ({ span: (["all", "all", "day", "night"] as const)[rnd(4)]!, free: WEEK.filter(() => rnd(5) === 0), late: rnd(3) === 0 });
const okTable = (t: Table) => {
  const list = Object.values(t.picks).filter((s): s is Section => !!s);
  return list.every((a, i) => list.slice(i + 1).every((b) => !clash(a, b))) && costOf(list, t.dropped.length, prefs).cost === t.cost;
};
let prefs = NO_PREFS;

// 1) 작은 문제는 모든 경우와 견준다
{
  const starts = [540, 630, 720, 810, 900, 990, 1080, 1165];
  let wrong = 0;
  for (let i = 0; i < 400; i++) {
    prefs = prefsOf();
    const wants: Want[] = Array.from({ length: 2 + rnd(4) }, (_, c) => ({
      id: `c${c}`,
      sections: Array.from({ length: 1 + rnd(4) }, (_, k) => ({ key: `c${c}-${k}`, name: `${k}`, night: 0 as const, online: 0, first: false, cross: true, meets: Array.from({ length: 1 + rnd(2) }, () => { const from = starts[rnd(8)]!; return { day: WEEK[rnd(3)]!, from, to: from + 75, room: "", text: "" }; }) })),
    }));
    let min = Infinity;
    const go = (at: number, list: Section[], drop: number) => {
      if (at === wants.length) return void (min = Math.min(min, costOf(list, drop, prefs).cost));
      for (const s of wants[at]!.sections) if (!list.some((o) => clash(o, s))) go(at + 1, [...list, s], drop);
      go(at + 1, list, drop + 1);
    };
    go(0, [], 0);
    const { tables } = makeTables(wants, prefs);
    if (tables[0]?.cost !== min || !tables.every(okTable) || tables.some((t, k) => k > 0 && t.cost < tables[k - 1]!.cost)) wrong += 1;
  }
  check("작은 문제 400개에서 모든 경우를 따진 답과 같음", wrong === 0, wrong);
}

// 2) 예시 로드맵의 학기마다 실제 분반으로 짠다
{
  const refs = COLLEGES.flatMap((c) => c.units.flatMap((u) => u.tracks.filter((t) => !t.disabled).map((track) => ({ college: c.name, unit: u.name, track }))));
  const at = (id: string | null) => refs.find((r) => r.track.id === id || r.track.name === id);
  let n = 0, courses = 0, none = 0, drop = 0, slow = 0, bad = 0, cut = 0, total = 0;
  const worst: string[] = [];
  for (const [i, [year, one, two, , , plans]] of PEER_ROWS.entries()) {
    const s: Student = { studentId: "x", entryYear: 2000 + year, track1: at(one), track2: at(two), interests: [] };
    if (!s.track1) continue;
    applyRequirementVersion(s);
    const byId = new Map<string, Course>([...buildCatalog(s).courses, ...sharedTrack2Courses(s), ...commonCourses(s)].map((c) => [c.id, c]));
    for (const [sem, [, ...ids]] of plans.entries()) {
      const term = ((sem % 2) + 1) as 1 | 2;
      const list = ids.flatMap((id) => byId.get(id) ?? []);
      if (!list.length) continue;
      const wants = list.map((c) => ({ id: c.id, sections: sectionsOf(SECTIONS_2026[term], c) }));
      prefs = i % 2 ? prefsOf() : NO_PREFS;
      const t0 = performance.now();
      const { tables, done } = makeTables(wants, prefs);
      const ms = performance.now() - t0;
      n += 1; total += ms; slow = Math.max(slow, ms); cut += done ? 0 : 1; courses += list.length; none += wants.filter((w) => !w.sections.length).length;
      drop += tables[0]?.dropped.length ?? 0;
      if (!tables.every(okTable)) bad += 1;
      if (tables[0]?.dropped.length) worst.push(`${i} ${sem} ${tables[0].dropped.join()}`);
    }
  }
  console.log(`      학기 ${n}개 · 과목 ${courses}개 · 분반 없음 ${none} · 겹쳐서 못 넣음 ${drop} · 평균 ${(total / Math.max(1, n)).toFixed(1)}ms · 최대 ${slow.toFixed(0)}ms · 끝까지 못 따짐 ${cut}`);
  if (worst.length) console.log(`      ${worst.slice(0, 6).join(" / ")}`);
  check("실제 분반: 겹치는 시간표가 없음", bad === 0 && n > 50, { bad, n });
  check("실제 분반: 한 학기를 짜는 데 1초 안", slow < 1000, slow);
}

// 3) 고른 분반을 지킨다
{
  const s = (key: string, day: string, from: number): Section => ({ key, name: key, night: 0, online: 0, first: false, cross: true, meets: [{ day, from, to: from + 75, room: "", text: "" }] });
  const wants: Want[] = [{ id: "a", sections: [s("a-1", "월", 540), s("a-2", "화", 540)] }, { id: "b", sections: [s("b-1", "월", 540)] }];
  check("겹치지 않는 쪽을 고름", makeTables(wants, NO_PREFS).tables[0]!.picks.a!.key === "a-2");
  const locked = makeTables(wants, NO_PREFS, { a: "a-1" }).tables;
  check("고정한 분반끼리 겹치면 하나를 넣지 않음", locked[0]!.dropped.length === 1 && locked.every((t) => !t.picks.a || t.picks.a.key === "a-1"));
  check("없는 분반을 고정했으면 무시", makeTables(wants, NO_PREFS, { a: "zz" }).tables[0]!.dropped.length === 0);
  check("담은 과목이 없으면 빈 시간표", makeTables([], NO_PREFS).tables[0]!.days.length === 0);
}
console.log(failed ? `\n실패 ${failed}건` : "\n모두 통과");
process.exit(failed ? 1 : 0);
