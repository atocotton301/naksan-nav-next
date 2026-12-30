// 포트폴리오 한 건을 보여 주는 카드. 포트폴리오 화면과 커뮤니티의 글에 붙은 카드가 같이 쓴다.
import "./folio.css";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { FOLIO_ASK, FOLIO_LABEL, monthText, type FolioCard, type FolioKind } from "../lib/folio";
import { hostOf } from "../lib/text";
import { Icon, type IconName } from "../ui/icons";

export const FOLIO_ICON: Record<FolioKind, IconName> = { award: "trophy", project: "project", cert: "award", activity: "team" };

/** 설명. 네 줄을 넘으면 접어 둔다 */
function Body({ text }: { text: string }) {
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const look = () => setLong(el.scrollHeight > el.clientHeight + 1);
    look();
    const watch = new ResizeObserver(look);
    watch.observe(el);
    return () => watch.disconnect();
  }, [text, open]);
  return (
    <>
      <p ref={ref} id={id} className={open ? "fc__body is-open" : "fc__body"}>
        {text}
      </p>
      {long && (
        <button type="button" className="fc__more" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? "접기" : "더 보기"}
          <Icon name="down" />
        </button>
      )}
    </>
  );
}

/** compact는 글 목록처럼 좁은 자리에 쓴다. 맡은 일, 설명, 링크를 뺀다 */
export function FolioView({ card, compact }: { card: FolioCard; compact?: boolean }) {
  const { kind, title, award, org, when, role, body, link, tags } = card;
  return (
    <article className={compact ? "fc fc--sm" : "fc"}>
      <p className="fc__top">
        <span className="fc__kind">
          <Icon name={FOLIO_ICON[kind]} />
          {FOLIO_LABEL[kind]}
        </span>
        {when && <time dateTime={when}>{monthText(when)}</time>}
      </p>
      <h4>{title}</h4>
      {award && <p className="fc__award">{award}</p>}
      {org && <p className="fc__org">{org}</p>}
      {role && !compact && (
        <p className="fc__role">
          <span>맡은 일</span> {role}
        </p>
      )}
      {body && !compact && <Body key={body} text={body} />}
      {tags.length > 0 && (
        <ul className="fc__tags" aria-label={FOLIO_ASK[kind].tags ?? "분야"}>
          {tags.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {link && !compact && (
        <a className="fc__link" href={link} target="_blank" rel="noreferrer nofollow">
          <span>{hostOf(link)}</span>
          <Icon name="external" />
          <span className="sr">새 창</span>
        </a>
      )}
    </article>
  );
}
