// 지난 학기 담기. 성적이나 수강 내역 표를 붙여 넣으면 학기별로 읽은 과목을 보이고 학생이 확인한 것만 담는다.
// 성적 PDF를 고르면 같은 꼴의 표로 바꿔 똑같이 읽는다 (lib/gradePdf).
// 놓는 순서: PDF 고르기나 붙여 넣기 → 읽은 과목 확인(줄마다 켜고 끄기, 담을 학기, 못 찾은 과목의 직접 입력) → 담기 완료.
// 읽기는 lib/pasteImport.ts가 한다. 붙여 넣은 글과 성적은 이 기기 안에서만 읽고 저장하지 않는다. 현학기 표의 담당교수와 연락처는 붙여 넣는 즉시 버린다 (tidyPaste).
import "./past-import.css";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { go } from "../App";
import { normName } from "../data/hansung";
import { attendedFrom, attendedOf, standingOf } from "../lib/attended";
import { sheetBlank, sheetGaps, sheetShort, sheetSlots, sheetText, sheetZero, type GradeSheet } from "../lib/gradePdf";
import {
  clashOf,
  CREDITS_MAX,
  defaultTargets,
  groupName,
  kindChoices,
  kindKey,
  parsePaste,
  spotOf,
  spotsOf,
  TARGET_ASK,
  TARGET_SKIP,
  targetsInOrder,
  termName,
  tidyPaste,
  type Draft,
  type PasteGroup,
  type PasteResult,
  type PasteRow,
} from "../lib/pasteImport";
import { trackCount } from "../lib/planView";
import { getSchool, readRecords, recordsTable, SCHOOL, SYSTEMS, type StudyRecord } from "../lib/schoolLink";
import { guessTracks, type TrackGuess } from "../lib/sheetTracks";
import { AWAY_LABEL, idsOf, isFilled, isOwn, seasonName } from "../lib/termPlan";
import { calFrom, calIndex, REGULAR, TRACK_GROUPS, upcomingCalendar, useApp, type App } from "../state/store";
import type { Course } from "../types";
import { Icon } from "../ui/icons";
import { Button, CatTag, countsAs, Notice, Panel, Stat } from "../ui/kit";
import { GAP_WHY, gapTitle, pastIsExample, SWAPPED } from "../ui/PastHint";
import { handSheet, SheetPick } from "../ui/SheetPick";
import { CourseName } from "../ui/words";

/** 다른 화면(학기 일정)에 다녀와도 붙여 넣은 글이 남게 한다. 저장하지 않으므로 새로 고치면 사라진다 */
let kept: {
  who: string;
  text: string;
  /** 성적 PDF에서 읽은 표면 확인할 것 */
  from?: SheetInfo;
  /** 열자마자 과목을 찾을지 */
  run?: boolean;
} = { who: "", text: "" };
/** 자료 지우기에서 부른다. 한 기기를 이어 쓰는 다른 학생에게 남기지 않는다 */
export const dropPaste = () => {
  kept = { who: "", text: "" };
  handSheet(null);
};

/** 성적 PDF를 읽은 결과에서 화면에 알릴 것 */
interface SheetInfo {
  /** PDF의 학번이 내 정보와 다르면 그 PDF. 시작 화면으로 넘길 때 쓴다 */
  other?: GradeSheet;
  /** 표에 적힌 신청학점과 읽은 학점이 다른 학기 */
  gaps: string[];
  /** 몇 학기인지 알 수 없어 담지 못한 상자의 제목 */
  unread: string[];
  /** 성적 칸을 읽지 못한 과목 */
  blank: string[];
  /** 담지 않는 0학점 과목 */
  zero: string[];
  /** 읽은 학기의 취득학점을 더해도 맨 위의 취득학점에 모자라는 만큼 */
  short: number;
  /** 모든 학기의 신청학점이 읽은 학점과 같으면 그 합 */
  matched?: number;
  /** 현학기 표만 있는 PDF인지 */
  now: boolean;
  /** PDF에 있는 정규 학기. 과목을 못 읽은 학기도 다닌 학기다. 현학기 PDF는 다른 학기를 알 수 없어 비워 둔다 */
  slots: number[];
  /** 제2트랙으로 센 과목 수 */
  second: number;
  /** PDF의 제1트랙, 제2트랙 과목이 어느 트랙의 교육과정에 있는지 */
  tracks: [TrackGuess | null, TrackGuess | null];
  /** 읽은 표를 손으로 고쳤는지 */
  edited?: boolean;
}
const sum = (list: number[]) => list.reduce((acc, n) => acc + n, 0);
const infoOf = (sheet: GradeSheet, studentId: string): SheetInfo => {
  const gaps = sheetGaps(sheet);
  const short = sheetShort(sheet);
  const unread = sheet.unread ?? [];
  return {
    ...(sheet.studentId && sheet.studentId !== studentId && { other: sheet }),
    gaps: gaps.map((t) => `${t.year}년 ${t.season ? seasonName(t.term) : `${t.term}학기`}(${t.applied !== undefined ? `신청 ${t.applied}학점, ` : ""}읽음 ${t.read}학점)`),
    unread,
    blank: sheetBlank(sheet).map((r) => r.name),
    zero: sheetZero(sheet).map((r) => r.name),
    short: gaps.length || unread.length ? 0 : short,
    ...(!gaps.length && !unread.length && !short && sheet.terms.every((t) => t.applied !== undefined) && { matched: sum(sheet.terms.map((t) => t.applied!)) }),
    now: !!sheet.now,
    slots: sheet.now ? [] : sheetSlots(sheet),
    second: sheet.terms.flatMap((t) => t.rows).filter((r) => r.slot === 2).length,
    tracks: guessTracks(sheet, TRACK_GROUPS.flatMap((g) => g.refs)),
  };
};
/** 시작 화면에서 읽은 성적 PDF를 넘겨받는다. 이 화면이 열리면 바로 과목을 찾는다 */
export const keepSheet = (who: string, sheet: GradeSheet) => void (kept = { who, text: sheetText(sheet), from: infoOf(sheet, who), run: true });

/** 과목 줄 하나를 어떻게 담을지. 첫 값은 읽은 그대로이고 학생이 고친다 */
interface Pick {
  on: boolean;
  /** 교육과정 과목 대신 직접 입력 과목으로 담는다 */
  own: boolean;
  /** 직접 입력 칸을 펼쳤는지 */
  open: boolean;
  name: string;
  credits: number | null;
  /** kindKey로 적은 이수구분. 아직 고르지 않았으면 빈 글자 */
  kind: string;
  guess: Draft["guess"];
}
const firstPick = ({ off, own, draft }: PasteRow): Pick => ({ on: !off, own, open: false, name: draft.name, credits: draft.credits, kind: draft.kind ? kindKey(draft.kind) : "", guess: draft.guess });

/** 화면에 보일 과목 줄 */
interface Item {
  row: PasteRow;
  pick: Pick;
  name: string;
  credits: number;
  /** 이미 담겨 있는 자리 (spotOf) */
  at?: number;
  /** 그 과목을 어떻게 할지 (clashOf). 담을 학기를 고르기 전이면 null이다 */
  clash: ReturnType<typeof clashOf>;
  /** 이미 담겨 있어 건너뛰는지 */
  already: boolean;
  /** 담을 과목인지 */
  live: boolean;
  /** 담으려면 채울 칸이 남았는지 */
  lack: boolean;
}

type Entry = Parameters<App["importCourses"]>[0][number];

const OFF: Record<NonNullable<PasteRow["off"]>, string> = { fail: "제외", drop: "철회나 포기로 제외", repeat: "재수강 전 기록" };
const EXAMPLE = "예시 표 (실제 성적 아님)";

/** 예시 표. 이 학생의 교육과정에서 골라 표를 복사한 꼴로 만든다. 재수강, 계절학기, 교육과정에 없는 과목이 하나씩 들어 있다 */
function exampleText({ courses, calOf, saved }: App): string {
  const used = new Set<string>();
  const take = (n: number, pred: (c: Course) => boolean) =>
    courses
      .filter((c) => c.source !== "sample" && !isOwn(c.id) && !c.id.startsWith("gen:") && !used.has(normName(c.name)) && pred(c))
      .sort((a, b) => a.grade - b.grade)
      .slice(0, n)
      .map((c) => {
        used.add(normName(c.name));
        return c;
      });
  const line = (c: Course, grade: string) => [c.code ?? "", c.name, c.category, c.credits, grade].join("\t");
  const major = (n: number, term: 1 | 2) => take(n, (c) => c.trackSlot === 1 && (c.term ?? term) === term);
  const head = (i: number, season = false) => ["", termName({ cal: calOf(i), season }), "과목코드\t교과목명\t이수구분\t학점\t성적"];

  const first = [...major(3, calOf(0).term), ...take(2, (c) => c.category === "필수교양")];
  const again = first[2];
  const lines = [EXAMPLE, ...head(0), ...first.map((c) => line(c, c === again ? "F" : "A0"))];
  if (saved.current > 0) {
    lines.push(...head(0, true), ...take(1, (c) => c.category === "선택필수교양").map((c) => line(c, "B+")));
    lines.push(...head(1), ...(again ? [line(again, "B0")] : []), ...major(2, calOf(1).term).map((c) => line(c, "A+")));
    lines.push("\t컴퓨터 활용 입문(예시)\t전공선택\t3\tB+", "\t진로 탐색 이야기(예시)\t\t1\tP");
  }
  return lines.join("\n");
}

export function PastImport() {
  const app = useApp();
  const { saved, courses, byId, plans, current, labelOf, calOf } = app;
  const [text, setText] = useState(() => (kept.who === saved.studentId ? kept.text : ""));
  const [sheet, setSheet] = useState(() => (kept.who === saved.studentId ? kept.from : undefined));
  const [error, setError] = useState("");
  const [say, setSay] = useState("");
  const [result, setResult] = useState<PasteResult | null>(null);
  const [picks, setPicks] = useState<Record<number, Pick>>({});
  /** 묶음마다 담을 학기. TARGET_ASK는 아직 고르지 않음, TARGET_SKIP은 담지 않기 */
  const [targets, setTargets] = useState<number[]>([]);
  const [wipe, setWipe] = useState(() => pastIsExample(saved));
  /** 담기를 눌렀는데 고르지 않은 칸이 남아 있었는지 */
  const [tried, setTried] = useState(false);
  const [job, setJob] = useState<{ entries: Entry[]; want: number; again: number; kept: boolean } | null>(null);
  const [done, setDone] = useState<{ added: number; skipped: number; again: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const uid = useId();

  const write = (next: string, from?: SheetInfo) => {
    kept = { who: saved.studentId, text: next, from };
    setText(next);
    setSheet(from);
    setError("");
  };
  // 단계가 바뀌면 새로 나온 판의 처음으로 간다. 첫 화면에서는 그대로 둔다
  const step = done ? "done" : result ? "check" : "paste";
  const before = useRef(step);
  useEffect(() => {
    if (before.current === step) return;
    before.current = step;
    const to = step === "paste" ? area.current : box.current;
    to?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: "start" });
  }, [step]);

  const now = calIndex(upcomingCalendar());
  /** 담겨 있는 과목이 어느 자리에 있는지 */
  const spots = useMemo(() => spotsOf(plans, (id) => byId.get(id)?.name ?? id), [plans, byId]);

  /** 초과학기에 다니면 4-2가 지금 학기라 그 뒤에 들은 과목은 4-2에 담는다 */
  const isExtra = ({ term }: PasteGroup) => current === REGULAR - 1 && !!term?.cal && calIndex(term.cal) > calIndex(calOf(current)) && calIndex(term.cal) <= now;
  const aim = (list: PasteGroup[]) => defaultTargets(list, current, calOf).map((t, i) => (t === TARGET_ASK && isExtra(list[i]!) ? current : t));

  const find = (source = text, official = !!sheet) => {
    const next = parsePaste(source, [...courses, ...app.common], app.student.entryYear, official);
    const rows = next.groups.flatMap((g) => g.rows);
    if (rows.length === 0) {
      setError("과목을 찾지 못했습니다. 줄마다 과목코드나 과목 이름이 있어야 합니다.");
      area.current?.focus();
      return;
    }
    setResult(next);
    setPicks(Object.fromEntries(rows.map((r) => [r.line, firstPick(r)])));
    setTargets(aim(next.groups));
    setTried(false);
    setSay(`과목 ${rows.length}개를 읽었습니다.`);
  };
  // 시작 화면에서 넘어온 성적표는 바로 읽는다
  useEffect(() => {
    if (!kept.run || kept.who !== saved.studentId) return;
    kept = { ...kept, run: false };
    find(kept.text, !!kept.from);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const readSheet = (got: GradeSheet) => {
    const table = sheetText(got);
    write(table, infoOf(got, saved.studentId));
    setRecord(null);
    find(table, true);
  };
  /** 성적이 있는 학기에 맞춰 다닌 학기를 고친 뒤 담을 학기를 다시 맞춘다 */
  const [refit, setRefit] = useState(false);
  useEffect(() => {
    if (!refit || !result) return;
    setRefit(false);
    setTargets(aim(result.groups));
    setSay("다닌 학기를 성적표에 맞췄습니다.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refit, result, current, calOf]);
  /** 학교와 이어져 있으면 이수 내역을 받아 붙여 넣은 표와 똑같이 읽는다 */
  const [busy, setBusy] = useState(false);
  const [login, setLogin] = useState(false);
  /** 이수 내역과 함께 받아 저장한 평점과 F 여부, 입학 구분 */
  const [record, setRecord] = useState<StudyRecord | null>(null);
  const fetchNow = async () => {
    setBusy(true);
    setLogin(false);
    setError("");
    const got = await getSchool("records");
    setBusy(false);
    const data = "why" in got ? got : readRecords(got.text);
    if ("why" in data) {
      setLogin("login" in data && !!data.login);
      return setError(data.why);
    }
    if (!("courses" in data)) return;
    const table = recordsTable(data);
    write(table);
    // 담을 과목이 없어도 새 평점은 남아야 하므로 과목을 담기 전에 저장한다
    const next = { gpa: data.gpa, failed: data.failed, admission: data.admission };
    app.setRecord(next);
    setRecord(next);
    find(table, false);
  };
  const paste = async () => {
    try {
      const got = await navigator.clipboard.readText();
      if (!got.trim()) throw new Error();
      write(tidyPaste(text.trim() ? `${text.trimEnd()}\n${got}` : got), text.trim() && sheet ? { ...sheet, edited: true } : undefined);
      setSay("붙여 넣었습니다.");
    } catch {
      setSay("");
      setError("복사한 글을 읽지 못했습니다. 위 칸에 직접 붙여 넣습니다.");
    }
    area.current?.focus();
  };

  const hasPast = plans.slice(0, current).some(isFilled);
  const clear = wipe && hasPast;
  // 지난 학기를 비우고 담을 때 비울 마지막 학기. 지금 학기에도 담으면 지금 학기까지 비운다
  const emptied = clear ? Math.max(current - 1, ...(result?.groups ?? []).map((g, i) => (g.rows.some((r) => picks[r.line]!.on) ? targets[i]! : -1))) : -1;
  const filled = plans.map((_, i) => i).filter((i) => i < Math.max(current, emptied + 1) && isFilled(plans[i]));
  const awayGone = filled.reduce((acc, i) => acc + (plans[i]!.away?.credits ?? 0), 0);
  const missed = (result?.ignored ?? []).filter((x) => x.missed);
  // 성적 PDF로 만든 표에서 넘긴 줄은 앱이 적은 머리 줄뿐이다
  const skipped = sheet && !sheet.edited ? [] : (result?.ignored ?? []).filter((x) => !x.missed);
  const groups = (result?.groups ?? []).map((group, gi) => {
    const target = targets[gi]!;
    const items = group.rows.map((row): Item => {
      const pick = picks[row.line]!;
      const name = pick.own ? pick.name : row.course!.name;
      const had = (spots.get(normName(name)) ?? []).filter((s) => s >= spotOf(emptied + 1));
      const to = spotOf(target, group.term?.season);
      const clash = target < 0 ? null : clashOf(had, to, current);
      const already = clash === "keep";
      const at = clash === "again" ? Math.max(...had.filter((s) => s < to)) : clash === "keep" ? had.find((s) => s >= to) : had[0];
      const live = pick.on && !already && target !== TARGET_SKIP;
      return { row, pick, name, credits: (pick.own ? pick.credits : row.course!.credits) ?? 0, at, clash, already, live, lack: live && pick.own && !(pick.name.trim() && pick.credits && pick.kind) };
    });
    return { group, target, items, live: items.filter((x) => x.live) };
  });
  const live = groups.flatMap((g) => g.live);
  const todo = groups.filter((g) => g.target === TARGET_ASK && g.live.length).length + live.filter((x) => x.lack).length;
  /** 달력에 맞는 학기가 없는 묶음 */
  const lost = groups.filter((g) => g.target === TARGET_ASK && g.group.term);
  /** 성적이 F라 담지 않는데 앞 학기에 담겨 있는 과목. 재수강하면 최종 성적(F 포함)만 인정된다 (학업이수가이드 11쪽) */
  const lapsed = groups.flatMap((g) => g.items).filter((x) => x.row.off === "fail" && x.clash === "again" && !live.some((l) => normName(l.name) === normName(x.name)));
  // 표에 적힌 학기만 다닌 것으로 보면 쉰 학기가 나온다. 그대로 고치면 묶음이 모두 제 학기를 찾을 때만 권한다
  const inTable = [...new Set([...groups.flatMap(({ group: { term } }) => (term?.cal && !term.season ? [calIndex(term.cal)] : [])), ...(sheet?.slots ?? [])])];
  // 현학기 표처럼 일부 학기만 붙여 넣었으면 이미 담아 둔 학기도 다닌 학기다. 그 학기들이 제자리에 남을 때만 권한다
  const stay = plans.flatMap((p, i) => (i > emptied && i < current && isFilled(p) ? [i] : []));
  const partial = inTable.length < stay.length;
  const graded = partial ? [...new Set([...inTable, ...stay.map((i) => calIndex(calOf(i)))])] : inTable;
  const { entryYear } = app.student;
  const attended = attendedOf(entryYear, plans, calOf, current, now, app.student.admission);
  /** 다닌 것으로 되어 있는데 성적 PDF에 없는 학기. PDF의 마지막 학기까지만 본다. 교환학생은 성적이 따로 없다 */
  const idle: number[] = [];
  if (sheet?.slots.length && !sheet.other && !sheet.edited)
    for (let s = entryYear * 2; s < Math.max(...sheet.slots); s++) if (!sheet.slots.includes(s) && !attended.off.includes(s) && !plans.some((p, i) => p.away && calIndex(calOf(i)) === s)) idle.push(s);
  const fitted = (lost.length || idle.length) && graded.length ? standingOf(entryYear, attendedFrom(entryYear, graded, now, attended, true), now) : null;
  const canFit = !!fitted?.save && graded.every((s) => fitted.stepOf(s) !== undefined) && (!partial || stay.every((i) => fitted.stepOf(calIndex(calOf(i))) === i));
  const extra = groups.filter((g) => isExtra(g.group) && g.target === current && g.live.length);
  const inOrder = result ? targetsInOrder(result.groups, current) : [];
  const canOrder = !partial && groups.every((g, i) => !g.group.term || inOrder[i] !== TARGET_ASK);
  /** 이대로 담아도 비어 있는 최근 학기. 누적 성적표에는 막 끝난 학기가 없을 수 있다 */
  const gapLeft = result && sheet && !sheet.now && !sheet.other && !groups.some((g) => g.target === TARGET_ASK && g.live.length) ? gapTitle(app, (i) => (i > emptied && isFilled(plans[i])) || groups.some((g) => g.target === i && g.live.length > 0)) : "";
  // 넓은 화면에서는 한 해가 한 줄이고 왼쪽이 1학기, 오른쪽이 2학기다. 계절학기는 앞 학기 아래에 쌓는다
  const halves: { key: string; second: boolean; at: number[] }[] = [];
  groups.forEach(({ group: { term } }, i) => {
    const second = term ? (term.cal ? term.cal.term === 2 : term.at! % 2 === 1) : false;
    const key = term ? `${term.cal?.year ?? Math.floor(term.at! / 2)}-${second}` : "none";
    const last = halves[halves.length - 1];
    if (last?.key === key) last.at.push(i);
    else halves.push({ key, second, at: [i] });
  });
  /** 성적 PDF의 트랙이 내 정보의 트랙과 다른 것 */
  const offTracks = ([1, 2] as const).flatMap((slot) => {
    if (!sheet || sheet.other) return [];
    const guess = sheet.tracks[slot - 1]!;
    const mine = slot === 1 ? app.student.track1 : app.student.track2;
    return (guess && guess.ref.track.id !== mine?.track.id) || (slot === 2 && sheet.second > 0 && !mine) ? [{ slot, guess, mine: mine?.track.name }] : [];
  });
  const kinds = useMemo(() => kindChoices(trackCount(app.student)), [app.student]);
  const kindOf = (key: string) => kinds.flatMap((g) => g.kinds).find((k) => k.key === key)?.kind;

  /** 성적표에는 전공인데 셀 트랙이 없어 일반선택으로 담는 과목. 트랙을 고르면 다시 센다 */
  const isWaiting = ({ row: { draft }, pick }: Item) => !!draft.category?.startsWith("전공") && draft.kind?.category === "일반선택" && pick.kind === kindKey(draft.kind);

  const edit = (line: number, patch: Partial<Pick>) => setPicks((prev) => ({ ...prev, [line]: { ...prev[line]!, ...patch } }));
  /** 같은 과목은 한 번만 담으므로 하나를 켜면 이름이 같은 다른 줄은 꺼진다 */
  const turn = ({ row, name }: Item, on: boolean) =>
    setPicks((prev) => {
      const next = { ...prev, [row.line]: { ...prev[row.line]!, on } };
      if (on) for (const x of groups.flatMap((g) => g.items)) if (x.row !== row && normName(x.name) === normName(name)) next[x.row.line] = { ...next[x.row.line]!, on: false };
      return next;
    });

  const submit = () => {
    if (todo > 0) {
      setTried(true);
      box.current?.querySelector<HTMLElement>("[data-need]")?.focus();
      return;
    }
    const entries = groups.flatMap(({ group, target, live: list }): Entry[] =>
      list.length
        ? [
            {
              semester: target,
              season: group.term?.season,
              courseIds: list.flatMap((x) => (x.pick.own ? [] : [x.row.course!.id])),
              own: list.flatMap((x) => (x.pick.own ? [{ name: x.pick.name, credits: x.pick.credits!, ...kindOf(x.pick.kind)!, waits: isWaiting(x) }] : [])),
            },
          ]
        : [],
    );
    // 비우기를 먼저 저장하고 담기는 그 결과를 보고 한다 (아래의 효과). importCourses는 부른 때의 계획에 담고 다른 학기에 있던 과목을 옮긴다
    const clearing = clear ? filled : [];
    if (clearing.length) app.saveVersion(SWAPPED);
    for (const i of clearing) {
      const p = plans[i]!;
      p.courseIds.forEach((id) => app.removeCourse(i, id));
      if (p.free) app.setFree(i, 0);
      if (p.season) app.setSeason(i, false);
      if (p.away) app.setAway([i], null);
    }
    setJob({ entries, want: live.length, again: live.filter((x) => x.clash === "again").length, kept: clearing.length > 0 });
  };
  useEffect(() => {
    if (!job) return;
    const added = app.importCourses(job.entries, job.kept);
    setJob(null);
    setDone({ added, skipped: job.want - added, again: job.again });
    setSay(`과목 ${added}개를 담았습니다.`);
    setResult(null);
    dropPaste();
    setText("");
    setSheet(undefined);
    // 이어서 더 담을 때 방금 담은 것을 비우지 않는다
    setWipe(false);
  }, [job, app]);

  const status = (
    <p className="sr" role="status">
      {say}
    </p>
  );

  /** 담겨 있는 과목으로 센 비어 있는 최근 학기 */
  const gap = result ? "" : gapTitle(app);

  if (done)
    return (
      <>
        {status}
        <div className="pi-step" ref={box} tabIndex={-1}>
          <Panel title="담기 완료">
            <div className="stats pi-stats">
              <Stat label="담은 과목" value={done.added} unit="개" />
              <Stat label="이수 학점" value={app.statusDone.totalCredits.have} unit="학점" />
            </div>
            <p className="text">
              {done.again > 0 && `재수강 과목 ${done.again}개는 앞 학기에서 옮겼습니다. `}
              {done.skipped > 0 && `이미 담은 과목 ${done.skipped}개는 건너뛰었습니다. `}
              담기 전 설계는 <a href="#/me">내 정보의 저장한 설계</a>에서 되돌립니다.
            </p>
            {gap && (
              <div className="confirm" role="group" aria-label={gap}>
                <b>{gap}</b>
                <p>{GAP_WHY}. 종합정보시스템의 「성적조회(현학기)」 표를 복사해 붙여 넣거나 학업계획에서 직접 담습니다.</p>
                <div className="confirm__btns">
                  <Button size="sm" variant="pri" icon="paste" onClick={() => setDone(null)}>
                    현학기 표 붙여 넣기
                  </Button>
                </div>
              </div>
            )}
            <div className="pi-acts">
              <Button variant={gap ? undefined : "pri"} icon="plan" href="#/plan">
                학업계획
              </Button>
              <Button icon="donut" href="#/home">
                학업 현황
              </Button>
              {!gap && (
                <Button className="btn--quiet" onClick={() => setDone(null)}>
                  더 담기
                </Button>
              )}
            </div>
          </Panel>
        </div>
      </>
    );

  if (!result)
    return (
      <>
        {status}
        {current === 0 && <Notice warn>지금 학기가 {labelOf(0)}이라 지난 학기가 없습니다. 다르면 위의 학기 변경에서 고칩니다.</Notice>}
        {gap && !pastIsExample(saved) && (
          <div className="confirm" role="group" aria-label={gap}>
            <b>{gap}</b>
            <p>
              {GAP_WHY}. 종합정보시스템의 「성적조회(현학기)」 표를 복사해 아래 칸에 붙여 넣거나 <a href="#/plan">학업계획에서 직접</a> 담습니다.
            </p>
          </div>
        )}
        <div className="cols cols--7-5 pi-step" ref={box}>
          <Panel title={SCHOOL.records ? "이수 내역 가져오기" : "성적표에서 담기"} meta="이 기기 안에서만 읽습니다">
            <div className="pi-pdf">
              <SheetPick now variant="btn--pri btn--lg" onRead={readSheet} />
              <p>종합정보시스템에서 저장한 성적 PDF를 고르면 학기별 과목을 읽습니다. 파일은 이 기기 밖으로 나가지 않습니다.</p>
            </div>
            {SCHOOL.records && (
              <Button variant="pri" icon="school" disabled={busy} onClick={() => void fetchNow()}>
                {busy ? "가져오는 중" : `${SYSTEMS.records.name}에서 가져오기`}
              </Button>
            )}
            <form
              className="pi-form"
              onSubmit={(e) => {
                e.preventDefault();
                setRecord(null);
                const clean = tidyPaste(text);
                if (clean !== text) write(clean, sheet);
                find(clean);
              }}
            >
              <div className="field">
                <label htmlFor={`${uid}-text`}>PDF가 없으면 복사한 표 붙여 넣기</label>
                <textarea
                  ref={area}
                  id={`${uid}-text`}
                  className="pi-text"
                  rows={11}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder={"2025학년도 1학기\n과목코드  교과목명  이수구분  학점  성적\n…\n2025학년도 2학기\n…"}
                  value={text}
                  aria-invalid={!!error}
                  aria-describedby={error ? `${uid}-error` : undefined}
                  onChange={(e) => {
                    // 손으로 고치는 동안에는 글이 바뀌지 않게 하고 붙여 넣었을 때만 현학기 표를 고쳐 쓴다
                    const typed = /^(?:insertText|insertCompositionText|insertLineBreak|delete)/.test((e.nativeEvent as InputEvent).inputType ?? "");
                    const next = typed ? e.target.value : tidyPaste(e.target.value);
                    write(next, next.trim() && sheet ? { ...sheet, edited: true } : undefined);
                  }}
                />
              </div>
              {error && (
                <p className="error" role="alert" id={`${uid}-error`}>
                  {error}
                  {login && (
                    <>
                      {" "}
                      <a href={SYSTEMS.records.url} target="_blank" rel="noreferrer">
                        로그인
                      </a>
                    </>
                  )}
                </p>
              )}
              <div className="pi-acts">
                {!!navigator.clipboard?.readText && (
                  <Button variant="soft" icon="paste" onClick={paste}>
                    붙여 넣기
                  </Button>
                )}
                <Button
                  onClick={() => {
                    write(exampleText(app));
                    setSay("예시 표를 넣었습니다.");
                  }}
                >
                  예시 표
                </Button>
                {text && (
                  <Button
                    className="btn--quiet"
                    onClick={() => {
                      write("");
                      area.current?.focus();
                    }}
                  >
                    지우기
                  </Button>
                )}
                <button type="submit" className="btn btn--pri pi-find" disabled={!text.trim()}>
                  과목 찾기
                </button>
              </div>
            </form>
          </Panel>
          <Panel title="성적 PDF 저장하는 법" level="sub">
            <ol className="pi-how">
              <li>종합정보시스템의 「성적」에서 「성적조회(누적)」 열기</li>
              <li>브라우저 메뉴의 인쇄에서 「PDF로 저장」</li>
              <li>「성적 PDF 고르기」에서 저장한 파일 고르기</li>
            </ol>
            <ul className="pi-go">
              <li>
                <a href="#/plan">
                  <span>
                    <b>한 학기씩 직접 담기</b>
                    <small>학업계획에서 과목을 골라 담습니다</small>
                  </span>
                  <Icon name="right" />
                </a>
              </li>
              {saved.demo && (
                <li>
                  <a href="#/start">
                    <span>
                      <b>내 학번으로 새로 시작</b>
                      <small>시작 화면에서 학번과 트랙을 적습니다</small>
                    </span>
                    <Icon name="right" />
                  </a>
                </li>
              )}
            </ul>
          </Panel>
        </div>
      </>
    );

  return (
    <>
      {status}
      <div className="pi-step stack" ref={box} tabIndex={-1}>
        <Panel
          title={
            <>
              읽은 과목
              {text.startsWith(EXAMPLE) && <span className="badge">예시 표</span>}
              {sheet && <span className="badge">성적 PDF</span>}
            </>
          }
          aside={
            <Button size="sm" icon="edit" onClick={() => setResult(null)}>
              표 고치기
            </Button>
          }
        >
          <div className="stats pi-stats">
            <Stat label="담을 과목" value={live.length} unit="개" />
            <Stat label="담을 학점" value={live.reduce((acc, x) => acc + x.credits, 0)} unit="학점" />
            <Stat label="고를 곳" value={todo} unit="곳" />
          </div>
          {record && recordText(record) && <p className="text">내 정보에 저장: {recordText(record)}</p>}
          {sheet?.matched !== undefined && !sheet.edited && <p className="text">학기마다 읽은 학점이 학교가 적은 신청학점과 같습니다. 모두 {sheet.matched}학점입니다. F와 N, 재수강 전 기록은 빼고 담습니다.</p>}
          {!!sheet?.zero.length && !sheet.edited && <p className="text">0학점 과목은 졸업학점에 들어가지 않아 담지 않습니다: {sheet.zero.join(", ")}</p>}
          {sheet?.other && (
            <div className="confirm" role="group" aria-label="다른 학번의 성적 PDF">
              <b>다른 학번의 성적 PDF입니다</b>
              <p>{sheet.now ? "그대로 담으면 다른 학생의 과목이 내 이수 현황에 들어갑니다." : saved.demo ? "지금은 예시 학생입니다. 이 PDF로 새로 시작하면 학번과 트랙, 다닌 학기까지 채웁니다." : "그대로 담으면 다른 학생의 과목이 내 이수 현황에 들어갑니다. 내 성적표가 맞으면 학번을 고치고, 다른 학생이면 지금 자료를 지우고 새로 시작합니다."}</p>
              <div className="confirm__btns">
                {!saved.demo && !sheet.now && (
                  <Button
                    size="sm"
                    variant="pri"
                    onClick={() => {
                      handSheet(sheet.other!, "typo");
                      go("start");
                    }}
                  >
                    내 성적표라 학번 고치기
                  </Button>
                )}
                {!sheet.now && (
                  <Button
                    size="sm"
                    variant={saved.demo ? "pri" : undefined}
                    onClick={() => {
                      handSheet(sheet.other!, "other");
                      go("start");
                    }}
                  >
                    이 PDF로 새로 시작
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={() => {
                    write("");
                    setResult(null);
                  }}
                >
                  다른 PDF 고르기
                </Button>
              </div>
            </div>
          )}
          {!!sheet?.gaps.length && !sheet.edited && <Notice warn>읽은 학점이 신청학점과 다른 학기가 있습니다: {sheet.gaps.join(", ")}. 빠진 과목은 학업계획에서 직접 담습니다.</Notice>}
          {!!sheet?.unread.length && !sheet.edited && <Notice warn>몇 학기인지 알 수 없어 읽지 못한 묶음이 있습니다: {sheet.unread.join(", ")}. 이 과목은 학업계획에서 직접 담습니다.</Notice>}
          {!!sheet?.blank.length && !sheet.edited && <Notice warn>성적을 읽지 못한 과목이 있습니다: {sheet.blank.join(", ")}. F면 꺼 둡니다.</Notice>}
          {!!sheet?.short && !sheet.edited && <Notice warn>읽은 학기의 취득학점이 전체 취득학점보다 {sheet.short}학점 적습니다. PDF에 모든 학기가 있는지 확인하시기 바랍니다.</Notice>}
          {gapLeft && (
            <div className="confirm" role="group" aria-label={gapLeft}>
              <b>{gapLeft}</b>
              <p>{GAP_WHY}. 이 과목들을 담은 뒤 종합정보시스템의 「성적조회(현학기)」 표를 복사해 붙여 넣거나 직접 담습니다.</p>
            </div>
          )}
          {lapsed.length > 0 && <Notice warn>다시 듣고 이수하지 못한 과목은 앞 학기의 학점도 인정되지 않습니다: {lapsed.map((x) => `${x.name}(${spotName(app, x.at!)})`).join(", ")}. 학업계획에서 직접 뺍니다.</Notice>}
          {offTracks.map(({ slot, guess, mine }) => (
            <Notice key={slot} warn>
              {guess
                ? `성적 PDF의 제${slot}트랙 과목 ${guess.of}개 가운데 ${guess.hit}개가 ${guess.ref.track.name} 교육과정에 있습니다. ${mine ? `내 정보의 제${slot}트랙은 ${mine}입니다.` : `내 정보에 제${slot}트랙이 없어 일반선택으로 읽었습니다.`} `
                : `제2트랙 과목 ${sheet!.second}개가 있는데 제2트랙을 고르지 않아 일반선택으로 읽었습니다. `}
              <a href="#/me">내 정보에서 트랙</a>을 고친 뒤 다시 읽습니다.
            </Notice>
          ))}
          {extra.length > 0 && !idle.length && !sheet?.other && <Notice>초과학기에 들은 {extra.map((g) => termName(g.group.term!)).join(", ")} 과목은 {labelOf(current)}에 담습니다. {labelOf(current)}는 지금 학기라 학업 현황에는 수강 중으로 나옵니다.</Notice>}
          {idle.length > 0 && !(lost.length > 0 && canFit) && (
            <div className="confirm" role="group" aria-label="성적 PDF에 없는 학기">
              <b>성적 PDF에 없는 학기 {idle.length}개</b>
              <p>{idle.map((s) => termName({ cal: calFrom(s), season: false })).join(", ")}가 다닌 학기로 되어 있습니다. 휴학했으면 휴학으로 바꿉니다.</p>
              {canFit && (
                <div className="confirm__btns">
                  <Button
                    size="sm"
                    variant="pri"
                    onClick={() => {
                      app.setAttended(fitted!.save!);
                      setRefit(true);
                    }}
                  >
                    휴학으로 바꾸기
                  </Button>
                </div>
              )}
            </div>
          )}
          {lost.length > 0 && !sheet?.other && (
            <div className="confirm" role="group" aria-label="학기 맞추기">
              <b>맞는 학기가 없는 묶음 {lost.length}개</b>
              <p>{canFit ? "성적이 없는 학기를 휴학으로 바꾸면 모두 맞습니다." : "휴학한 학기를 빼면 맞습니다. 여기서 바로 골라도 됩니다."}</p>
              <div className="confirm__btns">
                {canFit && (
                  <Button
                    size="sm"
                    variant="pri"
                    onClick={() => {
                      app.setAttended(fitted!.save!);
                      setRefit(true);
                    }}
                  >
                    휴학 {fitted!.rested}학기로 맞추기
                  </Button>
                )}
                {!canFit && canOrder && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setTargets((prev) => prev.map((t, i) => (groups[i]!.group.term ? inOrder[i]! : t)));
                      setSay("학기를 순서대로 맞췄습니다.");
                      box.current?.querySelector<HTMLElement>(".pi-term select")?.focus();
                    }}
                  >
                    {labelOf(0)}부터 순서대로
                  </Button>
                )}
                <Button size="sm" icon="calendar" href="#/plan">
                  학기 일정
                </Button>
              </div>
            </div>
          )}
          <div className="pi-terms">
            {halves.map((h) => (
              <div key={h.key} className={`pi-half ${h.second ? "pi-half--2" : ""}`}>
                {h.at.map((gi) => {
                  const { group, target, items, live: list } = groups[gi]!;
                  return (
                    <TermBox
                      key={gi}
                      app={app}
                      group={group}
                      target={target}
                      count={list.length}
                      credits={list.reduce((acc, x) => acc + x.credits, 0)}
                      tried={tried}
                      kept={!clear}
                      onTarget={(to) => setTargets((prev) => prev.map((t, k) => (k === gi ? to : t)))}
                    >
                      {items.map((x) => (
                        <Line key={x.row.line} item={x} app={app} kinds={kinds} tried={tried} onTurn={(on) => turn(x, on)} onEdit={(patch) => edit(x.row.line, patch)} />
                      ))}
                    </TermBox>
                  );
                })}
              </div>
            ))}
          </div>
          {missed.length > 0 && (
            <details className="pi-skip" open>
              <summary>
                나누어 읽지 못해 넘긴 줄 {missed.length}개
                <Icon name="down" />
              </summary>
              <p>과목이면 표 고치기에서 한 줄에 하나씩 적습니다.</p>
              <ul>
                {missed.map((x, i) => (
                  <li key={i}>{plain(x.raw)}</li>
                ))}
              </ul>
            </details>
          )}
          {skipped.length > 0 && (
            <details className="pi-skip">
              <summary>
                과목이 아니라고 보고 넘긴 줄 {skipped.length}개
                <Icon name="down" />
              </summary>
              <ul>
                {skipped.map((x, i) => (
                  <li key={i}>{plain(x.raw)}</li>
                ))}
              </ul>
            </details>
          )}
        </Panel>

        <Panel className="pi-last">
          {hasPast && (
            <label className="check pi-pick">
              <span className="pi-pick__name">
                지난 학기를 비우고 담기
                <small>
                  {clear ? (
                    <>
                      {filled.length > 1 ? `${labelOf(filled[0]!)} ~ ${labelOf(filled[filled.length - 1]!)}` : labelOf(filled[0]!)}의 {pastIsExample(saved) && "예시 "}과목 {filled.reduce((acc, i) => acc + idsOf(plans[i]).length, 0)}개{awayGone > 0 && `와 인정 ${awayGone}학점`} 삭제
                    </>
                  ) : (
                    "지금 담긴 과목에 더합니다"
                  )}
                </small>
              </span>
              <input type="checkbox" checked={clear} onChange={(e) => setWipe(e.target.checked)} />
            </label>
          )}
          {tried && todo > 0 && (
            <p className="error" role="alert">
              고르지 않은 곳이 {todo}곳 있습니다.
            </p>
          )}
          <div className="pi-send">
            <button type="button" className="btn btn--pri btn--lg" disabled={live.length === 0} onClick={submit}>
              과목 {live.length}개 담기
            </button>
            <p>담기 전 설계는 저장한 설계에 보관합니다.</p>
          </div>
        </Panel>
      </div>
    </>
  );
}

/** 평점 4.12 · F 없음 · 신입학 */
const recordText = ({ gpa, failed, admission }: StudyRecord) =>
  [gpa !== undefined && `평점 ${gpa}`, failed !== undefined && (failed ? "F나 Non-pass 있음" : "F와 Non-pass 없음"), admission].filter(Boolean).join(" · ");
/** 자리의 이름. 「2-2」, 「2-1 여름학기」 */
const spotName = ({ labelOf, calOf }: App, spot: number) => {
  const i = Math.floor(spot / 2);
  return spot % 2 ? `${labelOf(i)} ${seasonName(calOf(i).term)}` : labelOf(i);
};
/** 표에서 읽은 줄을 한 줄 글로 */
const plain = (raw: string) => raw.split("\t").map((c) => c.trim()).filter(Boolean).join(" · ");

/** 학기 묶음 하나. 머리에서 담을 학기를 고른다 */
function TermBox({
  app,
  group,
  target,
  count,
  credits,
  tried,
  kept,
  onTarget,
  children,
}: {
  app: App;
  group: PasteGroup;
  target: number;
  count: number;
  credits: number;
  tried: boolean;
  /** 담을 학기에 이미 있는 것을 비우지 않고 더하는지 */
  kept: boolean;
  onTarget: (target: number) => void;
  children: ReactNode;
}) {
  const id = useId();
  const name = groupName(group);
  const need = target === TARGET_ASK && count > 0;
  const away = kept && count > 0 ? app.plans[target]?.away : undefined;
  return (
    <section className="sem pi-term" aria-labelledby={id}>
      <header className={`pi-term__hd ${group.either ? "pi-term__hd--ask" : ""}`}>
        <h3 className="sem__name" id={id}>
          {name}
          <small>
            {count}과목 {credits}학점
          </small>
        </h3>
        <div className="field">
          <select aria-label={`${name} 담을 학기`} value={target} data-need={need || undefined} aria-invalid={need && tried} className={need ? "is-need" : undefined} onChange={(e) => onTarget(Number(e.target.value))}>
            {target === TARGET_ASK && <option value={TARGET_ASK}>학기 선택</option>}
            {app.plans.slice(0, app.current + 1).map((_, i) => (
              <option key={i} value={i}>
                {group.term?.season ? `${app.labelOf(i)} ${seasonName(app.calOf(i).term)}` : `${app.labelOf(i)}에 담기`}
              </option>
            ))}
            <option value={TARGET_SKIP}>담지 않기</option>
          </select>
        </div>
      </header>
      {group.either && <p className="pi-term__note">학기가 나란히 있어 어느 학기인지 고릅니다.</p>}
      {!!away?.credits && (
        <p className="pi-term__note pi-term__note--warn">
          {app.labelOf(target)}에 {AWAY_LABEL[away.kind]} 인정 {away.credits}학점이 이미 있습니다. 같은 과목이면 두 번 세어집니다.
        </p>
      )}
      {!group.term && !group.either && <p className="pi-term__note">표 위에 「{termName({ cal: app.calOf(0), season: false })}」처럼 적으면 학기별로 나뉩니다.</p>}
      <ul className="sem__list">{children}</ul>
    </section>
  );
}

/** 과목 한 줄. 스위치로 켜고 끄고, 직접 입력 과목은 칸을 펼쳐 고친다 */
function Line({
  item,
  app,
  kinds,
  tried,
  onTurn,
  onEdit,
}: {
  item: Item;
  app: App;
  kinds: ReturnType<typeof kindChoices>;
  tried: boolean;
  onTurn: (on: boolean) => void;
  onEdit: (patch: Partial<Pick>) => void;
}) {
  const id = useId();
  const { row, pick, name, at, clash, already, live, lack } = item;
  const { course, draft } = row;
  const kind = kinds.flatMap((g) => g.kinds).find((k) => k.key === pick.kind)?.kind;
  const category = pick.own ? kind?.category : course!.category;
  const open = pick.own && (pick.open || lack);
  const facts = [
    item.credits ? `${item.credits}학점` : "",
    row.grade ? `성적 ${row.grade}` : "",
    !already && !pick.on && row.off ? OFF[row.off] : "",
    at === undefined || (live && clash) ? "" : `${spotName(app, at)}에 담은 과목`,
  ].filter(Boolean);
  /** 다른 학기에서 빼 오는 것과 재수강 */
  const moves = [live && clash && at !== undefined ? `${spotName(app, at)}에서 옮김` : "", clash === "again" || row.again ? "재수강" : ""].filter(Boolean);
  // 교육과정은 해마다 바뀐다. 표와 다르면 둘 다 보이고 고르게 한다
  const differs = row.differs.map((d) => {
    if (d === "credits") return `교육과정 ${course!.credits}학점, 표 ${draft.credits}학점`;
    if (d === "category") return `교육과정 ${course!.category}, 표 ${draft.category}`;
    return `교육과정 ${countsAs(course!)}, 표 ${draft.kind ? countsAs({ ...draft.kind } as Course) : "다름"}`;
  });
  const guessed = (key: Draft["guess"][number]) => pick.guess.includes(key) && <em className="pi-guess">짐작</em>;
  const set = (key: Draft["guess"][number], patch: Partial<Pick>) => onEdit({ ...patch, guess: pick.guess.filter((g) => g !== key) });
  const need = (empty: boolean) => ({ "data-need": empty || undefined, "aria-invalid": empty && tried, className: empty ? "is-need" : undefined });

  return (
    <li className={`pi-line ${live ? "" : "is-off"}`}>
      <label className="check pi-pick">
        {category ? <CatTag category={category} short /> : <span className="tag">미정</span>}
        <span className="pi-pick__name">
          <CourseName name={name || "이름 없는 과목"} />
          <small>
            {[...facts, ...(live && clash ? [] : moves)].join(" · ")}
            {live && clash && <b>{moves.join(" · ")}</b>}
          </small>
        </span>
        <input type="checkbox" checked={pick.on && !already} disabled={already} onChange={(e) => onTurn(e.target.checked)} />
      </label>
      {!already && pick.on && (pick.own || differs.length > 0 || row.how === "level") && (
        <div className="pi-more">
          <p>
            {pick.own && <span className="badge">직접 입력</span>}
            {pick.own && kind && <span>{countsAs({ ...kind } as Course)}</span>}
            {pick.own && draft.retired && kind?.group === draft.retired && <span>없어진 교양필수라 이 분야 학점으로 인정</span>}
            {pick.own && !open && pick.guess.length > 0 && <em className="pi-guess">짐작</em>}
            {differs.map((d) => (
              <span key={d}>{d}</span>
            ))}
            {!pick.own && row.how === "level" && <span>표에는 「{draft.name}」</span>}
          </p>
          {(differs.length > 0 || (pick.own && !lack)) && (
            <div className="pi-more__btns">
              {differs.length > 0 && (
                <Button size="sm" label={`${name} ${pick.own ? "교육과정대로 담기" : "표대로 담기"}`} onClick={() => onEdit({ own: !pick.own })}>
                  {pick.own ? "교육과정대로" : "표대로"}
                </Button>
              )}
              {pick.own && !lack && (
                <Button size="sm" label={`${name} ${open ? "접기" : "고치기"}`} expanded={open} controls={`${id}-own`} onClick={() => onEdit({ open: !open })}>
                  {open ? "접기" : "고치기"}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {open && (
        <div className="pi-own" id={`${id}-own`} role="group" aria-label={`${name || "이름 없는 과목"} 직접 입력`}>
          <p className="pi-raw">표의 줄 : {plain(row.raw)}</p>
          <div className="field pi-own__name">
            <label htmlFor={`${id}-name`}>과목 이름 {guessed("name")}</label>
            <input id={`${id}-name`} type="text" maxLength={40} autoComplete="off" value={pick.name} {...need(live && !pick.name.trim())} onChange={(e) => set("name", { name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor={`${id}-credits`}>학점 {guessed("credits")}</label>
            <select id={`${id}-credits`} value={pick.credits ?? ""} {...need(live && !pick.credits)} onChange={(e) => set("credits", { credits: Number(e.target.value) })}>
              {!pick.credits && <option value="">선택</option>}
              {Array.from({ length: CREDITS_MAX }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}학점
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-kind`}>이수구분 {guessed("kind")}</label>
            <select id={`${id}-kind`} value={pick.kind} {...need(live && !pick.kind)} onChange={(e) => set("kind", { kind: e.target.value })}>
              {!pick.kind && <option value="">{draft.category ? `${draft.category} 선택` : "선택"}</option>}
              {kinds.map((g) => (
                <optgroup key={g.name} label={g.name}>
                  {g.kinds.map((k) => (
                    <option key={k.key} value={k.key}>
                      {k.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        </div>
      )}
    </li>
  );
}
