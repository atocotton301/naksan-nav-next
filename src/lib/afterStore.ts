// 졸업 후 계획. 희망 진로와 단계마다 적은 할 일을 이 기기에만 둔다.
import { localStore } from "./localStore";

export interface AfterItem {
  id: string;
  /** data/careerPlan.ts의 STAGES 번호 */
  stage: number;
  text: string;
  done: boolean;
}
export interface AfterPlan {
  /** PATHS 번호. 아직 고르지 않았으면 null */
  path: number | null;
  items: AfterItem[];
}
export const TEXT_MAX = 120;
const store = localStore<AfterPlan>("naksan-nav-next:after:v1", { path: null, items: [] }, (raw) => {
  const v = (raw && typeof raw === "object" ? raw : {}) as Partial<AfterPlan>;
  const items = (Array.isArray(v.items) ? v.items : []).flatMap((i): AfterItem[] =>
    i && typeof i.text === "string" && i.text.trim() && Number.isInteger(i.stage) && i.stage >= 0 && i.stage < 6 ? [{ id: String(i.id), stage: i.stage, text: i.text.slice(0, TEXT_MAX), done: i.done === true }] : [],
  );
  return { path: Number.isInteger(v.path) && v.path! >= 0 && v.path! < 6 ? v.path! : null, items };
});

export const useAfter = store.use;
export const clearAfter = store.clear;
export const setPath = (path: number) => store.set({ ...store.read(), path });
/** 같은 단계에 같은 글이 있으면 더하지 않는다 */
export function addItem(stage: number, text: string) {
  const now = store.read();
  const clean = text.trim().slice(0, TEXT_MAX);
  if (!clean || now.items.some((i) => i.stage === stage && i.text === clean)) return;
  store.set({ ...now, items: [...now.items, { id: `a${Date.now().toString(36)}${now.items.length}`, stage, text: clean, done: false }] });
}
export const toggleItem = (id: string) => store.set({ ...store.read(), items: store.read().items.map((i) => (i.id === id ? { ...i, done: !i.done } : i)) });
export const dropItem = (id: string) => store.set({ ...store.read(), items: store.read().items.filter((i) => i.id !== id) });
