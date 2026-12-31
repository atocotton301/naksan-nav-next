// 로드맵 화면의 자료. 학기 줄은 chartData의 termData를 그대로 쓰고 여기서는 과목을 영역으로 묶고 요건이 채워지는 학기를 찾는다.
// 요건이 채워지는 학기는 학기 끝마다 lib/requirements의 evaluate를 다시 돌려서 찾는다. 새로 정한 기준은 없다.
import type { Category, Course } from "../types";
import { creditSplit, requirementItems, termData, UNDECIDED, verdictCounts, type CreditSplit, type TermDatum } from "./chartData";
import type { PlanView } from "./planView";
import { evaluate, isMet, REQ, type Progress, type RequirementStatus } from "./requirements";
import { AWAY_LABEL } from "./termPlan";

export type AreaKey = "lib" | "t1" | "t2" | "gen";

/** 과목이 놓이는 영역. 제1트랙과 제2트랙은 과목의 trackSlot으로 나눈다 */
export const areaOf = (c: Course): AreaKey => (c.trackSlot === 1 ? "t1" : c.trackSlot === 2 ? "t2" : c.category === "일반선택" ? "gen" : "lib");

export interface RoadBar {
  id: string;
  name: string;
  credits: number;
}

export interface RoadLane {
  key: string;
  label: string;
  /** 계획까지 넣은 학점과 기준. 기준이 따로 없는 줄(전공선택, 일반선택)은 need가 없다 */
  total: number;
  need?: number;
  /** 학기마다 놓인 과목 */
  cells: RoadBar[][];
}

export interface RoadArea {
  key: AreaKey;
  label: string;
  /** 트랙 이름 */
  note?: string;
  /** 계획까지 넣은 학점과 기준. 트랙만 기준이 하나로 있다 */
  have: number;
  need?: number;
  lanes: RoadLane[];
}

/** 요건이 채워지는 때 */
export interface RoadMark {
  key: string;
  label: string;
  /** 이 학기를 마치면 채워진다 */
  semester: number;
}

export interface RoadStop extends TermDatum {
  /** 영역별 과목 이름 (교양, 제1트랙, 제2트랙, 일반선택 순서) */
  groups: { area: AreaKey; label: string; bars: RoadBar[] }[];
  marks: RoadMark[];
}

export interface Road {
  stops: RoadStop[];
  areas: RoadArea[];
  marks: RoadMark[];
  split: CreditSplit;
  /** 계획까지 넣어도 못 채우는 요건 수 */
  lackCount: number;
  /** 졸업 예정 달. 요건을 다 채웠고 아직 졸업하지 않았을 때만 있다 (다른 화면과 같은 조건) */
  grad: string | null;
}

export const AREA_LABEL: Record<AreaKey, string> = { lib: "교양", t1: "제1트랙", t2: "제2트랙", gen: "일반선택" };
const FREE = "자유 선택";
/** 일반편입생이 편입하기 전 학기의 자유 선택 (planView의 withTransfer) */
export const TRANSFER = "전적 대학 인정";

/** 요건 묶음마다 처음 채워지는 학기. 끝까지 못 채우면 넣지 않는다 */
function findMarks(app: PlanView, count: number): RoadMark[] {
  const both = (s: RequirementStatus, slot: 1 | 2): Progress[] => {
    const t = slot === 1 ? s.track1 : s.track2;
    return t ? [t.total, t.basic, t.required] : [];
  };
  const checks: { key: string; label: string; of: (s: RequirementStatus) => Progress[] }[] = [
    { key: "liberal", label: "필수교양 충족", of: (s) => [s.liberalBasicTotal] },
    { key: "area", label: "선택필수교양 충족", of: (s) => [s.areaCredits, s.areaCount, s.areaCore] },
    { key: "liberal-total", label: "교양 합계 충족", of: (s) => (REQ.liberalOpen ? [] : [s.liberalTotal]) },
    { key: "t1", label: REQ.solo ? "전공 충족" : "제1트랙 전공 충족", of: (s) => both(s, 1) },
    { key: "t2", label: "제2트랙 전공 충족", of: (s) => both(s, 2) },
    { key: "total", label: "졸업학점 충족", of: (s) => [s.totalCredits] },
  ];
  const ends = Array.from({ length: count }, (_, i) => evaluate(app.takenBefore(i + 1), 0, !!app.student.track2, !!app.student.track1));
  return checks.flatMap(({ key, label, of }) => {
    const semester = ends.findIndex((s) => {
      const list = of(s).filter((p) => p.need > 0);
      return list.length > 0 && list.every(isMet);
    });
    return semester < 0 ? [] : [{ key, label, semester }];
  });
}

export function roadData(app: PlanView): Road {
  const terms = termData(app);
  const n = terms.length;
  const items = requirementItems(app);
  const needOf = new Map(items.map((it) => [it.key, it]));
  const courses = terms.map((t) => app.coursesOf(t.index));
  const bar = (c: Course): RoadBar => ({ id: c.id, name: c.name, credits: c.credits });

  const lane = (key: string, label: string, test: (c: Course) => boolean, needKey?: string): RoadLane => {
    const cells = courses.map((list) => list.filter(test).map(bar));
    const need = needKey ? needOf.get(needKey)?.need : undefined;
    return { key, label, cells, need, total: cells.flat().reduce((acc, b) => acc + b.credits, 0) };
  };
  const major = (slot: 1 | 2): RoadLane[] => {
    const of = (category: Category) => (c: Course) => c.trackSlot === slot && c.category === category;
    return [
      lane(`t${slot}-basic`, "전공기초", of("전공기초"), `t${slot}-basic`),
      lane(`t${slot}-required`, "전공필수", of("전공필수"), `t${slot}-required`),
      lane(`t${slot}-elective`, "전공선택", of("전공선택")),
    ];
  };
  const general: RoadLane = {
    ...lane("gen", "일반선택", (c) => areaOf(c) === "gen"),
    label: "자유 선택",
  };
  for (const t of terms) {
    const put = (key: string, name: string, credits: number) => credits > 0 && general.cells[t.index]!.push({ id: `free-${key}${t.index}`, name, credits });
    put("", t.index < app.entryAt ? TRANSFER : FREE, t.free);
    if (t.away) put("away-", `${AWAY_LABEL[t.away.kind]} 인정 학점`, t.away.credits);
    if (t.season) put("season-", `${t.season.name} ${FREE}`, t.season.free);
  }
  general.total = general.cells.flat().reduce((acc, b) => acc + b.credits, 0);

  const { track1, track2 } = app.student;
  const areas = ([
    {
      key: "lib",
      label: AREA_LABEL.lib,
      lanes: [
        lane("liberal-basic", "필수교양", (c) => !c.trackSlot && c.category === "필수교양", "liberal-basic"),
        lane("area-credits", "선택필수", (c) => !c.trackSlot && c.category === "선택필수교양", "area-credits"),
      ],
    },
    // 제1트랙을 정하기 전에는 전공기초만 듣는다
    track1
      ? { key: "t1", label: REQ.solo ? "전공" : AREA_LABEL.t1, note: track1.track.name, lanes: major(1) }
      : { key: "t1", label: AREA_LABEL.t1, note: UNDECIDED, lanes: major(1).slice(0, 1).map((l) => ({ ...l, need: undefined })) },
    ...(track2 ? [{ key: "t2" as const, label: AREA_LABEL.t2, note: track2.track.name, lanes: major(2) }] : []),
    { key: "gen", label: AREA_LABEL.gen, lanes: [general] },
  ] as Omit<RoadArea, "have">[]).map((a): RoadArea => ({ ...a, have: a.lanes.reduce((acc, l) => acc + l.total, 0), need: needOf.get(`${a.key}-total`)?.need }));

  const marks = findMarks(app, n);
  const stops: RoadStop[] = terms.map((t) => ({
    ...t,
    groups: areas
      .map((a) => ({ area: a.key, label: a.label, bars: a.lanes.flatMap((l) => l.cells[t.index]!) }))
      .filter((g) => g.bars.length > 0),
    marks: marks.filter((m) => m.semester === t.index),
  }));
  const lackCount = verdictCounts(items).lack;
  return {
    stops,
    areas,
    marks,
    split: creditSplit(app),
    lackCount,
    grad: lackCount === 0 && app.gradAt >= app.current ? app.gradOf(app.gradAt) : null,
  };
}
