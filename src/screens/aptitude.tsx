// 고용24 직업적성검사 안내. 트랙을 고르는 화면의 후보 아래에 둔다.
import "./aptitude.css";
import { APTITUDE } from "../data/aptitude";
import { Icon } from "../ui/icons";
import { Note, Panel } from "../ui/kit";

export function AptitudeTest() {
  const { name, listUrl, infoUrl, minutes, who, factors, asOf } = APTITUDE;
  const items = factors.reduce((n, [, count]) => n + count, 0);
  return (
    <Panel
      title="직업적성검사"
      level="sub"
      meta="고용24 · 무료"
      lead="어떤 분야가 나에게 맞는지 모르겠을 때 해 볼 수 있는 정부 검사입니다. 결과는 트랙을 고를 때 참고만 합니다. 졸업요건 계산과 자동 설계에는 쓰지 않습니다."
    >
      <dl className="apt-facts">
        <div>
          <dt>검사 이름</dt>
          <dd>{name}</dd>
        </div>
        <div>
          <dt>보는 능력</dt>
          <dd>
            {factors
              .slice(0, 4)
              .map(([label]) => label)
              .join(", ")}{" "}
            등 {factors.length}가지
          </dd>
        </div>
        <div>
          <dt>문항과 시간</dt>
          <dd>
            {items}문항, 약 {minutes}분 <small>시간 제한 있음</small>
          </dd>
        </div>
        <div>
          <dt>대상</dt>
          <dd>{who}</dd>
        </div>
      </dl>
      <div className="apt-btns">
        <a className="btn btn--soft" href={listUrl} target="_blank" rel="noreferrer">
          고용24에서 검사하기
          <Icon name="external" />
          <span className="sr">새 창</span>
        </a>
        <a className="btn" href={infoUrl} target="_blank" rel="noreferrer">
          검사 안내
          <Icon name="external" />
          <span className="sr">새 창</span>
        </a>
      </div>
      <Note>
        고용24 목록 맨 위의 「{name}(개정)」를 고르면 됩니다. 고용노동부와 한국고용정보원의 검사이며 <span className="apt-nb">{asOf}</span>에 확인했습니다.
      </Note>
    </Panel>
  );
}
