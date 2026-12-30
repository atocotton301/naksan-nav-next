// 학생이 적은 글을 저장하거나 올리기 전에 다듬는 함수. 커뮤니티(lib/talk)와 포트폴리오(lib/folio)가 같이 쓴다.

/** 보이지 않는 글자. 빈 제목으로 올라가거나 글의 방향을 뒤집거나 번호를 숨겨 적지 못하게 뺀다 (이모지를 잇는 글자는 둔다) */
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufeff\uffa0]/g;
export const clean = (text: string) => text.replace(HIDDEN, "");
/** 이모지를 잇거나 꾸미는 글자. 혼자서는 보이지 않아서 앞에 붙은 것은 떼고, 번호를 찾을 때는 모두 뗀다 */
const JOINERS = "\\u034f\\u200d\\u20e3\\ufe00-\\ufe0f\\u{e0000}-\\u{e0fff}";
export const bare = (text: string) => clean(text).replace(new RegExp(`[${JOINERS}]`, "gu"), "");
const LEAD = new RegExp(`^[\\s${JOINERS}]+`, "u");
const clip = (text: string, max: number) => [...text].slice(0, max).join("");
/** 한 줄로 */
export const line = (text: string, max: number) => clip(clean(text).replace(LEAD, "").replace(/\s+/g, " ").trim(), max);
/** 줄바꿈을 살려서 */
export const para = (text: string, max: number) => clip(clean(text).replace(LEAD, "").replace(/\r/g, "").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim(), max);

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** 링크로 걸어도 되는 주소면 다듬은 주소, 아니면 null. https만 받고 주소에 아이디를 넣은 것은 받지 않는다 */
export function safeLink(text: string, max = 200): string | null {
  const t = clean(text).trim();
  if (!t) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`);
    if (url.protocol !== "https:" || url.username || url.password || !/\.[a-z0-9-]{2,}$/i.test(url.hostname)) return null;
    return url.href.length <= max ? url.href : null;
  } catch {
    return null;
  }
}
/** 링크에 적는 글. 어디로 가는지 알 수 있게 주소의 앞부분을 보인다 */
export const hostOf = (link: string) => new URL(link).hostname.replace(/^www\./, "");
