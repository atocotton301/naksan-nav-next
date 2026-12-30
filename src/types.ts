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
}

export type AdmissionKind = "신입학" | "일반편입" | "학사편입" | "미래플러스" | "대학원" | "평생교육";

export interface Admission {
  kind: AdmissionKind;
  /** 일반편입 학년 (2 또는 3) */
  transferGrade?: 2 | 3;
}

export interface Student {
  admission?: Admission;
  studentId: string;
  entryYear: number;
  track1: TrackRef;
  track2?: TrackRef;
  interests: string[];
}

export interface SemesterPlan {
  courseIds: string[];
  activityIds: string[];
}

export type Mood = "happy" | "normal" | "sad";
