import "./ui/overlay.css";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { OFFICIAL_LINKS } from "./data/hansung";
import { studentFacts, TERM_STATE_LABEL } from "./lib/chartData";
import { AutoPlan } from "./screens/AutoPlan";
import { Basis } from "./screens/Basis";
import { Calendar } from "./screens/Calendar";
import { Compare } from "./screens/Compare";
import { Folio } from "./screens/Folio";
import { Home } from "./screens/Home";
import { Me } from "./screens/Me";
import { PastImport } from "./screens/PastImport";
import { Road } from "./screens/Road";
import { SharedOnly } from "./screens/Peers";
import { Talk } from "./screens/Talk";
import { Roadmap } from "./screens/Roadmap";
import { TimeTable } from "./screens/TimeTable";
import { Setup } from "./screens/Setup";
import { useApp, useRoot } from "./state/store";
import { FaqDialog } from "./ui/FaqDialog";
import { Guide, guideSeen, markGuideSeen, type GuideStep } from "./ui/Guide";
import { Icon, Mark, type IconName } from "./ui/icons";
import { hashParts, useHashParts } from "./lib/route";
import { HAS_SERVER } from "./lib/talkServer";
import { PAGE_SLOT } from "./ui/kit";
import { CourseName } from "./ui/words";
import { TermDialog } from "./ui/TermDialog";

export type Route = "home" | "road" | "plan" | "auto" | "compare" | "talk" | "folio" | "me" | "import" | "calendar" | "timetable" | "basis" | "start";

/**
 * icon은 [보통, 고른 칸]이고 폰의 아래 메뉴에서만 보인다. icon이 없는 쪽은 메뉴에 넣지 않는다.
 * 시작 화면(start)은 학번과 트랙을 고치는 자리다. 머리의 집 단추와 내 정보에서 간다. 자료는 지우지 않는다.
 * 내 정보는 머리의 사람 칩으로, 지난 학기 담기는 학업계획에서, 학사일정은 학업 현황에서, 계산 근거는 바닥의 링크로 간다.
 * wide는 넓은 화면의 메뉴에만 둔다. 폰에서는 내 정보와 커뮤니티에서 간다.
 */
const ROUTES: { id: Route; label: string; short?: string; icon?: [IconName, IconName]; wide?: boolean }[] = [
  { id: "home", label: "학업 현황", short: "현황", icon: ["donut", "donutOn"] },
  { id: "road", label: "로드맵", icon: ["map", "mapOn"] },
  { id: "plan", label: "학업계획", short: "계획", icon: ["plan", "planOn"] },
  { id: "auto", label: "자동 설계", icon: ["route", "routeOn"] },
  { id: "compare", label: "트랙 비교", icon: ["compare", "compareOn"] },
  { id: "talk", label: "커뮤니티", icon: ["chat", "chatOn"] },
  { id: "folio", label: "포트폴리오", icon: ["folio", "folioOn"], wide: true },
  { id: "me", label: "내 정보" },
  { id: "import", label: "지난 학기 담기" },
  { id: "calendar", label: "학사일정" },
  { id: "timetable", label: "시간표 짜기" },
  { id: "basis", label: "계산 근거" },
  { id: "start", label: "시작 화면" },
];
const labelOfRoute = (route: Route) => ROUTES.find((r) => r.id === route)!.label;

/** 바닥에 두는 한성대 홈페이지 안내 쪽. 2026-12-26에 열리는 것을 확인했다 */
const SCHOOL_LINKS: [label: string, href: string][] = [
  ["공지사항", OFFICIAL_LINKS.notices],
  ["수강신청", OFFICIAL_LINKS.registration],
  ["졸업 및 학위", OFFICIAL_LINKS.graduation],
  ["휴학", OFFICIAL_LINKS.leave],
  ["트랙별 연락처", OFFICIAL_LINKS.contacts],
];

const parse = (): Route => {
  const [id] = hashParts();
  // 공유 주소(#/r/…)는 로드맵 화면이 연다
  if (id === "r") return "road";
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

let notice = "";
/** 다른 화면으로 옮긴다. said는 옮겨 간 화면이 한 번 보일 알림이다 (계획을 담은 뒤 학업계획에 적는다) */
export const go = (route: Route, said = "") => {
  notice = said;
  window.location.hash = `/${route}`;
};
export const takeNotice = () => {
  const said = notice;
  notice = "";
  return said;
};

/** 머리(심벌과 메뉴), 학생 카드, 쪽 제목 줄, 본문, 바닥 순서로 놓는다. 899px 아래에서는 메뉴가 화면 아래의 탭 막대로 내려간다 (app.css) */
function Frame({
  route,
  setup,
  who,
  band,
  whoText,
  title,
  children,
}: {
  route?: Route;
  /** 학생 정보를 넣기 전. 가로 메뉴 대신 시작하기 링크만 둔다 */
  setup?: boolean;
  /** 머리 오른쪽의 사람 칩 */
  who?: ReactNode;
  /** 학생 띠 */
  band?: ReactNode;
  /** 인쇄할 때 쪽 제목 위에 찍는 한 줄 (누구의 계획인지) */
  whoText?: string;
  title: string;
  children: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} · 낙산 네비`;
  }, [title]);
  return (
    <div className={`site ${route && !setup ? "" : "site--bare"}`}>
      <button type="button" className="skip" onClick={() => document.getElementById("main")?.focus()}>
        본문 바로가기
      </button>
      <header className="hd">
        <div className="wrap hd__in">
          <a className="brand" href="#/home" aria-label="낙산 네비 첫 화면">
            <Mark className="brand__mark" />
            <span className="brand__name">낙산 네비</span>
          </a>
          {setup && (
            <nav className="gnb gnb--setup" aria-label="주 메뉴">
              <a href="#/home">시작하기</a>
            </nav>
          )}
          {route && !setup && (
            <nav className="gnb" aria-label="주 메뉴">
              {ROUTES.map(
                (r) =>
                  r.icon && (
                    <a key={r.id} href={`#/${r.id}`} data-guide={r.id} className={r.wide ? "gnb__wide" : undefined} aria-current={r.id === route ? "page" : undefined}>
                      <Icon name={r.icon[r.id === route ? 1 : 0]} />
                      {r.short ? (
                        <>
                          <span className="only-w">{r.label}</span>
                          <span className="only-n">{r.short}</span>
                        </>
                      ) : (
                        r.label
                      )}
                    </a>
                  ),
              )}
            </nav>
          )}
          <div className="hd__side">
            <span className="univ">한성대학교</span>
            {who}
          </div>
        </div>
      </header>
      <main id="main" className="wrap main" tabIndex={-1}>
        <p className="printonly">
          낙산 네비{whoText ? ` · ${whoText}` : ""} · {new Date().toLocaleDateString("ko-KR")} 인쇄
        </p>
        {band}
        <div className="pg">
          <h1>{title}</h1>
          {/* 화면이 ui/kit의 PageTools로 숫자와 버튼을 놓는 자리 */}
          <div id={PAGE_SLOT} className="pg__slot" />
          {route && (
            <button type="button" className={`btn btn--icon pg__print ${route === "talk" || route === "me" ? "only-w" : ""}`} aria-label="인쇄" onClick={() => window.print()}>
              <Icon name="printer" />
            </button>
          )}
        </div>
        <div className="page">{children}</div>
      </main>
      <footer className="ft">
        <div className="wrap ft__in">
          <div className="ft__brand">
            <Mark />
            <b>낙산 네비</b>
            <span>한성대 e-Advisor 공모전 출품작</span>
          </div>
          <dl className="ft__facts">
            <div>
              <dt>자료 기준</dt>
              <dd>학칙과 2026학년도 개설 과목</dd>
            </div>
          </dl>
          <a className="ft__link" href="#/basis" aria-current={route === "basis" ? "page" : undefined}>
            계산 근거
          </a>
          <p className="ft__note">{HAS_SERVER ? "커뮤니티에 올린 글, 답글, 공감은 서버에 저장되고 그 밖에 입력한 정보는 이 기기의 브라우저에만 저장됩니다." : "입력한 정보는 이 기기의 브라우저에만 저장됩니다."}</p>
          <nav className="ft__links" aria-label="한성대학교 홈페이지 안내">
            <b>한성대학교 홈페이지</b>
            {SCHOOL_LINKS.map(([label, href]) => (
              <a key={href} href={href} target="_blank" rel="noreferrer">
                {label}
                <Icon name="external" />
                <span className="sr">새 창</span>
              </a>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}

/** 학생 카드. 칸 수와 상태는 저장된 학기 자료에서 센다 (lib/chartData의 studentFacts). brief면 핸드폰에서 학기와 트랙만 보인다 */
function StudentBand({ brief, onTerm }: { brief: boolean; onTerm: () => void }) {
  const app = useApp();
  const f = studentFacts(app);
  const nowAt = app.saved.current + 1;
  return (
    <section className={brief ? "stu stu--brief" : "stu"} aria-label="학생 정보">
      <div className="stu__main">
        {f.demo && <span className="stu__state">예시 학생</span>}
        <strong className="stu__sem">{f.nowLong}</strong>
        {f.nowCal && <span className="stu__cal">({f.nowCal})</span>}
        <button type="button" className="stu__edit noprint" data-guide="term" aria-label="다닌 학기 고치기" onClick={onTerm}>
          <Icon name="edit" />
          <span className="only-w">학기 변경</span>
          <span className="only-n">변경</span>
        </button>
      </div>
      <dl className="stu__facts">
        <div>
          <dt>학번</dt>
          <dd>{f.idText}</dd>
        </div>
        <div>
          <dt>제1트랙</dt>
          <dd>
            {f.track1 ? <CourseName name={f.track1} /> : "미정"}
          </dd>
        </div>
        <div>
          <dt>{f.track1 ? (f.solo ? (f.solo.startsWith("전공") ? "이수 기준" : "전공") : "제2트랙") : "입학 학부"}</dt>
          <dd>
            <CourseName name={f.track1 ? (f.solo ? f.solo : (f.track2 ?? "미선택")) : (app.student.entry?.name ?? "")} />
          </dd>
        </div>
      </dl>
      <div className="stu__terms">
        <div className="stu__terms-hd">
          <b>
            {f.terms.length}학기 중 {nowAt}번째
          </b>
          <span className="stu__terms-key">
            <span>
              <i className="is-done" />
              이수 {f.doneCount}
            </span>
            <span>
              <i className="is-now" />
              수강 중 1
            </span>
            <span>
              <i className="is-left" />
              남은 학기 {f.leftCount - f.extraCount}
            </span>
            {f.extraCount > 0 && (
              <span>
                <i className="is-extra" />
                초과학기 {f.extraCount}
              </span>
            )}
          </span>
        </div>
        <ol className="terms" aria-label={`전체 ${f.terms.length}개 학기 가운데 ${nowAt}번째 학기 수강 중`}>
          {f.terms.map((t) => {
            // 지난 학기에는 달력을 적지 않는다. 휴학이 끼면 지난 학기가 몇 년 몇 학기였는지 알 수 없다.
            const name = t.state === "done" ? t.label : `${t.label} ${t.calText}`;
            const state = t.extra ? "초과학기" : TERM_STATE_LABEL[t.state];
            return (
              <li
                key={t.index}
                className={t.extra ? "is-extra" : t.state === "done" ? "is-done" : t.state === "now" ? "is-now" : "is-left"}
                aria-current={t.state === "now" ? "step" : undefined}
                title={`${name} ${state}`}
              >
                {/* 초과학기까지 열 칸이 넘으면 좁은 화면에 「1-1」이 들어가지 않아 몇 번째 학기인지만 적는다 */}
                <span aria-hidden="true">{f.terms.length > 9 ? t.index + 1 : t.tiny}</span>
                <span className="sr">
                  {name} {state}
                </span>
                {/* 칸을 눌러도 학기 변경 창이 열린다. 같은 일을 하는 「학기 변경」 버튼이 있어서 Tab으로는 멈추지 않는다 */}
                <button type="button" className="noprint" tabIndex={-1} aria-hidden="true" onClick={onTerm} />
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

function Shell() {
  const app = useApp();
  const route = useRoute();
  const { student, saved, labelOf } = app;
  const f = studentFacts(app);
  const whoText = [f.idText, `지금 ${labelOf(saved.current)}`, ...(student.track1 ? [`제1트랙 ${student.track1.track.name}`, f.solo ? f.solo : `제2트랙 ${student.track2?.track.name ?? "미선택"}`] : [`${student.entry?.name ?? ""} 트랙 미정`])].join(" · ");
  // 학기 변경 창이 열려 있는지, 첫 이용 안내의 단계 (null이면 닫힘)
  const [term, setTerm] = useState(false);
  const [faq, setFaq] = useState(false);
  const [guide, setGuide] = useState<number | null>(() => (guideSeen() ? null : 0));
  const steps: GuideStep[] = [
    {
      target: "term",
      title: "지금 학기",
      text: `지금 ${f.nowLong}로 되어 있습니다. 휴학한 학기가 있으면 여기를 눌러 뺍니다.`,
      action: { label: "지금 바꾸기", run: () => setTerm(true) },
    },
    { target: "road", title: "로드맵", text: "입학부터 졸업까지 한눈에 봅니다. 다른 로드맵과 비교하고 내 로드맵을 링크로 공유합니다." },
    { target: "auto", title: "자동 설계", text: "졸업요건에 맞춰 남은 학기의 과목을 자동으로 채웁니다." },
    { target: "plan", title: "학업계획", text: "과목을 직접 담고 옮깁니다. 휴학과 교환학생, 계절학기도 여기서 넣습니다." },
    { target: "talk", title: "커뮤니티", text: "트랙 창구에서 후기와 질문을 보고 함께 나갈 팀원을 구합니다. 포트폴리오도 올립니다." },
    { target: "me", title: "내 정보", text: "트랙과 관심 분야를 바꾸고 수상과 프로젝트를 포트폴리오에 모읍니다. 궁금한 것은 옆의 ? 버튼에서 찾습니다." },
  ];
  const who = (
    <>
      <a className="help help--start" href="#/start" aria-current={route === "start" ? "page" : undefined}>
        <Icon name="start" />
        처음 화면
      </a>
      <button type="button" className="help" aria-label="질의응답" onClick={() => setFaq(true)}>
        <Icon name="help" />
      </button>
      <a className="who" data-guide="me" href="#/me" aria-label={`내 정보. ${f.idText} ${f.nowLong}`} aria-current={route === "me" ? "page" : undefined}>
      <Icon name="user" />
      <span>
        {f.idText} · {f.nowLong}
      </span>
      </a>
    </>
  );
  return (
    <Frame route={route} who={who} band={route !== "start" && <StudentBand brief={route !== "home"} onTerm={() => setTerm(true)} />} whoText={whoText} title={labelOfRoute(route)}>
      {route === "home" && <Home />}
      {route === "road" && <Road />}
      {route === "plan" && <Roadmap />}
      {route === "auto" && <AutoPlan />}
      {route === "compare" && <Compare />}
      {route === "talk" && <Talk />}
      {(route === "me" || route === "folio") && (
        <nav className="tabs me-tabs noprint" aria-label="내 정보">
          <a href="#/me" aria-current={route === "me" ? "page" : undefined}>
            내 정보
          </a>
          <a href="#/folio" aria-current={route === "folio" ? "page" : undefined}>
            포트폴리오
          </a>
        </nav>
      )}
      {route === "folio" && <Folio />}
      {route === "me" && <Me />}
      {route === "import" && <PastImport />}
      {route === "calendar" && <Calendar />}
      {route === "timetable" && <TimeTable />}
      {route === "basis" && <Basis />}
      {/* 예시 학생이 새로 시작하면 다른 학생이므로 다시 그린다 */}
      {route === "start" && <Setup key={saved.studentId} />}
      {guide !== null && !term && route !== "start" && (
        <Guide
          steps={steps}
          at={guide}
          onMove={setGuide}
          onClose={() => {
            // 안내에서 학기 변경 창을 열려고 잠깐 내린 것이면 끝난 것이 아니다 (그때는 term이 참이라 이 창이 지워진다)
            markGuideSeen();
            setGuide(null);
          }}
        />
      )}
      {faq && (
        <FaqDialog
          route={route}
          nameOf={labelOfRoute}
          // 시작 화면에서는 가리킬 메뉴가 없어 안내를 띄우지 않는다
          onGuide={
            route === "start"
              ? undefined
              : () => {
                  setFaq(false);
                  setGuide(0);
                }
          }
          onClose={() => setFaq(false)}
        />
      )}
      {term && (
        <TermDialog
          onClose={() => {
            setTerm(false);
            // 안내 첫 단계에서 바꿨으면 다음 단계로 넘어간다
            setGuide((g) => (g === 0 ? 1 : g));
          }}
        />
      )}
    </Frame>
  );
}

export function App() {
  const { app } = useRoot();
  const route = useRoute();
  const shared = useHashParts()[0] === "r";
  const ready = !!app;
  // 시작 화면을 거쳐 들어왔는지. 저장된 자료로 바로 열렸으면 false다 (새로 고친 자리를 그대로 둔다).
  const fromSetup = useRef(!ready);
  // 시작 화면에서 막 들어왔으면 맨 위에서 시작한다. 주소의 #이 바뀌지 않아서 useRoute의 scrollTo가 돌지 않는다.
  useLayoutEffect(() => {
    if (!ready) {
      fromSetup.current = true;
      return;
    }
    if (!fromSetup.current) return;
    fromSetup.current = false;
    window.scrollTo(0, 0);
    document.getElementById("main")?.focus({ preventScroll: true });
  }, [ready]);
  // 학생 정보가 없으면 주소를 첫 화면으로 맞춘다 (내 정보에서 모두 지운 뒤 다시 시작하면 학업 현황으로 들어온다). 뒤로 가기에 남지 않게 바꿔 끼운다.
  // 공유 주소인지는 주소에서 바로 읽는다. 주소가 바뀐 순간에는 route가 먼저 바뀌고 shared는 아직 옛 값이라, 시작 화면을 띄워 둔 탭에서 공유 주소를 열면 되돌아가 버린다.
  useEffect(() => {
    if (!ready && hashParts()[0] !== "r" && route !== "home" && route !== "basis") window.location.replace("#/home");
  }, [ready, route, shared]);
  if (app) return <Shell />;
  // 계산 근거는 학생 정보를 넣기 전에도 볼 수 있다.
  if (route === "basis")
    return (
      <Frame route="basis" setup title={labelOfRoute("basis")}>
        <Basis />
      </Frame>
    );
  // 공유 주소로 처음 들어온 사람은 학생 정보를 넣기 전에 받은 로드맵부터 본다.
  if (shared)
    return (
      <Frame title="공유받은 로드맵">
        <SharedOnly />
      </Frame>
    );
  return (
    <Frame title="시작하기">
      <Setup />
    </Frame>
  );
}
