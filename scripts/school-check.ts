// 학사일정과 학교 시스템 연결을 확인한다. 실행: npm run check:school
import { readFileSync } from "node:fs";
import { buildCatalog, sharedTrack2Courses } from "../src/data/curriculum";
import { COLLEGES } from "../src/data/majors";
import { BUILT_IN, eventIn, mergeEvents, parseIcs, rangeText, reachOf, termOfEvent, toIcs, whenText } from "../src/lib/calendar";
import { addDays, weekday } from "../src/lib/days";
import { parsePaste, termName } from "../src/lib/pasteImport";
import { planView } from "../src/lib/planView";
import { applyRequirementVersion } from "../src/lib/requirements";
import { readActivities, readPointsText, readRecords, recordsTable } from "../src/lib/schoolLink";
import { emptyTerm, withEarly, type SemesterPlan } from "../src/lib/termPlan";
import type { Student, TrackRef } from "../src/types";

let bad = 0;
const same = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) bad++;
  console.log(`${ok ? "  맞음" : "✗ 틀림"}  ${name}${ok ? "" : `  받은 값 ${JSON.stringify(got)}  바라는 값 ${JSON.stringify(want)}`}`);
};

const { events } = BUILT_IN;
const byId = (id: string) => events.find((e) => e.id === id)!;
console.log("학사일정 자료");
same("161건이 날짜 순서로 모두 읽힌다", [events.length, events.every((e, i) => i === 0 || events[i - 1]!.from <= e.from)], [161, true]);
same("요일이 학교 홈페이지와 같다", [weekday("2026-03-30"), weekday("2026-10-05"), weekday("2026-12-31")], ["월", "월", "목"]);
same("날짜 글", [rangeText(byId("2226")), rangeText(byId("2230")), rangeText(byId("2221"))], ["3월 29일 ~ 4월 3일", "4월 20일 ~ 26일", "3월 2일"]);
same("남은 날", [whenText(byId("2226"), "2027-03-26"), whenText(byId("2226"), "2027-03-30"), whenText(byId("2226"), "2027-04-03"), whenText(byId("2226"), "2027-04-04"), whenText(byId("2221"), "2027-03-02")], ["D-3", "진행 중", "오늘까지", "지남", "오늘"]);
same("해를 넘겨도 하루씩 센다", [addDays("2027-12-31", 1), addDays("2028-02-28", 1), addDays("2028-03-01", -1)], ["2028-01-01", "2028-02-29", "2028-02-29"]);

console.log("ICS");
// 학교 파일의 꼴: 끝나는 날을 그대로 적는다
const school = (list: [string, string, string, string][]) => `BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//Hansung University//Schedule//KO\n${list.map(([id, a, b, t]) => `BEGIN:VEVENT\nUID:schedule-39-${id}\nDTSTAMP:20261229T195105Z\nDTSTART:${a}T000000Z\nDTEND:${b}T000000Z\nSUMMARY:${t}\nEND:VEVENT\n`).join("")}END:VCALENDAR\n`;
same("학교 파일은 끝나는 날을 그대로 읽는다", parseIcs(school([["1161", "20260330", "20260403", "조기졸업 신청, 학점포기(14학번 이전) 신청 "]])), [byId("1161")]);
same("앱이 만든 파일을 다시 읽으면 같은 날짜다", parseIcs(toIcs(BUILT_IN)).map((e) => [e.from, e.to, e.title]), events.map((e) => [e.from, e.to, e.title]));
same("접힌 줄과 망가진 줄을 견딘다", parseIcs("BEGIN:VEVENT\r\nUID:a\r\nDTSTART;VALUE=DATE:20270302\r\nSUMMARY:개\r\n 강\\, 입학\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nDTSTART:abc\r\nEND:VEVENT").map((e) => [e.from, e.to, e.title]), [["2027-03-02", "2027-03-02", "개강, 입학"]]);
const y27 = events.filter((e) => e.from.startsWith("2027"));
const moved = y27.filter((e) => e.id !== "2263").map((e) => (e.id === "2221" ? { ...e, from: "2027-03-03", to: "2027-03-03" } : e));
const merged = mergeEvents(events, [...moved, { id: "9", from: "2027-05-05", to: "2027-05-05", title: "새 일정" }].sort((a, b) => a.from.localeCompare(b.from)));
same("한 해치 파일로 맞추면 그해만 바뀐다", [merged.added.length, merged.changed.map((e) => e.id), merged.gone.map((e) => e.id), merged.events.length], [1, ["2221"], ["2263"], 161]);

console.log("내 일정");
const refs: TrackRef[] = COLLEGES.flatMap((c) => c.units.flatMap((u) => u.tracks.filter((t) => !t.disabled).map((track) => ({ college: c.name, unit: u.name, track }))));
const ref = (id: string) => refs.find((r) => r.track.id === id)!;
const student: Student = { studentId: "2491234", entryYear: 2024, track1: ref("빅데이터트랙"), track2: ref("웹공학트랙"), interests: ["데이터분석"] };
applyRequirementVersion(2024);
const catalog = [...buildCatalog(student).courses, ...sharedTrack2Courses(student)];
const ids = new Map(catalog.map((c) => [c.id, c]));
const terms = () => Array.from({ length: 8 }, emptyTerm);
// 2024학번이 휴학 없이 다니면 2027-1은 4-1, 2027-2는 4-2다
const reach = (plans: SemesterPlan[], id: string, current = 5, track2 = true) => {
  const r = reachOf(planView({ student, byId: ids, plans, current }), 2024, track2, byId(id));
  return r.why ?? r.reach;
};
same("일정이 드는 학기", ["1205", "1163", "1145", "2242", "2246", "2252", "1197", "2279"].map((id) => termOfEvent(byId(id)) - 4054), [-1, -1, 0, 0, 1, 0, -1, 1]);
same("학년별 수강신청은 자기 학년만", [reach(terms(), "1144"), reach(terms(), "1143"), reach(terms(), "2247")], ["4-1 신청", "other", "4-2 신청"]);
same("조기졸업 신청은 조기졸업 계획일 때만", [reach(terms(), "2226"), reach(withEarly(terms(), true), "2226"), reach(withEarly(terms(), true), "2261")], ["other", "조기졸업 계획", "other"]);
same("졸업 마무리 일정은 마지막 학기에만", [reach(terms(), "2242"), reach(terms(), "2280"), reach(withEarly(terms(), true), "2242"), reach(withEarly(terms(), true), "2236"), reach(terms(), "2288")], ["other", "마지막 학기", "마지막 학기", "other", "졸업"]);
const rest = terms();
rest[6] = { ...emptyTerm(), rest: { n: 1, kind: "leave" } };
same("휴학 시작과 복학에 맞춰 휴·복학 신청을 알린다", [reach(rest, "1145"), reach(rest, "2246"), reach(terms(), "1145")], ["휴학 시작", "복학", "other"]);
same("휴학한 학기의 일정은 내 일정이 아니다", [reach(rest, "2230"), reach(rest, "2265"), reach(rest, "2247")], ["other", "all", "4-1 신청"]);
const season = terms();
season[6] = { ...emptyTerm(), season: { courseIds: [], free: 3 } };
same("계절학기는 넣은 방학에만", [reach(season, "2241"), reach(season, "2243"), reach(season, "2276"), reach(terms(), "2241")], ["계절학기 계획", "계절학기 계획", "other", "other"]);
same("겨울 계절학기의 종강은 앞 해 2학기 것이다", reach(terms().map((p, i) => (i === 7 ? { ...p, season: { courseIds: [], free: 3 } } : p)), "2279"), "계절학기 계획");
same("졸업한 뒤의 일정은 내 일정이 아니다", [reach(withEarly(terms(), true), "2265"), reach(withEarly(terms(), true), "2230")], ["other", "all"]);
same("제2트랙이 없으면 트랙선택을 알린다", [reach(terms(), "2233", 5, false), reach(terms(), "2233")], ["제2트랙 미선택", "other"]);
same("그 학기의 신청 기간을 찾는다", [eventIn(events, { year: 2027, term: 1 }, /조기졸업/)?.id, eventIn(events, { year: 2027, term: 2 }, /휴·복학/)?.id, eventIn(events, { year: 2031, term: 1 }, /조기졸업/)], ["2226", "2246", undefined]);

console.log("종합정보시스템");
const file = (name: string) => readFileSync(`server/school/${name}`, "utf8");
const records = readRecords(file("records.json"));
if ("why" in records) same("예시 자료가 읽힌다", records.why, "");
else {
  same("예시 자료가 읽힌다", [records.courses.length, records.gpa, records.failed, records.admission], [12, 4.12, false, "신입학"]);
  const read = parsePaste(recordsTable(records), catalog);
  same("과목이 학기마다 빠짐없이 표로 바뀐다", read.groups.map((g) => [termName(g.term), g.rows.length]), [["2025년 1학기", 5], ["2025년 여름학기", 1], ["2025년 2학기", 5], ["2025년 겨울학기", 1]]);
  same("넘긴 줄에 과목이 없다", read.ignored.filter((x) => !/과목코드|^\s*$/.test(x.raw)).length, 0);
  same("이름, 학점, 성적이 그대로다", read.groups.flatMap((g) => g.rows).map((r) => [r.draft.name || r.course?.name, r.draft.credits ?? r.course?.credits, r.grade]).length, 12);
}
same("한 과목이라도 못 읽으면 알린다", readRecords(JSON.stringify({ version: 1, courses: [{ year: 2024, term: 1, name: "글쓰기", credits: 3 }, { year: 2024, term: 9, name: "모름", credits: 3 }] })), { why: "이수 내역 2개 가운데 1개를 읽지 못했습니다. 학교 자료의 모양을 확인해야 합니다." });
same("F가 있으면 조기졸업 확인에 쓴다", (readRecords(JSON.stringify({ version: 1, courses: [{ year: 2024, term: 1, name: "글쓰기", credits: 3, grade: "NP" }] })) as { failed?: boolean }).failed, true);
same("모양이 다르면 받지 않는다", ["", "[]", "{}", "<html>", '{"version":2,"courses":[]}'].every((t) => "why" in readRecords(t) && "why" in readActivities(t)), true);

console.log("비교과");
const act = readActivities(file("activities.json"));
same("예시 자료가 읽힌다", "why" in act ? act.why : [act.points, act.items.length, act.items[0]], [{ recognized: 540, total: 610, term: 120 }, 3, { title: "독서클럽", org: "학술정보관", month: "2026-12", points: 50, skill: "창의융합역량" }]);
const front = "310점\n\n이번학기 취득\n비교과 포인트\n\n25점\n\n지난 학기 이월\n비교과 포인트\n\n100점\n\n다음 학기 이월\n비교과 포인트\n\n45점\n\n소멸 포인트\n\n1,205점\n\n전체 누적 포인트\n\n810점\n\n졸업 인정\n비교과 포인트\n인재인증 프로그램\n30점";
same("첫 화면을 복사한 글", readPointsText(front), { recognized: 810, total: 1205, term: 310 });
same("이름이 앞에 오는 글", readPointsText("이번 학기 취득 310점 전체 누적 1,205점 졸업 인정 비교과 포인트: 810점"), { recognized: 810, total: 1205, term: 310 });
same("한 줄만 복사한 글", [readPointsText("810점 졸업 인정 비교과 포인트"), readPointsText("졸업 인정 810")].map((p) => p?.recognized), [810, 810]);
same("포인트가 없는 글", [readPointsText(""), readPointsText("졸업 인정 비교과 포인트"), readPointsText("비교과 810점")], [null, null, null]);

console.log(bad ? `\n${bad}개 틀림` : "\n모두 맞음");
process.exit(bad ? 1 : 0);
