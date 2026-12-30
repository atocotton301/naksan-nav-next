// 2024학년도부터 교양필수가 아닌 과목. 19~23학번이 그 전에 들었으면 선택필수교양의 배분이수 영역 학점으로 인정된다.
// 근거: 2026학년도 2학기 「수강신청 안내 및 학업이수가이드」 17쪽 「교양필수 과목 중 디자인 씽킹, 삶과 꿈, 상상력이노베이터와 글로벌 시민의식 및 사회봉사 과목군의 배분이수 인정 현황」.
import { normName } from "./hansung";

export interface Retired {
  name: string;
  /** 졸업요건의 선택필수교양 분야 */
  area: string;
  /** 교양필수이던 학년도 */
  from: number;
  to: number;
}
const of = (area: string, from: number, to: number, names: string[]): Retired[] => names.map((name) => ({ name, area, from, to }));

export const RETIRED: Retired[] = [
  ...of("융합적 상상력", 2019, 2023, ["디자인씽킹", "디자인 Thinking"]),
  ...of("인문학적 상상력", 2019, 2023, ["삶과 꿈"]),
  ...of("융합적 상상력", 2017, 2019, ["상상력이노베이터"]),
  ...of("사회과학적 상상력", 2020, 2023, ["글로벌 이슈와 시민의식", "세계화와 세계시민", "글로벌 시대의 젠더와 정의", "글로벌 협력과 국제활동", "다문화 여행과 세계시민성", "국제사회와 인도주의"]),
  ...of("융합적 상상력", 2020, 2023, ["문화다양성 공간탐방과 디지털 노마드"]),
  ...of("인문학적 상상력", 2020, 2023, ["호모 미그란스: 이주하는 인간", "문화다양성과 문화 간 대화", "세계시민을 위한 세계문학"]),
  ...of("예술과 스포츠", 2020, 2023, ["사회봉사Ⅰ", "사회봉사Ⅱ", "사회봉사"]),
];
const key = (name: string) => normName(name).replace(/[:：,·]/g, "").toLowerCase();
const BY_NAME = new Map(RETIRED.map((r) => [key(r.name), r]));

/** 그 학번이 그해에 들은 교양필수가 인정되는 분야. 들은 해를 모르면 이름만 본다 */
export function retiredArea(name: string, entryYear: number, year?: number): string | undefined {
  if (entryYear < 2019 || entryYear > 2023) return undefined;
  const hit = BY_NAME.get(key(name));
  return hit && (year === undefined || (year >= hit.from && year <= hit.to)) ? hit.area : undefined;
}
