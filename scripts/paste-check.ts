// 지난 학기 붙여넣기 읽기(lib/pasteImport.ts)를 실제 교육과정 자료로 돌려 보는 점검 스크립트. 실행: npm run check:paste
// 종합정보시스템 화면의 실제 복사 글이 아니라 표를 복사했을 때 나올 법한 꼴 여러 가지로 만든 글을 쓴다.
import { buildCatalog, commonCourses, majorCourses, sharedTrack2Courses } from "../src/data/curriculum";
import { normName } from "../src/data/hansung";
import { COLLEGES } from "../src/data/majors";
import { entryOf, FREE_ENTRY_ID } from "../src/data/entries";
import { attendedFrom, attendedOf, lastWent, standingOf, withAttended } from "../src/lib/attended";
import { readGradePdf, sheetBlank, sheetGaps, sheetShort, sheetSlots, sheetText, sheetZero, type GradeSheet } from "../src/lib/gradePdf";
import {
  clashOf,
  defaultTargets,
  groupName,
  kindChoices,
  kindKey,
  NOW_HEAD,
  parsePaste,
  placeAll,
  recentGaps,
  splitAgain,
  spotOf,
  TARGET_ASK,
  targetsInOrder,
  termName,
  tidyPaste,
  type PasteResult,
  type PlaceEntry,
} from "../src/lib/pasteImport";
import { PdfError } from "../src/lib/pdfText";
import { planView } from "../src/lib/planView";
import { applyRequirementVersion, evaluate } from "../src/lib/requirements";
import { guessTrack, guessTracks } from "../src/lib/sheetTracks";
import { emptyTerm, type SemesterPlan } from "../src/lib/termPlan";
import { relabelAll, relabelTaken } from "../src/lib/trackSwitch";
import type { Course, Student, TrackRef } from "../src/types";
import { samplePdf, samplePdfNow, type NowRow, type SampleRow, type SampleTerm } from "./pdf-sample";

const refs: TrackRef[] = COLLEGES.flatMap((c) => c.units.flatMap((u) => u.tracks.filter((t) => !t.disabled).map((track) => ({ college: c.name, unit: u.name, track }))));
const ref = (name: string) => refs.find((r) => r.track.name === name)!;

let failed = 0;
function check(name: string, ok: boolean, detail: unknown = "") {
  if (!ok) failed += 1;
  console.log(`${ok ? "통과" : "실패"}  ${name}${ok || detail === "" ? "" : `\n      ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
}
const same = (name: string, got: unknown, want: unknown) => check(name, JSON.stringify(got) === JSON.stringify(want), `받은 값 ${JSON.stringify(got)}\n      바라는 값 ${JSON.stringify(want)}`);
const rowsOf = (r: PasteResult) => r.groups.flatMap((g) => g.rows);
/** 교육과정에서 찾아 기본으로 담는 과목 이름 */
const found = (r: PasteResult) => rowsOf(r).flatMap((row) => (row.course && !row.off ? [row.course.name] : []));
const terms = (r: PasteResult) => r.groups.map((g) => termName(g.term));

applyRequirementVersion(2024);
const student: Student = { studentId: "2491234", entryYear: 2024, track1: ref("빅데이터트랙"), track2: ref("웹공학트랙"), interests: [] };
const courses: Course[] = [...buildCatalog(student).courses, ...sharedTrack2Courses(student)];
const pick = (pred: (c: Course) => boolean, n: number) => courses.filter(pred).slice(0, n);
const byName = (n: string) => courses.find((c) => normName(c.name) === normName(n));

const major1 = pick((c) => c.trackSlot === 1 && !!c.code, 6);
const major2 = pick((c) => c.trackSlot === 2 && !!c.code, 3);
const required = pick((c) => c.category === "필수교양", 3);
const area = pick((c) => c.category === "선택필수교양" && !!c.code, 3);
console.log(`과목 ${courses.length}개 (제1트랙 ${major1.length}, 제2트랙 ${major2.length}, 필수교양 ${required.length}, 선택필수교양 ${area.length}개를 골라 씀)\n`);

const calFrom = (year: number) => (i: number) => ({ year: year + Math.floor(i / 2), term: ((i % 2) + 1) as 1 | 2 });

// 1) 탭으로 나뉜 표 + 학기 머리글 + 과목코드
{
  const text = [
    "2024학년도 1학기",
    "과목코드\t교과목명\t이수구분\t학점\t성적",
    ...major1.slice(0, 3).map((c) => `${c.code}\t${c.name}\t${c.category}\t${c.credits}\tA+`),
    `신청학점\t9\t취득학점\t9\t평점평균\t4.5`,
    "",
    "2024학년도 2학기",
    ...major1.slice(3, 6).map((c) => `${c.code}\t${c.name}\t${c.category}\t${c.credits}\tB0`),
  ].join("\n");
  const r = parsePaste(text, courses);
  same("탭 표와 과목코드: 학기 두 묶음", terms(r), ["2024년 1학기", "2024년 2학기"]);
  check("탭 표와 과목코드: 여섯 과목을 코드로 맞춤", found(r).length === 6 && rowsOf(r).every((row) => row.how === "code" && !row.differs.length && !row.own), found(r));
  check("탭 표와 과목코드: 머리글과 합계 줄은 넘김", r.ignored.length === 2, r.ignored);
  same("연도와 학기가 같은 재학 학기에 놓음", defaultTargets(r.groups, 6, calFrom(2023)), [2, 3]);
  same("맞는 재학 학기가 없으면 학생이 고름", defaultTargets(r.groups, 6, calFrom(2030)), [TARGET_ASK, TARGET_ASK]);
  same("지금 학기보다 뒤로는 놓지 않음", defaultTargets(r.groups, 0, calFrom(2024)), [0, TARGET_ASK]);
}

// 2) 과목코드 없이 이름만, 탭으로 나뉨
{
  const text = ["2025년 1학기", ...area.map((c) => `${c.name}\t교양선택\t${c.credits}\tA0`), ...major2.map((c) => `${c.name}\t${c.category}\t${c.credits}\tP`)].join("\n");
  const r = parsePaste(text, courses);
  check("이름만 있는 탭 표: 모두 이름으로 맞춤", found(r).length === area.length + major2.length && rowsOf(r).every((row) => row.how === "name"), found(r));
}

// 3) 띄어쓰기로만 나뉜 글, 줄마다 연도와 학기 칸
{
  const rows = major1.slice(0, 4).map((c, i) => `${i < 2 ? "2024 1" : "2024 2"} ${c.name} ${c.category} ${c.credits} A0`);
  const r = parsePaste(rows.join("\n"), courses);
  same("띄어쓰기 글과 줄마다 학기: 두 묶음에 둘씩", r.groups.map((g) => [termName(g.term), g.rows.length]), [["2024년 1학기", 2], ["2024년 2학기", 2]]);
  const old = parsePaste("2024 1 옛날 컴퓨터 개론 전공선택 3 A0", courses);
  same("줄마다 학기가 있는 표에서 못 찾은 과목도 남음", rowsOf(old).map((x) => [x.course, x.draft.name, x.draft.credits]), [[null, "옛날 컴퓨터 개론", 3]]);
}

// 4) 연도와 학기가 떨어진 칸에 있는 표
{
  const [a, b, c] = major1;
  const text = [
    "NO\t학년도\t학기\t교과목명\t이수구분\t학점\t등급",
    `1\t2024\t1\t${a!.name}\t${a!.category}\t3\tA0`,
    `2\t2024\t여름\t${b!.name}\t${b!.category}\t3\tA0`,
    `3\t2024학년도\t2학기\t${c!.name}\t${c!.category}\t3\tA0`,
  ].join("\n");
  same("연도 칸과 학기 칸을 머리 줄로 읽음", terms(parsePaste(text, courses)), ["2024년 1학기", "2024년 여름학기", "2024년 2학기"]);
}

// 5) 이름의 일부만 같은 과목은 맞추지 않는다
{
  const lines = ["2024학년도 1학기", "고급 자료구조 특강 3 A+", "미술 감상과 비평 2 B+", "심화자료구조 3 A0", "특수 자료구조 세미나 3 A0"];
  const r = parsePaste(lines.join("\n"), courses);
  same("이름의 일부만 같은 줄은 못 찾은 과목으로 남김", rowsOf(r).map((x) => [x.course, x.draft.name]), [[null, "고급 자료구조 특강"], [null, "미술 감상과 비평"], [null, "심화자료구조"], [null, "특수 자료구조 세미나"]]);
  same("짧은 이름 그대로면 맞춤", found(parsePaste("2024학년도 1학기\n자료구조 3 A+", courses)), ["자료구조"]);
  same("분반이 붙은 이름도 맞춤", found(parsePaste("2024학년도 1학기\n자료구조(A)\t전공선택\t3\tA+", courses)), ["자료구조"]);
}

// 6) F, 철회, 재수강
{
  const [a, b, c] = major1;
  const text = [
    "2024학년도 1학기",
    `${a!.code}\t${a!.name}\t3\tF`,
    `${b!.code}\t${b!.name}\t3\tC+`,
    `${c!.code}\t${c!.name}\t3\t수강철회`,
    "2024학년도 2학기",
    `${a!.code}\t${a!.name}\t3\tB+`,
    "2025학년도 1학기",
    `${b!.code}\t${b!.name}\t3\tA0`,
  ].join("\n");
  const r = parsePaste(text, courses);
  same("F와 철회, 다시 들은 과목의 앞 기록은 기본으로 꺼 둠", rowsOf(r).map((row) => row.off ?? "담음"), ["fail", "repeat", "drop", "담음", "담음"]);
}

// 7) 계절학기는 그 학기의 계절학기로
{
  const [a, b, c, d] = major1;
  const text = ["2024학년도 1학기", `${a!.name}\t3\tA0`, "2024학년도 여름학기", `${b!.name}\t3\tA0`, "2024학년도 2학기", `${c!.name}\t3\tA0`, "2024학년도 동계계절학기", `${d!.name}\t3\tA0`].join("\n");
  const r = parsePaste(text, courses);
  same("여름은 1학기 뒤, 겨울은 2학기 뒤", r.groups.map((g) => [termName(g.term), g.term!.season]), [["2024년 1학기", false], ["2024년 여름학기", true], ["2024년 2학기", false], ["2024년 겨울학기", true]]);
  same("계절학기는 앞 정규 학기와 같은 자리", defaultTargets(r.groups, 4, calFrom(2024)), [0, 0, 1, 1]);
}

// 8) 학기를 읽지 못한 글, 학년으로 적은 글, 연도와 학기가 다른 줄에 있는 글
{
  const lines = major1.slice(0, 3).map((c) => `${c.code} ${c.name} ${c.credits}`);
  const r = parsePaste(lines.join("\n"), courses);
  check("학기가 없으면 한 묶음이고 학생이 고름", r.groups.length === 1 && r.groups[0]!.term === null && defaultTargets(r.groups, 4, calFrom(2024))[0] === TARGET_ASK);
  const g = parsePaste(["1학년 1학기", lines[0], "[1학년 여름학기]", lines[1], "2-1", lines[2]].join("\n"), courses);
  same("학년으로 적은 학기", [terms(g), defaultTargets(g.groups, 4, calFrom(2020))], [["1학년 1학기", "1학년 여름학기", "2학년 1학기"], [0, 0, 2]]);
  const h = parsePaste(["2024학년도", "1학기", lines[0], "겨울학기", lines[1]].join("\n"), courses);
  same("연도 줄 아래의 학기 줄", terms(h), ["2024년 1학기", "2024년 겨울학기"]);
  const d = parsePaste(["조회일 2026-12-26", "2024-1-15 등록", `${major1[0]!.code}\t${major1[0]!.name}\t3\tA0`].join("\n"), courses);
  same("날짜는 학기가 아님", d.groups.map((x) => x.term), [null]);
}

// 9) 필수교양의 단계 표기
{
  const english = required.find((c) => /영어/.test(c.name)) ?? courses.find((c) => c.category === "필수교양" && /영어/.test(c.name))!;
  const line = (level: string) => `${english.name}${level}\t교양필수\t${english.credits}\tA0`;
  const one = rowsOf(parsePaste(`2024학년도 1학기\n${line(" Ⅱ")}`, courses));
  same("필수교양 단계 표기", one.map((x) => [x.course?.id, x.how, x.own]), [[english.id, "level", false]]);
  const two = rowsOf(parsePaste(`2024학년도 1학기\n${line(" Ⅰ")}\n2024학년도 2학기\n${line(" Ⅱ")}`, courses));
  same("두 단계를 다 들었으면 뒤의 것은 이름대로 따로", two.map((x) => [x.off ?? "담음", x.own]), [["담음", false], ["담음", true]]);
  const majorLeveled = courses.find((c) => c.category !== "필수교양" && /[ⅠⅡ]$/.test(c.name));
  const other = majorLeveled?.name.replace(/[ⅠⅡ]$/, (m) => (m === "Ⅰ" ? "Ⅲ" : "Ⅳ"));
  if (other && !byName(other)) check(`다른 과목의 단계는 다른 과목으로 봄 (${other})`, found(parsePaste(`2024학년도 1학기\n${other}\t전공선택\t3\tA0`, courses)).length === 0);
}

// 10) 못 찾은 줄은 이름, 학점, 이수구분을 읽는다
{
  const read = (line: string, list = courses) => {
    const d = rowsOf(parsePaste(`2024학년도 1학기\n${line}`, list))[0]?.draft;
    return d && [d.name, d.credits, d.kind && kindKey(d.kind), d.guess.join("+")];
  };
  same("이수구분이 적힌 전공은 트랙만 짐작", read("V022777\t옛날 데이터 처리\t전공필수\t3\tA0"), ["옛날 데이터 처리", 3, "전공필수/1/", "kind"]);
  same("과목코드 앞자리가 제2트랙에 많으면 제2트랙", read("V024777\t옛날 웹 개론\t전선\t3\tA0"), ["옛날 웹 개론", 3, "전공선택/2/", "kind"]);
  const single = buildCatalog({ ...student, track2: undefined }).courses;
  same("제2트랙이 없으면 짐작이 아님", read("V022777\t옛날 데이터 처리\t전공필수\t3\tA0", single), ["옛날 데이터 처리", 3, "전공필수/1/", ""]);
  same("분야까지 적힌 선택필수교양", read("옛날 영화 이야기\t선택필수교양\t인문학적 상상력\t2\tB+"), ["옛날 영화 이야기", 2, "선택필수교양//인문학적 상상력", ""]);
  same("분야가 없으면 학생이 고름", read("옛날 영화 이야기 선교 2 B+"), ["옛날 영화 이야기", 2, null, ""]);
  same("옛 필수교양은 이름으로 묶음을 짐작", read("사고와표현(읽기와 쓰기)\t필교\t2\tA0"), ["사고와표현(읽기와 쓰기)", 2, "필수교양//사고와표현", "kind"]);
  same("일반교양은 일반선택", read("옛날 여행 이야기\t일반교양\t2\tP"), ["옛날 여행 이야기", 2, "일반선택//", ""]);
  same("이수구분이 없으면 학생이 고름", read("옛날 여행 이야기\t2\tP"), ["옛날 여행 이야기", 2, null, ""]);
  same("뜻이 둘인 「교양선택」은 읽지 않음", read("옛날 여행 이야기 교양선택 2 P"), ["옛날 여행 이야기", 2, null, ""]);
  same("숫자가 여럿이면 성적 앞의 숫자이고 짐작", read("옛날 여행 이야기 일선 1 2 A0"), ["옛날 여행 이야기", 2, "일반선택//", "credits"]);
  same("과목코드가 없고 글 칸이 둘이면 이름은 짐작", read("옛날 여행 이야기\t담당 교수\t일선\t2\tA0"), ["옛날 여행 이야기", 2, "일반선택//", "name"]);
  same("영문 두 글자로 시작하는 이름", read("AI 옛날 이야기 일선 3 A0"), ["AI 옛날 이야기", 3, "일반선택//", ""]);
  const cols = parsePaste("2024학년도 1학기\n번호\t담당교수\t교과목명\t학년\t학점\t성적\t이수구분\n1\t담당 교수\t옛날 여행 이야기\t1\t2\tA0\t일선", courses);
  same("머리 줄이 있으면 그 칸을 읽음", rowsOf(cols).map((x) => [x.draft.name, x.draft.credits, x.draft.guess.length]), [["옛날 여행 이야기", 2, 0]]);
  same("학생 정보와 합계 줄은 과목이 아님", rowsOf(parsePaste("성명\t학생\t학년\t3\n학번 0000000 3\n이수학점 17 평점 4.2\n소계 3 9", courses)), []);
}

// 11) 줄의 학점이나 이수구분이 교육과정과 다르면
{
  const c = byName("자료구조")!;
  const [row] = rowsOf(parsePaste(`2024학년도 1학기\n${c.code}\t${c.name}\t${c.category}\t2\tA0`, courses));
  same("학점이 다르면 줄대로 담음", [row!.course?.id, row!.differs, row!.own, row!.draft.credits, row!.draft.kind], [c.id, ["credits"], true, 2, { category: "전공선택", trackSlot: 1 }]);
  const [kind] = rowsOf(parsePaste(`2024학년도 1학기\n${c.name}\t전공필수\t3\tA0`, courses));
  same("이수구분이 다르면 알리기만 함", [kind!.differs, kind!.own, kind!.draft.kind], [["category"], false, { category: "전공필수", trackSlot: 1 }]);
  const web = rowsOf(parsePaste("2024학년도 1학기\n웹프로그래밍\t전공필수\t3\tA0\n데이터마이닝\t전공필수\t3\tA0", courses)).map((x) => [x.course?.trackSlot, x.differs.length]);
  same("트랙마다 이수구분이 다르면 줄과 같은 트랙", web, [[2, 0], [1, 0]]);
}

// 12) 개설 자료가 없어 채워 둔 예시 과목은 교육과정으로 보지 않는다
{
  const track1 = refs.find((r) => majorCourses(r, 1).some((c) => c.source === "sample"))!;
  const list = buildCatalog({ track1, entryYear: 2024 }).courses;
  const sample = list.find((c) => c.source === "sample")!;
  const [row] = rowsOf(parsePaste(`2024학년도 1학기\n${sample.name}\t일선\t2\tA0\n`, list));
  same(`예시 과목과 이름이 같으면 직접 입력 (${track1.track.name} ${sample.name})`, [row!.course, row!.own, row!.draft.credits, row!.draft.kind], [null, true, 2, { category: "일반선택" }]);
}

// 13) 휴학: 달력으로 맞추고, 휴학을 넣지 않았으면 학생이 고르거나 순서대로 놓는다
{
  const text = [2024.1, 2024.2, 2026.1, 2026.2].map((t, i) => `${Math.floor(t)}학년도 ${Math.round((t % 1) * 10)}학기\n${major1[i]!.name}\t3\tA0`).join("\n");
  const r = parsePaste(text, courses);
  const plans: SemesterPlan[] = Array.from({ length: 8 }, emptyTerm);
  const view = () => planView({ student, byId: new Map(courses.map((c) => [c.id, c])), plans, current: 4, anchor: { year: 2027, term: 1 } });
  same("휴학을 넣기 전", defaultTargets(r.groups, 4, view().calOf), [TARGET_ASK, TARGET_ASK, 2, 3]);
  same("1-1부터 순서대로", targetsInOrder(r.groups, 4), [0, 1, 2, 3]);
  plans[2] = { ...plans[2]!, rest: { n: 2, kind: "leave" } };
  same("휴학 두 학기를 넣은 뒤", defaultTargets(r.groups, 4, view().calOf), [0, 1, 2, 3]);
}

// 14) 고를 수 있는 이수구분은 모두 졸업요건의 어느 줄엔가 세어진다
{
  // 「그 밖의 교양필수」만 이름대로 어느 줄에도 들지 않고 졸업학점에만 든다
  const lost = kindChoices(2)
    .flatMap((g) => g.kinds)
    .filter(({ kind }) => kind.category !== "필수교양" || kind.group)
    .filter(({ kind }) => {
      const s = evaluate([{ id: "x", name: "x", credits: 3, grade: 0, tags: [], ...kind }], 0, true);
      const lines = [...s.liberalBasic, s.areaCredits, s.track1.total, s.track2!.total].filter((p) => p.have === 3).length;
      return lines !== (kind.category === "일반선택" ? 0 : 1);
    });
  same("이수구분 고르기의 자리", lost, []);
  const only = kindChoices(2).flatMap((g) => g.kinds).filter(({ kind }) => kind.category === "필수교양" && !kind.group);
  same("그 밖의 교양필수는 한 칸이고 졸업학점에만 든다", only.map(({ kind }) => { const s = evaluate([{ id: "x", name: "x", credits: 3, grade: 0, tags: [], ...kind }], 0, true); return [s.totalCredits.have, s.liberalBasicTotal.have, s.areaCredits.have]; }), [[3, 0, 0]]);
  same("트랙을 정하지 않았으면 전공 칸이 없다", [0, 1, 2].map((n) => kindChoices(n).filter((g) => /트랙/.test(g.name)).length), [0, 1, 2]);
}

// 15) 모든 과목을 이름만으로 넣었을 때 자기 자신(같은 이름의 과목)으로 돌아오는지
{
  let wrong = 0;
  let missed = 0;
  const seen = new Set<string>();
  for (const c of courses) {
    const key = normName(c.name);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const text of [`2024학년도 1학기\n${c.name}\t${c.credits}\tA0`, `2024학년도 1학기\n${c.name} ${c.credits} A0`]) {
      const got = rowsOf(parsePaste(text, courses))[0]?.course;
      if (!got) missed += 1;
      else if (normName(got.name) !== key) wrong += 1;
    }
  }
  check(`과목 ${seen.size}개를 이름만으로 넣어 보기: 다른 과목으로 맞춘 것 0, 못 찾은 것 0`, wrong === 0 && missed === 0, `다른 과목 ${wrong}건, 못 찾음 ${missed}건`);
}

// 16) 한 줄에 과목이 여럿이거나 두 학기가 나란한 표
const lines = (...x: string[]) => parsePaste(x.join("\n"), courses);
/** 묶음마다 [학기, 과목 이름 성적 상태] */
const seen = (r: PasteResult) => r.groups.map((g) => [groupName(g), ...g.rows.map((x) => `${x.course?.name ?? `?${x.draft.name}`} ${x.grade ?? "-"}${x.off ? ` ${x.off}` : ""}`)]);
const missedOf = (r: PasteResult) => r.ignored.flatMap((x) => (x.missed ? [x.raw.replace(/\s+/g, " ")] : []));
const S1 = "2025년 1학기";
const S2 = "2025년 2학기";
const TWO = `${S1} 또는 ${S2}`;
{
  const head = "2025학년도 1학기\t\t\t2025학년도 2학기\t\t";
  const pair = ["자료구조\t3\tA0\t알고리즘\t3\tB+", "컴퓨터구조\t3\tA0\t데이터통신\t3\tB+"];
  const want = [[S1, "자료구조 A0", "컴퓨터구조 A0"], [S2, "알고리즘 B+", "데이터통신 B+"]];
  const two = lines(head, ...pair);
  same("두 단 표: 왼쪽은 앞 학기, 오른쪽은 뒤 학기", seen(two), want);
  check("두 단 표: 줄 번호가 서로 다름", new Set(rowsOf(two).map((x) => x.line)).size === 4);
  same("두 단 표: 머리 칸이 합쳐져 있어도 같음", seen(lines("2025학년도 1학기\t2025학년도 2학기", ...pair)), want);
  same("두 단 표: 연도가 한 번만", seen(lines("2025학년도 1학기 | 2학기", ...pair)), want);
  same("두 단 표: 연도 줄 아래의 학기 줄", seen(lines("2025학년도", "1학기\t2학기", ...pair)), want);
  same("두 단 표: 학년으로 적은 학기", seen(lines("1학년 1학기\t1학년 2학기", pair[0]!)), [["1학년 1학기", "자료구조 A0"], ["1학년 2학기", "알고리즘 B+"]]);
  same("두 단 표: 띄어쓰기로만 나뉨", seen(lines("2025학년도 1학기 2025학년도 2학기", ...pair.map((x) => x.replace(/\t/g, " ")))), want);
  const cols = "교과목명\t학점\t성적\t교과목명\t학점\t성적";
  same("두 단 표: 머리 줄이 되풀이됨", seen(lines(head, cols, ...pair)), want);
  same("두 단 표: 빈칸으로 왼쪽과 오른쪽을 가림", seen(lines(head, "자료구조\t3\tA0\t\t\t", "\t\t\t알고리즘\t3\tB+")), [[S1, "자료구조 A0"], [S2, "알고리즘 B+"]]);
  same("두 단 표: 머리 줄이 있고 한쪽만 찬 줄", seen(lines(head, cols, "\t\t\t알고리즘\t3\tF", "자료구조\t3\tA0\t\t\t")), [[S1, "자료구조 A0"], [S2, "알고리즘 F fail"]]);
  same("두 단 표: 왼쪽만 F", seen(lines(head, "자료구조\t3\tF\t알고리즘\t3\tB+")), [[S1, "자료구조 F fail"], [S2, "알고리즘 B+"]]);
  same("두 단 표: 오른쪽만 F", seen(lines(head, "자료구조\t3\tA0\t알고리즘\t3\tF")), [[S1, "자료구조 A0"], [S2, "알고리즘 F fail"]]);
  same("두 단 표: 왼쪽만 철회", seen(lines(head, "자료구조 3 수강 철회 알고리즘 3 B+")), [[S1, "자료구조 - drop"], [S2, "알고리즘 B+"]]);
  const lone = lines("2025학년도 1학기 2025학년도 2학기", "자료구조 3 A0 알고리즘 3 B+", "컴퓨터구조 3 A0", "데이터통신 3 F");
  same("두 단 글: 한 과목만 있는 줄은 과목마다 따로 고름", [seen(lone), defaultTargets(lone.groups, 4, calFrom(2025))], [[[S1, "자료구조 A0"], [S2, "알고리즘 B+"], [TWO, "컴퓨터구조 A0"], [TWO, "데이터통신 F fail"]], [0, 1, TARGET_ASK, TARGET_ASK]]);
  same("두 단 표: 뒤 빈칸이 지워진 줄도 고름", seen(lines(head, "컴퓨터구조\t3\tA0")), [[TWO, "컴퓨터구조 A0"]]);
  same("위아래로 풀린 두 학기 줄은 짐작하지 않음", seen(lines("2025학년도 1학기", "2025학년도 2학기", pair[0]!)), [[TWO, "자료구조 A0"], [TWO, "알고리즘 B+"]]);
  same("두 단 표 뒤에 한 학기 줄이 오면 그 학기", seen(lines(head, pair[0]!, "2026학년도 1학기", "컴퓨터구조\t3\tA0")).at(-1), ["2026년 1학기", "컴퓨터구조 A0"]);
  same("조회 기간은 나란한 학기가 아님", seen(lines("조회기간 2023학년도 1학기 ~ 2025학년도 2학기", "자료구조 3 A0")), [["학기를 읽지 못한 과목", "자료구조 A0"]]);
  const old = lines(head, "옛날 여행 이야기\t2\tA0\t옛날 영화 이야기\t2\tF");
  same("두 단 표: 교육과정에 없는 과목도 나눔", [seen(old), rowsOf(old).map((x) => x.draft.credits)], [[[S1, "?옛날 여행 이야기 A0"], [S2, "?옛날 영화 이야기 F fail"]], [2, 2]]);
}
{
  const H = "2025학년도 1학기";
  same("한 줄에 과목 셋", seen(lines(H, "자료구조 3 A0 운영체제 3 F 데이터베이스 3 A+")), [[S1, "자료구조 A0", "운영체제 F fail", "데이터베이스 A+"]]);
  same("한 줄에 과목코드와 이수구분까지 둘", seen(lines(H, major1.slice(0, 2).map((c, i) => `${c.code} ${c.name} ${c.category} ${c.credits} ${i ? "NP" : "A0"}`).join(" "))), [[S1, `${major1[0]!.name} A0`, `${major1[1]!.name} NP fail`]]);
  same("성적이 학점 앞에 와도 나눔", seen(lines(H, "자료구조 F 3 알고리즘 B+ 3")), [[S1, "자료구조 F fail", "알고리즘 B+"]]);
  same("성적 없이 학점만 있는 두 과목", seen(lines(H, "자료구조 3 알고리즘 3")), [[S1, "자료구조 -", "알고리즘 -"]]);
  same("줄바꿈이 사라진 글", seen(lines("2025학년도 1학기 자료구조 3 A0 운영체제 3 B+ 2025학년도 2학기 알고리즘 3 A+")), [[S1, "자료구조 A0", "운영체제 B+"], [S2, "알고리즘 A+"]]);
  const lead = lines(H, "A0 자료구조 3 F 알고리즘 3");
  same("성적이 이름보다 앞이면 읽지 않고 알림", [seen(lead), missedOf(lead)], [[], ["A0 자료구조 3 F 알고리즘 3"]]);
  const half = lines(H, "자료구조 3 A0 옛날 여행 이야기 2");
  same("나누지 못한 나머지를 알림", [seen(half), missedOf(half)], [[[S1, "자료구조 A0"]], ["옛날 여행 이야기 2"]]);
  const mixed = lines(H, "고급 자료구조 3 알고리즘 3");
  same("앞 과목을 찾지 못한 줄도 알림", [seen(mixed), missedOf(mixed)], [[[S1, "알고리즘 -"]], ["고급 자료구조 3"]]);
  same("성적 뒤의 교수 이름과 비고는 과목이 아님", [seen(lines(H, "자료구조 3 A0 담당교수", "알고리즘 3 F (재수강)")), missedOf(lines(H, "자료구조 3 A0 담당교수"))], [[[S1, "자료구조 A0", "알고리즘 F fail"]], []]);
}

// 17) 전각 글자와 꼬리가 붙은 성적
{
  const read = (grade: string, sep = "\t") => rowsOf(lines("2025학년도 1학기", ["자료구조", "3", grade].join(sep))).map((x) => [x.course?.name, x.grade, x.off ?? "담음"])[0];
  for (const [g, want] of [["Ｆ", "F"], ["F(재)", "F"], ["F*", "F"], ["F (재수강)", "F"], ["F*(재)", "F"], ["f", "F"], ["np", "NP"], ["Np", "NP"], ["ＮＰ", "NP"], ["NP(불합격)", "NP"], ["NP (불합격)", "NP"], ["불합격", "NP"], ["F\u200b", "F"], ["FA", "FA"]] as const)
    same(`낙제로 읽음: ${JSON.stringify(g)}`, [read(g), read(g, " ")], [["자료구조", want, "fail"], ["자료구조", want, "fail"]]);
  for (const [g, want] of [["Ａ＋", "A+"], ["a+", "A+"], ["B0*", "B0"], ["C+(재)", "C+"], ["P(합격)", "P"], ["Ｐ", "P"]] as const) same(`통과로 읽음: ${g}`, [read(g), read(g, " ")], [["자료구조", want, "담음"], ["자료구조", want, "담음"]]);
  same("철회는 빼고 읽음: W", [read("W"), read("W", " ")], [["자료구조", "W", "drop"], ["자료구조", "W", "drop"]]);
  same("전각 학기 줄과 전각 성적", seen(lines("2025학년도 1학기", "자료구조　３　Ｆ", "２０２５학년도　２학기", "알고리즘　３　Ａ０")), [[S1, "자료구조 F fail"], [S2, "알고리즘 A0"]]);
  same("머리 줄이 있는 표의 꼬리 붙은 성적", seen(lines("2025학년도 1학기", "교과목명\t학점\t성적\t비고", "자료구조\t3\tF (재)\tP", "알고리즘\t3\tnp\t")), [[S1, "자료구조 F fail", "알고리즘 NP fail"]]);
}

// 18) 성적처럼 생긴 이름
{
  const read = (line: string) => rowsOf(lines("2025학년도 1학기", line)).map((x) => [x.draft.name, x.draft.credits, x.grade ?? "-", x.off ?? "담음"]);
  same("이름이 B로 끝나는 과목", [read("옛날 회화 B 2 A0"), read("옛날 회화 B\t2\tA0"), read("옛날 회화 B\t2")], [[["옛날 회화", 2, "A0", "담음"]], [["옛날 회화 B", 2, "A0", "담음"]], [["옛날 회화 B", 2, "-", "담음"]]]);
  same("이름에 붙은 괄호와 별표", [read("옛날 회화(F)\t2\tA0"), read("옛날 회화 (F) 2 A0"), read("옛날 회화*\t2\tB+"), read("옛날 C(심화) 2 A0")], [[["옛날 회화(F)", 2, "A0", "담음"]], [["옛날 회화 (F)", 2, "A0", "담음"]], [["옛날 회화*", 2, "B+", "담음"]], [["옛날 C(심화)", 2, "A0", "담음"]]]);
  same("로마 숫자는 그대로", [read("옛날 수학 Ⅰ 3 A0"), read("옛날 수학Ⅱ\t3\tＦ")], [[["옛날 수학 Ⅰ", 3, "A0", "담음"]], [["옛날 수학Ⅱ", 3, "F", "fail"]]]);
  same("단계가 붙은 이름을 앞부분만 떼어 맞추지 않음", read("자료구조 Ⅱ 3 A0"), [["자료구조 Ⅱ", 3, "A0", "담음"]]);
  same("분반 F는 낙제가 아님", read("옛날 회화\tF\t2\tA0"), [["옛날 회화", 2, "A0", "담음"]]);
  same("이름이 숫자로 끝나는 과목이 이어짐", seen(lines("2025학년도 1학기", "옛날 실습 1 3 A0 옛날 실습 2 3 F")), [[S1, "?옛날 실습 A0", "?옛날 실습 F fail"]]);
  // 모든 과목을 둘씩 이어 붙여도 서로 섞이지 않는다
  const names = [...new Map(courses.map((c) => [normName(c.name), c])).values()];
  const wrong = { tab: 0, space: 0 };
  names.forEach((a, i) => {
    const b = names[(i + 1) % names.length]!;
    for (const [key, sep] of [["tab", "\t"], ["space", " "]] as const) {
      const got = rowsOf(lines("2025학년도 1학기", [a.name, a.credits, "F", b.name, b.credits, "A0"].join(sep)));
      if (JSON.stringify(got.map((x) => [normName(x.course?.name ?? ""), x.grade, x.off ?? ""])) !== JSON.stringify([[normName(a.name), "F", "fail"], [normName(b.name), "A0", ""]])) wrong[key] += 1;
    }
  });
  same(`과목 ${names.length}개를 둘씩 이어 붙여도 이름과 성적이 맞음`, wrong, { tab: 0, space: 0 });
}

// 19) 다닌 학기: 휴학과 엇학기
{
  const now = 2027 * 2;
  // 22학번이 2022~2023년을 다니고 2024~2025년을 쉰 뒤 돌아왔으면 2027년 1학기는 4-1이다
  const st = standingOf(2022, { base: 0, off: [0, 1, 2, 3].map((i) => 2024 * 2 + i) }, now);
  same("쉰 학기와 지금 학기", [st.rested, st.step, st.save?.rests], [4, 6, { 4: 4 }]);
  const me: Student = { ...student, studentId: "2291234", entryYear: 2022 };
  const viewOf = (save: NonNullable<typeof st.save>, plans: SemesterPlan[]) => planView({ student: me, byId: new Map(), plans, current: save.current, anchor: save.anchor });
  const plans = withAttended(Array.from({ length: 8 }, emptyTerm), st.save!);
  const got = parsePaste("2022학년도 1학기\n교필\t가나다\t3\tA0\n2023학년도 2학기\n교필\t라마바\t3\tA0\n2026학년도 1학기\n교필\t사아자\t3\tA0", [], 2022);
  same("학기마다 제자리에 담김", defaultTargets(got.groups, st.save!.current, viewOf(st.save!, plans).calOf), [0, 3, 4]);
  const odd = standingOf(2025, { base: 0, off: [2025 * 2 + 1, 2026 * 2] }, 2026 * 2 + 1);
  same("한 학기만 쉰 엇학기", [odd.step, odd.rested, odd.save?.rests], [1, 2, { 1: 2 }]);
  same("쉬지 않은 학생", (({ step, rested }) => [step, rested])(standingOf(2025, { base: 0, off: [] }, now)), [4, 0]);

  // 고치지 않고 다시 저장해도 휴학과 지금 학기가 그대로여야 한다
  const offs: number[][] = [[], [2024 * 2], [2024 * 2, 2024 * 2 + 1, 2025 * 2], [2023 * 2 + 1, 2025 * 2], [2026 * 2 + 1], [2024 * 2, 2024 * 2 + 1, 2025 * 2, 2025 * 2 + 1], [now], [now - 1, now]];
  const wrong: string[] = [];
  for (const entry of [2022, 2023, 2024, 2025]) {
    for (const off of offs.map((list) => list.filter((x) => x >= entry * 2 + 1))) {
      const first = standingOf(entry, { base: 0, off }, now);
      if (!first.save) continue;
      const one = withAttended(Array.from({ length: 8 }, emptyTerm), first.save);
      const v1 = viewOf(first.save, one);
      const again = standingOf(entry, attendedOf(entry, one, v1.calOf, first.save.current, now), now);
      const two = again.save && withAttended(one, again.save, lastWent(one, v1.calOf, first.save.current, now));
      const facts = (save: typeof first.save, list: SemesterPlan[] | null | undefined) => JSON.stringify([save?.current, save?.anchor, list?.map((x) => x.rest?.n ?? 0)]);
      if (facts(first.save, one) !== facts(again.save, two)) wrong.push(`${entry} [${off}] ${facts(first.save, one)} → ${facts(again.save, two)}`);
    }
  }
  same("다닌 학기를 다시 저장해도 그대로", wrong, []);
}

// 20) 재수강은 최종 성적만 인정하고 철회는 듣지 않은 것으로 본다. 학점이 큰 현장실습도 과목이다
{
  const offOf = (text: string) => rowsOf(parsePaste(text, courses, 2024)).map((x) => x.off ?? "");
  same("D+ 뒤 F면 앞의 것도 빠짐", offOf("2024학년도 1학기\n전선\t가나다론\t3\tD+\n2025학년도 1학기\n전선\t가나다론\t3\tF"), ["repeat", "fail"]);
  same("F 뒤 B0면 뒤의 것만", offOf("2024학년도 1학기\n전선\t가나다론\t3\tF\n2025학년도 1학기\n전선\t가나다론\t3\tB0"), ["fail", ""]);
  same("D+ 뒤 철회면 앞의 것이 남음", offOf("2024학년도 1학기\n전선\t가나다론\t3\tD+\n2025학년도 1학기\n전선\t가나다론\t3\tW"), ["", "drop"]);
  same("12학점 현장실습", rowsOf(parsePaste("2025학년도 1학기\n일선\t현장실습(심화)\t12\tP", courses, 2024)).map((x) => [x.draft.name, x.draft.credits]), [["현장실습(심화)", 12]]);
}

// 21) 상상력인재학부로 입학한 25학번: AI+X 전공탐색이 필수교양이고 한성 이마기난스는 일반선택이다
{
  const me: Student = { ...student, studentId: "2591234", entryYear: 2025, entry: entryOf(FREE_ENTRY_ID, 2025) };
  applyRequirementVersion(me, undefined, true);
  const list = [...buildCatalog(me).courses, ...sharedTrack2Courses(me)];
  const kinds = (text: string) => rowsOf(parsePaste(text, list, 2025)).map((x) => (x.course && !x.own ? `${x.course.category}/${x.course.group}` : x.draft.kind && kindKey(x.draft.kind)));
  same("AI+X 전공탐색", kinds("2025학년도 1학기\n교필\tAI+X 전공탐색\t3\tA0"), ["필수교양/이마기난스"]);
  same("한성 이마기난스", kinds("2025학년도 1학기\n교필\t한성 이마기난스\t3\tA0"), [kindKey({ category: "일반선택" })]);
  applyRequirementVersion(2024);
}

// 22) 시작 화면에서 학번이나 트랙을 고쳐도 담은 과목과 학점이 그대로 남는다
{
  const names = ["빅데이터트랙", "웹공학트랙", "모바일소프트웨어트랙", "기업경영트랙", "회계·재무경영트랙"].filter((n) => ref(n));
  const own: Course = { id: "my-1", name: "직접 적은 전공", category: "전공선택", trackSlot: 1, credits: 3, grade: 2, tags: [] };
  const lost: string[] = [];
  let tried = 0;
  const who = (year: number, a: string, b?: string): Student => ({ ...student, studentId: `${year % 100}91234`, entryYear: year, track1: ref(a), track2: b ? ref(b) : undefined });
  const listOf = (s: Student) => (applyRequirementVersion(s), [...buildCatalog(s).courses, ...sharedTrack2Courses(s)]);
  for (const [y1, y2] of [[2024, 2024], [2023, 2024], [2024, 2023], [2022, 2025]] as const)
    for (const a of names)
      for (const b of names) {
        if (a === b) continue;
        const from = who(y1, a, b);
        const had = listOf(from).filter((c) => c.source !== "sample" && c.credits > 0);
        const taken = [...had.filter((c) => c.trackSlot).slice(0, 60), ...had.filter((c) => c.category === "필수교양"), own, { ...own, id: "my-2", trackSlot: 2 as const }];
        for (const to of [who(y2, a, b), who(y2, b, a), who(y2, a, names.find((n) => n !== a && n !== b)), who(y2, names.find((n) => n !== a && n !== b)!, b), who(y2, a)]) {
          tried += 1;
          const list = listOf(to);
          const ids = new Set(list.map((c) => c.id));
          const out = relabelAll(taken, from, to, list);
          const sum = (l: Course[]) => l.reduce((acc, c) => acc + c.credits, 0);
          const gone = out.filter((c) => !ids.has(c.id) && !c.id.startsWith("gen:") && !c.id.startsWith("my-"));
          if (out.length !== taken.length || Math.abs(sum(out) - sum(taken)) > 0 || gone.length) lost.push(`${y1}→${y2} ${a}+${b} → ${to.track1!.track.name}+${to.track2?.track.name} ${out.length}/${taken.length} ${sum(out)}/${sum(taken)} ${gone.map((c) => c.id).slice(0, 3)}`);
          if (y1 === y2 && to.track1 === from.track1 && to.track2 === from.track2 && out.some((c, i) => c.id !== taken[i]!.id || c.category !== taken[i]!.category)) lost.push(`그대로인데 바뀜 ${a}+${b}`);
        }
      }
  check(`학번과 트랙을 ${tried}가지로 고쳐도 과목과 학점이 남음`, lost.length === 0, lost.slice(0, 8));
  applyRequirementVersion(2024);
}

// 23) 성적 PDF에서 읽은 표. 과목과 성적은 지어낸 것이다. 22학번이 2022~2023년을 다니고 2024~2025년을 쉰 뒤 돌아왔다
{
  const r = (kind: string, name: string, credits: number, grade: string, more: { area?: string; slot?: 1 | 2 } = {}) => ({ kind, name, credits, grade, ...more });
  const sheet: GradeSheet = {
    studentId: "2271234",
    dept: "빅데이터트랙",
    terms: [
      { year: 2022, term: 1, season: false, applied: 9, rows: [r("교필", "사고와표현(읽기와 쓰기)", 2, "A0"), r("교필", "디자인 씽킹", 3, "B+"), r("전기", "컴퓨터프로그래밍", 3, "B+", { slot: 1 }), r("교필", "사회봉사Ⅰ", 1, "N")] },
      { year: 2022, term: 2, season: false, applied: 6, rows: [r("전필", "자료구조", 3, "F", { slot: 1 }), r("교필", "세계화와 세계시민", 3, "A0")] },
      { year: 2022, term: 2, season: true, applied: 3, rows: [r("일교", "옛날 여행 이야기", 3, "A0", { area: "인문학" })] },
      { year: 2023, term: 1, season: false, applied: 9, rows: [r("전필", "자료구조", 3, "B0", { slot: 1 }), r("전선", "웹프로그래밍", 3, "A0", { slot: 1 }), r("전선", "옛날 지능 개론", 3, "A0", { slot: 2 })] },
      { year: 2023, term: 2, season: false, applied: 6, rows: [r("전선", "데이터마이닝", 3, "A0", { slot: 1 })] },
      { year: 2026, term: 1, season: false, applied: 3, rows: [r("교필", "옛 교양필수", 3, "P")] },
    ],
  };
  const me: Student = { ...student, studentId: "2271234", entryYear: 2022 };
  applyRequirementVersion(me);
  const list: Course[] = [...buildCatalog(me).courses, ...sharedTrack2Courses(me)];
  const got = parsePaste(sheetText(sheet), list, 2022, true);
  same("PDF: 학기가 모두 나뉨", terms(got), ["2022년 1학기", "2022년 2학기", "2022년 겨울학기", "2023년 1학기", "2023년 2학기", "2026년 1학기"]);
  same("PDF: 줄 수가 같음", rowsOf(got).length, sheet.terms.flatMap((t) => t.rows).length);
  const kindOf = (name: string) => rowsOf(got).filter((x) => normName(x.draft.name) === normName(name)).map((x) => (x.off ? x.off : x.draft.kind ? kindKey(x.draft.kind) : "?"));
  same("PDF: N과 F는 담지 않음", [kindOf("사회봉사Ⅰ"), kindOf("자료구조")[0]], [["fail"], "fail"]);
  same("PDF: 재수강한 과목은 표에 적힌 전공필수로 셈", kindOf("자료구조")[1], kindKey({ category: "전공필수", trackSlot: 1 }));
  same("PDF: 표의 트랙이 교육과정과 다르면 표를 따름", kindOf("웹프로그래밍"), [kindKey({ category: "전공선택", trackSlot: 1 })]);
  same("PDF: 교육과정에 없는 전공은 적힌 트랙으로", kindOf("옛날 지능 개론"), [kindKey({ category: "전공선택", trackSlot: 2 })]);
  same("PDF: 분야가 적힌 일반교양은 선택필수교양", kindOf("옛날 여행 이야기"), [kindKey({ category: "선택필수교양", group: "인문학적 상상력" })]);
  same("PDF: 없어진 교양필수는 인정 분야로", [kindOf("디자인 씽킹"), kindOf("세계화와 세계시민")], [[kindKey({ category: "선택필수교양", group: "융합적 상상력" })], [kindKey({ category: "선택필수교양", group: "사회과학적 상상력" })]]);
  same("PDF: 모르는 교양필수는 졸업학점에만", kindOf("옛 교양필수"), [kindKey({ category: "필수교양" })]);
  same("PDF: 학점 합이 다른 학기만 알림", sheetGaps(sheet).map((t) => [t.year, t.term, t.read, t.applied]), [[2023, 2, 3, 6]]);
  const oneList = buildCatalog({ ...me, track2: undefined }).courses;
  same("PDF: 제2트랙을 고르지 않았으면 그 과목은 일반선택", rowsOf(parsePaste(sheetText(sheet), oneList, 2022, true)).filter((x) => x.draft.name === "옛날 지능 개론").map((x) => x.draft.kind && kindKey(x.draft.kind)), [kindKey({ category: "일반선택" })]);
  // 성적이 없는 2024~2025년 네 학기를 쉰 것으로 보고 2027년 1학기는 4-1이 된다
  const now = 2027 * 2;
  const st = standingOf(2022, attendedFrom(2022, sheetSlots(sheet), now), now);
  same("PDF: 쉰 학기와 지금 학기", [st.rested, st.step, st.save?.rests], [4, 6, { 4: 4 }]);
  const plans = withAttended(Array.from({ length: 8 }, emptyTerm), st.save!);
  const view = planView({ student: me, byId: new Map(list.map((c) => [c.id, c])), plans, current: st.save!.current, anchor: st.save!.anchor });
  same("PDF: 학기마다 제자리에 담김", defaultTargets(got.groups, st.save!.current, view.calOf).filter((_, i) => i !== 2), [0, 1, 2, 3, 4]);
  applyRequirementVersion(2024);
}

// 24) 성적 PDF 파일 읽기. 지어낸 성적으로 만든 PDF를 읽어 넣은 것과 한 줄씩 맞춘다 (scripts/pdf-sample.ts)
{
  const t1 = ["현재 : 제1트랙"];
  const row = (kind: string, name: string | string[], credits: number, grade: string, note?: string[]): SampleRow => ({ kind, name: [name].flat(), credits, grade, note });
  const list: SampleTerm[] = [
    { title: "2026 학년도 1 학기", rows: Array.from({ length: 7 }, (_, i) => row("전선", `마지막 학기 과목 ${"가나다라마바사"[i]}`, 3, "A0", i % 2 ? t1 : ["현재 : 제2트랙", "제1트랙변경시(전선)"])) },
    { title: "2025 학년도 2 학기", rows: [row("일선", "현장실습(심화)", 12, "P"), row("전필", ["세 줄로 접힌 아주", "긴 이름의 과목과", "그 이야기"], 3, "B+", t1), row("전선", "3D 모델링", 3, "C+", t1)] },
    { title: "2025 학년도 여름학기", rows: [row("일교", "1인 미디어와 융합콘텐츠", 3, "B0")] },
    { title: "2025 학년도 1 학기", rows: [row("전기", "전기전자회로실험", 3, "B+", t1), row("전기", "전기회로", 3, "F", t1), row("일교", "일교차와 날씨", 2, "A+"), row("부전선", "부전공 과목", 3, "A0"), row("선필교", ["4차 산업혁명시대 메이커의", "이해와 기초"], 3, "A0", ["선필교(자연과학 및", "정보기술 분야)"])] },
  ];
  const want = list.map((t) => t.rows.map((x) => `${x.kind} ${normName(x.name.join(""))} ${x.credits} ${x.grade}`)).reverse();
  const read = (sheet: GradeSheet) => sheet.terms.map((t) => t.rows.map((x) => `${x.kind} ${normName(x.name)} ${x.credits} ${x.grade}`));
  const me = "홍길동 (2571234) 전자트랙 2 학년 재학";
  const sheet = readGradePdf(samplePdf(me, list));
  same("PDF 파일: 학번과 학과", [sheet.studentId, sheet.dept], ["2571234", "전자트랙"]);
  same("PDF 파일: 과목이 모두 같음", read(sheet), want);
  same("PDF 파일: 분야와 트랙", sheet.terms[0]!.rows.map((x) => x.area ?? x.slot ?? ""), [1, 1, "", "", "자연과학및정보기술"]);
  same("PDF 파일: 변경시 트랙이 아니라 현재 트랙", sheet.terms[3]!.rows.map((x) => x.slot), [2, 1, 2, 1, 2, 1, 2]);
  same("PDF 파일: 학점이 맞으면 알리지 않음", [sheetGaps(sheet).length, sheetShort(sheet)], [0, 0]);
  // 쪽이 어디에서 잘려도 같아야 한다
  const cuts = Array.from({ length: 60 }, (_, i) => 150 + i * 4).filter((cut) => JSON.stringify(read(readGradePdf(samplePdf(me, list, { cut })))) !== JSON.stringify(want));
  same("PDF 파일: 쪽이 잘리는 자리 60가지", cuts, []);
  same("PDF 파일: 배율 네 가지", [0.6, 0.8, 1.4, 2].filter((scale) => JSON.stringify(read(readGradePdf(samplePdf(me, list, { scale })))) !== JSON.stringify(want)), []);
  // 브라우저가 쪽마다 적은 머리글과 바닥글이 표보다 글자가 많아도 자리를 잃지 않는다. 학기 수가 홀수면 왼쪽 단만, 짝수면 두 단이 넘어간다
  const url = "https://info.example.ac.kr/servlet/s_jik.jik_0900_s_list?year=2026&term=1&page=print";
  for (const [name, part] of [["홀수", list.slice(1)], ["짝수", list]] as const) {
    const full = part.map((t, k) => (k === part.length - 1 ? { ...t, rows: [...t.rows, row("전선", "맨 끝의 과목", 3, "F", ["현재 : 제2트랙"])] } : t));
    const all = read(readGradePdf(samplePdf(me, full)));
    const lost = Array.from({ length: 80 }, (_, i) => 150 + i * 3).filter((cut) => JSON.stringify(read(readGradePdf(samplePdf(me, full, { cut, url })))) !== JSON.stringify(all));
    same(`PDF 파일: 머리글이 있는 쪽이 잘리는 자리 80가지 (학기 ${name})`, lost, []);
  }
  // 몇 학기인지 모르는 상자는 옆 학기에 섞지 않고 알린다
  const odd = readGradePdf(samplePdf(me, [list[0]!, list[1]!, { title: "2025 학년도 계절학기(여름)", rows: [row("일교", "여름에 들은 과목", 3, "A0")] }, { title: "2025 학년도 상상더학기", rows: [row("일교", "모르는 학기의 과목", 3, "A0")] }, list[3]!]));
  same("PDF 파일: 모르는 학기 제목은 알림", [odd.unread, odd.terms.map((t) => `${t.year}-${t.term}${t.season ? " 계절" : ""} ${t.rows.length}`), sheetGaps(odd).length], [["2025 학년도 상상더학기"], ["2025-1 5", "2025-1 계절 1", "2025-2 3", "2026-1 7"], 0]);
  // 소수 학점은 옆 과목에 섞이지 않고 학점만 고르게 한다. 0학점과 성적을 못 읽은 과목은 이름을 알린다
  const part = readGradePdf(samplePdf(me, [{ title: "2025 학년도 1 학기", rows: [row("전선", "보통 과목 하나", 3, "A0", t1), row("일교", "한 학점 반", 1.5, "P"), row("교필", "영 학점 과목", 0, "P"), row("전선", "보통 과목 둘", 3, "", t1)] }]));
  same("PDF 파일: 소수 학점과 0학점", read(part), [["전선 보통과목하나 3 A0", "일교 한학점반 1.5 P", "교필 영학점과목 0 P", "전선 보통과목둘 3 "]]);
  same("PDF 파일: 0학점과 빈 성적은 따로 알림", [sheetZero(part).map((x) => x.name), sheetBlank(part).map((x) => x.name), sheetGaps(part).length], [["영 학점 과목"], ["보통 과목 둘"], 0]);
  same("PDF 파일: 소수 학점은 학생이 고름", rowsOf(parsePaste(sheetText(part), courses, 2024, true)).map((x) => [x.draft.name, x.draft.credits]), [["보통 과목 하나", 3], ["한 학점 반", null], ["보통 과목 둘", 3]]);

  // 과목을 읽지 못한 학기는 휴학으로 넘기지 않고 알린다
  const hollow = readGradePdf(samplePdf(me, [list[0]!, { title: "2025 학년도 2 학기", rows: [], applied: 18 }, { title: "2024 학년도 2 학기", rows: [], applied: 0 }]));
  same("PDF 파일: 못 읽은 학기는 알리고 다닌 학기로 둠", [sheetGaps(hollow).map((t) => [t.year, t.term, t.read, t.applied]), sheetSlots(hollow)], [[[2025, 2, 0, 18]], [2025 * 2 + 1, 2026 * 2]]);
  const why = (bytes: Uint8Array) => {
    try {
      readGradePdf(bytes);
      return "읽음";
    } catch (e) {
      return e instanceof PdfError ? e.message : `다른 오류 ${e}`;
    }
  };
  check("PDF 파일: 다른 PDF는 까닭을 알림", why(samplePdf(me, [])).startsWith("학기별 성적을 찾지 못했습니다"), why(samplePdf(me, [])));
  check("PDF 파일: PDF가 아니면 까닭을 알림", why(new TextEncoder().encode("성적표입니다")) === "PDF 파일이 아닙니다.", why(new TextEncoder().encode("성적표입니다")));

  // 트랙 짐작: 두 트랙의 전공 과목을 섞어 넣으면 그 두 트랙이 나온다
  const wrong: string[] = [];
  let tried = 0;
  const real = refs.filter((x) => majorCourses(x, 1).filter((c) => c.source !== "sample").length >= 12);
  for (const [i, a] of real.entries()) {
    const b = real[(i + 1) % real.length]!;
    const rows = ([1, 2] as const).flatMap((slot) => majorCourses(slot === 1 ? a : b, slot).filter((c) => c.source !== "sample").slice(0, 10).map((c) => ({ kind: "전선", name: c.name, credits: c.credits, grade: "A0", slot })));
    const made: GradeSheet = { terms: [{ year: 2025, term: 1, season: false, rows }] };
    tried += 1;
    for (const [slot, x] of [[1, a], [2, b]] as const) {
      const guess = guessTrack(made, slot, refs);
      if (guess && guess.ref.track.id !== x.track.id) wrong.push(`${x.track.name} → ${guess.ref.track.name} ${guess.hit}/${guess.of}`);
    }
  }
  same(`트랙 짐작 ${tried}가지에 틀린 트랙 없음`, wrong, []);
  // 두 트랙의 과목이 한 곳에 모이면 지금은 없어진 트랙이라 답하지 않는다
  const merged = majorCourses(ref("AI응용학과"), 1).filter((c) => c.source !== "sample").slice(0, 10);
  same("두 짐작이 같은 트랙이면 답하지 않음", guessTracks({ terms: [{ year: 2025, term: 1, season: false, rows: merged.map((c, i) => ({ kind: "전선", name: c.name, credits: 3, grade: "A0", slot: i % 2 ? 2 : 1 })) }] }, refs), [null, null]);
  same("트랙 과목이 하나뿐이면 짐작하지 않음", guessTrack({ terms: [{ year: 2025, term: 1, season: false, rows: [{ kind: "전선", name: "자료구조", credits: 3, grade: "A0", slot: 1 }] }] }, 1, refs), null);
}

// 25) 성적 PDF로 만든 표의 줄은 칸만 믿는다. 지어낸 과목과 성적이다
{
  const mine = major1[0]!;
  const twin = major2[0]!;
  const sheet = (rows: GradeSheet["terms"][number]["rows"]): GradeSheet => ({ terms: [{ year: 2025, term: 1, season: false, rows }] });
  const read = (rows: GradeSheet["terms"][number]["rows"], list = courses) => rowsOf(parsePaste(sheetText(sheet(rows)), list, 2024, true));
  const kinds = (rows: ReturnType<typeof read>) => rows.map((x) => (x.draft.kind ? kindKey(x.draft.kind) : "고름"));
  const strange = read(["부전선", "연전선", "교직", "전선"].map((kind) => ({ kind, name: mine.name, credits: mine.credits, grade: "A0" })));
  same("PDF 표: 부전공과 연계전공, 교직은 이름이 같아도 내 전공으로 세지 않음", strange.slice(0, 3).map((x) => [x.own, x.draft.kind]), Array(3).fill([true, null]));
  same("PDF 표: 이름에 합계나 학기가 들어도 과목", read(["도시종합계획론", "1학년 1학기 세미나", "소계와 누계의 이해", "컴퓨터 A 활용"].map((name) => ({ kind: "일선", name, credits: 3, grade: "B0" }))).map((x) => [x.draft.name, x.grade]), ["도시종합계획론", "1학년 1학기 세미나", "소계와 누계의 이해", "컴퓨터 A 활용"].map((n) => [n, "B0"]));
  same("PDF 표: 마지막 줄의 빈 칸이 있어도 이름을 바르게", read([{ kind: "교직", name: "교육학개론", credits: 2, grade: "B+" }]).map((x) => [x.draft.name, x.draft.credits, x.draft.kind]), [["교육학개론", 2, null]]);
  same("PDF 표: 성적이 비고 이름이 숫자로 끝나도 학점 칸의 학점", read([{ kind: "일선", name: "옛날 수학 이야기 2", credits: 3, grade: "" }]).map((x) => [x.draft.name, x.draft.credits, x.grade ?? null]), [["옛날 수학 이야기 2", 3, null]]);
  same("PDF 표: 분야를 못 읽은 선필교는 고르게 함", read([{ kind: "선필교", name: mine.name, credits: mine.credits, grade: "A0" }]).map((x) => [x.own, x.draft.kind]), [[true, null]]);
  // 제2트랙을 고르기 전에 담은 전공은 트랙을 고르면 다시 전공이 된다
  const before = buildCatalog({ ...student, track2: undefined }).courses;
  same("PDF 표: 제2트랙이 없으면 일반선택", kinds(read([{ kind: "전선", name: twin.name, credits: twin.credits, grade: "A0", slot: 2 }], before)), [kindKey({ category: "일반선택" })]);
  const waiting: Course = { id: "gen:my-1", name: twin.name, credits: twin.credits, category: "일반선택", grade: 0, tags: [], source: "own" };
  same("기다리는 전공은 트랙을 고르면 전공", [relabelTaken([waiting], majorCourses(student.track1!, 1), majorCourses(student.track2!, 2)).taken[0]!.trackSlot, relabelAll([waiting], { track1: student.track1, track2: undefined }, student, courses)[0]!.trackSlot], [2, 2]);
  // 다닌 학기: 이번 학기와 바로 앞 학기의 휴학, 복학 예정은 성적표로 알 수 없어 전에 고른 것을 따른다
  const now = 2027 * 2;
  const was = { base: 0, off: [2025 * 2, now - 1, now], back: now + 2 };
  same("다닌 학기: 최근 휴학과 복학 예정은 그대로", attendedFrom(2024, [2024 * 2, 2024 * 2 + 1, 2026 * 2], now, was), { base: 0, off: [2025 * 2, 2025 * 2 + 1, now - 1, now], back: now + 2 });
  same("다닌 학기: 바로 앞 학기의 성적이 있으면 다닌 것", attendedFrom(2026, [2026 * 2, 2026 * 2 + 1], now, { base: 0, off: [now - 1] }).off, []);
  same("다닌 학기: 저장한 자료가 성적표보다 새것이면 그 뒤는 그대로", [attendedFrom(2024, [2024 * 2, 2024 * 2 + 1], now, { base: 0, off: [2025 * 2] }, true).off, attendedFrom(2024, [2024 * 2, 2024 * 2 + 1], now).off], [[2025 * 2], [2025 * 2, 2025 * 2 + 1, 2026 * 2]]);
}

// 26) 「성적조회(현학기) 및 이의신청」의 표. 교수 이름과 연락처, 성적은 지어낸 것이다. 복사한 꼴이 달라도 같게 읽고 교수와 연락처는 어디에도 남기지 않는다
const nowMe: Student = { ...student, studentId: "2291234", entryYear: 2022, track1: ref("AI응용학과"), track2: undefined };
applyRequirementVersion(nowMe);
const nowList: Course[] = [...buildCatalog(nowMe).courses, ...sharedTrack2Courses(nowMe)];
applyRequirementVersion(2024);
const NOW_TITLE = ["성적조회(현학기) 및 이의신청", "2026학년도 2학기  수강강좌리스트"];
const NOW_ROWS = [
  ["1", "GEN1046", "(R)AI로 다가가는 미적분학 2", "7", "일교", "3", "김가나", "02-000-0001", "aaa@example.ac.kr", "A0"],
  ["2", "Y030035", "기업연계 AI캡스톤디자인", "N", "전필", "3", "이나다", "02-000-0002", "bbb@example.ac.kr", "A+"],
  ["3", "Y030012", "데이터베이스", "N", "전선", "3", "박다라", "02-000-0003", "ccc@example.kr", "F"],
  ["4", "M111005", "상상설계 진로1", "7", "전선", "3", "강사", "", "", "P"],
  ["5", "M020039", "의료 인공지능", "7", "전선", "3", "Sample P Name", "02-000-0004", "ddd@example.ac.kr", ""],
  ["6", "Y030010", "(r) 자료구조 및 실습", "N", "전필", "3", "최라마", "", "", "N"],
  ["7", "X990001", "（Ｒ） 옛날 회화 (심화)", "02", "교직", "2", "최라마", "02-000-0005", "eee@example.ac.kr", "B+"],
];
{
  const head = ["No", "과목코드", "교 과 목 명", "분반", "이수", "학점", "담당교수", "연구실전화", "E_MAIL", "성적", "성적이의"];
  const foot = ["신청학점", "20", "취득학점", "15", "평점평균", "3.5", "※ 성적등급 A+ 4.5 A0 4.0"];
  const tab = (r: string[]) => r.join("\t");
  const space = (r: string[]) => r.filter(Boolean).join(" ");
  const full = NOW_ROWS.map((r) => [...r, "신청"]);
  const forms: Record<string, string[]> = {
    탭: [...NOW_TITLE, tab(head), ...full.map(tab)],
    "탭, 단추 글 없음": [...NOW_TITLE, tab(head), ...NOW_ROWS.map((r) => tab([...r, ""])), tab(foot)],
    "탭, 머리 줄 없음": [NOW_TITLE[1]!, ...full.map(tab)],
    띄어쓰기: [...NOW_TITLE, space(head), ...full.map(space)],
    "띄어쓰기, 단추 글 없음": [...NOW_TITLE, space(head), ...NOW_ROWS.map(space), ...foot],
    "띄어쓰기, 줄바꿈이 사라짐": [...NOW_TITLE, space(head), full.map(space).join(" ")],
    "칸마다 줄바꿈": [...NOW_TITLE, ...head, ...full.flat()],
    "칸마다 줄바꿈, 빈 칸 빠짐": [...NOW_TITLE, ...head, ...full.flat().filter(Boolean), ...foot],
    "칸마다 줄바꿈, 단추 글 없음": [...NOW_TITLE, ...head, ...NOW_ROWS.flat().filter(Boolean), ...foot],
    "칸마다 줄바꿈, 머리 줄 없음": [NOW_TITLE[1]!, ...full.flat()],
    "칸마다 줄바꿈, 사이에 빈 줄": [...NOW_TITLE, ...head, ...full.flat()].flatMap((x) => [x, ""]),
    "칸마다 줄바꿈, 탭이 섞임": [...NOW_TITLE, ...head.map((x) => `${x}\t`), ...full.flat().map((x) => `\t${x}\t`)],
    "번호와 코드 뒤에서 줄바꿈": [...NOW_TITLE, tab(head), ...full.flatMap((r) => [tab([...r.slice(0, 2), ""]), tab(r.slice(2))])],
    "담당교수 뒤에서 줄바꿈": [...NOW_TITLE, tab(head), ...full.flatMap((r) => [tab(r.slice(0, 7)), tab(r.slice(7))])],
  };
  const read = (text: string) => parsePaste(text, nowList, 2022);
  const show = (text: string) => read(text).groups.flatMap((g) => g.rows.map((x) => [termName(g.term), x.course?.name ?? `?${x.draft.name}`, x.course?.credits ?? x.draft.credits, x.draft.category, x.grade ?? "", x.off ?? "담음", x.again ? "재수강" : "", x.own].join("/")));
  const S = "2026년 2학기";
  const want = [
    `${S}/AI로 다가가는 미적분학 2/3/일반선택/A0/담음/재수강/false`,
    `${S}/기업연계 AI캡스톤디자인/3/전공필수/A+/담음//false`,
    `${S}/데이터베이스/3/전공선택/F/fail//false`,
    `${S}/?상상설계 진로1/3/전공선택/P/담음//true`,
    `${S}/의료 인공지능/3/전공선택//담음//false`,
    `${S}/자료구조 및 실습/3/전공필수/N/fail/재수강/false`,
    `${S}/?옛날 회화 (심화)/2//B+/담음/재수강/true`,
  ];
  const PRIVATE = /김가나|이나다|박다라|강사|Sample|최라마|000-000|@/;
  for (const [name, list] of Object.entries(forms))
    for (const [end, sep] of [["", "\n"], [" (CRLF)", "\r\n"]] as const) {
      const text = list.join(sep);
      same(`현학기 표: ${name}${end}`, show(text), want);
      const clean = tidyPaste(text);
      check(`현학기 표: ${name}${end}에서 교수와 연락처를 버림`, !PRIVATE.test(clean) && !PRIVATE.test(JSON.stringify(read(text))) && tidyPaste(clean) === clean, clean);
    }
  same("현학기 표: 과목이 아닌 줄로 넘기는 것은 제목과 머리 줄뿐", read(forms["칸마다 줄바꿈"]!.join("\n")).ignored.map((x) => x.raw), [NOW_TITLE[0]!, NOW_HEAD]);
  same("현학기 표: 학기 제목이 없으면 학생이 고름", parsePaste(full.flat().join("\n"), nowList, 2022).groups.map((g) => [g.term, g.rows.length]), [[null, 7]]);
  same("현학기 표: 교직은 이름이 같아도 고르게 함", rowsOf(read([NOW_TITLE[1]!, ...["1", "Y030012", "데이터베이스", "N", "교직", "3", "박다라", "B0"]].join("\n"))).map((x) => [x.course?.name, x.own, x.draft.kind]), [["데이터베이스", true, null]]);
  same("현학기 표: 수강철회", rowsOf(read([...NOW_TITLE, ...["1", "Y030012", "데이터베이스", "N", "전선", "3", "박다라", "02-000-0003", "ccc@example.kr", "수강철회"]].join("\n"))).map((x) => x.off), ["drop"]);
  same("현학기 표: 이름이 칸 안에서 접힘", rowsOf(read([...NOW_TITLE, ...["1", "X990002", "옛날에 있던 아주 긴", "이름의 과목 이야기", "N", "전선", "3", "박다라", "B+"]].join("\n"))).map((x) => [x.draft.name, x.draft.credits, x.grade]), [["옛날에 있던 아주 긴 이름의 과목 이야기", 3, "B+"]]);
  same("현학기 표: 이수 칸이 비면 학점만", rowsOf(read([...NOW_TITLE, "1 X990002 옛날 이야기 2 N 3 박다라 02-000-0003 ccc@example.kr B+"].join("\n"))).map((x) => [x.draft.name, x.draft.credits, x.draft.kind, x.grade]), [["옛날 이야기 2", 3, null, "B+"]]);
  same("현학기 표: 이름에 합계나 학기가 들어도 과목", rowsOf(read([...NOW_TITLE, ...["1", "X990003", "도시종합계획론", "N", "전선", "3", "박다라", "B+"], ...["2", "X990004", "1학년 1학기 세미나", "N", "일선", "1", "박다라", "P"]].join("\n"))).map((x) => [x.draft.name, x.draft.credits, x.grade]), [["도시종합계획론", 3, "B+"], ["1학년 1학기 세미나", 1, "P"]]);
  const bare = [...NOW_TITLE, "3 데이터베이스 N 전선 3 박다라 02-000-0003 ccc@example.kr B+"].join("\n");
  same("현학기 표: 과목코드 없이 복사한 줄", [show(bare), PRIVATE.test(tidyPaste(bare))], [[`${S}/데이터베이스/3/전공선택/B+/담음//false`], false]);
  const loose = [...NOW_TITLE, "데이터베이스", "박다라", "02-000-0003", "ccc@example.kr", "연구실 02-000-0003"].join("\n");
  check("현학기 표: 과목으로 읽지 못한 줄에서도 연락처를 버림", !/박다라|@|000-/.test(tidyPaste(loose)), tidyPaste(loose));

  // 다른 표와 이어 붙인 글
  const cumulative = [["2025학년도 1학기", "자료구조 3 A0 알고리즘 3 B+"], ["2025학년도 1학기\t\t\t2025학년도 2학기\t\t", "자료구조\t3\tA0\t알고리즘\t3\tB+"]];
  for (const list of cumulative) same("이어 붙인 글: 앞의 표는 그대로", [tidyPaste([...list, ...forms["탭"]!].join("\n")).startsWith(`${list.join("\n")}\n`), seen(parsePaste([...list, ...forms["탭"]!].join("\n"), courses, 2024)).slice(0, -1)], [true, seen(lines(...list))]);
  same("현학기 표가 아니면 글을 고치지 않음", [...cumulative.map((l) => l.join("\n")), "2024학년도 1학기\n과목코드\t교과목명\t이수구분\t학점\t성적\nV020002\t자료구조\t전공선택\t3\tA0", "성명\t학생\n옛날 여행 이야기 일선 2 A0"].map((t) => tidyPaste(t) === t), [true, true, true, true]);
  // 누적 성적 PDF로 만든 표 뒤에 붙여도 현학기 표는 붙여 넣은 표로 읽는다. 현학기 표의 「일교」에는 분야가 적혀 있지 않아 교육과정을 따른다
  const pdf = sheetText({ terms: [{ year: 2026, term: 1, season: false, rows: [{ kind: "일교", name: "AI로 다가가는 미적분학 2", credits: 3, grade: "D+", area: "자연과학 및 정보기술" }, { kind: "부전선", name: "데이터베이스", credits: 3, grade: "A0" }] }] });
  const both = parsePaste([pdf, ...forms["칸마다 줄바꿈"]!].join("\n"), nowList, 2022, true);
  same("이어 붙인 글: 누적 성적표 뒤의 현학기 표", both.groups.map((g) => [termName(g.term), ...g.rows.map((x) => `${x.draft.name} ${x.off ?? "담음"}${x.own ? " 표대로" : ""}`)]), [
    ["2026년 1학기", "AI로 다가가는 미적분학 2 repeat", "데이터베이스 repeat 표대로"],
    [S, "AI로 다가가는 미적분학 2 담음", "기업연계 AI캡스톤디자인 담음", "데이터베이스 fail", "상상설계 진로1 담음 표대로", "의료 인공지능 담음", "자료구조 및 실습 fail", "옛날 회화 (심화) 담음 표대로"],
  ]);
}

// 27) 이름 앞의 재수강 표시
{
  const read = (line: string) => rowsOf(lines("2025학년도 1학기", line)).map((x) => [x.course?.name ?? `?${x.draft.name}`, x.draft.name, x.grade ?? "-", !!x.again]);
  const mine = ["자료구조", "자료구조", "A0", true];
  for (const mark of ["(R)", "(r)", "（R）", "（Ｒ）", "[R]", "( R )", "(R) ", "(재수강)"]) same(`재수강 표시 ${JSON.stringify(mark)}`, [read(`${mark}자료구조\t전공선택\t3\tA0`), read(`V020002 ${mark}자료구조 전공선택 3 A0`)], [[mine], [mine]]);
  same("재수강 표시: 직접 입력 과목의 이름에도 남지 않음", [read("(R)옛날 회화\t일선\t2\tB+"), read("(R) 옛날 회화 일선 2 B+")], Array(2).fill([["?옛날 회화", "옛날 회화", "B+", true]]));
  same("이름 안과 끝의 괄호는 그대로", [read("옛날 회화(R)\t일선\t2\tB+"), read("옛날 (R) 회화\t일선\t2\tB+"), read("옛날 (R) 회화 일선 2 B+"), read("(기초)옛날 회화\t일선\t2\tB+")], [[["?옛날 회화(R)", "옛날 회화(R)", "B+", false]], [["?옛날 (R) 회화", "옛날 (R) 회화", "B+", false]], [["?옛날 (R) 회화", "옛날 (R) 회화", "B+", false]], [["?(기초)옛날 회화", "(기초)옛날 회화", "B+", false]]]);
  same("성적 옆의 풀이는 다음 과목의 표시가 아님", rowsOf(lines("2025학년도 1학기", "자료구조 3 F (재) 알고리즘 3 B+")).map((x) => [x.course?.name, x.grade, !!x.again]), [["자료구조", "F", false], ["알고리즘", "B+", false]]);
  same("한 줄에 과목이 여럿이어도 제 과목에 붙음", rowsOf(lines("2025학년도 1학기", "자료구조 3 A0 (R) 알고리즘 3 B+ (R)운영체제 3 A+")).map((x) => [x.course?.name, x.grade, !!x.again]), [["자료구조", "A0", false], ["알고리즘", "B+", true], ["운영체제", "A+", true]]);
  same("표시만 있고 이름이 없으면 그대로", [splitAgain("(R)"), splitAgain("(R)3")], [{ name: "(R)", again: false }, { name: "(R)3", again: false }]);
  const marked = courses.filter((c) => splitAgain(c.name).again || /\([Rr]\)/.test(c.name));
  same("교육과정에는 재수강 표시로 시작하는 이름이 없음", marked.map((c) => c.name), []);
  // F를 받고 다시 들은 과목. 표시가 한쪽에만 있어도 같은 과목이다
  const again = lines("2025학년도 1학기", "자료구조\t전공선택\t3\tF", "알고리즘\t전공선택\t3\tD+", "2025학년도 2학기", "(R)자료구조\t전공선택\t3\tB+", "알고리즘\t전공선택\t3\tA0");
  same("같은 표의 두 학기에 나온 과목", rowsOf(again).map((x) => [x.draft.name, x.off ?? "담음", !!x.again]), [["자료구조", "fail", false], ["알고리즘", "repeat", false], ["자료구조", "담음", true], ["알고리즘", "담음", true]]);
}

// 28) 담기: 재수강한 과목은 앞 학기에서 빼고 뒤 학기에 담는다
{
  const c = (id: string, name = id, credits = 3): Course => ({ id, name, credits, category: "전공선택", grade: 0, tags: [], ...(id.startsWith("my-") && { source: "own" }) });
  const all = new Map(["가나", "다라", "마바", "사아"].map((n) => [n, c(n)]));
  const old = [c("my-old", "옛날 회화", 2), c("gen:x", "이전 트랙 과목")];
  for (const x of old) all.set(x.id, x);
  const nameOf = (id: string) => all.get(id)?.name ?? id;
  const plan = (put: Record<number, string[]>, season: Record<number, string[]> = {}): SemesterPlan[] => Array.from({ length: 8 }, (_, i) => ({ ...emptyTerm(), courseIds: put[i] ?? [], ...(season[i] && { season: { courseIds: season[i]!, free: 0 } }) }));
  /** 담은 뒤의 자리. 「3: 가나」, 계절학기는 「3+: 가나」 */
  const after = (plans: SemesterPlan[], entries: PlaceEntry[], current = 6) => {
    const got = placeAll(plans, entries, nameOf, current);
    return [got.plans.flatMap((p, i) => [...p.courseIds.map((id) => `${i}: ${id}`), ...(p.season?.courseIds ?? []).map((id) => `${i}+: ${id}`)]), got.added.length, got.gone];
  };
  const at = (semester: number, ids: string[], season = false): PlaceEntry => ({ semester, season, courses: ids.map((id) => all.get(id) ?? c(id)) });
  const base = plan({ 3: ["가나", "다라"], 4: ["마바"] });
  same("재수강: 2-2에서 빼고 3-2에 담음", after(base, [at(5, ["가나", "사아"])]), [["3: 다라", "4: 마바", "5: 가나", "5: 사아"], 2, []]);
  check("재수강: 담기 전 계획은 그대로", base[3]!.courseIds.length === 2 && base[5]!.courseIds.length === 0);
  same("재수강: 학점은 한 번만", placeAll(base, [at(5, ["가나"])], nameOf, 6).plans.flatMap((p) => p.courseIds).filter((id) => id === "가나").length, 1);
  same("더 앞 학기의 표면 옮기지 않음", after(plan({ 5: ["가나"] }), [at(3, ["가나"])]), [["5: 가나"], 0, []]);
  same("같은 학기에 있으면 건너뜀", after(plan({ 5: ["가나"] }), [at(5, ["가나"])]), [["5: 가나"], 0, []]);
  same("아직 듣지 않은 계획에 있으면 옮겨 옴", after(plan({ 7: ["가나"], 6: ["다라"] }), [at(3, ["가나", "다라"])]), [["3: 가나", "3: 다라"], 2, []]);
  same("앞 학기의 계절학기에서 옮김", after(plan({}, { 2: ["가나"] }), [at(5, ["가나"])]), [["5: 가나"], 1, []]);
  same("같은 학기 뒤의 계절학기로 옮김", after(plan({ 3: ["가나"] }), [at(3, ["가나"], true)]), [["3+: 가나"], 1, []]);
  same("계절학기가 더 뒤면 그대로", after(plan({}, { 3: ["가나"] }), [at(3, ["가나"])]), [["3+: 가나"], 0, []]);
  const own = c("my-new", "옛날  회화", 3);
  same("직접 입력 과목은 이름으로 견주고 앞의 것을 지움", after(plan({ 3: ["my-old"] }), [{ semester: 5, courses: [own] }]), [["5: my-new"], 1, ["my-old"]]);
  same("이전 트랙 과목은 옮겨도 목록에 남음", after(plan({ 3: ["gen:x"] }), [at(5, ["gen:x"])]), [["5: gen:x"], 1, []]);
  same("한 번에 두 학기에 담으면 뒤의 것만", after(plan({}), [at(3, ["가나"]), at(5, ["가나"])]), [["5: 가나"], 1, []]);
  same("앞 학기 두 곳에 있으면 모두 뺌", after(plan({ 1: ["가나"], 3: ["가나"] }), [at(5, ["가나"])]), [["5: 가나"], 1, []]);
  same("없는 학기에는 담지 않음", after(plan({}), [at(12, ["가나"])]), [[], 0, []]);
  same("겹침 판정", [clashOf([], 10, 6), clashOf([spotOf(3)], spotOf(5), 6), clashOf([spotOf(5)], spotOf(3), 6), clashOf([spotOf(5)], spotOf(5), 6), clashOf([spotOf(6)], spotOf(3), 6), clashOf([spotOf(1), spotOf(5)], spotOf(3), 6)], [null, "again", "keep", "keep", "pull", "keep"]);
}

// 29) 최근 학기가 빈 것을 알림. 22학번이 쉬지 않고 다녀 2027년 1학기에 5학년이 되는 대신 2025년을 쉰 것으로 둔다
{
  const now = 2027 * 2;
  const me: Student = { ...student, studentId: "2291234", entryYear: 2022 };
  const filled = { courseIds: ["x"], free: 0 };
  const view = (cells: string, more: Partial<Record<number, Partial<SemesterPlan>>> = {}, current = 6, anchor = { year: 2027, term: 1 as 1 | 2 }, who = me) =>
    planView({ student: who, byId: new Map(), current, anchor, plans: Array.from({ length: Math.max(8, cells.length) }, (_, i) => ({ ...(cells[i] === "o" ? filled : emptyTerm()), ...more[i] })) });
  const gaps = (v: ReturnType<typeof view>, f?: (i: number) => boolean) => recentGaps(v, now, f);
  same("바로 앞 학기만 비면 그 학기", gaps(view("ooooo.")), [5]);
  same("앞 학기를 포함해 비면 모두", gaps(view("ooo.o.")), [3, 5]);
  same("바로 앞 학기가 차 있으면 알리지 않음", [gaps(view("oooooo")), gaps(view("ooo.oo"))], [[], []]);
  same("지난 학기가 통째로 비었으면 따로 알림", gaps(view("......")), []);
  same("교환학생 학기는 빈 것이 아님", gaps(view("ooooo.", { 5: { away: { kind: "exchange", credits: 0 } } })), []);
  same("인정 학점만 적은 학기도 빈 것이 아님", gaps(view("ooooo.", { 5: { free: 15 } })), []);
  same("휴학은 학기 칸이 없음", gaps(view("oooooo", { 6: { rest: { n: 1, kind: "leave" } } })), []);
  same("편입하기 전 학기는 빈 것이 맞음", gaps(view("o...", {}, 4, { year: 2027, term: 1 }, { ...me, entryYear: 2027 })), []);
  same("첫 학기에는 지난 학기가 없음", gaps(view("", {}, 0)), []);
  same("담을 과목까지 세어 봄", [gaps(view("ooooo."), (i) => i <= 5), gaps(view("......"), (i) => i < 5)], [[], [5]]);
  // 초과학기에 다니면 4-2가 막 끝난 학기다
  same("초과학기면 4-2", gaps(view("ooooooo..", {}, 7, { year: 2026, term: 2 })), [7]);
}

// 30) 「성적조회(현학기)」를 저장한 PDF. 칸이 모두 맞을 때만 읽고 아니면 까닭과 할 일을 알린다
{
  const rows: NowRow[] = NOW_ROWS.map(([, code, name, section, kind, credits, a, b, d, grade]) => ({ code: code!, name: [name!.replace("（Ｒ） ", "(R)")], section: section!, kind: kind!, credits: Number(credits), grade: grade!, people: [a!.slice(0, 3), b!, d!.slice(0, 7)] }));
  rows[1]!.name = ["기업연계", "AI캡스톤디자인"];
  rows[4]!.name = ["의료", "인공지능과", "아주 긴 이야기"];
  const read = (sheet: GradeSheet) => sheet.terms.map((t) => [`${t.year}-${t.term}${t.season ? " 계절" : ""}`, ...t.rows.map((x) => [x.code, normName(x.name), x.kind, x.credits, x.grade, x.again ? "재수강" : ""].join(" "))]);
  const want = [["2026-2", ...rows.map((x) => [x.code, normName(splitAgain(x.name.join(" ")).name), x.kind, x.credits, x.grade, splitAgain(x.name.join(" ")).again ? "재수강" : ""].join(" "))]];
  const why = (bytes: Uint8Array, now?: boolean) => {
    try {
      return JSON.stringify(read(readGradePdf(bytes, now)));
    } catch (e) {
      return e instanceof PdfError ? e.message : `다른 오류 ${e}`;
    }
  };
  const sheet = readGradePdf(samplePdfNow(NOW_TITLE, rows), true);
  same("현학기 PDF: 과목이 모두 같음", [sheet.now, read(sheet)], [true, want]);
  check("현학기 PDF: 교수와 연락처를 읽지 않음", !/김가나|강사|000-|@/.test(JSON.stringify(sheet) + sheetText(sheet)));
  same("현학기 PDF: 배율과 머리글", [0.7, 1.5].map((scale) => why(samplePdfNow(NOW_TITLE, rows, { scale, url: "https://info.example.ac.kr/now?page=print" }), true)), Array(2).fill(JSON.stringify(want)));
  same("현학기 PDF: 성적을 못 읽은 과목은 알림", [sheetBlank(sheet).map((x) => normName(x.name)), sheetGaps(sheet).length], [["의료인공지능과아주긴이야기"], 0]);
  same("현학기 PDF: 붙여 넣은 표와 같게 읽음", rowsOf(parsePaste(sheetText(sheet), nowList, 2022, true)).map((x) => [x.course?.code ?? "", x.off ?? "담음", !!x.again, x.own]), rowsOf(parsePaste([...NOW_TITLE, ...NOW_ROWS.map((r) => r.join("\t"))].join("\n"), nowList, 2022)).map((x) => [x.course?.code ?? "", x.off ?? "담음", !!x.again, x.own]));
  const PASTE = "「성적조회(현학기)」 화면을 저장한 PDF입니다. 표를 복사해";
  const unsure: [string, Uint8Array][] = [
    ["번호가 건너뜀", samplePdfNow(NOW_TITLE, rows, { skip: 3 })],
    ["학점 칸이 비어 있음", samplePdfNow(NOW_TITLE, rows, { lost: 2 })],
    ["학기 제목이 없음", samplePdfNow([NOW_TITLE[0]!], rows)],
    ["학기가 둘", samplePdfNow([...NOW_TITLE, "2026학년도 1학기 수강강좌리스트"], rows)],
    ["과목이 없음", samplePdfNow(NOW_TITLE, [])],
    ["이름이 비어 있음", samplePdfNow(NOW_TITLE, [{ ...rows[0]!, name: [""] }, ...rows.slice(1)])],
    ["성적 칸에 다른 글", samplePdfNow(NOW_TITLE, [{ ...rows[0]!, grade: "미정" }, ...rows.slice(1)])],
  ];
  for (const [name, bytes] of unsure) check(`현학기 PDF: ${name}이면 붙여 넣으라고 알림`, why(bytes, true).startsWith(PASTE), why(bytes, true));
  // 쪽이 잘려도 읽으면 모두 맞고 아니면 붙여 넣으라고 한다
  const many = Array.from({ length: 9 }, (_, i) => ({ ...rows[i % rows.length]!, code: `X99100${i}` }));
  const all = why(samplePdfNow(NOW_TITLE, many), true);
  const cuts = Array.from({ length: 70 }, (_, i) => 100 + i * 3).map((cut) => why(samplePdfNow(NOW_TITLE, many, { cut }), true));
  check("현학기 PDF: 쪽이 잘리는 자리 70가지에서 틀리게 읽지 않음", cuts.every((x) => x === all || x.startsWith(PASTE)) && cuts.includes(all), cuts.filter((x) => x !== all && !x.startsWith(PASTE)).slice(0, 2));
  check("현학기 PDF: 시작 화면에서는 누적 성적표를 고르라고 알림", why(samplePdfNow(NOW_TITLE, rows)).includes("여기서는 「성적조회(누적)」"), why(samplePdfNow(NOW_TITLE, rows)));
  same("누적 PDF: 이름 앞의 재수강 표시를 뗌", readGradePdf(samplePdf("홍길동 (2571234) 전자트랙 2 학년 재학", [{ title: "2025 학년도 1 학기", rows: [{ kind: "전선", name: ["(R)다시 들은 과목"], credits: 3, grade: "A0" }] }])).terms[0]!.rows.map((x) => [x.name, x.again]), [["다시 들은 과목", true]]);
}

// 30) 학교 공통 과목: 성적표에서 제 과목으로 읽고, 트랙을 바꾸거나 빼도 셀 자리가 바르다
{
  const all = [...courses, ...commonCourses(student)];
  const read = (rows: string[]) => rowsOf(parsePaste(["2025학년도 1학기", ...rows].join("\n"), all, 2024)).map((x) => `${x.course?.id ?? "?"} ${x.course?.category ?? x.draft.name} ${x.course?.trackSlot ?? 0} ${x.off ?? "담음"}`);
  same("공통 과목: 코드와 이름으로 찾음", read(["M111005\t상상설계 진로1(상상더학기)\t전공선택\t3\tP"]).map((x) => x.replace(/^js-any-\w+ /, "")), ["전공선택 1 담음"]);
  same("공통 과목이 있어도 다른 과목은 그대로", rowsOf(parsePaste(["2025학년도 1학기", ...major1.map((c) => `${c.code}\t${c.name}\t${c.category}\t${c.credits}\tA0`)].join("\n"), all, 2024)).map((x) => x.course?.id), major1.map((c) => c.id));
  const pickOf = (n: string) => all.find((c) => c.apply && c.name.startsWith(n))!;
  const three = ["상상설계 진로1", "상상설계 진로4", "상상설계 진로7"].map(pickOf);
  same("공통 과목: 1은 제1트랙, 4는 일반선택, 7은 제2트랙", three.map((c) => [c.category, c.trackSlot ?? 0]), [["전공선택", 1], ["일반선택", 0], ["전공선택", 2]]);
  const other = { track1: student.track1, track2: ref("모바일소프트웨어트랙") };
  same("공통 과목: 제2트랙을 바꿔도 같은 자리", relabelAll(three, student, other, [...buildCatalog({ ...student, ...other }).courses, ...commonCourses(other)]).map((c) => [c.id, c.trackSlot ?? 0]), three.map((c) => [c.id, c.trackSlot ?? 0]));
  same("공통 과목: 제2트랙 비교에서도 같은 자리", relabelTaken(three, majorCourses(student.track1!, 1), majorCourses(other.track2, 2)).taken.map((c) => c.id), three.map((c) => c.id));
  const solo = { track1: student.track1, track2: undefined };
  same("공통 과목: 제2트랙이 없으면 7은 일반선택", relabelAll(three, student, solo, [...buildCatalog({ ...student, ...solo }).courses, ...commonCourses(solo)]).map((c) => [c.category, c.trackSlot ?? 0]), [["전공선택", 1], ["일반선택", 0], ["일반선택", 0]]);
  const ids = commonCourses(student).map((c) => c.id);
  check("공통 과목: 다른 과목과 id가 겹치지 않음", new Set([...ids, ...courses.map((c) => c.id)]).size === ids.length + new Set(courses.map((c) => c.id)).size);
}

console.log(failed ? `\n실패 ${failed}건` : "\n모두 통과");
process.exit(failed ? 1 : 0);
