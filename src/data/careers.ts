// 트랙마다 학교가 안내하는 진출 분야와 자격증. 출처는 한성대 홈페이지의 트랙과 학과 안내이고 주소를 하나씩 붙였다.
// 안내에서 골라 옮긴 것이라 전체 목록이 아니다. 시행이 끝났거나 이름을 확인하지 못한 자격은 뺐다. 졸업생의 실제 진로 자료가 아니므로 예시 로드맵(data/peers.ts)과 섞어 보이지 않는다.
export interface Career {
  /** 졸업 뒤 진로로 안내된 직업이나 분야 */
  careers: string[];
  certs: string[];
  url: string;
  /** 자격증을 다른 쪽에서 옮겼으면 그 주소 */
  certUrl?: string;
  /** 개편하기 전 이름 */
  was?: string;
  note?: string;
}

/** 학교 안내를 확인한 날 */
export const CAREERS_AS_OF = "2026-12-29";

/** 트랙 id로 찾는다. 여기에 없는 트랙은 학교 안내에서 진출 분야를 찾지 못했다 */
export const CAREERS: Record<string, Career> = {
  영미문화콘텐츠트랙: { careers: ["중등 영어 교사", "통·번역자", "외국계 기업 사무원", "문화서비스업 종사자", "콘텐츠업계 기획/마케팅", "카피라이터"], certs: [], url: "https://www.hansung.ac.kr/HmnArt/5641/subview.do", was: "영미문학문화트랙 (2023년 5월 개편)" },
  영미언어정보트랙: { careers: ["번역가", "통역사", "해외영업원", "국제협력사무원", "영어교사", "무역사무원"], certs: ["무역영어", "관광통역안내사(영어)"], url: "https://www.hansung.ac.kr/HmnArt/5577/subview.do" },
  한국어교육트랙: { careers: ["한국어강사", "국어교사", "한국어연구원", "교재 및 교구개발자", "다문화언어지도사", "이러닝교수설계자"], certs: ["한국어교원 2급"], url: "https://www.hansung.ac.kr/HmnArt/5584/subview.do" },
  역사문화큐레이션트랙: { careers: ["학예연구사", "전시기획자", "문화상품기획자", "미술품감정평가사", "기록물관리사", "문화유산활용사업 기획자"], certs: ["박물관 및 미술관 학예사", "국내여행안내사", "관광통역안내사", "한국사능력검정시험 1급"], url: "https://www.hansung.ac.kr/HmnArt/5627/subview.do", was: "글로컬역사트랙 (2022학년도 개편)" },
  역사콘텐츠트랙: { careers: ["영상콘텐츠 기획전문가", "축제 및 이벤트 기획자", "테마파크 기획자", "디지털콘텐츠 기획자", "문화관광 해설가", "문화유산 디자이너"], certs: ["박물관 및 미술관 학예사", "국내여행안내사", "관광통역안내사", "한국사능력검정시험 1급"], url: "https://www.hansung.ac.kr/HmnArt/5634/subview.do", was: "역사문화콘텐츠트랙 (2022학년도 개편)" },
  지식정보문화트랙: { careers: ["국립도서관", "지방자치단체 및 교육청 도서관", "전문도서관", "학교도서관", "지방기록물관리기관", "데이터 개발 및 분석 기업"], certs: ["정사서 2급", "기록관리전문요원"], url: "https://www.hansung.ac.kr/HmnArt/5613/subview.do", was: "도서관정보문화트랙 (2023년 5월 개편)", note: "학교도서관은 교육대학원, 지방기록물관리기관은 기록관리 대학원과 연계할 때의 진로입니다. 기록관리전문요원은 대학원이나 교육원 과정이 필요합니다." },
  디지털인문정보학트랙: { careers: ["데이터 전문 사서", "디지털 큐레이터", "문화콘텐츠기획자", "디지털출판전문가", "정보관리전문가", "데이터 및 정보분석가"], certs: ["정사서 2급", "기록관리전문요원", "정보처리기사", "멀티미디어콘텐츠제작전문가", "국가공인데이터분석전문가"], url: "https://www.hansung.ac.kr/HmnArt/5620/subview.do", note: "기록관리전문요원은 기록관리 대학원이나 교육원 과정이 필요합니다." },
  동양화전공: { careers: ["작가", "동양화 화가", "일러스트레이터", "국가유산수리 기술자", "큐레이터(학예사)", "미술교사"], certs: ["국가유산수리기능자(모사공)", "컬러리스트"], url: "https://www.hansung.ac.kr/HmnArt/5648/subview.do", note: "국가유산수리는 학교 안내에 옛 이름인 문화재수리로 적혀 있습니다." },
  서양화전공: { careers: ["작가", "일러스트레이터", "컬러리스트", "큐레이터(학예사)", "서양화 이론가", "미술교사"], certs: ["학예사", "컬러리스트"], url: "https://www.hansung.ac.kr/HmnArt/5655/subview.do" },
  한국무용전공: { careers: ["전문무용수", "안무가", "예술강사", "문화예술지도자", "예술행정가", "문화예술기획자"], certs: ["한국무용 지도자 자격증", "문화예술교육사"], url: "https://www.hansung.ac.kr/HmnArt/5662/subview.do" },
  현대무용전공: { careers: ["전문무용수", "안무가", "예술강사", "문화예술지도자", "예술행정가", "문화예술기획자"], certs: ["현대무용 지도자 자격증", "문화예술교육사", "유아발레 자격증"], url: "https://www.hansung.ac.kr/HmnArt/5669/subview.do" },
  발레전공: { careers: ["전문무용수", "안무가", "예술강사", "문화예술지도자", "예술행정가", "문화예술기획자"], certs: ["발레 지도자 자격증", "유아발레 자격증", "문화예술교육사"], url: "https://www.hansung.ac.kr/HmnArt/5676/subview.do" },
  국제무역트랙: { careers: ["무역사무원", "해외영업원", "물류관리사", "관세사", "해외무역관", "글로벌소싱전문가"], certs: ["국제무역사", "무역영어", "관세사", "원산지관리사", "물류관리사"], url: "https://www.hansung.ac.kr/SclScn/5260/subview.do" },
  글로벌비즈니스트랙: { careers: ["국제마케팅관리자", "해외영업원", "국제경영기획", "전략기획담당자", "해외지사관리자", "투자분석가"], certs: ["유통관리사", "경영지도사", "외환관리사", "물류관리사", "FRM"], url: "https://www.hansung.ac.kr/SclScn/5267/subview.do" },
  "기업·경제분석트랙": { careers: ["은행", "증권회사", "자산운용사", "기업연구소", "지자체출연 연구기관", "리서치회사"], certs: ["공인회계사", "세무사", "관세사", "공인노무사", "보험계리사"], url: "https://www.hansung.ac.kr/SclScn/5274/subview.do" },
  경제금융투자트랙: { careers: ["재경직 공무원", "금융공기업 직원", "경제 데이터분석가", "재무분석가", "투자분석가", "펀드매니저"], certs: ["투자자산운용사", "재무위험관리사", "보험계리사", "손해사정사", "TESAT"], url: "https://www.hansung.ac.kr/SclScn/5281/subview.do", was: "금융·데이터분석트랙 (2023년 5월 개편)" },
  공공행정트랙: { careers: ["공무원(국가직, 지방직)", "공공기관", "공기업", "사회과학연구원"], certs: ["한국사능력검정시험", "정책분석평가사", "사회조사분석사", "컴퓨터 활용능력", "정보처리기사"], url: "https://www.hansung.ac.kr/SclScn/5295/subview.do", was: "공직진출트랙 (2022학년도 개편)" },
  "법&정책트랙": { careers: ["공무원(국가직, 지방직)", "공공기관", "공기업", "사회과학연구원", "법학전문대학원 진학", "행정사"], certs: ["행정사", "노무사", "한국사능력검정시험", "정책분석평가사", "사회조사분석사"], url: "https://www.hansung.ac.kr/SclScn/5303/subview.do" },
  부동산트랙: { careers: ["부동산자산운용사", "부동산신탁회사", "부동산컨설팅업체", "감정평가법인", "건설회사", "공인중개사"], certs: ["공인중개사", "감정평가사", "지적기사"], url: "https://www.hansung.ac.kr/SclScn/5313/subview.do", was: "부동산자산관리트랙 (2022학년도 개편)" },
  "스마트도시·교통계획트랙": { careers: ["도시계획가", "도시재생전문가", "교통계획 및 운영가", "GIS 지리정보 전문가", "부동산개발자", "스마트도시 기획자"], certs: ["도시계획기사", "공인중개사"], url: "https://www.hansung.ac.kr/SclScn/5321/subview.do", was: "스마트도시계획·환경비즈니스트랙 (2022학년도 개편)" },
  기업경영트랙: { careers: ["마케팅 관리자", "홍보 전문가", "인적자원관리자", "노무사", "유통관리자", "경영컨설턴트"], certs: ["경영지도사", "노무사", "소비자전문상담사", "컨벤션기획사", "SMAT(서비스경영자격)"], url: "https://www.hansung.ac.kr/SclScn/5328/subview.do" },
  비즈니스애널리틱스트랙: { careers: ["비즈니스 분석가", "마케팅 분석가", "공급망 분석가", "디지털 퍼포먼스 마케터", "디지털 비즈니스 기획자", "핀테크(FinTech) 기획자"], certs: ["데이터분석 준전문가", "데이터분석 전문가", "SQL 전문가", "빅데이터분석기사", "사회조사분석사"], url: "https://www.hansung.ac.kr/SclScn/5336/subview.do", was: "벤처경영트랙 (2025학년도 개편)" },
  "회계·재무경영트랙": { careers: ["회계담당자", "공인회계사", "세무사", "재무담당자", "신용평가사", "리스크관리자"], certs: ["회계사(CPA)", "세무사(CTA)", "재경관리사", "재무위험관리사(FRM)", "투자자산운용사"], url: "https://www.hansung.ac.kr/SclScn/5344/subview.do" },
  패션마케팅트랙: { careers: ["패션마케터", "패션머천다이저", "패션상품기획자", "브랜드 매니저", "바이어", "디지털 마케터"], certs: ["유통관리사", "샵마스터", "VMD", "빅데이터분석기사", "원가분석사"], url: "https://www.hansung.ac.kr/Design/5103/subview.do" },
  패션디자인트랙: { careers: ["패션디자이너", "테크니컬디자이너", "니트디자이너", "텍스타일디자이너", "한복디자이너", "모델리스트"], certs: ["컬러리스트산업기사", "VMD", "패션스타일리스트", "샵마스터", "유통관리사"], url: "https://www.hansung.ac.kr/Design/5110/subview.do" },
  패션크리에이티브디렉션트랙: { careers: ["패션 디렉터", "패션스타일리스트", "패션 에디터", "패션 광고/홍보기획자", "패션 포토그래퍼", "비주얼머천다이저"], certs: ["컬러리스트산업기사", "컴퓨터그래픽스운용기능사", "샵마스터", "GTQ", "ACA"], url: "https://www.hansung.ac.kr/Design/5117/subview.do" },
  미디어디자인트랙: { careers: ["UX/UI디자이너", "영상디자이너", "브랜딩디자이너", "그래픽디자이너", "AI디자이너", "앱 및 웹디자인 기획자"], certs: ["서비스/경험디자인 기사", "GTQ", "GTQi", "컴퓨터그래픽스운용기능사", "컬러리스트 기사"], url: "https://www.hansung.ac.kr/Design/5124/subview.do", was: "뉴미디어광고·커뮤니케이션디자인트랙 (2025학년도 개편)" },
  시각디자인트랙: { careers: ["그래픽디자이너", "브랜드디자이너", "패키지디자이너", "폰트 디자이너", "포토그래퍼", "아트상품디자이너"], certs: ["GTQ", "GTQi", "GTQid", "컴퓨터그래픽스운용기능사", "컬러리스트 기사"], url: "https://www.hansung.ac.kr/Design/5145/subview.do", was: "브랜드·패키지디자인트랙 (2025학년도 개편)" },
  "영상·애니메이션디자인트랙": { careers: ["2D·3D애니메이터", "캐릭터디자이너", "모션그래픽디자이너", "영상프로듀서", "방송디자이너", "VFX전문가"], certs: ["컴퓨터그래픽스 운용기능사", "방송통신기능사"], url: "https://www.hansung.ac.kr/Design/5131/subview.do" },
  "UX/UI디자인트랙": { careers: ["UX디자이너", "UI디자이너", "앱디자이너", "인터랙션디자이너", "서비스경험디자이너", "IT제품디자이너"], certs: ["서비스경험디자인기사", "제품디자인기사", "컬러리스트기사", "컴퓨터그래픽스운용기능사"], url: "https://www.hansung.ac.kr/Design/5173/subview.do" },
  인테리어디자인트랙: { careers: ["인테리어디자인회사 디자이너", "건설회사 주거공간 디자이너", "전시디자이너", "비주얼머천다이저", "경관조명디자이너", "가구코디네이터"], certs: ["실내건축산업기사", "실내건축기능사", "실내디자인자격시험(KOSID)", "컬러리스트산업기사", "전산응용건축제도기능사"], url: "https://www.hansung.ac.kr/Design/5159/subview.do" },
  "VMD·전시디자인트랙": { careers: ["백화점 VMD", "의류패션 VMD", "화장품브랜드 VMD", "전시기획", "조명디자이너", "방송국무대디자이너"], certs: ["비주얼머천다이징(VMD)", "실내건축산업기사", "실내건축기능사", "실내디자이너자격시험(KOSID)", "컬러리스트산업기사"], url: "https://www.hansung.ac.kr/Design/5152/subview.do" },
  게임그래픽디자인트랙: { careers: ["게임그래픽디자이너", "게임캐릭터오브젝트모델러", "일러스트레이터", "콘셉트아티스트", "게임기획자", "북아티스트"], certs: ["게임기획전문가", "게임그래픽전문가", "멀티미디어콘텐츠제작전문가", "컬러리스트기사", "시각디자인기사"], url: "https://www.hansung.ac.kr/Design/5166/subview.do" },
  뷰티디자인매니지먼트학과: { careers: ["헤어디자이너", "메이크업아티스트", "피부관리사", "네일아티스트", "화장품브랜드MD", "뷰티 강사"], certs: ["미용사(일반, 메이크업, 피부, 네일)", "맞춤형화장품조제관리사", "컬러리스트 산업기사"], url: "https://www.hansung.ac.kr/Design/5180/subview.do" },
  모바일소프트웨어트랙: { careers: ["스마트폰 소프트웨어 개발자", "무선 네트워크 소프트웨어 개발자", "임베디드시스템 소프트웨어 개발자", "IoT 소프트웨어 개발자", "앱·포털·게임 개발자", "모바일 금융·보안 소프트웨어 개발자"], certs: ["CCNA", "CCNP", "리눅스마스터", "모바일앱전문가(MAP)", "정보처리기사"], url: "https://www.hansung.ac.kr/Engineering/4887/subview.do" },
  빅데이터트랙: { careers: ["데이터베이스 개발자", "데이터베이스 관리자", "데이터 마이닝 개발자", "데이터 사이언티스트", "인공지능 SW 전문가"], certs: ["빅데이터분석기사", "SQL 개발자(SQLD)", "정보처리기사"], url: "https://www.hansung.ac.kr/Engineering/4894/subview.do" },
  "디지털콘텐츠·가상현실트랙": { careers: ["영상 기반 콘텐츠 제작자", "인터랙티브 콘텐츠 제작자", "VR·AR·MR 콘텐츠 개발자", "게임 프로그래밍 개발자", "컴퓨터 비전 소프트웨어 개발자", "게임 그래픽·애니메이션 제작자"], certs: ["멀티미디어콘텐츠제작전문가", "게임기획전문가", "게임그래픽전문가", "게임프로그래밍전문가", "정보처리기사"], url: "https://www.hansung.ac.kr/Engineering/4901/subview.do" },
  웹공학트랙: { careers: ["웹 프로그래머(프런트엔드·백엔드)", "포털·게임·공공서비스 서버 개발자", "네트워크·시스템 관리자", "클라우드 컴퓨팅", "데이터베이스 설계·개발자", "신사업 서비스 기획자"], certs: ["CCNA", "CCNP", "리눅스마스터", "정보보안기사", "정보처리기사"], url: "https://www.hansung.ac.kr/Engineering/4908/subview.do" },
  전자트랙: { careers: ["디지털 시스템·반도체 개발자", "임베디드시스템 개발자", "통신기기·가전기기 개발자", "드론·로봇·자율주행차 개발자", "통신사·전력회사", "연구소 연구원"], certs: ["전자기사", "전기기사", "정보통신기사", "무선설비기사", "임베디드기사"], url: "https://www.hansung.ac.kr/Engineering/4915/subview.do" },
  시스템반도체트랙: { careers: ["반도체 공학 기술자", "전자공학 기술자", "가전제품 개발자", "전자제어계측 기술자", "전기직·전산직 공무원", "전기·전자 국가 연구소 연구원"], certs: ["반도체커스텀레이아웃산업기사", "반도체장비유지보수기능사", "전자기사", "전기기사", "정보처리기사"], url: "https://www.hansung.ac.kr/Engineering/4922/subview.do", note: "반도체커스텀레이아웃산업기사는 학교 안내에 옛 이름인 반도체설계산업기사로 적혀 있습니다." },
  기계시스템디자인트랙: { careers: ["CAD·CAE 설계 엔지니어", "기계 시스템 개발자", "로봇·기계 시스템 연구원", "생산 공정 최적화 엔지니어", "스마트 제조·기계 설계 창업", "대학원 진학"], certs: ["기계설계산업기사"], url: "https://www.hansung.ac.kr/Engineering/4929/subview.do", was: "기계설계트랙 (2025학년도 개편)" },
  AI로봇융합트랙: { careers: ["지능형 로봇 설계자", "로봇 소프트웨어 개발자", "로봇 시스템 통합 엔지니어", "AI 기반 시스템 설계자", "로봇 비전·자동화 설비 엔지니어", "자율주행 로봇 연구원"], certs: ["Python 자격(PCAP·PCPP)", "Siemens PLC Certification", "Fanuc Robot Certification", "Google Data Analytics", "IBM Data Science"], url: "https://www.hansung.ac.kr/Engineering/4936/subview.do", was: "기계자동화트랙 (2025학년도 개편)", note: "자격증은 모두 해외나 민간 자격입니다. 지금도 시행하는지는 확인하지 않았습니다." },
  산업공학트랙: { careers: ["비즈니스 컨설턴트", "생산·운영 관리자", "품질관리 기술자", "물류센터 운영자", "산업안전관리자", "SAP ERP 컨설턴트"], certs: ["품질경영기사", "산업안전기사", "인간공학기사", "물류관리사", "ERP정보관리사"], url: "https://www.hansung.ac.kr/Engineering/4992/subview.do" },
  응용산업데이터공학트랙: { careers: ["데이터 사이언티스트", "머신러닝 엔지니어", "비즈니스 인텔리전스 전문가", "고객데이터 분석가", "산업 데이터 컨설턴트", "공급망 최적화 전문가"], certs: ["데이터분석 전문가(ADP)", "데이터분석 준전문가(ADsP)", "SAS Global Certification", "SAP Global Certification"], url: "https://www.hansung.ac.kr/Engineering/5020/subview.do", was: "지능형제조시스템트랙 (2025학년도 개편)" },
  문학문화콘텐츠학과: { careers: ["시나리오·방송·웹소설 작가", "기자·평론가", "영상물 기획·제작 PD", "콘텐츠 마케터", "웹콘텐츠·게임 기획자", "축제·컨벤션 기획자"], certs: [], url: "https://www.hansung.ac.kr/CreCon/2768/subview.do" },
  AI응용학과: { careers: ["AI 시스템 분야", "ICT 기술 융합 분야", "데이터분석 과학 분야", "AI 관련 IT 솔루션 분야"], certs: [], url: "https://www.hansung.ac.kr/CreCon/2777/subview.do" },
  융합보안학과: { careers: ["공공기관·금융·IT 기업 정보보호 부서", "정보보호 전문 기업", "정부 기관", "정부출연 연구소", "국가공인 인증기관"], certs: ["정보처리기사"], url: "https://www.hansung.ac.kr/CreCon/2787/subview.do", certUrl: "https://www.hansung.ac.kr/CreCon/2791/subview.do", note: "자격증은 졸업요건을 채우는 방법의 하나로 안내된 것입니다." },
  미래모빌리티학과: { careers: ["자동차·자동차 부품 기업", "도심형 에어 모빌리티 기업", "드론·로봇 기업", "통신사", "국방·항공우주·조선 기업", "연구소·대학원·공무원"], certs: [], url: "https://www.hansung.ac.kr/CreCon/2796/subview.do" },
  창업트랙: { careers: ["AI 기반 스타트업 창업자", "디지털서비스·플랫폼 창업자", "사업기획자", "신사업개발 전문가", "기술사업화 전문가", "투자심사역(AC·VC)"], certs: [], url: "https://www.hansung.ac.kr/CreCon/7498/subview.do" },
  한국언어문화교육학과: { careers: ["국내외 한국어교육기관", "국내외 공공기관", "해외진출 기업체", "한국어교육 콘텐츠 기획·개발", "문화 산업·통번역 회사", "대학원 진학"], certs: [], url: "https://www.hansung.ac.kr/global/1511/subview.do" },
  글로벌K비즈니스학과: { careers: ["경영기획", "해외영업·해외지사 관리", "국제무역 전문가", "마케팅 전문가", "MICE 전문가", "전자상거래 전문가"], certs: [], url: "https://www.hansung.ac.kr/global/1516/subview.do" },
  영상엔터테인먼트학과: { careers: ["영화감독·프로듀서", "영상 편집자·촬영 감독", "애니메이터·VFX 아티스트", "게임 디자이너", "연기자·가수·모델", "1인 크리에이터·라이브커머스 쇼호스트"], certs: [], url: "https://www.hansung.ac.kr/global/1521/subview.do" },
  패션뷰티크리에이션학과: { careers: ["메이크업아티스트", "헤어디자이너", "뷰티 크리에이터", "패션디자이너", "패션머천다이저(MD)", "비주얼 머천다이저(VMD)"], certs: [], url: "https://www.hansung.ac.kr/global/1526/subview.do" },
  SW융합학과: { careers: ["SW 융합 개발", "인공지능 소프트웨어", "정보 보안 소프트웨어"], certs: [], url: "https://www.hansung.ac.kr/global/1531/subview.do" },
  글로벌벤처창업학과: { careers: ["스타트업 창업가", "스타트업·벤처 기업 경영자", "글로벌 비즈니스 컨설턴트", "사회적 기업·ESG 전문가", "국제기구·글로벌 기업 전문가"], certs: [], url: "https://www.hansung.ac.kr/global/6807/subview.do" },
  융합행정학과: { careers: ["기획·관리 전문가", "공공데이터 전문가", "융합행정 전문가"], certs: ["행정사", "정책분석평가사 2급", "사회조사분석사 2급", "정보처리기사", "컴퓨터활용능력 2급"], url: "https://www.hansung.ac.kr/futureplus/731/subview.do", certUrl: "https://www.hansung.ac.kr/futureplus/721/subview.do", note: "자격증은 졸업요건으로 인정되는 자격입니다. 법학사는 자격증 대신 졸업논문이 필요합니다." },
  호텔외식경영학과: { careers: ["외식경영전문가", "호텔외식 전문 컨설턴트", "조리장(셰프)", "외식창업"], certs: [], url: "https://www.hansung.ac.kr/futureplus/734/subview.do" },
  뷰티디자인학과: { careers: ["헤어·메이크업·네일 디자인 전문가", "에스테티션", "뷰티 전공 교강사", "뷰티고등학교 교사", "뷰티학원 강사", "뷰티교육컨설턴트"], certs: ["미용사종합면허"], url: "https://www.hansung.ac.kr/futureplus/737/subview.do", note: "미용사종합면허는 졸업할 때 취득한다고 안내된 면허입니다." },
  비즈니스컨설팅학과: { careers: ["경영컨설턴트", "경영진단전문가", "전략기획전문가"], certs: ["SAP 국제공인자격증", "사회조사분석사 2급", "경영지도사", "기술지도사", "CMC"], url: "https://www.hansung.ac.kr/futureplus/740/subview.do", certUrl: "https://www.hansung.ac.kr/futureplus/721/subview.do", note: "자격증은 졸업요건으로 인정되는 자격입니다." },
  ICT융합디자인학과: { careers: ["시각·편집·그래픽 디자이너", "패키지·캐릭터 디자이너", "영상·모션그래픽 디자이너", "웹·UX/UI 디자이너", "UX 기획자", "광고·브랜드 기획자"], certs: [], url: "https://www.hansung.ac.kr/futureplus/743/subview.do" },
  "AI·소프트웨어학과": { careers: ["AI 실무 활용 전문가", "소프트웨어 개발자", "AI 융합 프로젝트 전문가"], certs: ["정보처리기사", "정보보안기사", "빅데이터분석기사", "데이터분석 준전문가(ADsP)", "SQL 개발자(SQLD)"], url: "https://www.hansung.ac.kr/futureplus/746/subview.do" },
  "뷰티매니지먼트학과(계약학과)": { careers: ["헤어디자이너", "메이크업아티스트", "피부관리사", "네일아티스트", "뷰티디렉터", "화장품 브랜드MD"], certs: [], url: "https://www.hansung.ac.kr/futureplus/749/subview.do" },
  "디지털콘텐츠디자인학과(계약학과)": { careers: ["애니메이션 기획·제작·연출", "VFX 아티스트", "방송·영화 콘텐츠 제작", "게임 콘텐츠 제작", "VR·AR 콘텐츠 기획", "광고 영상·디지털 마케팅 콘텐츠 제작"], certs: [], url: "https://www.hansung.ac.kr/futureplus/754/subview.do" },
  "인테리어디자인학과(계약학과)": { careers: ["인테리어 디자이너", "전시·공공 디자이너"], certs: ["실내건축기사", "CAD실무능력평가", "GTQ(그래픽기술자격)", "VMD자격증", "사회조사분석사"], url: "https://www.hansung.ac.kr/futureplus/762/subview.do", certUrl: "https://www.hansung.ac.kr/pdfView/futureplus/2/2/fileDownload.do", note: "진출 분야는 교과목로드맵의 인력양성유형에서 옮겼습니다." },
  "스마트제조혁신컨설팅학과(계약학과)": { careers: ["스마트팩토리 시스템 컨설팅", "스마트팩토리 설계", "스마트팩토리 운영"], certs: [], url: "https://www.hansung.ac.kr/futureplus/767/subview.do", note: "진출 분야는 교과목로드맵의 인력양성유형에서 옮겼습니다." },
};
