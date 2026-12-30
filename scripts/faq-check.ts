// 질의응답 찾기 검사. 학생이 실제로 물을 만한 말로 찾았을 때 맞는 답이 위쪽 세 개 안에 나오는지 본다.
import { FAQ } from "../src/data/faq";
import { searchFaq } from "../src/lib/faqSearch";

const CASES: [ask: string, want: RegExp][] = [
  ["재수강한 과목 왜 안떠", /재수강한 과목은 어떻게/],
  ["재수강", /재수강/],
  ["상상설계 진로", /상상설계 진로/],
  ["현장실습 담기", /현장실습/],
  ["휴학했는데 어디서 빼", /휴학한 학기|휴학이나/],
  ["군대", /군휴학|휴학한 학기/],
  ["21학점 들을 수 있어?", /21학점/],
  ["pdf 안읽혀", /PDF가 안 읽혀요/],
  ["3-2 성적이 pdf에 없어", /성적 PDF에 없어요/],
  ["교환학생 가면", /교환학생/],
  ["조기졸업 조건", /조기졸업/],
  ["초과학기", /초과학기/],
  ["계절학기 어디에 담아", /계절학기/],
  ["로그아웃", /로그인|처음부터/],
  ["다른 폰에서도 보여?", /컴퓨터에서도|로그인/],
  ["편입생", /편입생/],
  ["트랙 바꾸면 과목 사라져?", /트랙을 바꾸면/],
  ["제2트랙 안해도 돼?", /제2트랙 없이/],
  ["졸업학점 몇학점", /몇 학점|졸업학점/],
  ["인쇄", /인쇄/],
  ["친구한테 보내기", /친구에게/],
  ["팀원 구하기", /팀원/],
  ["적성검사", /적성검사/],
  ["수강신청 날짜", /수강신청/],
  ["비교과 포인트", /비교과 포인트/],
  ["되돌리기", /되돌/],
  ["전부 삭제", /모두 지우/],
  ["시간표 짜줘", /시간표는 어떻게/],
  ["금요일 공강 만들기", /시간표/],
  ["공기업 준비", /졸업 후 계획/],
  ["예시 학생 끝내기", /예시 학생/],
];
const NONE = ["안녕", "asdf", "기숙사 식당 메뉴", "ㅋㅋ", "?"];
let bad = 0;
for (const [ask, want] of CASES) {
  const got = searchFaq(ask).slice(0, 3).map((f) => f.q);
  if (!got.some((q) => want.test(q))) (bad += 1), console.log(`X ${ask} → ${got.join(" / ") || "없음"}`);
}
for (const ask of NONE) {
  const got = searchFaq(ask).map((f) => f.q);
  if (got.length) (bad += 1), console.log(`X ${ask} → 없어야 하는데 ${got.join(" / ")}`);
}
if (new Set(FAQ.map((f) => f.q)).size !== FAQ.length) (bad += 1), console.log("X 같은 질문이 두 번 있음");
console.log(bad ? `문제 ${bad}건` : `질문 ${CASES.length + NONE.length}개, 답 ${FAQ.length}개 모두 통과`);
if (bad) process.exit(1);
