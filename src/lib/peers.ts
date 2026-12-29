// 예시 로드맵 목록. 실제 학생의 기록이 아니라 자동 설계로 짠 예시다 (scripts/build-peers.ts).
import { PEER_ROWS } from "../data/peers";
import { normTrack, type SharedRoadmap } from "./share";

export const PEERS: SharedRoadmap[] = PEER_ROWS.flatMap(([entry, track1, track2, current, interests, terms, more = []], i) =>
  normTrack(track1, track2)
    ? [
        {
          id: `p${i + 1}`,
          entry,
          track1,
          track2,
          current,
          firstCal: (2000 + entry) * 2,
          plans: terms.map(([free, ...courseIds], at) => {
            const [, rest, away, season] = more.find((m) => m[0] === at) ?? [at, 0, 0, 0];
            return {
              free,
              courseIds,
              ...(rest && { rest: { n: rest[0], kind: rest[1] } }),
              ...(away && { away: { kind: away[0], credits: away[1] } }),
              ...(season && { season: { free: season, courseIds: [] } }),
            };
          }),
          extra: [],
          name: `예시 ${i + 1}`,
          note: "",
          sample: { interests },
        },
      ]
    : [],
);
