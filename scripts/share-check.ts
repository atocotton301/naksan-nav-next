// 로드맵 공유 형식과 예시 로드맵, 트랙별 진출 분야 자료, 커뮤니티 서버의 트랙 목록 점검. 실행: npm run check:share
import { readFileSync } from "node:fs";
import { CAREERS } from "../src/data/careers";
import { PEER_NONE } from "../src/data/peers";
import { PEERS } from "../src/lib/peers";
import { decodeShare, encodeShare, pairRoads, roadOfShare, viewOfShare } from "../src/lib/share";
import { applyRequirementVersion, REQ, withRequirement } from "../src/lib/requirements";
import { idsOf } from "../src/lib/termPlan";
import { scheduleIssues } from "../src/lib/termRules";
import { TRACKS, trackOf } from "../src/state/store";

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
  const view = viewOfShare(p);
  const placed = view.plans.reduce((n, t) => n + idsOf(t).length, 0);
  const found = p.plans.reduce((n, _, i) => n + view.coursesOf(i).length, 0);
  if (placed !== found) fail(`${p.id} 모르는 과목 ${placed - found}개`);
  const road = roadOfShare(p);
  if (road.lackCount || road.split.lack) fail(`${p.id} 졸업요건 미충족 ${road.lackCount}건`);
  withRequirement(2000 + p.entry, () => {
    // 지난 일정도 규정에 맞는지 보려고 1-1에 있는 것으로 둔다
    for (const x of scheduleIssues({ ...view, current: 0 })) fail(`${p.id} ${x.text}`);
    p.plans.forEach((_, i) => {
      if (view.loadOf(i) > view.capOf(i)) fail(`${p.id} ${view.labelOf(i)} 한도를 넘음`);
      if (view.mainOf(i).some((c) => c.term && c.term !== view.calOf(i).term)) fail(`${p.id} ${view.labelOf(i)} 열리지 않는 과목`);
    });
  });
  const pair = pairRoads(road, road);
  if (pair.onlyMine.length || pair.onlyTheirs.length) fail(`${p.id} 자기와 비교했는데 다름`);
}
if (JSON.stringify(REQ) !== before) fail("다른 학번으로 센 뒤 졸업요건 기준이 되돌아오지 않음");
for (const junk of ["", "x", "!!!", "W10", btoa("[1]"), btoa(JSON.stringify([1, 25, "no-such-track", null, 0, 4050, ["0"], [], "", ""])), "A".repeat(9000)]) if (decodeShare(junk)) fail(`엉뚱한 주소를 받아들임: ${junk.slice(0, 20)}`);
// 트랙마다 예시가 두 개 이상이거나 없는 까닭이 있어야 하고, 진출 분야는 학교 주소가 붙어 있어야 한다
for (const { track } of TRACKS) {
  const n = PEERS.filter((p) => p.track1 === track.id || p.track2 === track.id).length;
  if (track.id in PEER_NONE ? n > 0 : n < 2) fail(`${track.id} 예시 ${n}개`);
}
for (const [id, c] of Object.entries(CAREERS)) {
  if (!trackOf(id)) fail(`진출 분야에 모르는 트랙: ${id}`);
  if (!c.careers.length || new Set(c.careers).size !== c.careers.length || new Set(c.certs).size !== c.certs.length) fail(`${id} 진출 분야가 비었거나 겹침`);
  if ([c.url, c.certUrl ?? c.url].some((url) => !url.startsWith("https://www.hansung.ac.kr/"))) fail(`${id} 학교 주소가 아님`);
}
// 서버에 없는 트랙의 학생은 커뮤니티에 글을 올리지 못한다
const sql = readFileSync("server/talk.sql", "utf8");
const served = new Set([.../function talk\.is_track[^]*?\$\$([^]*?)\$\$/.exec(sql)![1]!.matchAll(/'([^']+)'/g)].map((m) => m[1]!));
for (const { track } of TRACKS) {
  if (!served.delete(track.id)) fail(`server/talk.sql에 없는 트랙: ${track.id}`);
  // 창구의 열쇠와 글의 id에 쓰는 글자가 이름에 있으면 다른 창구와 섞인다
  if (/[+:<>"\s]/.test(track.id) || track.id.length > 40 || track.id === "all") fail(`창구의 이름으로 쓸 수 없는 트랙: ${track.id}`);
}
for (const id of served) fail(`server/talk.sql에만 있는 트랙: ${id}`);
const noCareer = TRACKS.filter((r) => !(r.track.id in CAREERS)).map((r) => r.track.id);
console.log(`예시 없는 트랙 ${Object.keys(PEER_NONE).length}개 · 진출 분야를 찾지 못한 트랙: ${noCareer.join(", ") || "없음"}`);
console.log(`예시 ${PEERS.length}개 · 가장 긴 공유 주소 ${longest}자 · 문제 ${bad}건`);
process.exit(bad ? 1 : 0);
