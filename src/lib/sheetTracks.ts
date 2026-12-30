// 성적 PDF로 트랙을 짐작한다. PDF에는 「현재 : 제1트랙」만 있고 트랙 이름이 없어서 그 과목들이 어느 트랙의 교육과정에 있는지를 센다.
// 짐작일 뿐이라 시작 화면에서 미리 골라 두거나 내 정보와 다를 때 알리는 데만 쓴다. 정하는 것은 학생이다.
import { majorCourses } from "../data/curriculum";
import { FREE_ENTRY, ONLY_TRACK2 } from "../data/entries";
import { normName } from "../data/hansung";
import type { TrackRef } from "../types";
import type { GradeSheet } from "./gradePdf";

export interface TrackGuess {
  ref: TrackRef;
  /** PDF에서 그 트랙으로 센 전공 과목 수와 그 가운데 교육과정에서 찾은 수 */
  of: number;
  hit: number;
}

const namesOf = new Map<string, Set<string>>();
/** 그 트랙의 전공 과목 이름. 개설 자료가 없어 채워 둔 예시 과목은 뺀다 */
const names = (ref: TrackRef) => {
  const had = namesOf.get(ref.track.id);
  if (had) return had;
  const made = new Set(majorCourses(ref, 1).filter((c) => c.source !== "sample").map((c) => normName(c.name)));
  namesOf.set(ref.track.id, made);
  return made;
};

/** 두 트랙을 함께 짐작한다. 둘이 같은 트랙으로 나오면 지금은 없어진 트랙의 과목이 한 곳에 모인 것이라 둘 다 답하지 않는다 */
export function guessTracks(sheet: GradeSheet, refs: TrackRef[]): [TrackGuess | null, TrackGuess | null] {
  const [one, two] = [guessTrack(sheet, 1, refs), guessTrack(sheet, 2, refs)];
  return one && two && one.ref.track.id === two.ref.track.id ? [null, null] : [one, two];
}

/** slot으로 센 전공 과목이 가장 많이 있는 트랙. 두 과목 이상이고 절반 이상이고 다음 트랙보다 많을 때만 답한다 */
export function guessTrack(sheet: GradeSheet, slot: 1 | 2, refs: TrackRef[]): TrackGuess | null {
  const rows = [...new Set(sheet.terms.flatMap((t) => t.rows).filter((r) => r.slot === slot).map((r) => normName(r.name)))];
  if (rows.length < 2) return null;
  const list = refs
    .filter((r) => r.track.name !== FREE_ENTRY && (slot === 2 || r.track.id !== ONLY_TRACK2))
    .map((ref) => ({ ref, of: rows.length, hit: rows.filter((n) => names(ref).has(n)).length }))
    .sort((a, b) => b.hit - a.hit);
  const [best, next] = list;
  return best && best.hit >= 2 && best.hit * 2 >= rows.length && best.hit > (next?.hit ?? 0) ? best : null;
}
