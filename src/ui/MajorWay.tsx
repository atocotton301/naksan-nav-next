// 학과나 전공 학생이 제2트랙을 어떻게 들을지 고르는 칸. 시작 화면과 내 정보, 트랙 비교가 같이 쓴다.
// 근거: 2026-2 학업이수가이드 25쪽 「전공 교육과정 이수체계」. 부전공은 학위를 주지 않는다는 것은 학교 홈페이지 「졸업 및 학위」에 있다.
import { Note, Seg } from "./kit";

export function MajorWay({ value, main, second, onChange }: { value: boolean; main: string; second?: string; onChange: (minor: boolean) => void }) {
  return (
    <div className="mw">
      <Seg
        label="이수 방식"
        value={value}
        options={[
          { value: false, label: "융합전공Ⅰ 39+39" },
          { value: true, label: "융합전공Ⅱ 57+21" },
        ]}
        onChange={onChange}
      />
      {value ? (
        <Note>
          {main} 57학점과 부전공{second ? ` ${second}` : ""} 21학점입니다. 부전공은 학위가 따로 나오지 않습니다. 꼭 들어야 하는 과목을 정해 둔 곳도 있으니 그 사무실에 확인하시기 바랍니다.
        </Note>
      ) : (
        <Note>두 곳을 39학점씩 듣고 학위를 각각 받습니다.</Note>
      )}
    </div>
  );
}
