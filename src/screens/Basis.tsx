// 계산 근거. 화면마다 흩어져 있던 규칙과 가정과 자료 출처를 한곳에 모은다.
// 숫자는 손으로 적지 않고 계산에 쓰는 코드(lib/requirements.ts, data/*)에서 읽어 보여 준다.
// 학생 정보를 넣기 전에도 볼 수 있다.
import { useMemo } from "react";
import { majorCourses } from "../data/curriculum";
import { OFFICIAL_LINKS } from "../data/hansung";
import { JS_COLLECTED_AT } from "../data/jongjeongsi";
import { specFor, type RequirementSpec } from "../lib/requirements";
import { MAX_EXTRA, REGULAR, TRACKS, useRoot } from "../state/store";
import { Card, Notice } from "../ui/kit";
import "./basis.css";

/** 요건 버전마다 대표 입학년도 하나. specFor가 학번 앞 두 자리로 버전을 고른다 */
const VERSION_YEARS = [2024, 2023, 2018, 2015];

const basicSum = (spec: RequirementSpec) => spec.liberalBasic.reduce((acc, r) => acc + r.need, 0);

/** 트랙마다 전공 과목이 실제 개설 자료인지 예시인지 센다 */
function coverage() {
  const rows = TRACKS.map((ref) => {
    const list = majorCourses(ref, 1);
    return { name: ref.track.name, total: list.length, sample: list.filter((c) => c.source === "sample").length };
  });
  return {
    all: rows.length,
    real: rows.filter((r) => r.sample === 0),
    partial: rows.filter((r) => r.sample > 0 && r.sample < r.total),
    sample: rows.filter((r) => r.total > 0 && r.sample === r.total),
  };
}

function Out({ href, children }: { href: string; children: string }) {
  return (
    <a className="basis__out" href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

export function Basis() {
  const { app } = useRoot();
  const mine = app ? specFor(app.student.entryYear) : null;
  const cover = useMemo(coverage, []);
  const versions = VERSION_YEARS.map((year) => specFor(year));

  return (
    <>
      <Card title="계산 원칙">
        <ul className="notes">
          <li>추천 점수나 졸업생 통계를 쓰지 않아요. 학칙과 2026학년도 개설 과목만 써요.</li>
          <li>계산은 이 기기의 브라우저 안에서 해요. 입력한 정보를 서버로 보내지 않아요.</li>
          <li>언어모델(AI 챗봇)을 부르지 않아요.</li>
          <li>자료가 없어서 가정한 것은 아래 「가정」에 모두 적었어요.</li>
          <li>결과는 참고용이에요. 확정은 학사운영팀(760-4219)이나 트랙 사무실에 확인해요.</li>
        </ul>
      </Card>

      <Card title="졸업요건" sub={mine ? `내 기준은 ${mine.version}` : "학번에 따라 달라요"}>
        <div className="table-wrap">
          <table className="table basis__req">
            <caption className="sr">학번별 졸업요건</caption>
            <thead>
              <tr>
                <th scope="col">학번</th>
                <th scope="col" className="num">
                  졸업학점
                </th>
                <th scope="col">전공 (트랙마다)</th>
                <th scope="col">필수교양</th>
                <th scope="col">선택필수교양</th>
                <th scope="col" className="num">
                  학기당 학점
                </th>
              </tr>
            </thead>
            <tbody>
              {versions.map((spec) => (
                <tr key={spec.version} className={spec.version === mine?.version ? "is-mine" : undefined}>
                  <th scope="row">
                    {spec.version}
                    {spec.version === mine?.version && <span className="badge badge--brand">내 기준</span>}
                    {spec.note && <span className="badge badge--warn">조사 중</span>}
                  </th>
                  <td className="num">{spec.totalCredits}학점</td>
                  <td>
                    기초 {spec.major.basic} · 필수 {spec.major.required} · 합계 {spec.major.total}학점
                  </td>
                  <td>
                    {basicSum(spec)}학점
                    <small>{spec.liberalBasic.map((r) => `${r.label} ${r.need}`).join(", ")}</small>
                  </td>
                  <td>
                    {spec.liberalAreaMin}개 영역 이상
                    <small>{spec.liberalAreaCredits.min}학점 이상</small>
                  </td>
                  <td className="num">{spec.baseCreditsPerSemester}학점</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="notes">
          <li>
            <b>출처</b> : 2026-2 「수강신청 안내 및 학업이수가이드」와 종합정보시스템 「개인별 교육과정 이수 현황 조회」 화면이에요. 졸업 안내는{" "}
            <Out href={OFFICIAL_LINKS.graduation}>한성대 홈페이지 「졸업 및 학위」</Out>에 있어요.
          </li>
          <li>
            <b>제2트랙</b> : 제2트랙을 고르면 트랙 두 개에 같은 전공 기준을 따로 적용해요.
          </li>
          <li>
            <b>학기당 학점</b> : 한 학기에 {versions[0]!.baseCreditsPerSemester}학점까지 담아요. 한도가 늘어나는 경우는 넣지 않았어요.
          </li>
          {versions
            .filter((spec) => spec.note)
            .map((spec) => (
              <li key={spec.version}>
                <b>{spec.version}</b> : {spec.note}
              </li>
            ))}
          <li>
            <b>세지 않는 것</b> : 비교과 포인트와 트랙별 졸업요건(졸업작품 등)은 이 서비스가 세지 않아요.
          </li>
        </ul>
      </Card>

      <Card title="제2트랙을 바꿀 때의 규칙" sub="학사운영팀 공지 두 건">
        <div className="table-wrap">
          <table className="table basis__rules">
            <caption className="sr">트랙 변경 규칙과 근거</caption>
            <thead>
              <tr>
                <th scope="col">규칙</th>
                <th scope="col">근거</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>두 트랙이 서로 인정하는 전공과목은 새 트랙 전공으로 자동 인정돼요.</td>
                <td>
                  「트랙제 소속 학생의 트랙변경에 따른 학점인정 전공과목 전공 인정 신청 안내」
                  <small>학사운영팀 2026-09-10 · 유의사항 6</small>
                </td>
              </tr>
              <tr>
                <td>인정되지 않은 이전 트랙 전공과목은 일반선택으로 바뀌어요.</td>
                <td>
                  같은 공지
                  <small>유의사항 4</small>
                </td>
              </tr>
              <tr>
                <td>같은 과목을 제1트랙과 제2트랙에서 함께 인정받을 수 없어요.</td>
                <td>
                  같은 공지
                  <small>유의사항 5</small>
                </td>
              </tr>
              <tr>
                <td>서로 인정하는 과목은 성적이 나온 뒤에도 신청 기간에 인정 트랙을 바꿀 수 있어요.</td>
                <td>
                  「선택 트랙 간 상호(제1트랙⇄제2트랙) 전공과목 변경신청 시행 안내」
                  <small>학사운영팀 2026-10-13</small>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <Notice warn>상호 인정 과목 목록 자료가 없어요. 새 트랙 교육과정에 이름이 같은 과목이 있으면 상호 인정 과목으로 봐요. 실제 인정 여부는 신청 결과에 따라 달라요.</Notice>
        <p className="basis__more">
          공지 원문은 <Out href={OFFICIAL_LINKS.notices}>한성대 홈페이지 「공지사항」</Out>에서 찾을 수 있어요.
        </p>
      </Card>

      <Card title="자동 설계가 계산하는 방법">
        <ol className="basis__steps">
          <li>
            <b>조건</b>
            졸업요건, 학기당 신청 학점, 과목이 열리는 학기, 권장 학년을 조건으로 넣어요.
          </li>
          <li>
            <b>풀이</b>
            조건을 모두 지키는 배치를 정수계획 문제로 풀어요. 풀이 엔진은 공개 소프트웨어 HiGHS예요.
          </li>
          <li>
            <b>관심사</b>
            요건이 같은 과목 중에서는 고른 관심사와 겹치는 과목을 먼저 넣어요. 요건 충족에는 영향을 주지 않아요.
          </li>
          <li>
            <b>초과학기</b>
            정규 {REGULAR}학기 안에 못 채우면 한 학기씩 더해 다시 풀어요. {MAX_EXTRA}학기까지 더해요.
          </li>
        </ol>
        <ul className="notes">
          <li>못 채운 요건은 까닭을 셋으로 나눠 보여 줘요. 개설 과목이 모자람, 두 트랙이 같은 과목을 요구함, 남은 학기와 학점 한도로는 다 못 넣음이에요.</li>
          <li>이미 들은 과목의 인정 트랙을 바꿔 세는 것은 바꾸지 않고는 요건을 못 채울 때만 해요. 실제로는 정해진 기간에 신청해야 해요.</li>
        </ul>
      </Card>

      <Card title="가정" sub="자료가 없어서 정해 둔 것">
        <div className="table-wrap">
          <table className="table basis__rules">
            <caption className="sr">계산에 쓴 가정과 까닭</caption>
            <thead>
              <tr>
                <th scope="col">가정</th>
                <th scope="col">까닭</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>앞으로도 2026학년도와 같은 학기에 과목이 열려요.</td>
                <td>앞으로의 개설 계획 자료가 없어요.</td>
              </tr>
              <tr>
                <td>권장 학년보다 먼저 듣지 않아요.</td>
                <td>선수과목 자료가 없어서 순서를 권장 학년으로 대신했어요.</td>
              </tr>
              <tr>
                <td>두 트랙 교육과정에 이름이 같은 과목은 상호 인정 과목이에요.</td>
                <td>상호 인정 과목 목록 자료가 없어요.</td>
              </tr>
              <tr>
                <td>두 트랙에 모두 있는 과목은 한 트랙에만 세요.</td>
                <td>중복 인정이 안 된다는 2026-09-10 공지를 따랐어요.</td>
              </tr>
              <tr>
                <td>일반선택은 과목을 정하지 않고 자유 선택 학점으로 잡아요.</td>
                <td>졸업학점을 채우는 데 필요한 학점만 알려 주고 과목은 직접 고르게 했어요.</td>
              </tr>
              <tr>
                <td>휴학하지 않으면 학번의 입학년도부터 한 학기씩 이어져요.</td>
                <td>휴학했다면 내 정보에서 지금 학기의 연도와 학기를 고칠 수 있어요.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="과목 자료" sub="담당 교수 이름은 넣지 않았어요">
        <div className="table-wrap">
          <table className="table basis__data">
            <caption className="sr">과목 자료와 출처</caption>
            <thead>
              <tr>
                <th scope="col">자료</th>
                <th scope="col">출처</th>
                <th scope="col">쓰는 곳</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">2026-1·2학기 개설 과목</th>
                <td>
                  종합정보시스템 「시간표 및 수업계획서조회」
                  <small>{JS_COLLECTED_AT} 수집</small>
                </td>
                <td>트랙 전공 과목과 교양 과목. 가장 먼저 써요.</td>
              </tr>
              <tr>
                <th scope="row">2026-2학기 교육과정</th>
                <td>종합정보시스템 「교육과정조회」</td>
                <td>개설 과목 자료가 없는 트랙의 2학기 전공 과목</td>
              </tr>
              <tr>
                <th scope="row">2026-2 수강신청 책자</th>
                <td>
                  「2026-2 수강신청책자 강의정보」
                  <small>2026-09-04 판</small>
                </td>
                <td>위 두 자료에 없는 트랙의 2학기 전공 과목</td>
              </tr>
              <tr>
                <th scope="row">AI응용학과 교육과정</th>
                <td>
                  <Out href={OFFICIAL_LINKS.curriculumAI}>AI응용학과 「교육과정소개」</Out>
                  <small>2026-11 확인</small>
                </td>
                <td>AI응용학과 전공 과목</td>
              </tr>
              <tr>
                <th scope="row">단과대학·학부·트랙</th>
                <td>
                  한성대 홈페이지 단과대학·학과 안내
                  <small>2026-11 기준</small>
                </td>
                <td>트랙 고르기</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3 className="h3">트랙별 자료 상태</h3>
        <div className="table-wrap">
          <table className="table basis__cover">
            <caption className="sr">트랙별 전공 과목 자료 상태</caption>
            <thead>
              <tr>
                <th scope="col">상태</th>
                <th scope="col" className="num">
                  트랙 수
                </th>
                <th scope="col">뜻</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">실제 자료</th>
                <td className="num">{cover.real.length}개</td>
                <td>전공 과목이 모두 위 자료에서 온 트랙</td>
              </tr>
              <tr>
                <th scope="row">일부 예시</th>
                <td className="num">{cover.partial.length}개</td>
                <td>한 학기 자료만 있어서 나머지 학기를 예시 과목으로 채운 트랙</td>
              </tr>
              <tr>
                <th scope="row">예시</th>
                <td className="num">{cover.sample.length}개</td>
                <td>자료가 없어서 예시 과목만 있는 트랙</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">합계</th>
                <td className="num">{cover.all}개</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <ul className="notes">
          <li>예시 과목은 화면에서 「예시」 이름표를 달고 나와요. 실제 과목이 아니에요.</li>
          {cover.partial.length > 0 && (
            <li>
              <b>일부 예시</b> : {cover.partial.map((r) => r.name).join(", ")}
            </li>
          )}
          {cover.sample.length > 0 && (
            <li>
              <b>예시</b> : {cover.sample.map((r) => r.name).join(", ")}
            </li>
          )}
        </ul>
      </Card>

      <Card title="아직 넣지 않은 것">
        <ul className="notes">
          <li>비교과 포인트</li>
          <li>트랙별 졸업요건 (졸업작품 등)</li>
          <li>선수과목과 과목별 수강 제한</li>
          <li>앞으로의 휴학 계획과 편입 인정학점</li>
          <li>학기당 학점 한도가 늘어나는 경우와 계절학기</li>
          <li>시간표 겹침. 요일과 교시는 따지지 않아요.</li>
        </ul>
      </Card>
    </>
  );
}
