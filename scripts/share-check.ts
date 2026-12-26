// 로드맵 공유 형식과 예시 로드맵 점검. 실행: npm run check:share
import { PEERS } from "../src/lib/peers";
import { decodeShare, encodeShare, pairRoads, roadOfShare, viewOfShare } from "../src/lib/share";
import { REQ, applyRequirementVersion } from "../src/lib/requirements";

let bad = 0;
const fail = (why: string) => {
  bad++;
  console.log(`문제: ${why}`);
};
applyRequirementVersion(2025);
const before = JSON.stringify(REQ);
let longest = 0;
for (const p of PEERS) {
  const code = encodeShare({ ...p, name: "가나다라마바사아자차카타", note: "한".repeat(80) });
  longest = Math.max(longest, code.length);
  const back = decodeShare(code);
  if (!back) fail(`${p.id} 되돌리지 못함`);
  else if (JSON.stringify(back.plans) !== JSON.stringify(p.plans)) fail(`${p.id} 과목이 달라짐`);
  const placed = viewOfShare(p).plans.reduce((n, t) => n + t.courseIds.length, 0);
  const found = p.plans.reduce((n, _, i) => n + viewOfShare(p).coursesOf(i).length, 0);
  if (placed !== found) fail(`${p.id} 모르는 과목 ${placed - found}개`);
  const road = roadOfShare(p);
  if (road.lackCount || road.split.lack) fail(`${p.id} 졸업요건 미충족 ${road.lackCount}건`);
  const pair = pairRoads(road, road);
  if (pair.onlyMine.length || pair.onlyTheirs.length) fail(`${p.id} 자기와 비교했는데 다름`);
}
if (JSON.stringify(REQ) !== before) fail("다른 학번으로 센 뒤 졸업요건 기준이 되돌아오지 않음");
for (const junk of ["", "x", "!!!", "W10", btoa("[1]"), btoa(JSON.stringify([1, 25, "no-such-track", null, 0, 4050, ["0"], [], "", ""])), "A".repeat(9000)]) if (decodeShare(junk)) fail(`엉뚱한 주소를 받아들임: ${junk.slice(0, 20)}`);
console.log(`예시 ${PEERS.length}개 · 가장 긴 공유 주소 ${longest}자 · 문제 ${bad}건`);
process.exit(bad ? 1 : 0);
