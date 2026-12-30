// 자동 설계 점검을 넷으로 나눠 동시에 돌리고 결과를 모은다. 하나라도 실패하면 실패로 끝난다.
import { spawn } from "node:child_process";
const run = (part) =>
  new Promise((done) => {
    const p = spawn(process.execPath, [process.argv[2]], { env: { ...process.env, PART: part } });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => done({ part, code, out }));
  });
const parts = await Promise.all(["1,3", "2", "4,5", "6,7"].map(run));
for (const p of parts) console.log(p.out);
const bad = parts.filter((p) => p.code !== 0);
console.log(bad.length ? `실패한 묶음: ${bad.map((p) => p.part).join(" / ")}` : "네 묶음 모두 통과");
process.exitCode = bad.length ? 1 : 0;
