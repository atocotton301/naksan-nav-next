import { useEffect, useState, type ReactNode } from "react";
import { OFFICIAL_LINKS } from "./data/hansung";
import { AutoPlan } from "./screens/AutoPlan";
import { Basis } from "./screens/Basis";
import { Compare } from "./screens/Compare";
import { Home } from "./screens/Home";
import { Me } from "./screens/Me";
import { PastImport } from "./screens/PastImport";
import { Roadmap } from "./screens/Roadmap";
import { Setup } from "./screens/Setup";
import { useApp, useRoot } from "./state/store";

export type Route = "home" | "plan" | "auto" | "compare" | "me" | "basis" | "import";

/** menu가 false인 쪽은 가로 메뉴에 넣지 않고 위 띠와 바닥 띠의 링크로만 간다 */
const ROUTES: { id: Route; label: string; title: string; lead: string; menu?: false }[] = [
  { id: "home", label: "학업 현황", title: "나의 학업 현황", lead: "졸업까지 남은 학점과 요건을 한눈에 봐요." },
  { id: "plan", label: "학업계획", title: "학기별 학업계획", lead: "학기마다 들을 과목을 담고 옮겨요." },
  { id: "auto", label: "자동 설계", title: "학업계획 자동 설계", lead: "남은 학기에 졸업요건을 채우는 과목을 배치해요." },
  { id: "compare", label: "트랙 비교", title: "제2트랙 비교", lead: "트랙을 바꾸면 졸업이 어떻게 달라지는지 견줘요." },
  { id: "me", label: "내 정보", title: "내 정보", lead: "학기와 트랙과 관심사를 고치고 저장한 설계를 봐요." },
  { id: "import", label: "지난 학기 담기", title: "지난 학기 과목 담기", lead: "성적 조회 화면의 표를 붙여 넣으면 과목을 찾아 학기에 담아요.", menu: false },
  { id: "basis", label: "계산 근거", title: "계산 근거와 자료", lead: "어떤 규칙과 자료로 계산하는지 한곳에 모았어요.", menu: false },
];
const BASIS = ROUTES.find((r) => r.id === "basis")!;

/** 바닥 띠에 두는 한성대 홈페이지 안내 쪽. 2026-12-26에 열리는 것을 확인했다 */
const SCHOOL_LINKS: [label: string, href: string][] = [
  ["공지사항", OFFICIAL_LINKS.notices],
  ["수강신청", OFFICIAL_LINKS.registration],
  ["졸업 및 학위", OFFICIAL_LINKS.graduation],
  ["휴학", OFFICIAL_LINKS.leave],
  ["트랙별 연락처", OFFICIAL_LINKS.contacts],
];

const parse = (): Route => {
  const id = window.location.hash.replace(/^#\/?/, "");
  return ROUTES.some((r) => r.id === id) ? (id as Route) : "home";
};

/** 주소의 # 뒤를 화면 이름으로 쓴다. 서버 설정 없이 정적 호스팅에서 그대로 돈다. */
export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(parse);
  useEffect(() => {
    const on = () => {
      setRoute(parse());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

export const go = (route: Route) => {
  window.location.hash = `/${route}`;
};

/** 대학 홈페이지처럼 위 띠, 이름과 가로 메뉴, 쪽 제목, 본문, 바닥 띠 순서로 놓는다. */
function Frame({
  route,
  setup,
  who,
  whoText,
  crumb,
  title,
  lead,
  children,
}: {
  route?: Route;
  /** 학생 정보를 넣기 전. 가로 메뉴 대신 시작하기 링크만 둔다 */
  setup?: boolean;
  who?: ReactNode;
  /** 인쇄할 때 쪽 제목 위에 찍는 한 줄 (누구의 계획인지) */
  whoText?: string;
  crumb: string;
  title: string;
  lead: string;
  children: ReactNode;
}) {
  return (
    <div className="site">
      <button type="button" className="skip" onClick={() => document.getElementById("main")?.focus()}>
        본문 바로가기
      </button>
      <div className="util">
        <div className="wrap util__in">
          <span className={who ? "util__note" : "util__note util__note--keep"}>한성대 e-Advisor 공모전 출품작</span>
          <div className="util__right">
            {who}
            <a className="util__link" href="#/basis" aria-current={route === "basis" ? "page" : undefined}>
              계산 근거
            </a>
          </div>
        </div>
      </div>
      <header className="head">
        <div className="wrap head__in">
          <a className="logo" href="#/home" aria-label="낙산 네비 첫 화면">
            <b>낙산 네비</b>
            <span>한성대 학업 설계</span>
          </a>
          {setup && (
            <nav className="gnb gnb--one" aria-label="메뉴">
              <a href="#/home">시작하기</a>
            </nav>
          )}
          {route && !setup && (
            <nav className="gnb" aria-label="메뉴">
              {ROUTES.filter((r) => r.menu !== false).map((r) => (
                <a key={r.id} href={`#/${r.id}`} aria-current={r.id === route ? "page" : undefined}>
                  {r.label}
                </a>
              ))}
            </nav>
          )}
        </div>
      </header>
      <div className="pagehead">
        <div className="wrap">
          <p className="crumb" aria-label="현재 위치">
            <a href="#/home">홈</a>
            <span aria-hidden="true">›</span>
            <b>{crumb}</b>
            {route && (
              <button type="button" className="crumb__print" onClick={() => window.print()}>
                인쇄
              </button>
            )}
          </p>
          <p className="printonly">
            낙산 네비{whoText ? ` · ${whoText}` : ""} · {new Date().toLocaleDateString("ko-KR")} 인쇄
          </p>
          <div className="pagehead__row">
            <h1>{title}</h1>
            <p>{lead}</p>
          </div>
        </div>
      </div>
      <main id="main" className="wrap page" tabIndex={-1}>
        {children}
      </main>
      <footer className="foot">
        <div className="wrap foot__in">
          <b>낙산 네비</b>
          <p>학칙과 2026학년도 개설 과목으로 계산해요. 결과는 참고용이에요. 확정은 학사운영팀(760-4219)에 확인해요.</p>
          <p>입력한 정보는 이 기기의 브라우저에만 저장돼요.</p>
          <nav className="foot__links" aria-label="바로가기">
            <a href="#/basis">계산 근거와 자료</a>
            {SCHOOL_LINKS.map(([label, href]) => (
              <a key={href} href={href} target="_blank" rel="noreferrer">
                {label}
              </a>
            ))}
          </nav>
          <p className="foot__src">공지사항부터는 한성대 홈페이지로 이어져요. 새 창으로 열려요.</p>
        </div>
      </footer>
    </div>
  );
}

function Shell() {
  const app = useApp();
  const route = useRoute();
  const meta = ROUTES.find((r) => r.id === route)!;
  const { student, saved, labelOf } = app;
  const whoText = [
    `${saved.studentId.slice(0, 2)}학번`,
    `지금 ${labelOf(saved.current)}`,
    `제1트랙 ${student.track1.track.name}`,
    `제2트랙 ${student.track2?.track.name ?? "없음"}`,
  ].join(" · ");
  const who = (
    <ul className="util__who" aria-label="학생 정보">
      <li>
        <b>{saved.studentId.slice(0, 2)}학번</b>
      </li>
      <li>
        지금 <b>{labelOf(saved.current)}</b>
      </li>
      <li className="util__track">
        제1트랙 <b>{student.track1.track.name}</b>
      </li>
      <li className="util__track">
        제2트랙 <b>{student.track2?.track.name ?? "아직 없음"}</b>
      </li>
      {saved.demo && <li>예시 학생</li>}
    </ul>
  );
  return (
    <Frame route={route} who={who} whoText={whoText} crumb={meta.label} title={meta.title} lead={meta.lead}>
      {route === "home" && <Home />}
      {route === "plan" && <Roadmap />}
      {route === "auto" && <AutoPlan />}
      {route === "compare" && <Compare />}
      {route === "me" && <Me />}
      {route === "basis" && <Basis />}
      {route === "import" && <PastImport />}
    </Frame>
  );
}

export function App() {
  const { app } = useRoot();
  const route = useRoute();
  if (app) return <Shell />;
  // 계산 근거는 학생 정보를 넣기 전에도 볼 수 있다.
  if (route === "basis")
    return (
      <Frame route="basis" setup crumb={BASIS.label} title={BASIS.title} lead={BASIS.lead}>
        <Basis />
      </Frame>
    );
  return (
    <Frame crumb="시작하기" title="낙산 네비 시작하기" lead="학번과 트랙을 고르면 졸업까지의 학기별 학업계획을 세워요.">
      <Setup />
    </Frame>
  );
}
