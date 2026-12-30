// 질의응답 창. 머리의 ? 단추로 연다. 답은 data/faq.ts에 미리 적어 둔 것이고 AI를 쓰지 않는다.
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Route } from "../App";
import { FAQ, FAQ_GROUPS, type Faq } from "../data/faq";
import { searchFaq } from "../lib/faqSearch";
import { Icon } from "./icons";

function Item({ item, open, nameOf, here, onGo }: { item: Faq; open?: boolean; nameOf: (r: Route) => string; here: Route; onGo: () => void }) {
  return (
    <details className="faq__item" open={open}>
      <summary>
        <span>{item.q}</span>
        <Icon name="down" />
      </summary>
      <p>{item.a}</p>
      {item.to && item.to !== here && (
        <a className="btn btn--sm btn--soft" href={`#/${item.to}`} onClick={onGo}>
          {item.to === "road/after" ? "졸업 후 5년" : nameOf(item.to)} 열기
        </a>
      )}
    </details>
  );
}

export function FaqDialog({ route, nameOf, onGuide, onClose }: { route: Route; nameOf: (r: Route) => string; onGuide?: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [query, setQuery] = useState("");
  const found = useMemo(() => searchFaq(query), [query]);
  const asked = query.trim() !== "";
  const here = FAQ.filter((f) => f.to === route);
  const groups = [...(here.length ? [{ name: `${nameOf(route)} 화면`, list: here }] : []), ...FAQ_GROUPS.map((name, g) => ({ name, list: FAQ.filter((f) => f.group === g && f.to !== route) }))].filter((g) => g.list.length);

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);

  const close = () => ref.current?.close();
  return (
    <dialog ref={ref} className="dlg faq noprint" aria-labelledby={`${id}-h`} onClose={onClose} onClick={(e) => e.target === ref.current && close()}>
      <div className="dlg__in">
        <div className="faq__top">
          <div className="dlg__hd">
            <h2 id={`${id}-h`}>질의응답</h2>
            <button type="button" className="dlg__x" aria-label="닫기" onClick={close}>
              <Icon name="close" />
            </button>
          </div>
          <label className="faq__find">
            <span className="sr">궁금한 것 검색</span>
            <Icon name="search" />
            <input
              ref={input}
              type="text"
              enterKeyHint="search"
              autoComplete="off"
              placeholder="예: 재수강, 휴학, 21학점"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
              }}
            />
            {query !== "" && (
              <button
                type="button"
                aria-label="검색어 지우기"
                onClick={() => {
                  setQuery("");
                  input.current?.focus();
                }}
              >
                <Icon name="close" />
              </button>
            )}
          </label>
        </div>
        <p className="sr" role="status">
          {asked ? (found.length ? `답 ${found.length}개` : "찾은 답 없음") : ""}
        </p>
        {asked ? (
          <section className="faq__group">
            {found.map((f, i) => (
              <Item key={f.q} item={f} open={i === 0} nameOf={nameOf} here={route} onGo={close} />
            ))}
            {!found.length && (
              <div className="empty">
                <b>찾은 답 없음</b>
                <p>다른 말로 검색하거나 학교에 묻습니다. 부서별 전화번호는 계산 근거의 문의처에 있습니다.</p>
                <a className="btn btn--sm btn--soft" href="#/basis" onClick={close}>
                  계산 근거 열기
                </a>
              </div>
            )}
          </section>
        ) : (
          groups.map((g) => (
            <section key={g.name} className="faq__group">
              <h3>{g.name}</h3>
              {g.list.map((f) => (
                <Item key={f.q} item={f} nameOf={nameOf} here={route} onGo={close} />
              ))}
            </section>
          ))
        )}
        {onGuide && (
          <button type="button" className="btn" onClick={onGuide}>
            이용 안내 다시 보기
          </button>
        )}
      </div>
    </dialog>
  );
}
