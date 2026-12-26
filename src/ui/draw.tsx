// 그래프를 그리는 도구. 공용 그래프(ui/charts.tsx)와 화면마다의 그림이 같이 쓴다.
import { useId, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** url(#…)에 쓸 수 있는 id */
export const useUid = () => `g${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
/** 좌표를 소수 한 자리로 */
export const r1 = (n: number) => Math.round(n * 10) / 10;
/** 13px 글자의 대략의 폭. 글이 서로 겹치지 않게 놓을 때 쓴다 */
export const textWidth = (s: string) => [...s].reduce((acc, ch) => acc + (/[\u3131-\uD7A3]/.test(ch) ? 13 : ch === " " ? 4 : 7.5), 0);

/** 놓인 칸의 폭. 그림의 1이 화면의 1px이 되게 폭을 재서 그린다. 폭이 바뀌면 다시 잰다 */
export function useWidth(): [RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // 내림한다: 그림이 칸보다 넓어지면 줄어들어 글자가 13px보다 작아진다.
    const on = () => setWidth(Math.floor(el.getBoundingClientRect().width));
    on();
    const observer = new ResizeObserver(on);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** 빗금 무늬. cls는 빗금의 색 (st-plan, cf-pg …) */
export function Hatch({ id, cls }: { id: string; cls: string }) {
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width="9" height="9" patternTransform="rotate(45)">
      <rect className="st-paper" width="9" height="9" />
      <rect className={cls} width="9" height="9" opacity="0.28" />
      <rect className={cls} width="4.5" height="9" opacity="0.72" />
    </pattern>
  );
}
