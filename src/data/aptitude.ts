// 고용24(고용노동부와 한국고용정보원)의 무료 직업적성검사. 앱은 주소와 안내만 보이고 결과는 받지도 계산에 쓰지도 않는다.
// 문항 수와 시간은 검사 안내 창에 적힌 것이고 무료라는 것은 work.go.kr의 직업심리검사 안내(「모든 검사는 무료로 제공」)에 있다.

export const APTITUDE = {
  name: "성인용 직업적성검사",
  /** 대학생이 볼 수 있는 적성 검사만 걸러 둔 목록. 이 검사가 맨 위에 있다 */
  listUrl: "https://www.work24.go.kr/wk/r/c/1000/jobPsyExamList.do?psisTrgtSevl=4&psisMsrmVlcf=2",
  infoUrl: "https://www.work.go.kr/consltJobCarpa/jobPsyExamNew/popup/adult/popExamAnne.do?tabId=aduNew&tabIdx=detail&popNo=7",
  minutes: 80,
  who: "만 18세 이상",
  /** 적성요인과 문항 수 */
  factors: [
    ["언어력", 43],
    ["수리력", 26],
    ["추리력", 27],
    ["공간지각력", 25],
    ["사물지각력", 30],
    ["상황판단력", 45],
    ["기계능력", 15],
    ["집중력", 45],
    ["색채지각력", 20],
    ["문제해결능력", 13],
    ["사고유창력", 2],
  ] as [string, number][],
  asOf: "2026-12-30",
};
