// 첫 이용 안내. 처음 들어온 사람에게 화면의 어디를 누르는지 한 곳씩 밝혀 보인다.
// 밝힐 곳은 data-guide 이름으로 찾는다 (App.tsx의 학생 띠와 메뉴). 한 번 닫으면 다시 뜨지 않고 머리의 「?」로 다시 연다.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

const KEY = "naksan-nav-next:guide";

export const guideSeen = (): boolean => {
  try {
    return localStorage.getItem(KEY) === "done";
  } catch {
    // 저장 공간이 막혀 있으면 들어올 때마다 뜨지 않게 본 것으로 친다.
    return true;
  }
};
export const markGuideSeen = () => {
  try {
    localStorage.setItem(KEY, "done");
  } catch {
    // 저장하지 못해도 이번에는 닫힌다.
  }
};

export interface GuideStep {
  /** 밝힐 곳의 data-guide 값 */
  target: string;
  title: string;
  text: ReactNode;
  /** 그 자리에서 바로 하는 동작 */
  action?: { label: string; run: () => void };
}

interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
  vw: number;
  vh: number;
}
const PAD = 6;

export function Guide({ steps, at, onMove, onClose }: { steps: GuideStep[]; at: number; onMove: (step: number) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [spot, setSpot] = useState<Spot | null>(null);
  const [cardH, setCardH] = useState(0);
  const step = steps[at]!;
  const last = at === steps.length - 1;

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  // 밝힐 곳을 화면 안으로 데려온 뒤에 자리를 잰다. 화면 크기가 바뀌거나 구르면 다시 잰다.
  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>(`[data-guide="${step.target}"]`);
    const measure = () => {
      if (!el) return setSpot(null);
      const r = el.getBoundingClientRect();
      setSpot({ x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2, vw: window.innerWidth, vh: window.innerHeight });
    };
    el?.scrollIntoView({ block: "nearest" });
    measure();
    setCardH(card.current?.offsetHeight ?? 0);
    next.current?.focus({ preventScroll: true });
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
    };
  }, [step.target]);

  // 설명 칸은 밝힌 곳의 아래에 두고 아래가 모자라면 위에 둔다. 좌우는 화면 밖으로 나가지 않게 맞춘다.
  const place = () => {
    if (!spot) return { left: 16, top: 16 };
    const w = Math.min(340, spot.vw - 32);
    const below = spot.y + spot.h + 14;
    const fits = below + cardH <= spot.vh - 12;
    const left = Math.max(16, Math.min(spot.x + spot.w / 2 - w / 2, spot.vw - w - 16));
    return { width: w, left, top: fits ? below : Math.max(12, spot.y - cardH - 14), tip: Math.max(34, Math.min(spot.x + spot.w / 2 - left, w - 34)), up: fits };
  };
  const p = place();

  return (
    <dialog ref={ref} className="gd noprint" aria-labelledby={`${id}-h`} aria-describedby={`${id}-p`} onClose={onClose}>
      {spot && <div className="gd__spot" aria-hidden="true" style={{ left: spot.x, top: spot.y, width: spot.w, height: spot.h }} />}
      <div ref={card} className={`gd__card ${p.up === false ? "is-above" : ""}`} style={{ width: p.width, left: p.left, top: p.top }}>
        {spot && <i className="gd__tip" aria-hidden="true" style={{ left: p.tip }} />}
        <div className="gd__hd">
          <span className="gd__no" aria-hidden="true">
            {String(at + 1).padStart(2, "0")}
          </span>
          <h2 id={`${id}-h`}>{step.title}</h2>
          <button type="button" className="dlg__x" aria-label="안내 닫기" onClick={() => ref.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        <p id={`${id}-p`}>{step.text}</p>
        {step.action && (
          <button type="button" className="btn btn--soft btn--block gd__do" onClick={step.action.run}>
            {step.action.label}
          </button>
        )}
        <div className="gd__ft">
          <ol className="gd__dots" aria-label={`${steps.length}단계 가운데 ${at + 1}단계`}>
            {steps.map((s, i) => (
              <li key={s.target} className={i === at ? "is-on" : i < at ? "is-past" : ""} />
            ))}
          </ol>
          {at > 0 && (
            <button type="button" className="btn btn--sm" onClick={() => onMove(at - 1)}>
              이전
            </button>
          )}
          <button ref={next} type="button" className="btn btn--sm btn--pri" onClick={() => (last ? ref.current?.close() : onMove(at + 1))}>
            {last ? "시작" : "다음"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
