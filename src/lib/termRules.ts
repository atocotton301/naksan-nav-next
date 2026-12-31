// 학기 일정에 걸리는 학교 규정. 값은 모두 한성대 학칙과 안내에서 가져왔고 근거를 RULES에 함께 둔다 (2026-12-31 확인).
// 여기서는 알리기만 한다. 예외 허가가 있는 규정이라 앱이 막지 않는다.
import { withTopic } from "./josa";
import { REGULAR, type PlanView } from "./planView";
import { REQ } from "./requirements";
import { AWAY_LABEL, EARLY_AT, isAbroad, REST_LABEL, restParts, SEASON_MAX, type RestKind, type SemesterPlan } from "./termPlan";

/** 통틀어 쉴 수 있는 학기 수. 군휴학은 의무복무기간이라 세지 않고, 질병휴학은 일반휴학에 든다 */
const REST_TOTAL: Partial<Record<RestKind, number>> = { leave: 6, care: 4, startup: 4 };
/** 교환학생 한 학기, 학점교류 한 학기에 인정받는 학점 */
export const AWAY_MAX = { exchange: 18, domestic: 6 } as const;

/** 조기졸업하려면 계절학기를 이만큼까지만 듣는다 */
export const EARLY_SEASONS = 3;

export interface Rule {
  topic: string;
  text: string;
  url: string;
  source: string;
}
const LAW = "https://rule.hansung.ac.kr/lmxsrv/law/lawFullContent.do";
const GUIDE = { url: "https://www.hansung.ac.kr/bbs/hansung/2127/63121/download.do", source: "2026-2학기 수강신청 안내 및 학업이수가이드" };
export const RULES: Rule[] = [
  { topic: "신청 한도", text: "16학번부터 한 학기 18학점, 15학번까지 20학점", url: `${LAW}?SEQ=112&SEQ_HISTORY=1610`, source: "수강신청에 관한 세칙 제5조" },
  { topic: "한도 추가", text: "직전 학기 15학점 이상, 평점 4.0 이상, F가 없으면 3학점 추가", ...GUIDE },
  { topic: "학점 이월", text: "직전 학기에 남긴 학점을 3학점까지 다음 학기에 추가. 성적우수 추가와 함께 쓸 수 없고 학사경고자와 조기졸업 대상자는 제외. 초과학기에는 소멸", url: "https://www.hansung.ac.kr/hansung/6226/subview.do", source: "학교 홈페이지 학점이월 안내" },
  { topic: "학사경고", text: "직전 학기 평점이 1.75 미만이면 15학점까지", ...GUIDE },
  { topic: "학사경고 예외", text: "평생지도교수 상담 뒤 「한성 점프업」을 이수하면 15학점 제한에서 제외", url: `${LAW}?SEQ=112&SEQ_HISTORY=1610`, source: "수강신청에 관한 세칙 제5조" },
  { topic: "재수강", text: "한 학기 3학점까지(4학년은 제한 없음), 재학 중 12학점까지. 계절학기와 11학번 이후 F 과목은 여기에 세지 않음", ...GUIDE },
  { topic: "학점 포기", text: "7학기와 8학기 등록자만 신청하고 2014학년도까지 딴 학점만 대상", ...GUIDE },
  { topic: "편입생 졸업요건", text: "일반편입생은 전적 대학에서 졸업학점의 절반까지 인정받고 나머지를 본교에서 이수. 학사편입생은 본교에서 전공 39학점을 넣어 65학점 이상(15학번 이전 70학점). 비교과는 3학년 편입 400포인트, 2학년 편입 600포인트", ...GUIDE },
  { topic: "트랙 선택", text: "2학년에 올라갈 때 트랙 2개를 선택하고 1개 이상은 입학한 모집단위에서 선택. 상상력인재학부는 2개 모두 자유. 예술학부 전공과 학과는 입학할 때 제1트랙 확정", ...GUIDE },
  { topic: "트랙 신청", text: "종합정보시스템의 신청서비스 「트랙신청」에서 5월과 11월에 신청", url: "https://www.hansung.ac.kr/bbs/hansung/2127/221936/artclView.do", source: "2026학년도 2학기 트랙선택 안내" },
  { topic: "계절학기", text: `여름과 겨울 각각 ${SEASON_MAX}학점까지. 학기 한도와 따로 계산`, url: `${LAW}?SEQ=105&SEQ_HISTORY=1611`, source: "계절학기제에 관한 세칙 제6조" },
  { topic: "졸업 등록", text: `${REGULAR}학기 이상 등록(편입생은 4학기). 요건을 일찍 채워도 조기졸업을 신청하지 않으면 ${REGULAR}학기까지 등록`, url: `${LAW}?SEQ=104&SEQ_HISTORY=1711`, source: "학사운영규정 제30조의2" },
  { topic: "조기졸업", text: `신입학한 학생이 7학기 안에 졸업요건을 채우고 전체 평점 4.0 이상, F와 Non-pass 없음(재수강한 F 포함), 계절학기 ${EARLY_SEASONS}회 이내`, url: "https://www.hansung.ac.kr/hansung/6236/subview.do", source: "학교 홈페이지 조기졸업 안내" },
  { topic: "조기졸업 신청", text: "7학기 중간고사 전 신청 기간에 학부(과)장이나 트랙주임교수 승인을 받아 제출. 졸업유예와 함께 신청할 수 없음", url: `${LAW}?SEQ=20&SEQ_HISTORY=1717`, source: "한성대학교 학칙 제40조" },
  { topic: "일반휴학", text: "한 번에 2학기, 통틀어 6학기까지. 입학한 해에는 병역이나 질병일 때만 가능", url: "https://www.hansung.ac.kr/hansung/6248/subview.do", source: "학교 홈페이지 휴학 안내" },
  { topic: "출산·육아휴학과 창업휴학", text: "각각 한 번에 2학기, 통틀어 4학기까지. 일반휴학과 따로 계산", url: `${LAW}?SEQ=119&SEQ_HISTORY=1441`, source: "학적변동에 관한 세칙 제4조" },
  { topic: "교환학생", text: "4학기를 마친 뒤(편입생은 2학기) 평점 3.0 이상. 영어권 일부는 3.5 이상. 마친 뒤 본교 한 학기 이상 필요", url: "https://www.hansung.ac.kr/bbs/international/1691/226503/artclView.do", source: "2027학년도 2학기 파견 교환학생 선발안내" },
  { topic: "교환학생 기간과 학점", text: "한 번에 2학기까지, 심사에 따라 두 번까지. 학기당 18학점까지 인정", url: `${LAW}?SEQ=117&SEQ_HISTORY=1541`, source: "교환학생제 시행세칙" },
  { topic: "학점교류", text: "3학기부터 7학기까지 평점 3.0 이상. 학기당 6학점까지 인정하고 학기 한도에 포함", url: "https://www.hansung.ac.kr/hansung/6240/subview.do", source: "학교 홈페이지 타대학 학점교류 안내" },
  { topic: "다른 학교 학점의 합", text: "교환학생과 학점교류를 합쳐 졸업학점의 절반까지", url: `${LAW}?SEQ=114&SEQ_HISTORY=1490`, source: "국내·외대학과의 학점상호교류 인정에 관한 시행세칙 제7조" },
];

export interface Issue {
  /** 걸리는 학기 (0 = 1-1) */
  semester: number;
  text: string;
}

/** 일정이 규정에 걸리는 곳. 앞으로의 일정만 본다 (지난 것은 이미 허가받은 기록이다). soon은 곧 열리는 달력 학기(calIndex)이고 지금 학기 바로 앞의 휴학이 앞으로의 것인지 가린다 */
export function scheduleIssues(app: PlanView, soon = Infinity): Issue[] {
  const { plans, current, labelOf, calOf } = app;
  const out: Issue[] = [];
  const later = (i: number, n: number) => i > current || (i === current && calOf(i).year * 2 + calOf(i).term - 1 - n >= soon);
  const rested: Partial<Record<RestKind, number>> = {};
  let abroad = 0;
  let outside = 0;
  plans.forEach((p, i) => {
    const say = (text: string) => out.push({ semester: i, text });
    for (const { kind, n } of p.rest && i > 0 ? restParts(p.rest) : []) {
      // 질병휴학은 일반휴학의 한 갈래라 함께 센다
      const group: RestKind = kind === "sick" ? "leave" : kind;
      rested[group] = (rested[group] ?? 0) + n;
      if (!later(i, p.rest!.n)) continue;
      const most = REST_TOTAL[group];
      if (most && rested[group]! > most) say(`${withTopic(REST_LABEL[group])} 통틀어 ${most}학기까지입니다. 지금 ${rested[group]}학기입니다.`);
      if (kind === "leave" && i === app.entryAt + 1) say("입학한 해에는 병역이나 질병이 아니면 휴학할 수 없습니다.");
    }
    if (!p.away) return;
    outside += p.away.credits;
    if (isAbroad(p)) abroad += 1;
    if (i < current) return;
    const most = AWAY_MAX[p.away.kind];
    if (p.away.credits > most) say(`${withTopic(AWAY_LABEL[p.away.kind])} 한 학기에 ${most}학점까지 인정됩니다.`);
    if (p.away.kind === "exchange") {
      const from = app.entryAt ? 2 : 4;
      if (i < app.entryAt + from) say(`교환학생은 ${from}학기를 마친 뒤에 갈 수 있습니다.`);
      if (abroad > 4) say("교환학생은 한 번에 2학기까지 두 번 갈 수 있습니다.");
      if (app.early && i === EARLY_AT) say("교환학생을 마친 뒤 본교에서 한 학기 이상 다녀야 해서 조기졸업과 함께 할 수 없습니다.");
      else if (!plans.some((x, k) => k > i && !isAbroad(x))) say("교환학생을 마친 뒤 본교에서 한 학기 이상 다녀야 합니다. 초과학기가 필요합니다.");
    } else if (i < 2 || i > 6) say(`학점교류는 3학기부터 7학기까지 신청합니다. ${withTopic(labelOf(i))} 따로 상담이 필요합니다.`);
    if (outside > REQ.totalCredits / 2) say(`다른 학교에서 받은 학점은 ${Math.floor(REQ.totalCredits / 2)}학점까지 인정됩니다. 지금 ${outside}학점입니다.`);
  });
  const seasons = seasonCount(plans);
  if (app.early && seasons > EARLY_SEASONS) out.push({ semester: EARLY_AT, text: `조기졸업하려면 계절학기를 ${EARLY_SEASONS}회까지만 들어야 합니다. 지금 ${seasons}회입니다.` });
  return out;
}

/** 계획에 있는 계절학기 수 */
export const seasonCount = (plans: SemesterPlan[]) => plans.filter((p) => p.season).length;

/** 그 학기에 고를 수 있는 한도. 학사경고 15부터 규정의 위 끝까지 */
export function capChoices(): { value: number; label: string }[] {
  const { baseCreditsPerSemester: base, maxCreditsPerSemester: max } = REQ;
  return [15, ...Array.from({ length: max - base + 1 }, (_, k) => base + k)].map((value) => ({ value, label: value === 15 ? "15학점 (학사경고)" : value === base ? `${value}학점 (기본)` : `${value}학점` }));
}

/** 한도를 늘린 학기에 붙이는 조건. 직전 학기에 담은 학점으로 이월을 얼마나 할 수 있는지 본다 */
export function capNote(app: PlanView, semester: number): string | null {
  const base = REQ.baseCreditsPerSemester;
  const cap = app.plans[semester]?.cap ?? base;
  if (cap <= base || semester < app.current) return null;
  if (semester === 0) return "첫 학기에는 한도를 늘릴 수 없습니다.";
  const more = cap - base;
  const before = app.loadOf(semester - 1);
  // 초과학기에는 이월 학점이 없어지고, 빈 학기와 교환학생 학기는 본교에서 남긴 학점을 알 수 없어 이월을 말하지 않는다
  const known = semester < REGULAR && before > 0 && !isAbroad(app.plans[semester - 1]);
  const carry = Math.max(0, Math.min(3, base - before));
  const good = "직전 학기 15학점 이상, 평점 4.0 이상, F 없음";
  if (app.early) return `조기졸업 대상자는 학점을 이월할 수 없습니다. ${good}일 때 신청할 수 있습니다.`;
  if (known && before < 15 && more > carry) return `직전 학기가 ${before}학점이라 이월 ${carry}학점까지 늘릴 수 있습니다.`;
  if (known && more <= carry) return `직전 학기에 남긴 ${carry}학점 이월로 신청할 수 있습니다. 학사경고를 받았으면 이월할 수 없습니다.`;
  return `${good}일 때 신청할 수 있습니다.`;
}
