// 트랙 커뮤니티의 글과 저장. 서버가 없어서 이 기기의 localStorage에만 둔다.
// 읽고 쓰는 곳은 이 파일 하나다. 서버를 붙일 때는 아래 「저장」의 read와 commit, 동작 여섯 개만 바꾸면 화면은 그대로 쓴다.
import { useSyncExternalStore } from "react";
import { majorCourses } from "../data/curriculum";
import { normName } from "../data/hansung";
import { trackOf } from "../state/store";
import type { Course, TrackRef } from "../types";
import { decodeShare } from "./share";

export type Kind = "review" | "ask";
export const KIND_LABEL: Record<Kind, string> = { review: "후기", ask: "질문" };

/** 글쓴이. 이름과 학번 전체는 받지 않는다 */
export interface Writer {
  nick: string;
  /** 입학년도 두 자리 */
  entry: number;
  /** 제1트랙과 제2트랙의 id */
  tracks: [string, string | null];
}
export interface Reply extends Writer {
  id: string;
  body: string;
  /** 쓴 때. 예시에는 날짜를 지어내지 않으므로 null이다 */
  at: number | null;
}
export interface Post extends Reply {
  room: string;
  kind: Kind;
  /** 후기에 고른 과목의 이름. 같은 과목이라도 트랙마다 id가 달라서 이름으로 둔다 */
  course?: string;
  title: string;
  /** 붙인 로드맵의 공유 코드 (lib/share) */
  road?: string;
  replies: Reply[];
  /** 예시 글 (data/talkSamples) */
  sample?: boolean;
}

export const LIMIT = { nick: 12, title: 40, body: 600, reply: 300 };
const MAX_POSTS = 200;
const MAX_REPLIES = 600;

/* ───────── 창구 ───────── */

export interface Room {
  /** 주소에 쓰는 이름. #/talk/1 */
  slot: "1" | "2" | "both";
  key: string;
  label: string;
  refs: TrackRef[];
}

/** 창구의 열쇠. 트랙 id로 정하고 두 트랙이면 순서를 맞춰서 제1트랙과 제2트랙이 바뀐 학생도 같은 창구로 온다 */
export const roomKey = (ids: string[]) => [...ids].sort().join("+");

/** 내 트랙으로 들어가는 창구. 트랙이 하나면 하나다 */
export function roomsOf(track1: TrackRef, track2?: TrackRef): Room[] {
  const room = (slot: Room["slot"], label: string, refs: TrackRef[]): Room => ({ slot, label, refs, key: roomKey(refs.map((r) => r.track.id)) });
  return track2 ? [room("1", "제1트랙", [track1]), room("2", "제2트랙", [track2]), room("both", "두 트랙 함께", [track1, track2])] : [room("1", "제1트랙", [track1])];
}

/** 그 트랙의 실제 전공 과목. 학년과 학기 순서이고 개설 자료가 없어 넣은 예시 과목은 뺀다 */
export const realCourses = (ref: TrackRef): Course[] =>
  majorCourses(ref, 1)
    .filter((c) => c.source !== "sample")
    .sort((a, b) => a.grade - b.grade || (a.term ?? 0) - (b.term ?? 0) || a.name.localeCompare(b.name, "ko"));

/**
 * 후기에 고를 수 있는 과목. 트랙마다 묶는다.
 * 두 트랙에 다 있는 과목은 이수구분이 트랙마다 다를 수 있어서(한쪽은 전공필수, 한쪽은 전공선택) 따로 묶고 두 트랙이 같을 때만 적는다.
 */
export function courseGroups(room: Room): { name: string; courses: { name: string; note: string }[] }[] {
  const lists = room.refs.map(realCourses);
  const shared = new Set(lists.length > 1 ? lists[1]!.map((c) => normName(c.name)).filter((name) => lists[0]!.some((c) => normName(c.name) === name)) : []);
  const noteOf = (c: Course) => (c.grade > 0 ? `${c.category} ${c.grade}학년${c.term ? ` ${c.term}학기` : ""}` : c.category);
  const same = (c: Course) => lists[1]!.some((x) => normName(x.name) === normName(c.name) && noteOf(x) === noteOf(c));
  const seen = new Set<string>();
  const pick = (list: Course[], both: boolean) =>
    list
      .filter((c) => {
        const name = normName(c.name);
        return shared.has(name) === both && !seen.has(name) && !!seen.add(name);
      })
      .map((c) => ({ name: c.name, note: both && !same(c) ? "" : noteOf(c) }));
  return [...room.refs.map((ref, i) => ({ name: ref.track.name, courses: pick(lists[i]!, false) })), { name: "두 트랙에 모두 있는 과목", courses: pick(lists[0]!, true) }].filter((g) => g.courses.length);
}

/* ───────── 올리기 전에 보는 것 ───────── */

/** 보이지 않는 글자. 빈 제목으로 올라가거나 글의 방향을 뒤집거나 번호를 숨겨 적지 못하게 뺀다 (이모지를 잇는 200D는 둔다) */
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufeff\uffa0]/g;
export const clean = (text: string) => text.replace(HIDDEN, "");
const clip = (text: string, max: number) => [...text].slice(0, max).join("");
const line = (text: string, max: number) => clip(clean(text).replace(/\s+/g, " ").trim(), max);
const para = (text: string, max: number) => clip(clean(text).replace(/\r/g, "").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim(), max);

/** 연락처나 학번처럼 보이는 글자. 있으면 무엇인지 돌려준다. 옛 사파리가 읽지 못하는 뒤돌아보기는 쓰지 않는다 */
export function privateText(text: string): string | null {
  const t = clean(text.normalize("NFKC"));
  if (/[\w.+-]+\s*@\s*[\w-]+/.test(t)) return "이메일";
  if (/(^|\D)(0\d{1,2}|\+82[\s.()-]*\d{1,2})[\s./_)-]*\d{3,4}[\s./_-]*\d{4}(?!\d)/.test(t)) return "전화번호";
  // 2025 1234 꼴. 2026-2027 같은 연도는 뺀다
  if (/(^|\D)20\d\d[\s./_-]+(?!(19|20)\d\d)\d{4}(?!\d)/.test(t)) return "학번";
  // 760-4219 꼴
  if (/(^|\D)(?!(19|20)\d\d-(19|20)\d\d)\d{3,4}-\d{4}(?!\d)/.test(t)) return "전화번호";
  if (/\d{7,}/.test(t)) return "학번";
  return null;
}

/** 한 칸을 올려도 되는지. 안 되면 이유 */
export function problemOf(name: string, text: string): string | null {
  if (!line(text, 1)) return `${name}을 입력해야 올릴 수 있습니다.`;
  const found = privateText(text);
  return found && `${found}처럼 보이는 글자가 있어 올릴 수 없습니다.`;
}

/* ───────── 저장 ───────── */

const KEY = "naksan-nav-next:talk";

interface Data {
  /** 마지막에 쓴 별명 */
  nick: string;
  /** 내가 쓴 글. replies는 비워 두고 아래에 모은다 (예시 글에 단 답글도 있다) */
  posts: Post[];
  replies: (Reply & { post: string })[];
  /** 공감한 글의 id */
  likes: string[];
}
const EMPTY: Data = { nick: "", posts: [], replies: [], likes: [] };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 200;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** 저장된 값은 손으로 고칠 수 있어서 모양과 길이를 확인한다. 어긋난 것은 null */
function readReply(v: unknown, max: number): Reply | null {
  if (!isObj(v) || !isId(v.id) || typeof v.nick !== "string" || typeof v.body !== "string") return null;
  const { entry, at } = v;
  if (typeof entry !== "number" || !Number.isInteger(entry) || entry < 0 || entry > 99) return null;
  if (typeof at !== "number" || !Number.isFinite(at) || at <= 0 || at > 8e15) return null;
  const [one, two = null] = list(v.tracks);
  if (typeof one !== "string" || !trackOf(one)) return null;
  if (two !== null && (typeof two !== "string" || !trackOf(two))) return null;
  const nick = line(v.nick, LIMIT.nick);
  const body = para(v.body, max);
  return nick && body ? { id: v.id, nick, entry, tracks: [one, two], body, at } : null;
}
function readPost(v: unknown): Post | null {
  const base = readReply(v, LIMIT.body);
  if (!base || !isObj(v)) return null;
  const { room, kind, title, course, road } = v;
  if (typeof room !== "string" || (kind !== "review" && kind !== "ask") || typeof title !== "string") return null;
  const ids = room.split("+");
  if (ids.length > 2 || !ids.every(trackOf) || roomKey(ids) !== room || !line(title, LIMIT.title)) return null;
  return {
    ...base,
    room,
    kind,
    title: line(title, LIMIT.title),
    course: kind === "review" && typeof course === "string" && course ? line(course, 60) : undefined,
    road: typeof road === "string" && /^[\w-]+$/.test(road) && decodeShare(road) ? road : undefined,
    replies: [],
  };
}
function parse(raw: string | null): Data {
  try {
    const v = JSON.parse(raw ?? "null") as unknown;
    if (!isObj(v) || v.v !== 1) return EMPTY;
    const once = new Set<string>();
    const fresh = (id: string) => !once.has(id) && !!once.add(id);
    return {
      nick: typeof v.nick === "string" ? line(v.nick, LIMIT.nick) : "",
      posts: list(v.posts)
        .slice(0, MAX_POSTS)
        .flatMap((p) => readPost(p) ?? [])
        .filter((p) => fresh(p.id)),
      replies: list(v.replies)
        .slice(0, MAX_REPLIES)
        .flatMap((r) => {
          const reply = readReply(r, LIMIT.reply);
          return reply && isObj(r) && isId(r.post) && fresh(reply.id) ? [{ ...reply, post: r.post }] : [];
        }),
      likes: [...new Set(list(v.likes).filter(isId))].slice(0, 2000),
    };
  } catch {
    return EMPTY;
  }
}

let raw: string | null | undefined;
let data = EMPTY;
const watchers = new Set<() => void>();

/** 저장된 글자가 그대로면 같은 값을 돌려준다. 다른 창에서 고친 것도 여기서 다시 읽는다 */
function read(): Data {
  let now: string | null = null;
  try {
    now = localStorage.getItem(KEY);
  } catch {
    // 저장 공간이 막혀 있으면 빈 창구로 본다.
  }
  if (now !== raw) {
    raw = now;
    data = parse(now);
  }
  return data;
}
/** 저장하지 못하면 이유를 돌려준다. 저장되지 않은 글을 올라간 것처럼 보이지 않는다 */
function commit(next: Data): string | null {
  try {
    localStorage.setItem(KEY, JSON.stringify({ v: 1, ...next }));
  } catch {
    return "이 기기의 저장 공간을 쓸 수 없어 저장하지 못했습니다.";
  }
  watchers.forEach((fn) => fn());
  return null;
}
function watch(fn: () => void) {
  watchers.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    watchers.delete(fn);
    window.removeEventListener("storage", fn);
  };
}
const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export type PostInput = Writer & Pick<Post, "room" | "kind" | "course" | "title" | "body" | "road">;

/* 화면이 부르는 동작. 글과 답글을 올리는 둘은 새 id나 이유를, 나머지는 이유만 돌려준다 */

export function addPost(input: PostInput): { id: string } | { why: string } {
  const now = read();
  if (now.posts.length >= MAX_POSTS) return { why: `한 기기에 글을 ${MAX_POSTS}개까지 저장합니다.` };
  const post = readPost({ ...input, id: newId(), at: Date.now() });
  if (!post) return { why: "글의 모양이 맞지 않아 올리지 못했습니다." };
  const why = commit({ ...now, nick: post.nick, posts: [post, ...now.posts] });
  return why ? { why } : { id: post.id };
}
export function addReply(postId: string, input: Writer & { body: string }): { id: string } | { why: string } {
  const now = read();
  if (now.replies.length >= MAX_REPLIES) return { why: `한 기기에 답글을 ${MAX_REPLIES}개까지 저장합니다.` };
  const reply = readReply({ ...input, id: newId(), at: Date.now() }, LIMIT.reply);
  if (!reply) return { why: "답글의 모양이 맞지 않아 올리지 못했습니다." };
  const why = commit({ ...now, nick: reply.nick, replies: [...now.replies, { ...reply, post: postId }] });
  return why ? { why } : { id: reply.id };
}
/** 공감. 한 글에 한 번이고 다시 누르면 거둔다 */
export function toggleLike(postId: string): string | null {
  const now = read();
  return commit({ ...now, likes: now.likes.includes(postId) ? now.likes.filter((id) => id !== postId) : [...now.likes, postId] });
}
/** 내 글과 거기 달린 답글, 공감을 함께 지운다 */
export function removePost(postId: string): string | null {
  const now = read();
  return commit({ ...now, posts: now.posts.filter((p) => p.id !== postId), replies: now.replies.filter((r) => r.post !== postId), likes: now.likes.filter((id) => id !== postId) });
}
export function removeReply(replyId: string): string | null {
  const now = read();
  return commit({ ...now, replies: now.replies.filter((r) => r.id !== replyId) });
}
/** 커뮤니티 자료를 모두 지운다 (내 정보의 자료 지우기에서 쓸 수 있게) */
export function clearTalk() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // 막혀 있으면 지울 것도 없다.
  }
  watchers.forEach((fn) => fn());
}

export interface TalkView {
  nick: string;
  /** 창구의 글. 내 글이 새것부터 먼저 오고 예시 글이 뒤에 온다. 내가 단 답글까지 붙어 있다 */
  postsOf: (room: string, samples: Post[]) => Post[];
  likesOf: (postId: string) => number;
}

/** 저장된 글을 읽는다. 다른 창에서 올리거나 지워도 따라 바뀐다 */
export function useTalk(): TalkView {
  const now = useSyncExternalStore(watch, read);
  return {
    nick: now.nick,
    postsOf: (room, samples) =>
      [...now.posts.filter((p) => p.room === room).sort((a, b) => (b.at ?? 0) - (a.at ?? 0)), ...samples].map((p) => {
        const mine = now.replies.filter((r) => r.post === p.id);
        return mine.length ? { ...p, replies: [...p.replies, ...mine] } : p;
      }),
    // 서버가 없어서 공감은 내 것 하나뿐이다
    likesOf: (id) => Number(now.likes.includes(id)),
  };
}
