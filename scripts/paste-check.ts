// 지난 학기 붙여넣기 읽기(lib/pasteImport.ts)를 실제 교육과정 자료로 돌려 보는 점검 스크립트.
// 실행: npm run check:paste
// 종합정보시스템 화면의 실제 복사 글이 아니라 표를 복사했을 때 나올 법한 꼴 여러 가지로 만든 글을 쓴다.
import { buildCatalog, sharedTrack2Courses } from "../src/data/curriculum";
import { normName } from "../src/data/hansung";
import { COLLEGES } from "../src/data/majors";
import { defaultTargets, parsePaste, type PasteResult } from "../src/lib/pasteImport";
import { applyRequirementVersion } from "../src/lib/requirements";
import type { Course, TrackRef } from "../src/types";

const refs: TrackRef[] = COLLEGES.flatMap((c) => c.units.flatMap((u) => u.tracks.filter((t) => !t.disabled).map((track) => ({ college: c.name, unit: u.name, track }))));
const ref = (name: string) => refs.find((r) => r.track.name === name)!;

let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failed += 1;
  console.log(`${ok ? "통과" : "실패"}  ${name}${ok || !detail ? "" : `\n      ${detail}`}`);
}
const names = (r: PasteResult, on = true) => r.groups.flatMap((g) => g.rows.filter((row) => !on || !row.off).map((row) => row.course.name));

applyRequirementVersion(2024);
const student = { track1: ref("빅데이터트랙"), track2: ref("웹공학트랙"), entryYear: 2024 };
const courses: Course[] = [...buildCatalog(student).courses, ...sharedTrack2Courses(student)];
const byName = (n: string) => courses.find((c) => normName(c.name) === normName(n));
const pick = (pred: (c: Course) => boolean, n: number, skip = 0) => courses.filter(pred).slice(skip, skip + n);

const major1 = pick((c) => c.trackSlot === 1 && !!c.code && c.source !== "sample", 6);
const major2 = pick((c) => c.trackSlot === 2 && !!c.code && c.source !== "sample", 3);
const required = pick((c) => c.category === "필수교양", 3);
const area = pick((c) => c.category === "선택필수교양" && !!c.code, 3);
console.log(`과목 ${courses.length}개 (제1트랙 ${major1.length}, 제2트랙 ${major2.length}, 필수교양 ${required.length}, 선택필수교양 ${area.length}개를 골라 씀)\n`);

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
  check(
    "탭 표와 과목코드: 학기 두 묶음",
    r.groups.length === 2 && r.groups[0]!.cal?.year === 2024 && r.groups[0]!.cal?.term === 1 && r.groups[1]!.cal?.term === 2,
    JSON.stringify(r.groups.map((g) => g.cal)),
  );
  check("탭 표와 과목코드: 여섯 과목을 코드로 맞춤", names(r).length === 6 && r.groups.every((g) => g.rows.every((row) => row.how === "code")), names(r).join(", "));
  check("탭 표와 과목코드: 머리글과 합계 줄은 넘김", r.unmatched.length === 0 && r.ignored.length === 2, JSON.stringify({ unmatched: r.unmatched, ignored: r.ignored }));
  check("기본 학기 배치: 1-1, 1-2", JSON.stringify(defaultTargets(r.groups, 4)) === "[0,1]");
  // 재학 학기의 연도와 학기: 1-1이 2023년 1학기인 학생 (휴학 없음)
  const calOf = (i: number) => ({ year: 2023 + Math.floor(i / 2), term: ((i % 2) + 1) as 1 | 2 });
  check("일부 학기만 붙이면 연도와 학기로 놓음: 2-1, 2-2", JSON.stringify(defaultTargets(r.groups, 6, calOf)) === "[2,3]", JSON.stringify(defaultTargets(r.groups, 6, calOf)));
  check(
    "지난 학기를 다 덮으면 순서대로 놓음 (휴학한 학기는 건너뜀)",
    JSON.stringify(defaultTargets(r.groups, 2, (i) => ({ year: 2026 + Math.floor(i / 2), term: ((i % 2) + 1) as 1 | 2 }))) === "[0,1]",
  );
  check(
    "맞는 재학 학기가 없으면 학생이 고름",
    JSON.stringify(defaultTargets(r.groups, 6, (i) => ({ year: 2030 + Math.floor(i / 2), term: ((i % 2) + 1) as 1 | 2 }))) === "[-1,-1]",
  );
  check("지금 학기보다 뒤로는 놓지 않음", JSON.stringify(defaultTargets(r.groups, 0)) === "[0,-1]", JSON.stringify(defaultTargets(r.groups, 0)));
}

// 2) 과목코드 없이 이름만, 탭으로 나뉨
{
  const text = ["2025년 1학기", ...area.map((c) => `${c.name}\t교양선택\t${c.credits}\tA0`), ...major2.map((c) => `${c.name}\t${c.category}\t${c.credits}\tP`)].join("\n");
  const r = parsePaste(text, courses);
  check(
    "이름만 있는 탭 표: 모두 이름으로 맞춤",
    names(r).length === area.length + major2.length && r.groups[0]!.rows.every((row) => row.how === "name"),
    `${names(r).length}개: ${names(r).join(", ")}`,
  );
}

// 3) 띄어쓰기로만 나뉜 글, 줄마다 연도와 학기 칸
{
  const text = major1
    .slice(0, 4)
    .map((c, i) => `${i < 2 ? "2024 1" : "2024 2"} ${c.name} ${c.category} ${c.credits} A0`)
    .join("\n");
  const r = parsePaste(text, courses);
  check(
    "띄어쓰기 글과 줄마다 학기: 두 묶음에 둘씩",
    r.groups.length === 2 && r.groups.every((g) => g.rows.length === 2),
    JSON.stringify(r.groups.map((g) => [g.cal, g.rows.map((row) => row.course.name)])),
  );
}

// 4) 다른 이름의 일부만 같은 과목은 맞추지 않는다
{
  const short = courses.find((c) => courses.some((o) => o !== c && normName(o.name) !== normName(c.name) && normName(o.name).includes(normName(c.name))) && !/\s/.test(c.name));
  const lines = ["2024학년도 1학기", "고급 자료구조 특강 3 A+", "미술 감상과 비평 2 B+", `심화${short?.name ?? "자료구조"} 3 A0`, `특수 ${short?.name ?? "자료구조"} 세미나 3 A0`];
  const r = parsePaste(lines.join("\n"), courses);
  check(
    "이름의 일부만 같은 줄은 못 찾은 줄로 남김",
    names(r, false).length === 0 && r.unmatched.length === 4,
    JSON.stringify({ found: names(r, false), unmatched: r.unmatched.map((u) => u.raw) }),
  );
  if (short) {
    const r2 = parsePaste(`2024학년도 1학기\n${short.name} 3 A+`, courses);
    check(`짧은 이름 그대로면 맞춤 (${short.name})`, names(r2).length === 1 && normName(names(r2)[0]!) === normName(short.name), names(r2).join(", "));
  }
}

// 5) F와 재수강
{
  const [a, b] = major1;
  const text = [
    "2024학년도 1학기",
    `${a!.code}\t${a!.name}\t3\tF`,
    `${b!.code}\t${b!.name}\t3\tC+`,
    "2024학년도 2학기",
    `${a!.code}\t${a!.name}\t3\tB+`,
    "2025학년도 1학기",
    `${b!.code}\t${b!.name}\t3\tA0`,
  ].join("\n");
  const r = parsePaste(text, courses);
  const rows = r.groups.flatMap((g) => g.rows);
  check("F는 기본으로 뺌", rows[0]!.off === "fail" && rows[0]!.grade === "F");
  check("재수강은 뒤의 것만 담음", rows[1]!.off === "repeat" && !rows[2]!.off && !rows[3]!.off, JSON.stringify(rows.map((row) => [row.course.name, row.grade, row.off ?? "담음"])));
  check("담는 과목은 둘", names(r).length === 2);
}

// 6) 계절학기는 앞 정규 학기에 합침
{
  const [a, b, c] = major1;
  const text = ["2024학년도 1학기", `${a!.name}\t3\tA0`, "2024학년도 여름학기", `${b!.name}\t3\tA0`, "2024학년도 2학기", `${c!.name}\t3\tA0`].join("\n");
  const r = parsePaste(text, courses);
  check(
    "여름학기는 1학기 묶음에",
    r.groups.length === 2 && r.groups[0]!.rows.length === 2 && r.groups[0]!.seasons[0] === "2024년 여름학기",
    JSON.stringify(r.groups.map((g) => [g.cal, g.seasons, g.rows.length])),
  );
}

// 7) 학기를 읽지 못한 글
{
  const text = major1
    .slice(0, 3)
    .map((c) => `${c.code} ${c.name} ${c.credits}`)
    .join("\n");
  const r = parsePaste(text, courses);
  check("학기가 없으면 한 묶음, 학기는 학생이 고름", r.groups.length === 1 && r.groups[0]!.cal === null && JSON.stringify(defaultTargets(r.groups, 4)) === "[-1]");
}

// 8) 필수교양의 단계 표기
{
  const leveled = courses.find((c) => c.category === "필수교양" && /영어|English/.test(c.name));
  if (leveled) {
    const r = parsePaste(`2024학년도 1학기\n${leveled.name} Ⅱ\t교양필수\t${leveled.credits}\tA0`, courses);
    const row = r.groups[0]?.rows[0];
    check(
      `필수교양 단계 표기 (${leveled.name} Ⅱ)`,
      !!row && row.course.id === leveled.id && row.how === "level",
      JSON.stringify({ found: row?.course.name, how: row?.how, unmatched: r.unmatched }),
    );
  }
  const majorLeveled = courses.find((c) => c.category !== "필수교양" && /[ⅠⅡ]$/.test(c.name));
  if (majorLeveled) {
    const other = majorLeveled.name.replace(/[ⅠⅡ]$/, (m) => (m === "Ⅰ" ? "Ⅲ" : "Ⅳ"));
    if (!byName(other)) {
      const r = parsePaste(`2024학년도 1학기\n${other}\t전공선택\t3\tA0`, courses);
      check(`전공의 단계는 다른 과목으로 봄 (${other})`, names(r, false).length === 0, names(r, false).join(", "));
    }
  }
}

// 9) 날짜를 학기로 읽지 않는다
{
  const text = ["조회일 2026-12-26", "2024-1-15 등록", `${major1[0]!.code}\t${major1[0]!.name}\t3\tA0`].join("\n");
  const r = parsePaste(text, courses);
  check("날짜는 학기가 아님", r.groups.length === 1 && r.groups[0]!.cal === null, JSON.stringify(r.groups.map((g) => g.cal)));
}

// 10) 모든 과목을 이름만으로 넣었을 때 자기 자신(같은 이름의 과목)으로 돌아오는지
{
  let wrong = 0;
  let missed = 0;
  const seen = new Set<string>();
  for (const c of courses) {
    const key = normName(c.name);
    if (seen.has(key) || c.id.startsWith("free:")) continue;
    seen.add(key);
    for (const text of [`2024학년도 1학기\n${c.name}\t${c.credits}\tA0`, `2024학년도 1학기\n${c.name} ${c.credits} A0`]) {
      const got = parsePaste(text, courses).groups[0]?.rows[0]?.course;
      if (!got) missed += 1;
      else if (normName(got.name) !== key) wrong += 1;
    }
  }
  check(`과목 ${seen.size}개를 이름만으로 넣어 보기: 다른 과목으로 맞춘 것 0`, wrong === 0, `다른 과목 ${wrong}건`);
  check(`같은 시험: 못 찾은 것 0`, missed === 0, `못 찾음 ${missed}건`);
}

console.log(failed ? `\n실패 ${failed}건` : "\n모두 통과");
process.exit(failed ? 1 : 0);
