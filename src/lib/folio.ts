// 내 포트폴리오. 수상, 프로젝트, 자격증, 활동을 이 기기의 localStorage에 모은다. 다른 곳으로 보내지 않는다.
// 커뮤니티에는 학생이 고른 한 건만 FolioCard 모양으로 올린다 (lib/talk의 Post.work).
import { useMemo, useSyncExternalStore } from "react";
import { isObj, line, para, safeLink } from "./text";

export type FolioKind = "award" | "project" | "cert" | "activity";
export const FOLIO_LABEL: Record<FolioKind, string> = { award: "수상", project: "프로젝트", cert: "자격증", activity: "활동" };
export const FOLIO_KINDS = Object.keys(FOLIO_LABEL) as FolioKind[];

/** 종류마다 묻는 칸과 그 이름. 이름이 없는 칸은 그 종류에서 묻지 않는다 */
export const FOLIO_ASK: Record<FolioKind, { title: string; award?: string; org: string; when: string; role?: string; tags?: string }> = {
  award: { title: "대회 이름", award: "상 이름", org: "주최", when: "받은 때", tags: "분야" },
  project: { title: "프로젝트 이름", org: "수업이나 기관", when: "마친 때", role: "맡은 일", tags: "쓴 기술" },
  cert: { title: "자격증 이름", org: "발급 기관", when: "취득한 때" },
  activity: { title: "활동 이름", org: "단체나 기관", when: "활동한 때", role: "맡은 일", tags: "분야" },
};

/** 보여 주는 한 건. 커뮤니티에 붙는 모양이기도 하다 */
export interface FolioCard {
  kind: FolioKind;
  title: string;
  /** 받은 상의 이름 */
  award?: string;
  /** 주최 기관이나 수업 이름 */
  org?: string;
  /** 연도와 달. 2026-11 */
  when?: string;
  /** 맡은 일 */
  role?: string;
  body?: string;
  /** https 주소 */
  link?: string;
  /** 쓴 기술이나 분야 */
  tags: string[];
}
export interface FolioItem extends FolioCard {
  id: string;
  /** 적은 때 */
  at: number;
}
export const FOLIO_LIMIT = { title: 40, award: 30, org: 30, role: 30, body: 500, link: 200, tag: 12, tags: 5 };
export const FOLIO_MAX = 100;
const KEY = "naksan-nav-next:folio";

/** 2026-11 꼴이고 있을 수 있는 달인지 */
export const isMonth = (v: unknown): v is string => typeof v === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(v);
/** 2026년 11월 */
export const monthText = (when: string) => `${when.slice(0, 4)}년 ${Number(when.slice(5))}월`;

/** 저장된 값은 손으로 고칠 수 있고 커뮤니티의 것은 남이 쓴 것이라 모양과 길이를 확인한다. 어긋나면 null */
export function readCard(v: unknown): FolioCard | null {
  if (!isObj(v) || typeof v.kind !== "string" || !(v.kind in FOLIO_LABEL) || typeof v.title !== "string") return null;
  const title = line(v.title, FOLIO_LIMIT.title);
  if (!title) return null;
  const text = (x: unknown, max: number) => (typeof x === "string" && line(x, max)) || undefined;
  const tags = Array.isArray(v.tags) ? v.tags.flatMap((t) => (typeof t === "string" && line(t, FOLIO_LIMIT.tag)) || []) : [];
  return {
    kind: v.kind as FolioKind,
    title,
    award: text(v.award, FOLIO_LIMIT.award),
    org: text(v.org, FOLIO_LIMIT.org),
    when: isMonth(v.when) ? v.when : undefined,
    role: text(v.role, FOLIO_LIMIT.role),
    body: (typeof v.body === "string" && para(v.body, FOLIO_LIMIT.body)) || undefined,
    link: (typeof v.link === "string" && safeLink(v.link, FOLIO_LIMIT.link)) || undefined,
    tags: [...new Set(tags)].slice(0, FOLIO_LIMIT.tags),
  };
}
function parse(raw: string | null): FolioItem[] {
  try {
    const v = JSON.parse(raw ?? "null") as unknown;
    if (!isObj(v) || v.v !== 1 || !Array.isArray(v.items)) return [];
    const once = new Set<string>();
    return v.items.slice(0, FOLIO_MAX).flatMap((x) => {
      const card = readCard(x);
      if (!card || !isObj(x) || typeof x.id !== "string" || !/^f[a-z0-9]{4,40}$/.test(x.id) || once.has(x.id)) return [];
      once.add(x.id);
      return [{ ...card, id: x.id, at: typeof x.at === "number" && Number.isFinite(x.at) ? x.at : 0 }];
    });
  } catch {
    return [];
  }
}

let raw: string | null | undefined;
let items: FolioItem[] = [];
const watchers = new Set<() => void>();
/** 저장된 글자가 그대로면 같은 값을 돌려준다. 다른 창에서 고친 것도 여기서 다시 읽는다 */
export function readFolio(): FolioItem[] {
  let now: string | null = null;
  try {
    now = localStorage.getItem(KEY);
  } catch {
    // 저장 공간이 막혀 있으면 빈 것으로 본다
  }
  if (now !== raw) {
    raw = now;
    items = parse(now);
  }
  return items;
}
function commit(next: FolioItem[]): string | null {
  try {
    if (next.length) localStorage.setItem(KEY, JSON.stringify({ v: 1, items: next }));
    else localStorage.removeItem(KEY);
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

/** 새로 적거나 고친다. id가 없으면 새 것이다. 저장하지 못하면 이유를 돌려준다 */
export function saveFolio(input: FolioCard, id?: string): { id: string } | { why: string } {
  const card = readCard(input);
  if (!card) return { why: "제목을 입력해야 저장할 수 있습니다." };
  const now = readFolio();
  const old = id ? now.find((x) => x.id === id) : undefined;
  if (!old && now.length >= FOLIO_MAX) return { why: `${FOLIO_MAX}건까지 저장할 수 있습니다.` };
  const item: FolioItem = { ...card, id: old?.id ?? `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, at: old?.at ?? Date.now() };
  const why = commit(old ? now.map((x) => (x.id === old.id ? item : x)) : [item, ...now]);
  return why ? { why } : { id: item.id };
}
export const removeFolio = (id: string): string | null => commit(readFolio().filter((x) => x.id !== id));
/** 방금 지운 것을 그대로 되돌린다 */
export const restoreFolio = (item: FolioItem): string | null => commit([item, ...readFolio().filter((x) => x.id !== item.id)]);
/** 내 정보의 「자료 지우기」가 부른다 */
export function clearFolio() {
  leftDraft.now = null;
  waiting = null;
  commit([]);
}

/** 쓰는 창의 칸. 연도와 달은 따로 고르고 태그는 쉼표로 나눠 적는다 */
export type FolioDraft = Record<"title" | "award" | "org" | "year" | "month" | "role" | "body" | "link" | "tags", string> & { id?: string; kind: FolioKind | null };
/** 저장하지 않은 채 창과 함께 화면을 떠난 것 (아이폰의 밀어서 뒤로 가기). 돌아오면 창을 다시 연다. 새로 고치면 없어진다 */
export const leftDraft: { now: { start: FolioDraft; draft: FolioDraft } | null } = { now: null };

/** 최근 것부터. 때를 적지 않은 것은 뒤에 적은 순서대로 둔다 */
export const sortFolio = <T extends FolioItem>(list: T[]): T[] => [...list].sort((a, b) => (b.when ?? "").localeCompare(a.when ?? "") || b.at - a.at);
export function useFolio(): FolioItem[] {
  const list = useSyncExternalStore(watch, readFolio);
  return useMemo(() => sortFolio(list), [list]);
}

/** 다른 곳에 붙여 넣을 글. 종류마다 묶고 적은 칸만 적는다 */
export function folioText(list: FolioItem[]): string {
  const one = (x: FolioItem) => {
    const ask = FOLIO_ASK[x.kind];
    const rows = [
      ["상", x.award],
      [ask.org, x.org],
      [ask.when, x.when && monthText(x.when)],
      ["맡은 일", x.role],
      [ask.tags ?? "분야", x.tags.join(", ")],
      ["링크", x.link],
    ].flatMap(([name, value]) => (value ? [`${name}: ${value}`] : []));
    return [x.title, ...rows, ...(x.body ? [x.body] : [])].join("\n");
  };
  return FOLIO_KINDS.flatMap((kind) => {
    const of = list.filter((x) => x.kind === kind);
    return of.length ? [`[${FOLIO_LABEL[kind]}]`, ...of.map(one)] : [];
  }).join("\n\n");
}

/* ───────── 커뮤니티로 넘기기 ───────── */

let waiting: FolioItem | null = null;
/** 커뮤니티의 글쓰기 창에 붙일 한 건을 두고 간다. 화면은 이어서 #/talk/work 로 옮긴다 */
export const leaveWork = (item: FolioItem) => void (waiting = item);
/** 커뮤니티가 열릴 때 한 번 가져간다 */
export function takeWork(): FolioItem | null {
  const item = waiting;
  waiting = null;
  return item;
}
