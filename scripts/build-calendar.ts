// 학교 홈페이지에서 받은 ICS로 src/data/calendar.ts를 고친다. 실행: npm run build:calendar -- schedule.ics
// 파일에 담긴 기간만 바꾸므로 한 해치 파일을 여러 번 넣어도 된다.
import { readFileSync, writeFileSync } from "node:fs";
import { CALENDAR_SOURCE } from "../src/data/calendar";
import { BUILT_IN, mergeEvents, rangeText, readSchoolIcs, type CalEvent } from "../src/lib/calendar";

const OUT = "src/data/calendar.ts";
const files = process.argv.slice(2);
if (files.length === 0) {
  console.error(`ICS 파일을 적습니다. ${CALENDAR_SOURCE.url} 의 「ICS 다운로드」로 받습니다.`);
  process.exit(1);
}
let { events, checked } = BUILT_IN;
for (const file of files) {
  const got = readSchoolIcs(readFileSync(file, "utf8"));
  if ("why" in got) {
    console.error(`${file}: ${got.why}`);
    process.exit(1);
  }
  // 확인한 날은 파일을 받은 날이다. 예전에 받은 파일이 새 날짜를 덮지 않게 한다
  if (!got.made || got.made < BUILT_IN.checked) {
    console.error(`${file}: 받은 날이 ${got.made ?? "적혀 있지 않습니다"}. 지금 자료(${BUILT_IN.checked})보다 새로 받은 파일을 넣습니다.`);
    process.exit(1);
  }
  const done = mergeEvents(events, got.events);
  events = done.events;
  checked = got.made > checked ? got.made : checked;
  const say = (label: string, list: CalEvent[]) => list.forEach((e) => console.log(`${label}  ${e.from.slice(0, 4)}년 ${rangeText(e)}  ${e.title}`));
  console.log(`${file}: 일정 ${got.events.length}건`);
  say("추가", done.added);
  say("변경", done.changed);
  say("삭제", done.gone);
}
const num = (d: string) => d.replace(/-/g, "");
const lines = events.map((e) => [e.id, num(e.from), num(e.to), e.title.replace(/[|`\\]|\$\{/g, " ")].join("|")).join("\n");
const old = readFileSync(OUT, "utf8");
const next = old.replace(/checked: "[^"]*"/, `checked: "${checked}"`).replace(/(CALENDAR_LINES = `)[^`]*(`)/, (_all, a: string, b: string) => a + lines + b);
writeFileSync(OUT, next);
console.log(`${OUT}: 모두 ${events.length}건`);
