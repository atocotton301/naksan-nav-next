import { useEffect, useState, type ReactNode } from "react";
import { AutoPlan } from "./screens/AutoPlan";
import { Compare } from "./screens/Compare";
import { Home } from "./screens/Home";
import { Me } from "./screens/Me";
import { Roadmap } from "./screens/Roadmap";
import { Setup } from "./screens/Setup";
import { useApp, useRoot } from "./state/store";

export type Route = "home" | "plan" | "auto" | "compare" | "me";

const ROUTES: { id: Route; label: string; title: string; lead: string }[] = [
  { id: "home", label: "학업 현황", title: "나의 학업 현황", lead: "졸업까지 남은 학점과 요건을 한눈에 봐요." },
  { id: "plan", label: "학업계획", title: "학기별 학업계획", lead: "학기마다 들을 과목을 담고 옮겨요." },
  { id: "auto", label: "자동 설계", title: "로드맵 자동 설계", lead: "남은 학기에 졸업요건을 채우는 과목을 배치해요." },
  { id: "compare", label: "트랙 비교", title: "제2트랙 비교", lead: "트랙을 바꾸면 졸업이 어떻게 달라지는지 견줘요." },
  { id: "me", label: "내 정보", title: "내 정보", lead: "학기와 트랙과 관심사를 고치고 저장한 설계를 봐요." },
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
function Frame({ route, who, crumb, title, lead, children }: { route?: Route; who?: ReactNode; crumb: string; title: string; lead: string; children: ReactNode }) {
  return (
    <div className="site">
      <button type="button" className="skip" onClick={() => document.getElementById("main")?.focus()}>
        본문 바로가기
      </button>
      <div className="util">
        <div className="wrap util__in">
          <span className="util__note">한성대 e-Advisor 공모전 출품작</span>
          {who}
        </div>
      </div>
      <header className="head">
        <div className="wrap head__in">
          <a className="logo" href="#/home" aria-label="낙산 네비 첫 화면">
            <b>낙산 네비</b>
            <span>한성대 학업 설계</span>
          </a>
          {route && (
            <nav className="gnb" aria-label="메뉴">
              {ROUTES.map((r) => (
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
  const who = (
    <ul className="util__who" aria-label="학생 정보">
      <li>
        <b>{saved.studentId.slice(0, 2)}학번</b>
      </li>
      <li>
        지금 <b>{labelOf(saved.current)}</b>
      </li>
      <li>
        제1트랙 <b>{student.track1.track.name}</b>
      </li>
      <li>
        제2트랙 <b>{student.track2?.track.name ?? "아직 없음"}</b>
      </li>
      {saved.demo && <li>예시 학생</li>}
    </ul>
  );
  return (
    <Frame route={route} who={who} crumb={meta.label} title={meta.title} lead={meta.lead}>
      {route === "home" && <Home />}
      {route === "plan" && <Roadmap />}
      {route === "auto" && <AutoPlan />}
      {route === "compare" && <Compare />}
      {route === "me" && <Me />}
    </Frame>
  );
}

export function App() {
  const { app } = useRoot();
  if (app) return <Shell />;
  return (
    <Frame crumb="시작하기" title="낙산 네비 시작하기" lead="학번과 트랙을 고르면 졸업까지의 학기별 로드맵을 설계해요.">
      <Setup />
    </Frame>
  );
}
