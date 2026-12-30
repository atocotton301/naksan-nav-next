// 트랙마다 학교가 안내하는 진출 분야와 자격증. 학교가 공개한 자료라서 자동 설계로 만든 예시 로드맵과 판을 나누고 출처를 붙인다.
import { useId, type ReactNode } from "react";
import { CAREERS, CAREERS_AS_OF } from "../data/careers";
import type { TrackRef } from "../types";
import { Icon } from "../ui/icons";
import { Note, Panel } from "../ui/kit";
import { CourseName } from "../ui/words";

function Source({ href, name, children }: { href: string; name: string; children: string }) {
  return (
    <a className="pr-job__src" href={href} target="_blank" rel="noreferrer" aria-label={`${name} ${children}, 새 창`}>
      {children}
      <Icon name="external" />
    </a>
  );
}

function Job({ track, slot }: { track: TrackRef["track"]; slot?: number }) {
  const id = useId();
  const c = CAREERS[track.id];
  return (
    <section className={`pr-job ${slot ? `pr-job--${slot}` : ""}`} aria-labelledby={id}>
      <header>
        {slot && <small>제{slot}트랙</small>}
        <h3 id={id}>
          <CourseName name={track.name} />
        </h3>
        {c?.was && <p>옛 이름 {c.was}</p>}
      </header>
      {c ? (
        <>
          <ul className="pr-job__to" aria-label="진출 분야">
            {c.careers.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          {c.certs.length > 0 && (
            <div className="pr-job__cert">
              <h4 id={`${id}-c`}>자격증</h4>
              <ul aria-labelledby={`${id}-c`}>
                {c.certs.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          {c.note && <p className="pr-job__note">{c.note}</p>}
          <footer>
            <Source href={c.url} name={track.name}>
              학교 안내
            </Source>
            {c.certUrl && (
              <Source href={c.certUrl} name={track.name}>
                자격증 안내
              </Source>
            )}
          </footer>
        </>
      ) : (
        <p className="pr-job__none">학교 안내에서 찾지 못함</p>
      )}
    </section>
  );
}

/** 고른 트랙 하나나 내 제1트랙과 제2트랙의 진출 분야. picker는 트랙을 고르는 칸이다 */
export function Careers({ refs, mine, picker }: { refs: TrackRef[]; mine: boolean; picker: ReactNode }) {
  return (
    <Panel title="진출 분야" className="pr-jobs" aside={picker}>
      <div className="pr-jobs__in">
        {refs.map(({ track }, i) => (
          <Job key={track.id} track={track} slot={mine ? i + 1 : undefined} />
        ))}
      </div>
      <Note>
        {refs.some((r) => CAREERS[r.track.id]) && "학교 안내에서 골라 옮긴 것이라 전체 목록이 아닙니다. "}
        {CAREERS_AS_OF}에 확인했습니다.
      </Note>
    </Panel>
  );
}
