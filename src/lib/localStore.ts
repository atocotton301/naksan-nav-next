// 이 기기의 localStorage 한 칸을 화면과 이어 주는 것. 다른 탭에서 고친 것도 다시 읽는다. 저장 공간이 막혀 있으면 창이 열려 있는 동안만 기억한다.
import { useSyncExternalStore } from "react";

export function localStore<T>(key: string, empty: T, parse: (raw: unknown) => T) {
  let raw: string | null | undefined;
  let kept = empty;
  const watchers = new Set<() => void>();
  const read = (): T => {
    let now: string | null;
    try {
      now = localStorage.getItem(key);
    } catch {
      return kept;
    }
    if (now !== raw) {
      raw = now;
      try {
        kept = now ? parse(JSON.parse(now)) : empty;
      } catch {
        kept = empty;
      }
    }
    return kept;
  };
  const tell = () => watchers.forEach((fn) => fn());
  const watch = (fn: () => void) => {
    watchers.add(fn);
    window.addEventListener("storage", fn);
    return () => {
      watchers.delete(fn);
      window.removeEventListener("storage", fn);
    };
  };
  return {
    read,
    use: () => useSyncExternalStore(watch, read),
    set(next: T) {
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        kept = next;
      }
      tell();
    },
    clear() {
      try {
        localStorage.removeItem(key);
      } catch {
        kept = empty;
      }
      tell();
    },
  };
}
