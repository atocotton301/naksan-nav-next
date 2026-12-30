// 학번 하나에 적용되는 졸업요건. 시작 화면의 곁 판이 학번을 넣은 뒤에 보인다. 모든 학번을 견주는 표는 계산 근거 화면에 있다.
import "./my-spec.css";
import type { ReactNode } from "react";
import { takesFreeEntry } from "../data/curriculum";
import { REQ, withRequirement, type ReqStudent } from "../lib/requirements";
import { SegBar, specParts } from "../screens/Basis";
import type { Student } from "../types";

export type SpecStudent = ReqStudent & Pick<Student, "entry">;

export function MySpec({ student }: { student: SpecStudent }) {
  const spec = withRequirement(student, () => structuredClone(REQ), takesFreeEntry(student));
  const parts = specParts(spec);
  const value = (key: string) => parts.find((p) => p.key === key)?.value ?? 0;
  const { major } = spec;
  const inMajor = [`전공기초 ${major.basic}`, `전공필수 ${major.required}`].join(" · ");
  const rows: { tone?: string; name: ReactNode; credits: ReactNode; more?: ReactNode }[] = [
    { tone: "pg", name: "필수교양", credits: value("pg"), more: spec.liberalBasic.map((b) => `${b.label} ${b.need}`).join(" · ") },
    { tone: "sg", name: "선택필수교양", credits: value("sg"), more: spec.liberalAreaMin > 0 && `${spec.liberalAreaMin}개 분야 이상` },
    ...(spec.solo
      ? [{ tone: "jp", name: student.track1 ? `${student.track1.track.name} 전공` : "전공", credits: major.total, more: `${inMajor} 이상 · 제2트랙 없는 심화전공` }]
      : [
          { tone: "jp", name: "제1트랙 전공", credits: major.total, more: `${inMajor} 이상` },
          { tone: "jp", name: "제2트랙 전공", credits: major.total, more: `${inMajor} 이상` },
        ]),
    { tone: "is", name: "그 밖의 학점", credits: value("rest"), more: "어느 과목이든" },
  ];
  return (
    <div className="ms">
      <p className="ms__sum">
        <b>{spec.totalCredits}</b>학점
        <span>{spec.version} 졸업학점</span>
      </p>
      <p className="lead">졸업까지 {spec.totalCredits}학점을 아래처럼 나눠 채웁니다.</p>
      <span className="is-mine">
        <SegBar parts={parts} max={spec.totalCredits} label={`졸업학점 ${spec.totalCredits}학점의 구성. ${parts.filter((p) => p.value > 0).map((p) => `${p.name} ${p.value}학점`).join(", ")}`} values />
      </span>
      <table className="ms__rows">
        <caption className="sr">{spec.version} 졸업요건. 단위는 학점</caption>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <th scope="row">
                <span className={`dot dot--${r.tone}`} />
                <span>
                  {r.name}
                  {r.more && <small>{r.more}</small>}
                </span>
              </th>
              <td>{r.credits}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="ms__more">
        {spec.extraPoints > 0 && (
          <div>
            <dt>비교과</dt>
            <dd>{spec.extraPoints}포인트</dd>
          </div>
        )}
        <div>
          <dt>학기당 신청</dt>
          <dd>
            {spec.baseCreditsPerSemester}학점
            <small>직전 학기 평점 4.0 이상이면 {spec.maxCreditsPerSemester}학점</small>
          </dd>
        </div>
      </dl>
      {spec.note && <p className="note">※ {spec.note}</p>}
    </div>
  );
}
