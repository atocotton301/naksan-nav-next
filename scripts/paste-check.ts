// 지난 학기 붙여넣기 읽기(lib/pasteImport.ts)를 실제 교육과정 자료로 돌려 보는 점검 스크립트. 실행: npm run check:paste
// 종합정보시스템 화면의 실제 복사 글이 아니라 표를 복사했을 때 나올 법한 꼴 여러 가지로 만든 글을 쓴다.
import { buildCatalog, majorCourses, sharedTrack2Courses } from "../src/data/curriculum";
import { normName } from "../src/data/hansung";
import { COLLEGES } from "../src/data/majors";
import { defaultTargets, kindChoices, kindKey, parsePaste, TARGET_ASK, targetsInOrder, termName, type PasteResult } from "../src/lib/pasteImport";
import { planView } from "../src/lib/planView";
import { applyRequirementVersion, evaluate } from "../src/lib/requirements";
import { emptyTerm, type SemesterPlan } from "../src/lib/termPlan";
import type { Course, Student, TrackRef } from "../src/types";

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
  const lost = kindChoices(true)
    .flatMap((g) => g.kinds)
    .filter(({ kind }) => {
      const s = evaluate([{ id: "x", name: "x", credits: 3, grade: 0, tags: [], ...kind }], 0, true);
      const lines = [...s.liberalBasic, s.areaCredits, s.track1.total, s.track2!.total].filter((p) => p.have === 3).length;
      return lines !== (kind.category === "일반선택" ? 0 : 1);
    });
  same("이수구분 고르기의 자리", lost, []);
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

console.log(failed ? `\n실패 ${failed}건` : "\n모두 통과");
process.exit(failed ? 1 : 0);
