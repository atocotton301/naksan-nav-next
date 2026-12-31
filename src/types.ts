/** 교과 계열. 같은 계열의 트랙은 데모용 샘플 교육과정을 공유한다. */
export type Family =
  | "ai"
  | "cs"
  | "security"
  | "design"
  | "media"
  | "fashion"
  | "beauty"
  | "business"
  | "econ"
  | "public"
  | "humanities"
  | "fineart"
  | "dance"
  | "engineering"
  | "industrial";

export interface Track {
  id: string;
  name: string;
  family: Family;
  room: string;
  phone: string;
  note?: string;
  /** 아직 신입생을 받지 않는 신설 학과 등 */
  disabled?: boolean;
}

/** 학부 또는 학과 */
export interface Unit {
  name: string;
  note?: string;
  tracks: Track[];
}

export interface College {
  name: string;
  en: string;
  note?: string;
  units: Unit[];
}

export interface TrackRef {
  college: string;
  unit: string;
  track: Track;
}

/** 신입생을 뽑는 모집단위 (data/entries.ts). 이 안에서 제1트랙을 고른다 */
export interface EntryUnit {
  id: string;
  /** 그 학번이 입학할 때의 이름 */
  name: string;
  /** 이름 아래의 작은 글 */
  note?: string;
  /** 제1트랙으로 고를 수 있는 트랙 */
  refs: TrackRef[];
}

export type Category = "전공기초" | "전공필수" | "전공선택" | "필수교양" | "선택필수교양" | "일반선택";

export interface Course {
  id: string;
  name: string;
  category: Category;
  credits: number;
  /** 권장 학년. 교양·일반선택은 0(전 학년) */
  grade: number;
  /** 개설 학기. 없으면 매 학기 개설(교양·일반선택) */
  term?: 1 | 2;
  /** official: 학과 공식 교육과정 · book: 수강신청책자 개설 과목 · sample: 데모 샘플 · own: 학생이 직접 적은 과목 */
  source?: "official" | "book" | "sample" | "transcript" | "own";
  code?: string;
  /** 2026학년도에 실제로 분반이 열린 과목 */
  open?: boolean;
  tags: string[];
  /** 전공 과목이 몇 번째 트랙 소속인지 */
  trackSlot?: 1 | 2;
  /** 필수교양 그룹 또는 선택필수교양 분야 */
  group?: string;
  /** 제1트랙을 정하기 전에 듣는 전공기초. 이 과목을 전공기초로 두는 후보 트랙의 이름이다 */
  forTracks?: string[];
  /** 신청하고 승인받아야 듣는 학교 공통 과목 (data/common2026.ts). 추천과 자동 설계는 고르지 않는다 */
  apply?: true;
}

export type AdmissionKind = "신입학" | "일반편입" | "학사편입" | "미래플러스" | "대학원" | "평생교육";

export interface Admission {
  kind: AdmissionKind;
  /** 편입한 학년 */
  transferGrade?: 2 | 3 | 4;
}

export interface Student {
  /** 편입생에게만 있다. 신입학이면 없다 */
  admission?: Admission;
  /** 제2트랙을 부전공으로 듣는지 (융합전공Ⅱ). 고를 수 있는 학생인지는 data/entries의 minorOf가 본다 */
  minor?: boolean;
  studentId: string;
  entryYear: number;
  /** 1학년은 학부로 입학해서 아직 없을 수 있다. 그때는 entry가 있고 track2도 없다 */
  track1?: TrackRef;
  track2?: TrackRef;
  /** 입학한 학부. 트랙을 정하지 않고 시작한 학생에게만 있고 트랙을 정한 뒤에도 남는다 */
  entry?: EntryUnit;
  interests: string[];
}

export interface SemesterPlan {
  courseIds: string[];
  activityIds: string[];
}

export type Mood = "happy" | "normal" | "sad";
