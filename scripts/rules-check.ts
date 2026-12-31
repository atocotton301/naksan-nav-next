// 졸업요건 계산이 2026-2 「수강신청 안내 및 학업이수가이드」와 맞는지 본다. npm run check:rules
import { applyRequirementVersion, asBasic, basicGroupOf, evaluate, REQ } from "../src/lib/requirements";
import type { Category, Course } from "../src/types";

let bad = 0;
const is = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) === JSON.stringify(want)) return;
  bad++;
  console.log(`X ${name}\n  나온 값 ${JSON.stringify(got)}\n  맞는 값 ${JSON.stringify(want)}`);
};
const course = (name: string, credits: number, category: Category, more: Partial<Course> = {}): Course => ({ id: `own:${name}`, name, credits, category, grade: 0, tags: [], ...more });

/* ───────── 직접 적은 필수교양 ───────── */

applyRequirementVersion(2022);
// 이수구분을 일반선택이나 「해당 없음」으로 적어도 들은 필수교양이다
for (const category of ["일반선택", "필수교양"] as const) {
  is(`${category}으로 적은 코딩`, asBasic(course("문제해결을 위한 코딩", 2, category)).group, "코딩");
  is(`${category}으로 적은 사고와표현`, asBasic(course("사고와표현(읽기와 쓰기)", 2, category)).group, "사고와표현");
}
is("이름에 낱말만 겹치는 과목", [basicGroupOf("일본어회화"), basicGroupOf("코딩과 예술"), basicGroupOf("시나리오 작문 연습")], [undefined, undefined, undefined]);
is("전공은 그대로", asBasic(course("소프트웨어의 이해", 3, "전공기초", { trackSlot: 1 })).category, "전공기초");
is("고른 묶음은 그대로", asBasic(course("사고와 표현", 3, "필수교양", { group: "코딩" })).group, "코딩");
{
  const taken = [course("문제해결을 위한 코딩", 2, "일반선택"), course("사고와표현", 2, "일반선택")].map(asBasic);
  const { liberalBasic } = evaluate(taken, 0, false, true);
  is("두 묶음이 찬다", liberalBasic.filter((r) => r.have >= r.need).length, 2);
}
applyRequirementVersion(2015);
is("그 학번의 요건에 없는 묶음으로는 세지 않는다", REQ.liberalBasic.some((g) => g.group === "이마기난스"), false);

console.log(bad ? `\n틀린 곳 ${bad}` : "\n모두 맞음");
process.exit(bad ? 1 : 0);
