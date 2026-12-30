// 커뮤니티 서버(Supabase)를 부르는 곳. 서버의 표와 규칙은 server/talk.sql에 있다.
// 주소가 비어 있으면 서버 없이 돈다. 그때 글은 쓴 기기에만 저장된다 (lib/talk).

/**
 * 프로젝트의 주소와 공개 키. 공개 키(sb_publishable_…)는 브라우저에 실으라고 만든 키라서 저장소에 두어도 된다.
 * 비밀 키(sb_secret_…)와 DB 비밀번호는 여기에 넣지 않는다.
 */
const PROJECT = { url: "", key: "" };

const url: string = import.meta.env?.VITE_TALK_URL ?? PROJECT.url;
const key: string = import.meta.env?.VITE_TALK_KEY ?? PROJECT.key;

export const HAS_SERVER = url !== "";

const WHY: Record<string, string> = {
  TALK_BAD: "모양이 맞지 않아 처리하지 못했습니다.",
  TALK_PRIVATE: "이메일, 전화번호, 학번처럼 보이는 글자가 있어 올릴 수 없습니다.",
  TALK_BUSY: "10분 동안 올릴 수 있는 수를 넘었습니다. 잠시 뒤 다시 올릴 수 있습니다.",
  TALK_GONE: "이미 지워진 글입니다.",
  TALK_FULL: "저장할 자리가 차서 더 올릴 수 없습니다.",
};

export type Got = { value: unknown } | { why: string };

/** 서버의 함수 하나를 부른다. 안 되면 화면에 적을 이유를 돌려준다 */
export async function call(name: string, args: Record<string, unknown>): Promise<Got> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 12000);
  try {
    const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: key, "content-type": "application/json" },
      body: JSON.stringify(args),
      signal: stop.signal,
    });
    const text = await res.text();
    const value = text ? (JSON.parse(text) as unknown) : null;
    if (res.ok) return { value };
    const code = (value as { message?: unknown } | null)?.message;
    return { why: (typeof code === "string" && WHY[code]) || "커뮤니티 서버에 문제가 있습니다. 잠시 뒤 다시 시도할 수 있습니다." };
  } catch {
    return { why: navigator.onLine === false ? "인터넷에 연결되어 있지 않습니다." : "커뮤니티 서버에서 답이 없습니다. 잠시 뒤 다시 시도할 수 있습니다." };
  } finally {
    clearTimeout(timer);
  }
}
