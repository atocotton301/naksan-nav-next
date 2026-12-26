// 커뮤니티의 창구 고르기. 로드맵의 이수체계도처럼 두 트랙의 줄이 한 점에서 만나 「두 트랙 함께」로 이어진다.
// 넓은 화면은 왼쪽에서 오른쪽으로, 좁은 화면은 위에서 아래로 모인다. 상자가 그대로 창구로 가는 링크다.
import type { MouseEvent } from "react";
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
          <b>
            <CourseName name={r.refs.map((x) => x.track.name).join(" + ")} />
          </b>
          <span className="tk-node__n">
            글 <b>{counts[i]}</b>
            {r === now && <span>보는 중</span>}
          </span>
        </a>
      ))}
      {single && (
        <a className="tk-node tk-node--none" href="#/me">
          <span className="tk-node__slot">제2트랙</span>
          <b>미선택</b>
          <span className="tk-node__n">내 정보에서 선택</span>
        </a>
      )}
      <span className="tk-wire" aria-hidden="true">
        <i className="tk-wire__1" />
        <i className="tk-wire__2" />
        <i className="tk-wire__out" />
        <i className="tk-wire__dot" />
      </span>
    </nav>
  );
}
