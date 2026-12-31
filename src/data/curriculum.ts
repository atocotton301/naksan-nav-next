import { COMMON_2026 } from "./common2026";
import { CUR_2026_2 } from "./cur2026_2";
import type { Category, Course, EntryUnit, Family, Student, TrackRef } from "../types";
import { GENERAL_LIBERAL, KOREAN_AREA, PLUS_AREA } from "../lib/requirements";
import { FREE_ENTRY, FREE_ENTRY_SINCE, liberalSide } from "./entries";
import { AI_CURRICULUM, BOOK_2026_2, normName, tagsFor } from "./hansung";
import { JS_COURSES, JS_MAJORS, type JsListing, type JsSemester } from "./jongjeongsi";

// FAMILIES의 과목은 개설 자료가 없는 트랙과 학기를 메우는 예시다 (source: "sample"). 화면에는 「예시」로 적는다.

interface FamilySpec {
  /** 한 줄에 한 과목: "학년 구분 과목명 | 태그 태그" */
  courses: string;
}

const FAMILIES: Record<Family, FamilySpec> = {
  ai: {
    courses: `
1-1 기초 인공지능수학 | 인공지능 데이터분석
1-1 필수 파이썬프로그래밍 | 인공지능 웹개발 데이터분석
1-1 선택 컴퓨팅사고와문제해결 | 게임 교육
1-2 선택 선형대수 | 인공지능 금융투자
1-2 선택 데이터과학입문 | 데이터분석 인공지능
1-2 선택 AI프로그래밍실습 | 인공지능 앱개발
2-1 필수 자료구조 | 웹개발 앱개발
2-1 선택 확률과통계 | 데이터분석 금융투자
2-1 선택 데이터베이스 | 데이터분석 웹개발 클라우드
2-2 필수 머신러닝 | 인공지능 데이터분석
2-2 선택 알고리즘 | 인공지능 게임
2-2 선택 웹프로그래밍 | 웹개발 앱개발
3-1 필수 딥러닝 | 인공지능
3-1 선택 자연어처리 | 인공지능 언어 글쓰기
3-1 선택 데이터시각화 | 데이터분석 디자인
3-2 선택 컴퓨터비전 | 인공지능 로봇 영상
3-2 선택 생성형AI응용 | 인공지능 디자인 영상 창업
3-2 선택 추천시스템 | 인공지능 데이터분석 마케팅
4-1 필수 AI캡스톤디자인 | 인공지능 창업
4-1 선택 MLOps와클라우드 | 클라우드 인공지능
4-2 선택 AI윤리와사회 | 철학 법 공공정책
4-2 선택 AI서비스기획 | 창업 인공지능 마케팅`,
  },
  cs: {
    courses: `
1 기초 컴퓨터공학개론 | 웹개발 앱개발
1 필수 C프로그래밍 | 반도체 게임
1 선택 이산수학 | 인공지능
1 선택 웹디자인기초 | 웹개발 디자인 UXUI
2 필수 자료구조 | 웹개발 앱개발
2 필수 객체지향프로그래밍 | 앱개발 게임
2 선택 컴퓨터구조 | 반도체
2 선택 데이터베이스 | 데이터분석 웹개발
3 필수 운영체제 | 클라우드
3 선택 모바일앱프로그래밍 | 앱개발 창업
3 선택 웹프레임워크 | 웹개발 UXUI
3 선택 게임엔진프로그래밍 | 게임 메타버스
4 필수 캡스톤디자인 | 창업 웹개발 앱개발
4 필수 소프트웨어공학 | 경영전략
4 선택 클라우드컴퓨팅 | 클라우드`,
  },
  security: {
    courses: `
1 기초 정보보호개론 | 보안 법
1 필수 C프로그래밍 | 보안 반도체
1 선택 네트워크기초 | 보안 클라우드
1 선택 리눅스활용 | 보안 클라우드
2 필수 암호학 | 보안 금융투자
2 필수 시스템보안 | 보안
2 선택 웹해킹과방어 | 보안 웹개발
2 선택 개인정보보호법 | 법 공공정책
3 필수 네트워크보안 | 보안 클라우드
3 선택 디지털포렌식 | 보안 법
3 선택 악성코드분석 | 보안
3 선택 AI보안 | 보안 인공지능
4 필수 보안캡스톤디자인 | 보안 창업
4 필수 보안관제실무 | 보안 데이터분석
4 선택 클라우드보안 | 클라우드 보안`,
  },
  design: {
    courses: `
1 기초 디자인기초 | 디자인 미술
1 필수 드로잉과표현 | 미술 디자인
1 선택 색채학 | 디자인 패션
1 선택 디지털그래픽 | 디자인 브랜딩
2 필수 타이포그래피 | 디자인 브랜딩
2 필수 UX리서치 | UXUI 심리
2 선택 모션그래픽 | 영상 애니메이션
2 선택 3D모델링 | 게임 메타버스
3 필수 UI디자인스튜디오 | UXUI 앱개발
3 선택 브랜드아이덴티티 | 브랜딩 마케팅
3 선택 공간·전시디자인 | 큐레이션 디자인
3 선택 게임그래픽디자인 | 게임 애니메이션
4 필수 디자인캡스톤 | 디자인 창업
4 필수 포트폴리오디자인 | 디자인 브랜딩
4 선택 인터랙션디자인 | UXUI 메타버스`,
  },
  media: {
    courses: `
1 기초 영상언어의이해 | 영상 문화콘텐츠
1 필수 촬영기초 | 영상
1 선택 시나리오작법 | 글쓰기 영상
1 선택 사진과이미지 | 영상 미술
2 필수 영상편집 | 영상
2 필수 애니메이션기초 | 애니메이션 미술
2 선택 사운드디자인 | 영상 공연예술
2 선택 엔터테인먼트산업론 | 문화콘텐츠 경영전략
3 필수 다큐멘터리제작 | 영상 공공정책
3 선택 숏폼콘텐츠기획 | 영상 마케팅
3 선택 모션캡처와VFX | 애니메이션 메타버스
3 선택 K-콘텐츠글로벌유통 | 글로벌 문화콘텐츠
4 필수 졸업작품제작 | 영상 창업
4 필수 영상포트폴리오 | 영상 브랜딩
4 선택 버추얼프로덕션 | 메타버스 영상`,
  },
  fashion: {
    courses: `
1 기초 패션디자인기초 | 패션 디자인
1 필수 패션드로잉 | 패션 미술
1 선택 패션소재학 | 패션 환경
1 선택 패션과문화 | 패션 문화콘텐츠
2 필수 패턴메이킹 | 패션
2 필수 패션마케팅 | 마케팅 패션
2 선택 패션스타일링 | 패션 뷰티
2 선택 소비자트렌드분석 | 데이터분석 마케팅
3 필수 패션브랜드매니지먼트 | 브랜딩 경영전략
3 선택 디지털패션(3D) | 메타버스 패션
3 선택 크리에이티브디렉션 | 브랜딩 영상
3 선택 지속가능패션 | 환경 패션
4 필수 졸업컬렉션 | 패션 창업
4 필수 패션포트폴리오 | 패션 브랜딩
4 선택 글로벌패션비즈니스 | 글로벌 무역`,
  },
  beauty: {
    courses: `
1 기초 뷰티디자인개론 | 뷰티 디자인
1 필수 피부과학 | 뷰티
1 선택 색채와퍼스널컬러 | 뷰티 패션
1 선택 뷰티드로잉 | 미술 뷰티
2 필수 메이크업디자인 | 뷰티 공연예술
2 필수 헤어디자인 | 뷰티
2 선택 네일아트 | 뷰티 미술
2 선택 화장품학 | 뷰티 환경
3 필수 뷰티트렌드분석 | 뷰티 데이터분석
3 선택 미디어메이크업 | 영상 뷰티
3 선택 뷰티마케팅 | 마케팅 브랜딩
3 선택 K-뷰티글로벌전략 | 글로벌 무역
4 필수 뷰티캡스톤 | 뷰티 창업
4 필수 뷰티포트폴리오 | 뷰티 브랜딩
4 선택 살롱경영실무 | 창업 경영전략`,
  },
  business: {
    courses: `
1 기초 경영학원론 | 경영전략 창업
1 필수 회계원리 | 회계 금융투자
1 선택 경제학의이해 | 금융투자 공공정책
1 선택 비즈니스커뮤니케이션 | 글쓰기 글로벌
2 필수 마케팅원론 | 마케팅 브랜딩
2 필수 경영통계 | 데이터분석
2 선택 조직행동론 | 심리 경영전략
2 선택 무역실무 | 무역 글로벌
3 필수 재무관리 | 금융투자 회계
3 선택 디지털마케팅 | 마케팅 데이터분석
3 선택 비즈니스애널리틱스 | 데이터분석 인공지능
3 선택 창업과기업가정신 | 창업
4 필수 경영전략 | 경영전략
4 필수 경영캡스톤 | 창업 경영전략
4 선택 국제경영 | 글로벌 무역`,
  },
  econ: {
    courses: `
1 기초 경제학원론 | 금융투자 공공정책
1 필수 경제수학 | 데이터분석
1 선택 회계원리 | 회계
1 선택 경제와사회 | 공공정책 철학
2 필수 미시경제학 | 금융투자
2 필수 거시경제학 | 금융투자 공공정책
2 선택 경제통계 | 데이터분석
2 선택 화폐금융론 | 금융투자
3 필수 계량경제학 | 데이터분석 인공지능
3 선택 투자론 | 금융투자
3 선택 행동경제학 | 심리 마케팅
3 선택 산업조직론 | 경영전략
4 필수 경제분석캡스톤 | 데이터분석 금융투자
4 필수 금융시장론 | 금융투자 글로벌
4 선택 핀테크와디지털금융 | 금융투자 인공지능`,
  },
  public: {
    courses: `
1 기초 행정학원론 | 공공정책
1 필수 법학개론 | 법
1 선택 정치학의이해 | 공공정책 철학
1 선택 도시와공간 | 도시 부동산
2 필수 정책학원론 | 공공정책
2 필수 사회조사방법론 | 데이터분석 심리
2 선택 행정법 | 법 공공정책
2 선택 부동산학개론 | 부동산 금융투자
3 필수 재정학 | 공공정책 금융투자
3 선택 도시계획론 | 도시 환경
3 선택 교통계획 | 도시 데이터분석
3 선택 지방자치론 | 공공정책
4 필수 공공정책캡스톤 | 공공정책 데이터분석
4 필수 규제와입법 | 법 공공정책
4 선택 공공데이터분석 | 데이터분석 공공정책`,
  },
  humanities: {
    courses: `
1 기초 인문학입문 | 철학 역사
1 필수 글쓰기와스토리텔링 | 글쓰기 문화콘텐츠
1 선택 한국사의이해 | 역사
1 선택 영어학개론 | 영어 언어
2 필수 문화콘텐츠기획 | 문화콘텐츠 마케팅
2 필수 인문학연구방법론 | 철학 데이터분석
2 선택 영미문학과문화 | 영어 문화콘텐츠
2 선택 한국어교육론 | 한국어교육 교육
3 필수 디지털인문학 | 데이터분석 인공지능 역사
3 선택 박물관과큐레이션 | 큐레이션 역사
3 선택 번역의이론과실제 | 언어 영어
3 선택 역사콘텐츠제작 | 역사 영상
4 필수 인문학캡스톤 | 문화콘텐츠 창업
4 선택 외국어로서의한국어교수법 | 한국어교육 글로벌
4 선택 문헌정보와아카이브 | 큐레이션 데이터분석`,
  },
  fineart: {
    courses: `
1 기초 조형기초 | 미술 디자인
1 필수 드로잉I | 미술
1 선택 동서미술사 | 미술 역사
1 선택 색채와재료 | 미술
2 필수 수묵·유화기법 | 미술
2 필수 인체드로잉 | 미술
2 선택 판화 | 미술
2 선택 디지털페인팅 | 미술 애니메이션
3 필수 창작스튜디오I | 미술
3 선택 현대미술론 | 미술 철학
3 선택 전시기획 | 큐레이션 미술
3 선택 공공미술프로젝트 | 미술 도시
4 필수 졸업작품전 | 미술
4 필수 작가론과포트폴리오 | 미술 브랜딩
4 선택 미술시장과경영 | 경영전략 미술`,
  },
  dance: {
    courses: `
1 기초 무용기초훈련 | 공연예술 스포츠
1 필수 신체훈련과해부학 | 스포츠 공연예술
1 선택 무용사 | 공연예술 역사
1 선택 음악과리듬 | 공연예술
2 필수 즉흥과창작 | 공연예술
2 필수 안무법 | 공연예술
2 선택 무용과영상 | 영상 공연예술
2 선택 무대기술 | 공연예술 디자인
3 필수 레퍼토리 | 공연예술
3 선택 공연기획 | 공연예술 경영전략
3 선택 무용치료 | 심리 공연예술
3 선택 무용교육론 | 교육 공연예술
4 필수 졸업공연 | 공연예술
4 필수 무용포트폴리오 | 공연예술 브랜딩
4 선택 글로벌공연시장 | 글로벌 공연예술`,
  },
  engineering: {
    courses: `
1 기초 공학수학 | 반도체 로봇
1 필수 공학프로그래밍 | 로봇 앱개발
1 선택 일반물리 | 반도체
1 선택 공학설계입문 | 로봇 디자인
2 필수 회로이론 | 반도체
2 필수 디지털논리회로 | 반도체
2 선택 정역학 | 로봇
2 선택 CAD와제도 | 디자인 로봇
3 필수 제어공학 | 로봇
3 선택 전자회로 | 반도체
3 선택 임베디드시스템 | 로봇 앱개발
3 선택 반도체소자 | 반도체
4 필수 공학캡스톤디자인 | 창업 로봇
4 필수 로봇공학 | 로봇 인공지능
4 선택 자율주행시스템 | 로봇 인공지능 도시`,
  },
  industrial: {
    courses: `
1 기초 산업공학개론 | 경영전략 데이터분석
1 필수 공학프로그래밍 | 데이터분석
1 선택 공학수학 | 데이터분석
1 선택 경제성공학 | 금융투자 경영전략
2 필수 확률통계 | 데이터분석
2 필수 경영과학 | 경영전략 데이터분석
2 선택 생산관리 | 경영전략
2 선택 인간공학 | UXUI 심리
3 필수 품질경영 | 데이터분석
3 선택 공급망관리 | 무역 경영전략
3 선택 데이터마이닝 | 데이터분석 인공지능
3 선택 시뮬레이션 | 데이터분석 게임
4 필수 산업공학캡스톤 | 창업 데이터분석
4 필수 스마트팩토리 | 로봇 인공지능
4 선택 최적화응용 | 인공지능 데이터분석`,
  },
};

const MAJOR_CATEGORY: Record<string, Category> = { 기초: "전공기초", 필수: "전공필수", 선택: "전공선택" };

function parseCourseLines(spec: FamilySpec, family: Family, slot: 1 | 2): Course[] {
  const seenPerGrade = new Map<number, number>();
  return spec.courses
    .trim()
    .split("\n")
    .map((line, i) => {
      const [head = "", tagPart = ""] = line.split("|");
      const [when = "1", kind = "선택", ...nameParts] = head.trim().split(/\s+/);
      const [gradeStr = "1", termStr] = when.split("-");
      const grade = Number(gradeStr);
      // 학기 표기("2-1")가 없는 계열은 학년 안에서 순서대로 1학기·2학기에 번갈아 연다(데모 단순화).
      const nth = seenPerGrade.get(grade) ?? 0;
      seenPerGrade.set(grade, nth + 1);
      const term = (termStr ? Number(termStr) : (nth % 2) + 1) as 1 | 2;
      return {
        id: `${family}-${slot}-${i}`,
        name: nameParts.join(" "),
        category: MAJOR_CATEGORY[kind] ?? "전공선택",
        credits: 3,
        grade,
        term,
        tags: tagPart.trim().split(/\s+/).filter(Boolean),
        trackSlot: slot,
      };
    });
}

/**
 * 19~23학번 교양필수. 2024학년도에 과목이 바뀌어 옛 과목(lib-th1, lib-th2, lib-cd1)은 이미 들은 학생을 위해 남기고
 * 아직 듣지 않은 학생은 「사고와 표현」 3학점과 「AI와 SW기초」 3학점으로 채운다. 근거: 2026-2 학업이수가이드 17쪽.
 * 개설 학기는 withOffer가 종합정보시스템 자료로 붙인다. 여기 적은 term은 이제 열리지 않는 과목의 옛 학기다.
 */
const LIBERAL_COURSES_19_23: Course[] = [
  { id: "lib-th1", name: "사고와표현(읽기와 쓰기)", category: "필수교양", credits: 2, grade: 1, term: 1, tags: ["글쓰기", "철학"], group: "사고와표현" },
  { id: "lib-th2", name: "사고와표현(발표와 토론)", category: "필수교양", credits: 2, grade: 1, term: 2, tags: ["글쓰기", "공공정책"], group: "사고와표현" },
  { id: "lib-th3", name: "사고와 표현", category: "필수교양", credits: 3, grade: 1, tags: ["글쓰기", "철학"], group: "사고와표현" },
  { id: "lib-cd1", name: "문제해결을 위한 코딩 첫걸음", category: "필수교양", credits: 2, grade: 1, term: 1, tags: ["웹개발", "인공지능"], group: "코딩" },
  { id: "lib-cd2", name: "AI와 SW기초", category: "필수교양", credits: 3, grade: 1, tags: ["인공지능"], group: "코딩" },
  { id: "lib-en1", name: "영어커뮤니케이션 독해/작문", category: "필수교양", credits: 2, grade: 1, tags: ["영어", "글쓰기"], group: "영어독해작문" },
  { id: "lib-en2", name: "영어커뮤니케이션 청취/회화", category: "필수교양", credits: 2, grade: 1, tags: ["영어", "글로벌"], group: "영어청취회화" },
  { id: "lib-ar1", name: "음악과 삶", category: "선택필수교양", credits: 2, grade: 0, tags: ["공연예술"], group: "예술과 스포츠" },
  { id: "lib-ar2", name: "생활체육과 건강", category: "선택필수교양", credits: 2, grade: 0, tags: ["스포츠"], group: "예술과 스포츠" },
  { id: "lib-hu1", name: "철학적 사유와 질문", category: "선택필수교양", credits: 2, grade: 0, tags: ["철학"], group: "인문학적 상상력" },
  { id: "lib-hu2", name: "역사 속의 상상력", category: "선택필수교양", credits: 3, grade: 0, tags: ["역사", "문화콘텐츠"], group: "인문학적 상상력" },
  { id: "lib-so1", name: "심리학의 이해", category: "선택필수교양", credits: 3, grade: 0, tags: ["심리"], group: "사회과학적 상상력" },
  { id: "lib-so2", name: "경제생활과 금융", category: "선택필수교양", credits: 2, grade: 0, tags: ["금융투자", "회계"], group: "사회과학적 상상력" },
  { id: "lib-sc1", name: "생활 속의 과학", category: "선택필수교양", credits: 2, grade: 0, tags: ["환경"], group: "과학기술 상상력" },
  { id: "lib-sc2", name: "데이터와 통계적 사고", category: "선택필수교양", credits: 3, grade: 0, tags: ["데이터분석"], group: "과학기술 상상력" },
  { id: "lib-cv1", name: "창의적 문제해결", category: "선택필수교양", credits: 2, grade: 0, tags: ["창업", "디자인"], group: "융합적 상상력" },
  { id: "lib-cv2", name: "지속가능한 미래", category: "선택필수교양", credits: 2, grade: 0, tags: ["환경", "공공정책"], group: "융합적 상상력" },
  { id: "gen-1", name: "진로설계와 취업전략", category: "일반선택", credits: 2, grade: 0, tags: ["교육", "경영전략"] },
  { id: "gen-2", name: "창업의 이해", category: "일반선택", credits: 2, grade: 0, tags: ["창업"] },
  { id: "gen-3", name: "글로벌 시민교육", category: "일반선택", credits: 2, grade: 0, tags: ["글로벌", "봉사"] },
  { id: "gen-4", name: "데이터 리터러시", category: "일반선택", credits: 3, grade: 0, tags: ["데이터분석", "인공지능"] },
  { id: "gen-5", name: "여행과 세계문화", category: "일반선택", credits: 2, grade: 0, tags: ["여행", "글로벌"] },
  { id: "gen-6", name: "음식과 문화", category: "일반선택", credits: 2, grade: 0, tags: ["음식", "문화콘텐츠"] },
  { id: "gen-7", name: "마음건강과 회복탄력성", category: "일반선택", credits: 2, grade: 0, tags: ["심리"] },
  { id: "gen-8", name: "브랜드와 스토리텔링", category: "일반선택", credits: 3, grade: 0, tags: ["브랜딩", "마케팅", "글쓰기"] },
  { id: "gen-9", name: "생활 속 법률", category: "일반선택", credits: 2, grade: 0, tags: ["법"] },
  { id: "gen-10", name: "메타버스와 미래사회", category: "일반선택", credits: 3, grade: 0, tags: ["메타버스", "게임"] },
];

/** 24학번 이후 교양필수: 사고와 표현 3, 영어 2+2, AI와 SW기초 3, 한성 이마기난스 3 (2026 학업이수가이드) */
const LIBERAL_COURSES_24: Course[] = [
  { id: "lib24-th", name: "사고와 표현", category: "필수교양", credits: 3, grade: 1, tags: ["글쓰기", "철학"], group: "사고와표현" },
  { id: "lib24-ai", name: "AI와 SW기초", category: "필수교양", credits: 3, grade: 1, tags: ["인공지능", "웹개발"], group: "코딩" },
  { id: "lib24-im", name: "한성 이마기난스", category: "필수교양", credits: 3, grade: 1, tags: ["창업", "교육"], group: "이마기난스" },
  ...LIBERAL_COURSES_19_23.filter((c) => c.category !== "필수교양" || c.group === "영어독해작문" || c.group === "영어청취회화"),
];
/** 상상력인재학부는 2025학년도 신입생부터 한성 이마기난스 대신 이 과목을 듣는다. 이마기난스를 들으면 일반교양이 된다 (2026 학업이수가이드) */
export const FREE_ENTRY_COURSE: Course = { id: "lib25-ax", name: "AI＋X 전공탐색", category: "필수교양", credits: 3, grade: 1, tags: ["인공지능"], group: "이마기난스" };
/** 그 학부로 입학해서 AI+X 전공탐색을 듣는 학생인지 */
export const takesFreeEntry = (student: Pick<Student, "entry" | "entryYear">) => student.entry?.name === FREE_ENTRY && student.entryYear >= FREE_ENTRY_SINCE;

/**
 * 18학번 이전의 필수교양. 앞의 것은 없어진 과목이라 지난 학기에만 담고, 뒤의 것이 지금 대신 듣는 과목이다.
 * 대신하는 과목 가운데 선택필수교양으로 열리는 것은 개설 과목에서 이름으로 찾는다 (lib/requirements의 liberalSwaps).
 * 근거: 2026-2 학업이수가이드 19~22쪽
 */
const oldBasic = (id: string, name: string, group: string): Course => ({ id, name, category: "필수교양", credits: 2, grade: 1, tags: [], group });
const LIBERAL_COURSES_OLD: Course[] = [
  oldBasic("lib-o-th1", "사고와 표현Ⅰ", "사고와표현"),
  oldBasic("lib-o-th2", "사고와 표현Ⅱ", "사고와표현"),
  oldBasic("lib-o-sw", "소프트웨어의 이해", "코딩"),
  oldBasic("lib-o-in", "상상력이노베이터", "이노베이터"),
  oldBasic("lib-o-de", "디자인", "디자인"),
  oldBasic("lib-o-wi", "대학과 지성", "대학과지성"),
  oldBasic("lib-o-co", "컴퓨터와 인터넷개론", "컴퓨터"),
  { id: "lib-o-im", name: "한성 이마기난스", category: "필수교양", credits: 3, grade: 0, tags: ["창업"], group: "이노베이터" },
  ...LIBERAL_COURSES_19_23.filter((c) => c.category === "필수교양"),
];
/** 글로벌인재대학 24학번부터의 필수교양 (2026-2 학업이수가이드 16쪽) */
const LIBERAL_COURSES_GLOBAL: Course[] = [
  { id: "lib-g-wr", name: "창의적 사고와 한국어 작문", category: "필수교양", credits: 3, grade: 1, tags: ["글쓰기"], group: "한국어작문" },
  { id: "lib-g-li", name: "학술적 소통을 위한 한국어 청취", category: "필수교양", credits: 3, grade: 1, tags: [], group: "한국어청취" },
  { id: "lib-g-re", name: "비판적 사고와 한국어 독해", category: "필수교양", credits: 3, grade: 1, tags: [], group: "한국어독해" },
  { id: "lib-g-sp", name: "한국어 발표와 토론", category: "필수교양", credits: 3, grade: 1, tags: [], group: "한국어토론" },
  { id: "lib-g-gu", name: "유학생을 위한 대학생활 길라잡이", category: "필수교양", credits: 1, grade: 1, tags: [], group: "길라잡이" },
];
/** 미래플러스대학 자체 교양. 24학번부터는 앞의 다섯 과목이고 그 전 학번은 모두다 (2026-2 수강신청 책자 122~123쪽) */
const PLUS_OWN = /^(?:생활속의법률|문화키워드로읽는예술여행|식생활과문화|서비스이미지메이킹|소비와심리)/;
const PLUS_OLD = /^(?:과학기술과인간사회|미래사회와정보|경제현상의이해|한중일의움직이는문화|4차산업혁명과디지털비즈니스|사회데이터의이해)/;

/** 1학년 교양필수의 단과대학별 개설 학기에서 ◆쪽(앞)과 ◇쪽(뒤). 모집단위 id(data/entries)나 단과대학 이름으로 찾는다 */
const BASIC_SIDE: Record<string, "◆" | "◇"> = {
  인문: "◆",
  사회: "◆",
  패션: "◆",
  디자인: "◆",
  크리에이티브인문예술대학: "◆",
  미래융합사회과학대학: "◆",
  디자인대학: "◆",
  IT: "◇",
  상상력: "◇",
  IT공과대학: "◇",
  창의융합대학: "◇",
};
/** 교양필수 묶음마다 ◆ 단과대학이 듣는 학기. ◇ 단과대학은 반대 학기에 듣는다 */
const BASIC_TERM: Record<string, 1 | 2> = { 사고와표현: 1, 영어청취회화: 1, 이마기난스: 1, 영어독해작문: 2, 코딩: 2 };

/**
 * 1학년이 그 교양필수를 듣는 학기. 분반은 두 학기 모두 열리지만 단과대학마다 듣는 학기가 정해져 있다.
 * 근거: 2026-2 학업이수가이드 14쪽 「교양필수 교과목 단과대학별 개설 학기」와 「1학년 교양 교육과정 이수 가이드」.
 * 상상력인재학부가 이마기난스 대신 듣는 AI+X 전공탐색은 1학기다. 글로벌인재대학과 미래플러스대학은 표에 없어서 undefined다.
 */
export function basicTerm(group: string, unit: { entryId?: string; college?: string }): 1 | 2 | undefined {
  const side = BASIC_SIDE[unit.entryId ?? unit.college ?? ""];
  const first = BASIC_TERM[group];
  if (!side || !first) return undefined;
  if (unit.entryId === "상상력" && group === "이마기난스") return 1;
  return side === "◆" ? first : first === 1 ? 2 : 1;
}

/** 자동 설계에 넘기는 권장 학기 (lib/autoPlan의 prefer) */
export const preferTerm =
  (student: Pick<Student, "entry" | "track1">) =>
  (c: Course): 1 | 2 | undefined =>
    c.category === "필수교양" ? basicTerm(c.group ?? "", { entryId: student.entry?.id, college: student.track1?.college }) : undefined;

// ---------- 종합정보시스템 개설 과목 (2026-1·2, crawler/jongjeongsi 로 수집) ----------

interface Offer {
  code: string;
  name: string;
  credits: number;
  category: Category;
  grade: number;
  area?: string;
  /** 2026학년도에 분반이 열린 학기 */
  terms: (1 | 2)[];
}

const JS_TERMS: [JsSemester, 1 | 2][] = [
  ["2026-1", 1],
  ["2026-2", 2],
];

/** majors.ts 와 종합정보시스템의 영역 이름을 맞춘다 (계약학과 표기 등). */
const jsKey = (name: string) => normName(name.replace(/\(계약학과\)$/, ""));

const JS_INDEX = JS_TERMS.map(([sem, term]) => ({
  sem,
  term,
  majors: new Map(Object.entries(JS_MAJORS[sem]).map(([n, list]) => [jsKey(n), list])),
}));

/** 영역(트랙·학과·교양 영역)들의 1·2학기 개설 과목을 과목코드 하나로 모은다. */
function jsOffers(areaNames: string[], keep: (listing: JsListing) => boolean = () => true): Offer[] {
  const byCode = new Map<string, Offer>();
  for (const { sem, term, majors } of JS_INDEX) {
    for (const areaName of areaNames) {
      for (const listing of majors.get(jsKey(areaName)) ?? []) {
        if (!keep(listing)) continue;
        const [code, category, grade, area] = listing;
        const course = JS_COURSES[sem][code];
        if (!course) continue;
        let offer = byCode.get(code);
        if (!offer) byCode.set(code, (offer = { code, name: course[0], credits: course[1], category, grade, area, terms: [] }));
        if (course[2] > 0 && !offer.terms.includes(term)) offer.terms.push(term);
      }
    }
  }
  return [...byCode.values()];
}

function jsCourse(offer: Offer, id: string, extra: Partial<Course>): Course {
  return {
    id,
    name: offer.name,
    category: offer.category,
    credits: offer.credits,
    grade: offer.grade,
    term: offer.terms.length === 1 ? offer.terms[0] : undefined,
    tags: tagsFor(offer.name),
    source: "official",
    code: offer.code,
    open: offer.terms.length > 0,
    ...extra,
  };
}

/** 이 트랙(학과)의 실제 개설 전공 과목. 학년 구분 없는 과목(0)은 3학년 선택으로 둔다. */
function jsMajorCourses(name: string, slot: 1 | 2): Course[] {
  return jsOffers([name], ([, category]) => category.startsWith("전공")).map((o) =>
    jsCourse(o, `js-${slot}-${o.code}`, { grade: o.grade || 3, trackSlot: slot }),
  );
}

/** 종합정보시스템 교양 과목군 → 졸업요건의 선택필수교양 분야 */
const AREA_OF: Record<string, string> = {
  "예술과 체육": "예술과 스포츠",
  인문학: "인문학적 상상력",
  사회과학: "사회과학적 상상력",
  "자연과학 및 정보기술": "과학기술 상상력",
  융합교양: "융합적 상상력",
};

let jsElectivesCache: Course[] | null = null;

/** 글로벌인재대학의 한국어 집중 과목 (한국어 텍스트 이해, 한국어 회화, 한국어 작문) */
const koreanCourses = (): Course[] =>
  jsOffers(["선택필수교양"])
    .filter((o) => o.area === "한국어 집중 과목군")
    .map((o) => jsCourse(o, `js-lib-${o.code}`, { category: "선택필수교양", grade: 1, group: KOREAN_AREA }));

/** 실제 선택필수교양(분야별)·일반교양·일반선택 과목. 유학생용 한국어 집중 과목군은 koreanCourses에 따로 있다. */
function jsLiberalElectives(): Course[] {
  if (jsElectivesCache) return jsElectivesCache;
  const areaCourses = jsOffers(["선택필수교양"])
    .filter((o) => AREA_OF[o.area ?? ""])
    .map((o) => jsCourse(o, `js-lib-${o.code}`, { category: "선택필수교양", grade: 0, group: AREA_OF[o.area!] }));
  const inArea = new Set(areaCourses.map((c) => c.code));
  // 18학번 이전은 교양 합계에 일반교양까지만 세므로 일반선택과 가려 둔다
  const liberal = new Set(jsOffers(["일반교양"]).map((o) => o.code));
  const general = jsOffers(["일반교양", "일반선택"])
    .filter((o) => !inArea.has(o.code))
    .map((o) => jsCourse(o, `js-gen-${o.code}`, { category: "일반선택", grade: 0, ...(liberal.has(o.code) && { group: GENERAL_LIBERAL }) }));
  return (jsElectivesCache = [...areaCourses, ...general]);
}

let jsRequiredCache: Offer[] | null = null;
const ROMAN_LEVEL = /\s*[ⅠⅡⅢⅣ]+$/;

/**
 * 필수교양은 학번별 요건 그룹이 붙은 목록을 그대로 쓰고 2026학년도에 열린 학기를 붙인다. 두 학기 모두 열렸으면 term이 없다.
 * 영어처럼 Ⅰ~Ⅲ 단계로 나뉜 과목은 이름 하나로 본다. 자료에 없는 옛 과목은 open이 false이고 자동 설계가 고르지 않는다.
 */
function withOffer(c: Course): Course {
  if (c.category !== "필수교양") return c;
  const key = normName(c.name);
  const matches = (jsRequiredCache ??= jsOffers(["교양필수"])).filter((o) => normName(o.name.replace(ROMAN_LEVEL, "")) === key);
  if (!matches.length) return jsRequiredCache.length ? { ...c, open: false } : c;
  const terms = new Set(matches.flatMap((o) => o.terms));
  return { ...c, source: "official", code: matches[0]!.code, open: terms.size > 0, term: terms.size === 1 ? [...terms][0] : undefined };
}

/**
 * 트랙 전공 과목. 종합정보시스템에 이 트랙의 2026-1·2 개설 과목이 있으면 그걸 쓰고,
 * 없으면 2026-2 교육과정조회·책자, 그것도 없으면 샘플을 쓴다. AI응용학과는 학과 공식 교육과정에 실제 분반을 붙인다.
 */
export function majorCourses(ref: TrackRef, slot: 1 | 2): Course[] {
  const name = ref.track.name;
  const fam = ref.track.family;
  const sample = parseCourseLines(FAMILIES[fam], fam, slot).map((c) => ({ ...c, source: "sample" as const }));
  const book = BOOK_2026_2[name] ?? [];
  const bookByName = new Map(book.map((b) => [normName(b.name), b]));

  if (name === "AI응용학과") {
    const real = new Map(jsOffers([name]).map((o) => [normName(o.name), o]));
    const listed = new Set(AI_CURRICULUM.map((r) => normName(r.name)));
    const planned = AI_CURRICULUM.map((r, i): Course => {
      const term = r.term === 0 ? undefined : r.term;
      const offer = real.get(normName(r.name));
      const b = !offer && r.term !== 1 ? bookByName.get(normName(r.name)) : undefined;
      return {
        id: `ai-${slot}-${i}`,
        name: r.name,
        category: r.category,
        credits: offer?.credits ?? b?.credits ?? 3,
        grade: r.grade,
        term,
        tags: tagsFor(r.name),
        trackSlot: slot,
        source: "official" as const,
        code: offer?.code ?? b?.code,
        open: offer ? offer.terms.length > 0 : !!b?.open,
      };
    });
    // 학과 홈페이지의 교육과정표에는 없지만 2026학년도에 이 학과의 전공으로 열린 과목 (로보틱스와 인공지능 등)
    return [...planned, ...jsMajorCourses(name, slot).filter((c) => !listed.has(normName(c.name)))];
  }

  // 2026-2 교육과정조회(공식) — 2학기 전공은 이걸 기준으로, 분반·시간은 책자에서 붙인다.
  const cur = CUR_2026_2[name];
  const official = (cur ?? []).map(([code, cname, g, category, credits], i): Course => {
    const b = bookByName.get(normName(cname));
    return {
      id: `cur-${slot}-${normName(name)}-${i}`,
      name: cname,
      category,
      credits,
      // 학년 구분 없는 과목(0)은 3학년 선택으로 둔다
      grade: g || 3,
      term: 2,
      tags: tagsFor(cname),
      trackSlot: slot,
      source: "official" as const,
      code,
      open: !!b?.open,
    };
  });

  const js = jsMajorCourses(name, slot);
  if (js.length) {
    // 한 학기에만 자료가 있으면 나머지 학기는 샘플로 채운다.
    const covered = new Set(js.flatMap((c) => (c.term ? [c.term] : [1, 2])));
    // 2학기 자료뿐인 학과는 개설 자료가 몇 과목에 그쳐서 교육과정조회의 과목도 함께 쓴다 (SW융합학과: 1과목 → 6과목)
    const codes = new Set(js.map((c) => c.code));
    const more = covered.has(1) ? [] : official.filter((c) => !codes.has(c.code));
    return [...sample.filter((c) => !covered.has(c.term ?? 1)), ...js, ...more];
  }
  if (official.length) return [...sample.filter((c) => c.term === 1), ...official];
  if (!book.length) return sample;
  const real: Course[] = book.map((b, i) => ({
    id: `book-${slot}-${normName(name)}-${i}`,
    name: b.name,
    category: b.category,
    credits: b.credits,
    grade: b.grade,
    term: 2,
    tags: tagsFor(b.name),
    trackSlot: slot,
    source: "book",
    code: b.code,
    open: b.open,
  }));
  return [...sample.filter((c) => c.term === 1), ...real];
}

/**
 * 제1트랙과 과목명이 겹쳐서 buildCatalog에서 빠지는 제2트랙 과목.
 * 자동 설계(lib/autoPlan.ts)가 겹치는 과목을 어느 트랙으로 셀지 고를 때 쓴다. 한 과목은 한 트랙에만 센다.
 */
export function sharedTrack2Courses(student: Pick<Student, "track1" | "track2">): Course[] {
  if (!student.track1 || !student.track2) return [];
  const names = new Set(majorCourses(student.track1, 1).map((c) => normName(c.name)));
  return majorCourses(student.track2, 2).filter((c) => names.has(normName(c.name)));
}

/**
 * 제1트랙을 정하기 전에 듣는 전공 과목. 후보 트랙들의 전공기초를 이름으로 모으고 어느 트랙의 것인지 적는다.
 * 트랙을 정하면 그 트랙의 전공기초가 되거나 (제2트랙에 있으면 제2트랙의 것, 없으면) 일반선택이 된다.
 */
export function entryCourses(entry: EntryUnit): Course[] {
  const out = new Map<string, Course>();
  for (const ref of entry.refs) {
    for (const c of majorCourses(ref, 1)) {
      if (c.category !== "전공기초" || c.source === "sample") continue;
      const key = normName(c.name);
      const was = out.get(key);
      if (!was) out.set(key, { ...c, forTracks: [ref.track.name] });
      else out.set(key, { ...was, term: was.term === c.term ? c.term : undefined, forTracks: [...was.forTracks!, ref.track.name] });
    }
  }
  return [...out.values()];
}

/**
 * 글로벌인재대학 전용으로 여는 선택필수교양: Hallyu Rising, International Migration and Intercultural Cities (2026-2 수강신청 책자 11쪽).
 * 다른 단과대학 학생에게는 열리지 않는 과목으로 둔다. 목록에서 빼면 이미 담아 둔 학생의 계획에서 말없이 사라진다
 */
const GLOBAL_ONLY = ["GEN1054", "GEN1055"];

/**
 * 학과 없이 여는 과목: 상상설계 진로, 현장실습, IPP, 일학습병행, 창업동아리. 과목 검색과 성적표 읽기에만 쓴다.
 * 전공선택은 제1트랙, 복수전공선택은 제2트랙 학점이다 (2026-2 학업이수가이드 54쪽). 전공필수로 인정되는 것은 트랙제뿐이다 (50쪽).
 */
export function commonCourses(student: Pick<Student, "track1" | "track2">): Course[] {
  return COMMON_2026.flatMap(([code, name, kind, credits, open]): Course[] => {
    const base = { id: `js-any-${code}`, code, name, credits, grade: 0, tags: [], open: open === 1, source: "official" as const, apply: true as const };
    if (kind === 4) return [{ ...base, category: "일반선택" }];
    if (!student.track1 || (kind !== 2 && !student.track2)) return [];
    return [{ ...base, category: kind === 1 ? "전공필수" : "전공선택", trackSlot: kind === 3 ? 2 : 1 }];
  });
}

export function buildCatalog(student: Pick<Student, "track1" | "track2" | "entryYear" | "entry">): { courses: Course[] } {
  const courses: Course[] = student.track1 ? [...majorCourses(student.track1, 1)] : student.entry ? entryCourses(student.entry) : [];

  if (student.track2) {
    const taken = new Set(courses.map((c) => normName(c.name)));
    // 같은 과목명은 제1트랙 쪽으로만 인정한다(데모 단순화).
    courses.push(...majorCourses(student.track2, 2).filter((c) => !taken.has(normName(c.name))));
  }
  // 필수교양은 학번별 요건 그룹이 붙은 목록을 쓰고, 선택필수교양·일반선택은 실제 개설 과목으로 바꾼다.
  const yy = student.entryYear % 100;
  const side = liberalSide(student);
  const global = side === "global";
  const liberal = yy <= 18 ? LIBERAL_COURSES_OLD : yy < 24 ? LIBERAL_COURSES_19_23 : global ? LIBERAL_COURSES_GLOBAL : LIBERAL_COURSES_24;
  const plus = (c: Course) => side === "plus" && yy > 18 && (PLUS_OWN.test(normName(c.name)) || (yy < 24 && PLUS_OLD.test(normName(c.name))));
  const electives = [...(global ? koreanCourses() : []), ...jsLiberalElectives()].map((c): Course => {
    if (plus(c)) return { ...c, category: "선택필수교양", group: PLUS_AREA };
    return global || !GLOBAL_ONLY.includes(c.code ?? "") ? c : { ...c, open: false };
  });
  const swap = takesFreeEntry(student);
  courses.push(...liberal.filter((c) => c.category === "필수교양" || !electives.length).map((c) => withOffer(swap && c.group === "이마기난스" ? FREE_ENTRY_COURSE : c)));
  // 다른 단과대학의 필수교양을 담아 둔 글로벌인재대학 학생의 계획에서 과목이 말없이 사라지지 않게 목록에는 남긴다
  if (liberal === LIBERAL_COURSES_GLOBAL) courses.push(...LIBERAL_COURSES_24.filter((c) => c.category === "필수교양").map((c) => ({ ...withOffer(c), open: false })));
  courses.push(...electives);

  return { courses };
}
