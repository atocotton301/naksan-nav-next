// 커뮤니티의 글과 저장. 트랙 창구에는 후기와 질문을, 모두 함께 쓰는 창구에는 팀원 모집과 포트폴리오를 올린다. 글은 서버에 두고 (lib/talkServer), 이 기기에는 별명과 기기 열쇠만 남긴다.
// 서버 주소가 없으면 글도 이 기기의 localStorage에 둔다. 화면은 어느 쪽이든 아래의 동작과 useTalk만 쓴다.
import { useEffect, useSyncExternalStore } from "react";
import { majorCourses } from "../data/curriculum";
import { normName } from "../data/hansung";
import { trackOf } from "../state/store";
import type { Course, TrackRef } from "../types";
import { readCard, type FolioCard } from "./folio";
import { decodeShare } from "./share";
import { call, HAS_SERVER } from "./talkServer";
import { clean, isObj, line, para, safeLink } from "./text";

export type Kind = "review" | "ask" | "team" | "work";
export const KIND_LABEL: Record<Kind, string> = { review: "후기", ask: "질문", team: "팀원 모집", work: "포트폴리오" };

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
  /** 이 기기에서 쓴 것. 지울 수 있다 */
  mine?: boolean;
  /** 서버를 붙이기 전에 써서 이 기기에만 있는 것 */
  local?: boolean;
}
/** 팀원 모집에 붙는 것 */
export interface Team {
  /** 대회나 공모전의 이름 */
  contest: string;
  /** 안내 링크. https 주소 */
  link?: string;
  /** 마감일. 2027-01-05 */
  due?: string;
  /** 더 구하는 인원 */
  need: number;
  /** 구하는 역할 */
  roles: string[];
  /** 글쓴이가 마감했다 */
  closed?: boolean;
}
export interface Post extends Reply {
  room: string;
  kind: Kind;
  /** 후기에 고른 과목의 이름. 같은 과목이라도 트랙마다 id가 달라서 이름으로 둔다 */
  course?: string;
  title: string;
  /** 붙인 로드맵의 공유 코드 (lib/share) */
  road?: string;
  team?: Team;
  /** 붙인 포트폴리오 한 건 (lib/folio) */
  work?: FolioCard;
  replies: Reply[];
  /** 예시 글 (data/talkSamples) */
  sample?: boolean;
}

export const LIMIT = { nick: 12, title: 40, body: 600, reply: 300, word: 200, contest: 40, role: 12, roles: 5, need: 9 };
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

/** 모두 함께 쓰는 창구의 열쇠. 팀원 모집과 포트폴리오는 트랙과 상관없이 여기에 올린다 */
export const ALL = "all";
/** 트랙 창구의 열쇠. 트랙 id로 정하고 두 트랙이면 순서를 맞춰서 제1트랙과 제2트랙이 바뀐 학생도 같은 창구로 온다 */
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

/* ───────── 모집 마감 ───────── */

const DAY = 864e5;
/** 오늘에서 n일 뒤의 한국 날짜. 다른 시간대에서 열어도 마감이 하루 어긋나지 않는다 */
export const dayAfter = (n: number) => new Date(Date.now() + 9 * 36e5 + n * DAY).toISOString().slice(0, 10);
/** 마감까지 남은 날. 오늘이면 0이고 지났으면 음수다 */
export const daysLeft = (due: string) => (Date.parse(due) - Date.parse(dayAfter(0))) / DAY;
/** 2027-01-05 꼴이고 달력에 있는 날인지 */
const isDay = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^20\d\d-\d\d-\d\d$/.test(v)) return false;
  const at = Date.parse(v);
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(v);
};
/** 마감일이 지났는지 */
export const isOver = (team: Team) => team.due !== undefined && daysLeft(team.due) < 0;
export const isOpen = (team: Team) => !team.closed && !isOver(team);

/* ───────── 올리기 전에 보는 것 ───────── */

const MAIL = /[\w.+-]+\s*@\s*[\w-]+/;
/** 연락처나 학번처럼 보이는 글자. 있으면 무엇인지 돌려준다. 옛 사파리가 읽지 못하는 뒤돌아보기는 쓰지 않는다 */
export function privateText(text: string): string | null {
  const t = clean(text.normalize("NFKC"));
  if (MAIL.test(t)) return "이메일";
  if (/(^|\D)(0\d{1,2}|\+82[\s.()-]*\d{1,2})[\s./_)-]*\d{3,4}[\s./_-]*\d{4}(?!\d)/.test(t)) return "전화번호";
  // 2025 1234 꼴. 2026-2027 같은 연도는 뺀다
  if (/(^|\D)20\d\d[\s./_-]+(?!(19|20)\d\d)\d{4}(?!\d)/.test(t)) return "학번";
  // 760-4219 꼴
  if (/(^|\D)(?!(19|20)\d\d-(19|20)\d\d)\d{3,4}-\d{4}(?!\d)/.test(t)) return "전화번호";
  if (/\d{7,}/.test(t)) return "학번";
  return null;
}

/** 링크에 든 연락처. 안내 쪽의 주소에는 긴 번호와 날짜가 흔해서 이메일과 휴대전화 번호만 본다 */
export const privateLink = (link: string): string | null => (MAIL.test(link) ? "이메일" : /(^|\D)01[016789][-.]?\d{3,4}[-.]?\d{4}(?!\d)/.test(link) ? "전화번호" : null);

const stop = (found: string | null) => found && `${found}처럼 보이는 글자가 있어 올릴 수 없습니다.`;
/** 한 칸을 올려도 되는지. 안 되면 이유. what은 조사까지 적는다 (「제목을」) */
export const problemOf = (what: string, text: string): string | null => (line(text, 1) ? stop(privateText(text)) : `${what} 입력해야 올릴 수 있습니다.`);
/** 비워도 되는 링크 칸 */
export function linkProblem(text: string): string | null {
  if (!clean(text).trim()) return null;
  const link = safeLink(text);
  return link ? stop(privateLink(link)) : "https로 열리는 주소만 붙일 수 있습니다.";
}
/** 붙인 포트폴리오. 칸 하나하나를 본다 */
export const cardProblem = (card: FolioCard): string | null =>
  stop([card.title, card.award, card.org, card.role, card.body, ...card.tags].reduce<string | null>((found, text) => found ?? privateText(text ?? ""), null) ?? privateLink(card.link ?? ""));

/* ───────── 저장 ───────── */

const KEY = "naksan-nav-next:talk";

interface Data {
  /** 기기 열쇠. 서버는 이것의 해시로 누구 글인지 안다. 잃으면 올린 글을 지울 수 없다 */
  me: string;
  /** 마지막에 쓴 별명 */
  nick: string;
  /** 서버 없이 쓴 글. replies는 비워 두고 아래에 모은다 (예시 글에 단 답글도 있다) */
  posts: Post[];
  replies: (Reply & { post: string })[];
  /** 공감한 글의 id */
  likes: string[];
}
const EMPTY: Data = { me: "", nick: "", posts: [], replies: [], likes: [] };

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 200;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** 저장된 값은 손으로 고칠 수 있고 서버의 글은 남이 쓴 것이라서 모양과 길이를 확인한다. 어긋난 것은 null */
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
function readTeam(v: unknown): Team | null {
  if (!isObj(v) || typeof v.contest !== "string") return null;
  const contest = line(v.contest, LIMIT.contest);
  const { need } = v;
  if (!contest || typeof need !== "number" || !Number.isInteger(need) || need < 1 || need > LIMIT.need) return null;
  return {
    contest,
    link: (typeof v.link === "string" && safeLink(v.link)) || undefined,
    due: isDay(v.due) ? v.due : undefined,
    need,
    roles: [...new Set(list(v.roles).flatMap((r) => (typeof r === "string" && line(r, LIMIT.role)) || []))].slice(0, LIMIT.roles),
    closed: v.closed === true || undefined,
  };
}
function readPost(v: unknown): Post | null {
  if (!isObj(v)) return null;
  const base = readReply(v, v.kind === "work" ? LIMIT.word : LIMIT.body);
  if (!base) return null;
  const { room, kind, title, course, road } = v;
  if (typeof room !== "string" || typeof kind !== "string" || !(kind in KIND_LABEL) || typeof title !== "string" || !line(title, LIMIT.title)) return null;
  // 후기와 질문은 글쓴이의 트랙 창구에, 나머지는 함께 쓰는 창구에만 둔다. 서버의 talk_post도 같은 규칙이다
  const shared = kind === "team" || kind === "work";
  const [one, two] = base.tracks;
  if (!(shared ? [ALL] : two ? [one, two, roomKey([one, two])] : [one]).includes(room)) return null;
  const team = kind === "team" ? readTeam(v.team) : undefined;
  const work = kind === "work" ? readCard(v.work) : undefined;
  if (team === null || work === null) return null;
  return {
    ...base,
    room,
    kind: kind as Kind,
    title: line(title, LIMIT.title),
    course: kind === "review" && typeof course === "string" && course ? line(course, 60) : undefined,
    road: typeof road === "string" && /^[\w-]+$/.test(road) && decodeShare(road) ? road : undefined,
    team,
    work,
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
      me: typeof v.me === "string" && /^[0-9a-f]{32}$/.test(v.me) ? v.me : "",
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
export const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

/** 기기 열쇠. 처음 올릴 때 만든다. 저장하지 못하면 나중에 지울 수 없으므로 올리지 않는다 */
function myKey(): string | null {
  const now = read();
  if (now.me) return now.me;
  const me = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  return commit({ ...now, me }) ? null : me;
}
const NO_ROOM = "이 기기의 저장 공간을 쓸 수 없어 올리지 못했습니다.";

/* ───────── 서버에서 읽은 글 ───────── */

interface Like {
  n: number;
  /** 내가 공감했는지 */
  mine: boolean;
}
interface Feed {
  /** 읽은 창구. 줄바꿈으로 잇는다 */
  key: string;
  state: "wait" | "ok" | "fail";
  why: string;
  posts: Post[];
  replies: (Reply & { post: string })[];
  likes: Record<string, Like>;
}
let feed: Feed = { key: "", state: "wait", why: "", posts: [], replies: [], likes: {} };
const feedWatchers = new Set<() => void>();
function putFeed(more: Partial<Feed>) {
  feed = { ...feed, ...more };
  feedWatchers.forEach((fn) => fn());
}
function watchFeed(fn: () => void) {
  feedWatchers.add(fn);
  return () => void feedWatchers.delete(fn);
}

function readFeed(value: unknown): Pick<Feed, "posts" | "replies" | "likes"> {
  const v = isObj(value) ? value : {};
  const isMine = (x: unknown) => isObj(x) && x.mine === true;
  return {
    posts: list(v.posts).flatMap((x) => {
      const post = readPost(x);
      return post ? [{ ...post, mine: isMine(x) }] : [];
    }),
    replies: list(v.replies).flatMap((x) => {
      const reply = readReply(x, LIMIT.reply);
      return reply && isObj(x) && isId(x.post) ? [{ ...reply, post: x.post, mine: isMine(x) }] : [];
    }),
    likes: Object.fromEntries(list(v.likes).flatMap((x) => (isObj(x) && isId(x.post) && typeof x.n === "number" ? [[x.post, { n: x.n, mine: isMine(x) }]] : []))),
  };
}

/** 몇 번째로 읽는지. 늦게 온 옛 답이 새 글을 지우지 않게 마지막 것만 쓴다 */
let turn = 0;
async function load(key: string) {
  const my = ++turn;
  if (feed.key !== key) putFeed({ key, state: "wait", why: "", posts: [], replies: [], likes: {} });
  const got = await call("talk_list", { p_rooms: key.split("\n"), p_me: read().me || null });
  if (my !== turn) return;
  putFeed("why" in got ? { state: "fail", why: got.why } : { state: "ok", why: "", ...readFeed(got.value) });
}
/** 지금 창구를 다시 읽는다 */
export function reloadTalk() {
  if (!feed.key) return;
  if (feed.state === "fail") putFeed({ state: "wait", why: "" });
  void load(feed.key);
}

/* ───────── 동작 ───────── */

export type PostInput = Writer & Pick<Post, "room" | "kind" | "course" | "title" | "body" | "road" | "team" | "work">;
type Done = { id: string } | { why: string };

const writerArgs = (w: Writer) => ({ p_nick: w.nick, p_entry: w.entry, p_track1: w.tracks[0], p_track2: w.tracks[1] });
const atOf = (value: unknown) => (isObj(value) && typeof value.at === "number" ? value.at : Date.now());

/**
 * 답을 받지 못한 글은 이미 올라갔을 수 있다. 그대로 다시 올리면 같은 id로 보내 두 번 올라가지 않게 하고,
 * 고치거나 창구를 옮겨 올리면 새 id로 보낸다. 서버는 같은 id를 다시 받으면 내용을 보지 않기 때문이다.
 */
const ids = new Map<string, string>();
function idFor(id: string, input: unknown): string {
  const key = id + JSON.stringify(input);
  if (!ids.has(key)) ids.set(key, newId());
  return ids.get(key)!;
}

/* 화면이 부르는 동작. 글과 답글을 올리는 둘은 id나 이유를, 나머지는 이유만 돌려준다. id는 화면이 만들어 준다 */

export async function addPost(id: string, input: PostInput): Promise<Done> {
  const now = read();
  const post = readPost({ ...input, id, at: Date.now() });
  if (!post) return { why: "글의 모양이 맞지 않아 올리지 못했습니다." };
  if (HAS_SERVER) return sendPost({ ...post, id: idFor(id, input) });
  if (now.posts.length >= MAX_POSTS) return { why: `한 기기에 글을 ${MAX_POSTS}개까지 저장합니다.` };
  const why = commit({ ...now, nick: post.nick, posts: [post, ...now.posts] });
  return why ? { why } : { id };
}
async function sendPost(post: Post): Promise<Done> {
  const me = myKey();
  if (!me) return { why: NO_ROOM };
  const got = await call("talk_post", {
    p_me: me,
    p_id: post.id,
    p_room: post.room,
    p_kind: post.kind,
    p_title: post.title,
    p_body: post.body,
    p_course: post.course ?? null,
    p_road: post.road ?? null,
    p_extra: post.team ?? post.work ?? null,
    ...writerArgs(post),
  });
  if ("why" in got) return got;
  const now = read();
  commit({ ...now, nick: post.nick, posts: now.posts.filter((p) => p.id !== post.id) });
  putFeed({ posts: [{ ...post, at: atOf(got.value), mine: true }, ...feed.posts.filter((p) => p.id !== post.id)] });
  reloadTalk();
  return { id: post.id };
}
/** 이 기기에만 있던 글과 거기 달아 둔 내 답글을 서버에 올린다. 글이 이미 올라가 있으면 남은 답글만 올린다 */
export async function publishPost(postId: string): Promise<string | null> {
  const { posts, replies } = read();
  const post = posts.find((p) => p.id === postId);
  const got = post && (await sendPost(post));
  if (got && "why" in got) return got.why;
  for (const reply of replies.filter((r) => r.post === postId)) {
    const sent = await sendReply(reply);
    if ("why" in sent) return `답글을 모두 올리지 못했습니다. ${sent.why}`;
  }
  return null;
}

export async function addReply(id: string, postId: string, input: Writer & { body: string }): Promise<Done> {
  const now = read();
  const base = readReply({ ...input, id, at: Date.now() }, LIMIT.reply);
  if (!base) return { why: "답글의 모양이 맞지 않아 올리지 못했습니다." };
  const reply = { ...base, post: postId };
  if (HAS_SERVER) return sendReply({ ...reply, id: idFor(id, [postId, input]) });
  if (now.replies.length >= MAX_REPLIES) return { why: `한 기기에 답글을 ${MAX_REPLIES}개까지 저장합니다.` };
  const why = commit({ ...now, nick: reply.nick, replies: [...now.replies, reply] });
  return why ? { why } : { id };
}
async function sendReply(reply: Reply & { post: string }): Promise<Done> {
  const me = myKey();
  if (!me) return { why: NO_ROOM };
  const got = await call("talk_reply", { p_me: me, p_id: reply.id, p_post: reply.post, p_body: reply.body, ...writerArgs(reply) });
  if ("why" in got) return got;
  const now = read();
  commit({ ...now, nick: reply.nick, replies: now.replies.filter((r) => r.id !== reply.id) });
  putFeed({ replies: [...feed.replies.filter((r) => r.id !== reply.id), { ...reply, at: atOf(got.value), mine: true }] });
  reloadTalk();
  return { id: reply.id };
}

/** 공감. 한 글에 한 번이고 다시 누르면 거둔다 */
export async function toggleLike(postId: string): Promise<string | null> {
  const now = read();
  if (!HAS_SERVER) return commit({ ...now, likes: now.likes.includes(postId) ? now.likes.filter((id) => id !== postId) : [...now.likes, postId] });
  const me = myKey();
  if (!me) return NO_ROOM;
  const on = !feed.likes[postId]?.mine;
  const got = await call("talk_like", { p_me: me, p_post: postId, p_on: on });
  if ("why" in got) return got.why;
  const n = isObj(got.value) && typeof got.value.n === "number" ? got.value.n : Number(on);
  putFeed({ likes: { ...feed.likes, [postId]: { n, mine: on } } });
  reloadTalk();
  return null;
}

/** 내 모집을 마감하거나 다시 연다 */
export async function closePost(postId: string, closed: boolean): Promise<string | null> {
  const mark = (p: Post): Post => (p.id === postId && p.team ? { ...p, team: { ...p.team, closed: closed || undefined } } : p);
  const now = read();
  if (!HAS_SERVER) return commit({ ...now, posts: now.posts.map(mark) });
  const got = await call("talk_close", { p_me: now.me, p_id: postId, p_closed: closed });
  if ("why" in got) return got.why;
  putFeed({ posts: feed.posts.map(mark) });
  reloadTalk();
  return null;
}

/* 답을 받지 못한 글은 이 기기와 서버 양쪽에 있을 수 있다. 서버의 것부터 지우고, 지우지 못하면 기기의 것도 남긴다 */

/** 내 글과 거기 달린 답글, 공감을 함께 지운다 */
export async function removePost(postId: string): Promise<string | null> {
  const isIt = (p: Post) => p.id === postId;
  const why = HAS_SERVER && (feed.posts.some(isIt) || !read().posts.some(isIt)) ? await removeSent(postId) : null;
  if (why) return why;
  const now = read();
  return commit({ ...now, posts: now.posts.filter((p) => !isIt(p)), replies: now.replies.filter((r) => r.post !== postId), likes: now.likes.filter((id) => id !== postId) });
}
export async function removeReply(replyId: string): Promise<string | null> {
  const isIt = (r: Reply) => r.id === replyId;
  const why = HAS_SERVER && (feed.replies.some(isIt) || !read().replies.some(isIt)) ? await removeSent(replyId) : null;
  if (why) return why;
  const now = read();
  return commit({ ...now, replies: now.replies.filter((r) => !isIt(r)) });
}
async function removeSent(id: string): Promise<string | null> {
  const got = await call("talk_remove", { p_me: read().me, p_id: id });
  if ("why" in got) return got.why;
  putFeed({ posts: feed.posts.filter((p) => p.id !== id), replies: feed.replies.filter((r) => r.id !== id && r.post !== id) });
  reloadTalk();
  return null;
}

/** 이 기기의 커뮤니티 자료를 지운다. 서버에 올린 것이 있으면 그것부터 지우고, 지우지 못하면 이유를 돌려주고 멈춘다 */
export async function clearTalk(): Promise<string | null> {
  const { me } = read();
  if (HAS_SERVER && me) {
    const got = await call("talk_wipe", { p_me: me });
    if ("why" in got) return got.why;
  }
  dropTalk();
  return null;
}
/** 이 기기에 있는 것만 지운다. 기기 열쇠도 없어져서 서버에 올린 글은 더 지울 수 없다 */
export function dropTalk() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // 막혀 있으면 지울 것도 없다.
  }
  drafts = {};
  replyDrafts.clear();
  watchers.forEach((fn) => fn());
  putFeed({ key: "", state: "wait", why: "", posts: [], replies: [], likes: {} });
}

/* ───────── 쓰던 글 ───────── */

/** 글쓰기 창의 칸. 종류에 맞는 칸만 보이고 올린다 */
export interface WriteDraft {
  /** 올릴 글의 id. 답을 받지 못해 다시 올려도 두 번 올라가지 않는다 */
  id: string;
  kind: Kind;
  course: string;
  title: string;
  body: string;
  /** 아직 고치지 않았으면 null. 마지막에 쓴 별명이나 「25학번」이 들어간다 */
  nick: string | null;
  road: boolean;
  contest: string;
  link: string;
  due: string;
  need: number;
  roles: string[];
  /** 적고 아직 더하지 않은 역할 */
  role: string;
  /** 붙일 포트폴리오의 id (lib/folio) */
  work: string;
}
const blankDraft = (kind: Kind): WriteDraft => ({ id: newId(), kind, course: "", title: "", body: "", nick: null, road: false, contest: "", link: "", due: "", need: 1, roles: [], role: "", work: "" });

/** 글을 쓰는 곳. 트랙 창구 셋은 쓰던 글 하나를 같이 쓴다 */
export type Place = "track" | "team" | "work";
let drafts: Partial<Record<Place, WriteDraft>> = {};
const draftOf = (place: Place) => (drafts[place] ??= blankDraft(place === "track" ? "review" : place));
/** 쓰던 글. 창을 닫거나 다른 화면에 다녀와도 남는다. null을 넣으면 비운다 */
export function useDraft(place: Place): [WriteDraft, (next: Partial<WriteDraft> | null) => void] {
  const draft = useSyncExternalStore(watch, () => draftOf(place));
  return [
    draft,
    (next) => {
      drafts = { ...drafts, [place]: next ? { ...draftOf(place), ...next } : undefined };
      watchers.forEach((fn) => fn());
    },
  ];
}
/** 쓰던 답글과 그 id. 글마다 하나다 */
export const replyDrafts = new Map<string, { id: string; body: string }>();

/** 마지막에 쓴 별명 */
export const useNick = () => useSyncExternalStore(watch, read).nick;

/** 서버가 트랙 창구마다, 함께 쓰는 창구는 종류마다 주는 글의 수 (server/talk.sql의 talk_list) */
export const FEED_MAX = 100;

export interface TalkView {
  /** 서버에서 읽는 중인지. 서버 없이 돌면 늘 ok다 */
  state: Feed["state"];
  /** 읽지 못한 이유 */
  why: string;
  /** 창구의 글. 새것부터 먼저 오고 예시 글이 뒤에 온다. 답글까지 붙어 있다 */
  postsOf: (room: string, samples: Post[]) => Post[];
  likesOf: (postId: string) => Like;
}

/** 창구의 글을 읽는다. 보고 있는 동안 1분마다, 그리고 다른 앱에서 돌아올 때 새 글을 받는다 */
export function useTalk(rooms: string[]): TalkView {
  const now = useSyncExternalStore(watch, read);
  const sent = useSyncExternalStore(watchFeed, () => feed);
  const key = rooms.join("\n");
  useEffect(() => {
    if (!HAS_SERVER) return;
    const again = () => void (document.visibilityState === "visible" && load(key));
    void load(key);
    const timer = setInterval(again, 60000);
    document.addEventListener("visibilitychange", again);
    window.addEventListener("online", again);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("online", again);
    };
  }, [key]);

  const own = { mine: true, local: HAS_SERVER };
  const here = <T extends Reply>(list: T[], up: Reply[]) => list.filter((x) => !up.some((y) => y.id === x.id)).map((x) => ({ ...x, ...own }));
  const posts = [...sent.posts, ...here(now.posts, sent.posts)];
  const replies = [...sent.replies, ...here(now.replies, sent.replies)];
  return {
    state: HAS_SERVER ? sent.state : "ok",
    why: sent.why,
    postsOf: (room, samples) =>
      [...posts.filter((p) => p.room === room).sort((a, b) => (b.at ?? 0) - (a.at ?? 0)), ...samples].map((p) => {
        const more = replies.filter((r) => r.post === p.id);
        return more.length ? { ...p, replies: [...p.replies, ...more] } : p;
      }),
    likesOf: (id) => (HAS_SERVER ? (sent.likes[id] ?? { n: 0, mine: false }) : { n: Number(now.likes.includes(id)), mine: now.likes.includes(id) }),
  };
}
