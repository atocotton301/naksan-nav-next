// 커뮤니티의 창구 고르기. 로드맵의 이수체계도처럼 두 트랙의 줄이 모여 「두 트랙 함께」로 나란히 들어간다.
// 넓은 화면은 왼쪽에서 오른쪽으로, 좁은 화면은 위에서 아래로 모인다. 카드가 그대로 창구로 가는 링크다.
import { Fragment, type MouseEvent } from "react";
import { REQ } from "../lib/requirements";
import type { Room } from "../lib/talk";
import { CourseName } from "../ui/words";

export function TalkMap({ rooms, counts, now, onPick }: { rooms: Room[]; counts: number[]; now: Room; onPick: () => void }) {
  const pick = (e: MouseEvent<HTMLAnchorElement>) => {
    // 새 창으로 열거나 주소가 그대로면 화면이 움직이지 않는다
    if (e.currentTarget.hash !== window.location.hash && !e.ctrlKey && !e.metaKey && !e.shiftKey) onPick();
  };
  const single = rooms.length === 1;
  return (
    <nav className={`tk-map ${single ? "tk-map--one" : ""} is-${now.slot}`} aria-label="창구">
      {rooms.map((r, i) => (
        <a key={r.key} className={`tk-node tk-node--${r.slot}`} href={`#/talk/${r.slot}`} aria-current={r === now ? "page" : undefined} onClick={pick}>
          <span className="tk-node__slot">{r.label}</span>
          {/* 두 트랙 창구는 트랙마다 제 색의 이름표를 갖는다 */}
          <b className="tk-node__name">
            {r.refs.map((x, k) => (
              <Fragment key={x.track.id}>
                {k > 0 && <i> + </i>}
                <span>
                  <CourseName name={x.track.name} />
                </span>
              </Fragment>
            ))}
          </b>
          <span className="tk-node__n">
            {r === now && <span>보는 중</span>}
            <span>
              글 <b>{counts[i]}</b>
            </span>
          </span>
        </a>
      ))}
      {single && !REQ.solo && (
        <a className="tk-node tk-node--none" href="#/me">
          <span className="tk-node__slot">제2트랙</span>
          <b className="tk-node__name">미선택</b>
          <span className="tk-node__n">내 정보에서 선택</span>
        </a>
      )}
      {/* 줄마다 꺾이는 곳이 둘이라 두 토막으로 그린다 */}
      <span className="tk-wire" aria-hidden="true">
        {rooms.length > 1 &&
          rooms.slice(0, 2).map((r) => (
            <span key={r.key} className={`tk-wire__${r.slot}`}>
              <i />
              <i />
            </span>
          ))}
      </span>
    </nav>
  );
}
