import { Fragment } from "react";

const WORDS = /프로그래밍|소프트웨어|네트워크|시스템|디자인|커뮤니케이션|데이터|마케팅|매니지먼트|애니메이션|포트폴리오|스튜디오|워크숍|워크샵|세미나|인터페이스|지식재산권|콘텐츠|엔지니어링|언어|프로젝트|프레임워크|디렉션|기초|설계|실습|개론|공학|응용|기법|기반|콘셉트|트랙/g;

/** 줄을 바꿔도 되는 자리에서 나눈다. 앞에 글자가 둘은 있어야 나눈다 (뒤를 보는 정규식은 옛 사파리에서 앱이 멈춰서 쓰지 않는다) */
function split(name: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (const m of name.matchAll(WORDS)) {
    if (!/[가-힣A-Za-z]{2}$/.test(name.slice(0, m.index))) continue;
    out.push(name.slice(from, m.index));
    from = m.index;
  }
  return [...out, name.slice(from)];
}

/** 붙여 쓴 긴 과목과 트랙 이름이 말 중간에서 끊기지 않게 한다. 「안드로이드/프로그래밍」 */
export function CourseName({ name }: { name: string }) {
  return (
    <>
      {split(name).map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <wbr />}
          {part}
        </Fragment>
      ))}
    </>
  );
}
