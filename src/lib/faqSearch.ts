// 질의응답 찾기. 질문을 낱말로 나눠 미리 적어 둔 답에서 찾는다. AI를 쓰지 않는다.
import { FAQ, type Faq } from "../data/faq";

const flat = (s: string) => s.toLowerCase().replace(/[^0-9a-z가-힣]/g, "");
/** 어느 질문에나 있는 말이라 찾는 데 도움이 되지 않는다 */
const COMMON = /^(왜|어떻게|어디|어디서|어디에|무엇|뭐|뭔가요|뭐예요|언제|안|못|좀|제가|나는|내|이거|그거|하나요|되나요|있나요|없나요|인가요|하는법|방법|해요|돼요|하려면|싶어요|알려줘|알려주세요|수|것|거|과목|학기)$/;
/** 말끝을 떼며 맞춰 본다: 「재수강한」은 「재수강」까지 줄여 찾는다 */
const MIN = 2;

const INDEX = FAQ.map((f) => ({ f, q: flat(f.q), w: flat(f.w), a: flat(f.a) }));

export function searchFaq(query: string): Faq[] {
  const words = query.split(/[\s,.?!·]+/).map(flat).filter(Boolean);
  const keys = words.filter((w) => !COMMON.test(w));
  const used = (keys.length ? keys : words).filter((w) => w.length >= MIN || /^[a-z0-9]$/.test(w));
  if (!used.length) return [];
  const scored = INDEX.map(({ f, q, w, a }) => {
    let score = 0;
    let hit = 0;
    for (const word of used) {
      for (let n = word.length; n >= Math.min(MIN, word.length); n--) {
        const part = word.slice(0, n);
        const at = q.includes(part) ? 4 : w.includes(part) ? 3 : a.includes(part) ? 1 : 0;
        if (!at) continue;
        // 길게 맞을수록, 낱말이 덜 잘릴수록 높다
        score += at * n * (0.5 + n / word.length / 2);
        hit += 1;
        break;
      }
    }
    return { f, score: score * (hit / used.length) };
  });
  const top = Math.max(...scored.map((s) => s.score));
  // 답의 글에서 짧은 말 하나만 겹친 것은 찾은 것으로 보지 않는다
  if (top < 4) return [];
  return scored.filter((s) => s.score >= Math.max(3, top * 0.35)).sort((x, y) => y.score - x.score).slice(0, 6).map((s) => s.f);
}
