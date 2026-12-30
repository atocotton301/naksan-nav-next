// 커뮤니티의 예시 글. 실제 학생이 쓴 글이 아니며 화면에 「예시 글」로 적는다.
// 트랙 창구의 글은 틀에 그 트랙의 실제 과목 이름과 학년, 학기를 넣어 만든다 (2026학년도 개설 자료). 틀에 맞는 과목이 없으면 그 틀은 쓰지 않는다.
// 과목과 교수의 평가, 학점과 취업 결과, 학교 규정은 적지 않는다. 순서, 시간표, 준비한 것, 물어볼 것만 적는다.
import { ALL, dayAfter, realCourses, roomKey, type Kind, type Post, type Reply, type Room, type Team, type Writer } from "../lib/talk";
import type { FolioCard } from "../lib/folio";
import { TRACKS } from "../state/store";
import type { Course, Family, TrackRef } from "../types";
import { normName } from "./hansung";

/* ───────── 조사 ───────── */

type Josa = "은" | "이" | "을" | "과" | "이랑" | "으로";
/** 받침이 없을 때의 꼴 */
const OPEN: Record<Josa, string> = { 은: "는", 이: "가", 을: "를", 과: "와", 이랑: "랑", 으로: "로" };
const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5 };

/** 끝소리. 0 받침 없음, 1 ㄹ 받침, 2 그 밖의 받침 */
function tail(word: string): 0 | 1 | 2 {
  // 끝의 괄호 안의 말은 조사에 영향을 주지 않는다
  const w = word.normalize("NFKC").replace(/(\s*\([^()]*\))+\s*$/, "").replace(/[^0-9A-Za-z가-힣]+$/, "");
  const last = w.slice(-1);
  if (/[가-힣]/.test(last)) {
    const jong = (last.charCodeAt(0) - 0xac00) % 28;
    return jong === 0 ? 0 : jong === 8 ? 1 : 2;
  }
  // 끝의 로마 숫자(회로이론 I)는 숫자로 읽는다
  const roman = /(?:^|[^A-Za-z])(I{1,3}|IV|V)$/.exec(w)?.[1];
  const digit = roman ? ROMAN[roman] : /\d/.test(last) ? Number(last) : undefined;
  if (digit !== undefined) return [2, 1, 0, 2, 0, 0, 2, 1, 1, 0][digit] as 0 | 1 | 2;
  // 줄임말(GUI, AI)은 글자 이름으로, 영어 낱말은 끝 글자로 어림한다
  if (/[A-Z]{2,}$/.test(w)) return /[LR]$/.test(w) ? 1 : /[MN]$/.test(w) ? 2 : 0;
  return /l$/i.test(w) ? 1 : /([mn]|ng)$/i.test(w) ? 2 : 0;
}
/** 낱말에 조사를 붙인다. j("자료구조", "을") → "자료구조를" */
export function j(word: string, josa: Josa): string {
  const t = tail(word);
  return word + (t === 0 || (t === 1 && josa === "으로") ? OPEN[josa] : josa);
}

/* ───────── 과목 고르기 ───────── */

const isReq = (c: Course) => c.category === "전공필수" && c.grade > 0 && !!c.term;
const isCap = (c: Course) => /캡스톤/.test(c.name);
/** 1-1이 0인 학기 번호 */
const semOf = (c: Course) => (c.grade - 1) * 2 + (c.term ?? 1) - 1;
const when = (c: Course) => (c.term ? `${c.grade}학년 ${c.term}학기` : `${c.grade}학년`);
/** 2026년에 그 학년인 학생의 학번 (1학년이 26학번) */
const yearOf = (grade: number) => Math.max(22, Math.min(26, 27 - grade));

/** 목록에서 아무거나 하나. 창구마다 정해진 난수를 쓴다 */
type Any = <T>(list: T[]) => T | undefined;

/** 지난 수업에서 남은 것을 부르는 말. 실기 과목이 많은 계열은 필기가 아니다 */
const LEFT: Partial<Record<Family, string>> = { dance: "연습 영상을", fineart: "작업한 것을", design: "작업 파일을", media: "작업 파일을", fashion: "작업한 것을", beauty: "실습 노트를" };

interface Facts {
  ref: TrackRef;
  name: string;
  basic?: Course;
  /** 학년과 학기가 정해진 전공필수. 이른 학기부터이고 캡스톤은 뺀다 */
  req: Course[];
  /** 후기가 모이는 과목. 전공필수 하나를 정해 두 글이 같은 과목을 말하게 한다 */
  main?: Course;
  cap?: Course;
  pick: Course[];
  left: string;
}
function factsOf(ref: TrackRef, any: Any, other?: TrackRef): Facts {
  const all = realCourses(ref);
  const req = all.filter((c) => isReq(c) && !isCap(c));
  // 두 트랙 창구에서는 다른 트랙에도 있는 과목을 빼고 고른다. 어느 트랙의 과목인지가 글의 뜻이다
  const theirs = new Set(other ? realCourses(other).map((c) => normName(c.name)) : []);
  const own = req.filter((c) => !theirs.has(normName(c.name)));
  return {
    ref,
    // 글 속에서는 「(계약학과)」 같은 덧붙임을 뺀다
    name: ref.track.name.replace(/\([^()]*\)$/, ""),
    basic: all.find((c) => c.category === "전공기초"),
    req,
    main: any(own.filter((c) => c.grade === 2 || c.grade === 3)) ?? own[0],
    cap: all.find((c) => c.category !== "전공기초" && isCap(c) && c.grade >= 3),
    pick: all.filter((c) => c.category === "전공선택" && c.grade >= 2 && c.grade <= 3 && !isCap(c)),
    left: LEFT[ref.track.family] ?? "필기를",
  };
}

/* ───────── 글의 틀 ───────── */

interface Draft {
  kind: Kind;
  course?: Course;
  title: string;
  body: string;
  entry: number;
  nick?: string;
  reply?: { entry: number; nick?: string; body: string };
}
/** 틀 하나. 그 트랙에 맞는 과목이 없으면 null */
type Make<F> = (f: F, any: Any) => Draft | null;

/** 한 트랙 창구의 틀. 앞의 것은 과목을 넣고, 뒤(*Any)의 것은 어느 트랙에서나 말이 된다 */
const reviews: Make<Facts>[] = [
  ({ req }) => {
    const c = req[0];
    return c
      ? {
          kind: "review",
          course: c,
          title: `${c.name}부터 넣고 시간표를 짰어요`,
          body: `${when(c)} 전공필수라서 그 학기는 이거부터 자리를 잡았어요. 교양은 남는 시간에 넣었고요. 필수를 나중에 넣으려다 한 번 다 엎은 적이 있어서 이제는 이 순서로 해요.`,
          entry: yearOf(c.grade + 1),
        }
      : null;
  },
  ({ req, main: c, left }, any) => {
    const prev = c && any(req.filter((p) => semOf(p) < semOf(c)));
    return c && prev
      ? {
          kind: "review",
          course: c,
          title: `${c.name} 듣기 전 방학에 한 것`,
          body: `${prev.name} 때 ${left} 다시 꺼내 봤어요. 하루에 조금씩 봐서 일주일쯤 걸렸어요. 개강하고 나면 그럴 시간이 잘 안 나더라고요.`,
          entry: yearOf(c.grade + 1),
          nick: "두번째커피",
        }
      : null;
  },
  ({ cap }) =>
    cap
      ? {
          kind: "review",
          course: cap,
          title: `${cap.name} 주제 정하기 전에`,
          body: "그동안 낸 과제를 한 폴더에 모아 봤어요. 다시 보니까 이어서 해 보고 싶은 게 하나 보이더라고요. 개강하고 찾으면 급해질 것 같아서 방학에 해 뒀어요.",
          entry: 22,
        }
      : null,
  ({ basic, req }) => {
    const next = req[0];
    return basic?.grade === 1 && next?.grade === 2
      ? {
          kind: "review",
          course: basic,
          title: `${basic.name} 들을 때 2학년 과목도 봤어요`,
          body: `1학년 때 2학년 과목 목록을 미리 열어 봤어요. ${j(next.name, "이")} ${when(next)} 전공필수길래 달력에 적어 뒀고요. 그때 적은 걸 지금도 보고 있어요.`,
          entry: 24,
        }
      : null;
  },
  ({ main: c }) =>
    c && c.grade > 1 && c.grade < 4
      ? {
          kind: "review",
          course: c,
          title: `${j(c.name, "을")} 한 해 늦게 들었어요`,
          body: `${when(c)}에 휴학을 해서 다음 해에 들었어요. ${c.term}학기에 열리는 과목이라 복학하는 학기를 거기에 맞췄어요. 휴학 생각하시면 필수가 어느 학기에 있는지 먼저 보세요.`,
          entry: 22,
          nick: "복학했어요",
        }
      : null,
  ({ main: c }) =>
    c
      ? {
          kind: "review",
          course: c,
          title: `${c.name} 첫 주에 챙긴 것`,
          body: "강의계획서를 뽑아서 시험이랑 과제 날짜를 달력에 옮겨 적었어요. 다른 과목 날짜까지 적어 두니까 겹치는 주가 보여요. 매 학기 첫 주에 이것만은 꼭 해요.",
          entry: yearOf(c.grade + 1),
        }
      : null,
  ({ main: c }) =>
    c && c.grade > 1
      ? {
          kind: "review",
          course: c,
          title: `${c.name} 듣는 학기에 같이 넣은 것`,
          body: "전공 세 개에 교양 두 개를 붙였어요. 전공끼리 하루에 몰리지 않게 요일부터 나눴고요. 다음 학기도 이렇게 짜 보려고요.",
          entry: yearOf(c.grade),
        }
      : null,
  ({ pick }, any) => {
    const c = any(pick);
    return c
      ? {
          kind: "review",
          course: c,
          title: `전공선택은 ${c.name}부터 담았어요`,
          body: "고를 게 많아서 한참 봤는데 결국 제목이 제일 궁금한 걸로 골랐어요. 빈 시간에 맞기도 했고요. 하나 정해 놓고 나머지를 붙이니까 덜 헤맸어요.",
          entry: yearOf(c.grade + 1),
        }
      : null;
  },
];
const reviewsAny: Make<Facts>[] = [
  () => ({
    kind: "review",
    title: "남은 학점을 종이에 적어 봤어요",
    body: "3학년 끝나고 졸업요건 표를 보면서 들은 과목을 하나씩 지웠어요. 남은 칸이 보이니까 4학년 계획이 금방 나오더라고요. 애매한 과목은 표시해 뒀다가 사무실에 한꺼번에 물어봤어요.",
    entry: 23,
  }),
  () => ({
    kind: "review",
    title: "시간표는 두 개 만들어 두세요",
    body: "수강신청 날 담으려던 과목이 하나 빠져서 급하게 아무거나 넣은 적이 있어요. 그다음부터는 꼭 들어야 하는 과목만 똑같이 두고 나머지를 바꾼 표를 하나 더 만들어요.",
    entry: 24,
    nick: "시간표수정중",
  }),
  () => ({
    kind: "review",
    title: "들은 과목은 학기 끝날 때 바로 적어요",
    body: "나중에 한꺼번에 하려니까 어느 학기에 뭘 들었는지 헷갈렸어요. 이제는 종강하는 날 과목 이름이랑 학점만 적어 둬요.",
    entry: 23,
  }),
];
const asks: Make<Facts>[] = [
  ({ basic }) =>
    basic?.grade === 1 && !basic.term
      ? {
          kind: "ask",
          title: `${basic.name} 몇 학기에 들으셨어요?`,
          body: "두 학기 다 열려서 언제 넣을지 고민이에요. 1학기에 듣고 싶은데 교양이 벌써 많이 찼어요.",
          entry: 26,
          reply: { entry: 24, body: "저는 2학기에 들었어요. 1학기에는 필수교양을 먼저 넣었고요." },
        }
      : null,
  ({ req }) => {
    const a = req.find((x) => req.some((y) => y !== x && semOf(y) === semOf(x)));
    const b = a && req.find((y) => y !== a && semOf(y) === semOf(a));
    return a && b
      ? {
          kind: "ask",
          title: `${when(a)} 전공필수 두 개 같이 들으셨어요?`,
          body: `${j(a.name, "과")} ${j(b.name, "이")} 같은 학기에 있더라고요. 둘 다 넣으면 교양은 몇 개까지 들으셨는지 궁금해요.`,
          entry: yearOf(a.grade - 1),
          reply: { entry: 22, body: "저는 둘 다 듣고 교양은 하나만 넣었어요." },
        }
      : null;
  },
  ({ ref, name }) =>
    mates(ref).length
      ? {
          kind: "ask",
          title: "제2트랙 정할 때 뭐부터 보셨어요?",
          body: `${name}만 정했고 제2트랙은 아직이에요. 과목 이름만 봐서는 잘 모르겠어요.`,
          entry: 26,
          reply: { entry: 23, nick: "창가자리", body: "저는 전공필수가 몇 학년 몇 학기에 있는지부터 봤어요. 제1트랙이랑 겹치는 학기가 적은 쪽으로 정했어요." },
        }
      : null,
  ({ req, left }, any) => {
    const c = any(req.filter((x) => req.some((p) => semOf(p) < semOf(x))));
    const prev = c && any(req.filter((p) => semOf(p) < semOf(c)));
    return c && prev
      ? {
          kind: "ask",
          title: `${c.name} 전에 뭘 봐 두면 좋을까요?`,
          body: "다음 학기에 들으려고요. 방학에 시간이 좀 있어서 미리 하나만 봐 두고 싶어요.",
          entry: yearOf(c.grade - 1),
          reply: { entry: 22, body: `${prev.name} 때 ${left} 다시 보는 것부터 해 보세요. 저는 그렇게 했어요.` },
        }
      : null;
  },
  ({ req, pick }) =>
    req.length > 1 && pick.length > 2
      ? {
          kind: "ask",
          title: "전공선택은 어떻게 고르세요?",
          body: "전공필수는 정해져 있어서 그냥 넣었는데 전공선택이 남았어요. 과목 이름 보고 고르는지 시간 보고 고르는지 궁금해요.",
          entry: 25,
          nick: "새벽네시",
        }
      : null,
  ({ req }) =>
    req[0]?.grade === 2 && req.some((c) => c.grade === 3)
      ? {
          kind: "ask",
          title: "2학년 때 전공필수 어디까지 들으셨어요?",
          body: `저는 ${req[0].name}까지 들었고 나머지는 3학년으로 넘어갔어요. 3학년 때 몰릴까 봐 걱정돼요.`,
          entry: 25,
        }
      : null,
];
const asksAny: Make<Facts>[] = [
  () => ({
    kind: "ask",
    title: "한 학기에 전공 몇 개 들으세요?",
    body: "다음 학기에 전공 네 개랑 교양 두 개로 짜 봤어요. 이렇게 들어 보신 분 계시면 이야기 듣고 싶어요.",
    entry: 25,
    reply: { entry: 23, body: "저도 그렇게 들은 적 있어요. 전공이 이틀에 몰리지 않게 나눠 놓으세요." },
  }),
  () => ({
    kind: "ask",
    title: "통학 먼 분들 시간표 어떻게 짜세요?",
    body: "왕복 세 시간이라 하루는 비우고 싶어요. 그러면 다른 날이 너무 길어져서 고민이에요.",
    entry: 24,
    nick: "왕복세시간",
    reply: { entry: 22, body: "저는 하루 비우고 나머지 날은 오전부터 들었어요. 점심시간은 꼭 남겨 두세요." },
  }),
  () => ({
    kind: "ask",
    title: "2학년 올라가면서 전공 얼마나 늘리셨어요?",
    body: "1학년이라 아직 교양이 더 많아요. 2학년 1학기에 전공을 몇 개로 시작하면 좋을지 모르겠어요.",
    entry: 26,
    reply: { entry: 24, body: "저는 세 개로 시작했어요. 나머지는 필수교양 남은 걸 넣었고요." },
  }),
];

/** 두 트랙 창구의 틀. a와 b는 트랙 이름 순서라서 어느 쪽이 제1트랙이든 같은 글이 나온다 */
type Pair = { a: Facts; b: Facts; /** 후기가 모이는 트랙과 다른 트랙 */ on: Facts; off: Facts };
const pairReviews: Make<Pair>[] = [
  ({ on: { main: c }, off }) =>
    c
      ? {
          kind: "review",
          course: c,
          title: `${c.name} 자리를 먼저 비워 두세요`,
          body: `${off.name} 과목부터 다 넣었더니 ${j(c.name, "이")} 들어갈 데가 없었어요. 결국 처음부터 다시 짰어요. 두 트랙이면 전공필수를 같이 놓고 시작하는 게 나아요.`,
          entry: yearOf(c.grade + 1),
          nick: "시간표수정중",
        }
      : null,
  ({ on, off }) =>
    on.main && on.main.grade > 1
      ? {
          kind: "review",
          course: on.main,
          title: `${on.main.name} 듣는 학기에 같이 넣은 것`,
          body: `${on.name}에서 두 과목 넣고 ${off.name}에서 한 과목만 넣었어요. 반대로 한 학기도 있었는데 어느 쪽이든 하나를 적게 두니까 시간표가 짜졌어요.`,
          entry: yearOf(on.main.grade + 1),
        }
      : null,
  ({ off: { main: c } }) =>
    c
      ? {
          kind: "review",
          course: c,
          title: `${c.name} 첫 주에 챙긴 것`,
          body: "강의계획서를 다 펴 놓고 시험이랑 과제 날짜를 한 달력에 적었어요. 두 트랙 시험이 겹치는 주가 보여서 그 주는 약속을 안 잡아요.",
          entry: yearOf(c.grade + 1),
          nick: "월요일아침",
        }
      : null,
  ({ a, b }) => {
    const c = a.req.find((x) => b.req.some((y) => semOf(y) === semOf(x) + 1 && normName(y.name) !== normName(x.name)));
    const next = c && b.req.find((y) => semOf(y) === semOf(c) + 1);
    return c && next
      ? {
          kind: "review",
          course: next,
          title: "두 트랙 필수를 번갈아 들었어요",
          body: `${j(c.name, "을")} 듣고 다음 학기에 ${j(next.name, "을")} 들었어요. 한 학기씩 번갈아 놓으니까 시험 기간에 볼 게 한쪽으로 모이더라고요.`,
          entry: yearOf(next.grade + 1),
        }
      : null;
  },
  ({ a, b }) =>
    a.basic?.grade === 1 && b.basic?.grade === 1 && normName(a.basic.name) !== normName(b.basic.name) && [a, b].every((f) => f.req[0]?.grade === 2)
      ? {
          kind: "review",
          course: a.basic,
          title: "전공기초 두 개는 1학년에 들었어요",
          body: `${j(a.basic.name, "이랑")} ${j(b.basic.name, "을")} 1학년 때 들어 뒀어요. 2학년부터는 두 트랙 전공필수가 같이 나와서 그 전에 끝내고 싶었어요.`,
          entry: 24,
        }
      : null,
];
const pairReviewsAny: Make<Pair>[] = [
  ({ a, b }) => ({
    kind: "review",
    title: "두 트랙 과목을 한 장에 적어 봤어요",
    body: `종이를 반으로 접어서 왼쪽에는 ${a.name} 오른쪽에는 ${b.name} 과목을 적었어요. 같은 학기에 몰린 데가 바로 보여서 하나를 다음 해로 옮겼어요.`,
    entry: 23,
  }),
  () => ({
    kind: "review",
    title: "공지는 두 군데 다 봐야 해요",
    body: "두 트랙이면 챙겨 볼 공지도 두 배예요. 저는 월요일마다 양쪽을 한 번씩 훑어봐요. 하나 놓치고 나서 생긴 버릇이에요.",
    entry: 24,
  }),
  () => ({
    kind: "review",
    title: "전공 학점은 트랙마다 따로 세세요",
    body: "합쳐서 세다가 한쪽이 모자란 걸 3학년 끝나고 알았어요. 4학년에 그쪽 과목을 더 넣어서 맞췄고요. 처음부터 두 칸으로 나눠 적으면 이런 일이 없을 거예요.",
    entry: 22,
  }),
];
const pairAsks: Make<Pair>[] = [
  ({ a, b }) => {
    // 입학하자마자인 1학년 1학기는 「앞 학기」가 없어서 뺀다
    const x = a.req.find((p) => semOf(p) > 0 && b.req.some((q) => semOf(q) === semOf(p) && normName(q.name) !== normName(p.name)));
    const y = x && b.req.find((q) => semOf(q) === semOf(x) && normName(q.name) !== normName(x.name));
    return x && y
      ? {
          kind: "ask",
          title: `${when(x)}에 두 트랙 필수가 같이 있어요`,
          body: `${j(x.name, "과")} ${j(y.name, "이")} 같은 학기에 있어요. 둘 다 들으신 분은 교양을 어떻게 하셨어요?`,
          entry: yearOf(x.grade - 1),
          reply: { entry: 22, body: "저는 그 학기에 거의 전공만 들었어요. 교양은 앞 학기에 당겨 넣었고요." },
        }
      : null;
  },
  ({ a, b }, any) => {
    const theirs = new Set(realCourses(b.ref).map((c) => normName(c.name)));
    const c = any(realCourses(a.ref).filter((x) => x.category !== "전공기초" && theirs.has(normName(x.name))));
    return c
      ? {
          kind: "ask",
          title: `${j(c.name, "은")} 어느 트랙 학점인가요?`,
          body: "두 트랙 과목 목록에 다 있더라고요. 한 번 들으면 어느 쪽에 들어가는지 아시는 분 있나요?",
          entry: 25,
          reply: { entry: 23, body: "저도 헷갈려서 사무실에 전화했어요. 이런 건 직접 물어보는 게 제일 빨라요." },
        }
      : null;
  },
  ({ a, b }) =>
    a.cap && b.cap && semOf(a.cap) === semOf(b.cap) && normName(a.cap.name) !== normName(b.cap.name)
      ? {
          kind: "ask",
          title: "캡스톤 두 개를 같이 들으신 분 있나요?",
          body: `${j(a.cap.name, "이랑")} ${j(b.cap.name, "이")} 둘 다 ${when(a.cap)}에 있어요. 한 학기에 넣을지 나눠 넣을지 못 정했어요.`,
          entry: 24,
        }
      : null,
];
const pairAsksAny: Make<Pair>[] = [
  ({ a, b }) => ({
    kind: "ask",
    title: "둘 중에 뭘 제1트랙으로 하셨어요?",
    body: `${j(a.name, "이랑")} ${j(b.name, "을")} 같이 하려고 해요. 순서를 어떻게 정하셨는지 궁금해요.`,
    entry: 26,
    reply: { entry: 24, body: "저는 1학년 때 먼저 들어 본 쪽을 제1트랙으로 뒀어요." },
  }),
  ({ a, b }) => ({
    kind: "ask",
    title: "두 트랙이면 전공 몇 개씩 넣으세요?",
    body: `다음 학기에 ${a.name} 두 개랑 ${b.name} 두 개로 생각하고 있어요. 이렇게 들어 보신 분 있나요?`,
    entry: 25,
    reply: { entry: 23, body: "저는 세 개랑 한 개로 들은 학기도 있었어요. 전공필수가 있는 쪽을 더 넣었어요." },
  }),
  () => ({
    kind: "ask",
    title: "공강 하루 만드신 분 있나요?",
    body: "두 트랙 시간표를 맞추다 보니 매일 학교에 가게 됐어요. 하루라도 비우신 분은 뭐부터 정하셨는지 알려 주세요.",
    entry: 25,
    nick: "공강사수",
    reply: { entry: 22, body: "비울 날을 먼저 정하고 전공필수가 그날에 있으면 다른 날로 바꿨어요." },
  }),
];

/* ───────── 창구마다 여섯 개 고르기 ───────── */

/** 글자에서 정해지는 난수. 같은 창구는 언제나 같은 글을 보인다 */
function dice(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 같은 학부의 다른 트랙. 예시 글쓴이의 짝 트랙으로 쓴다. 트랙이 하나뿐인 학과면 없다. 무용과 회화는 한 학부지만 서로 짝짓지 않는다 */
const mates = (ref: TrackRef) =>
  TRACKS.filter((r) => r.unit === ref.unit && r.college === ref.college && r.track.id !== ref.track.id && (ref.unit !== "예술학부" || r.track.family === ref.track.family));

/** 섞는 순서를 정하는 말. 예시 학생의 창구 셋에서 같은 틀이 겹치지 않는 것으로 골랐다 */
const SALT = "낙산 81";
const cache = new Map<string, Post[]>();

/** 창구의 예시 글. 후기 셋과 질문 셋이다 */
export function samplesOf(room: Pick<Room, "refs">): Post[] {
  const key = roomKey(room.refs.map((r) => r.track.id));
  const hit = cache.get(key);
  if (hit) return hit;
  const roll = dice(`${SALT} ${key}`);
  const any: Any = (list) => list[Math.floor(roll() * list.length)];
  const shuffle = <T>(list: T[]) => list.map((v) => [roll(), v] as const).sort((x, y) => x[0] - y[0]).map(([, v]) => v);
  const refs = key.split("+").map((id) => room.refs.find((r) => r.track.id === id)!);
  const [a, b] = refs.map((ref, i) => factsOf(ref, any, refs[1 - i]));

  /** 과목이 든 글을 n개까지, 모자라면 어디서나 되는 글로 셋을 채운다. tag와 순번이 글의 id가 되어 틀의 순서를 바꾸지 않는 한 답글이 제자리에 남는다 */
  const take = <F>(f: F, tag: string, n: number, own: Make<F>[], more: Make<F>[]) => {
    const made = (list: Make<F>[], t: string) =>
      shuffle(list.map((make, i) => ({ make, id: `${t}${i}` }))).flatMap(({ make, id }) => {
        const draft = make(f, any);
        return draft ? [{ ...draft, id }] : [];
      });
    const first = made(own, tag).slice(0, n);
    return [...first, ...made(more, `${tag}x`).slice(0, 3 - first.length)];
  };
  const pair = b && (roll() < 0.5 ? { a: a!, b, on: a!, off: b } : { a: a!, b, on: b, off: a! });
  const good = pair ? take(pair, "r", 3, pairReviews, pairReviewsAny) : take(a!, "r", 3, reviews, reviewsAny);
  const asked = pair ? take(pair, "q", 2, pairAsks, pairAsksAny) : take(a!, "q", 2, asks, asksAny);

  const writer = (entry: number, nick?: string): Omit<Reply, "id" | "body"> => {
    const me = a!.ref.track.id;
    // 두 트랙 창구는 어느 쪽이 제1트랙이든 온다. 한 트랙 창구는 같은 학부의 다른 트랙과 짝을 짓고 1학년(26학번)은 하나만 둔다
    const mate = b ? b.ref.track.id : entry === 26 ? undefined : any(mates(a!.ref))?.track.id;
    const tracks: [string, string | null] = !mate ? [me, null] : roll() < 0.5 ? [me, mate] : [mate, me];
    return { nick: nick ?? `${entry}학번`, entry, tracks, at: null };
  };
  const order = [good[0], asked[0], good[1], asked[1], asked[2], good[2]].flatMap((d) => d ?? []);
  const posts = order.map((d): Post => {
    const id = `ex:${key}:${d.id}`;
    return {
      ...writer(d.entry, d.nick),
      id,
      room: key,
      kind: d.kind,
      course: d.course?.name,
      title: d.title,
      body: d.body,
      replies: d.reply ? [{ ...writer(d.reply.entry, d.reply.nick), id: `${id}:r`, body: d.reply.body }] : [],
      sample: true,
    };
  });
  cache.set(key, posts);
  return posts;
}

/* ───────── 함께 쓰는 창구: 팀원 모집과 포트폴리오 ───────── */

/** 예시 글쓴이. 별명은 학번 두 자리로 둔다 */
const by = (entry: number, one: string, two: string | null = null): Writer & { at: null } => ({ nick: `${entry}학번`, entry, tracks: [one, two], at: null });

/** due는 보는 날에서 며칠 뒤인지. 언제 열어도 마감이 지나 있지 않다. 대회의 이름은 지어낸 것이라 「예시」를 붙인다 */
const TEAMS: { by: Writer & { at: null }; title: string; body: string; team: Omit<Team, "due"> & { due: number }; reply?: { by: Writer & { at: null }; body: string } }[] = [
  {
    by: by(24, "웹공학트랙", "빅데이터트랙"),
    title: "발표 자료 만드실 분 한 명 구해요",
    body: "웹앱은 거의 다 만들었고 발표 자료가 남았어요. 일주일에 한 번 학교에서 만나고 나머지는 글로 이야기해요.",
    team: { contest: "교내 공모전 (예시)", due: 3, need: 1, roles: ["디자인", "발표"] },
    reply: { by: by(25, "시각디자인트랙"), body: "디자인 역할로 같이 하고 싶습니다. 수업에서 발표 자료를 만들어 본 적이 있어요." },
  },
  {
    by: by(25, "빅데이터트랙"),
    title: "처음 나가는 사람끼리 해 봐요",
    body: "저도 대회는 처음이에요. 방학 동안 연습 문제부터 같이 풀어 보려고 해요.",
    team: { contest: "데이터 분석 대회 (예시)", due: 12, need: 3, roles: ["데이터 분석", "개발"] },
  },
  {
    by: by(23, "기업경영트랙", "모바일소프트웨어트랙"),
    title: "기획부터 같이 할 두 분 찾아요",
    body: "아이디어는 아직 정하지 않았어요. 하나씩 가져와서 첫 모임에서 고르면 좋겠어요.",
    team: { contest: "앱 개발 대회 (예시)", due: 24, need: 2, roles: ["기획", "개발", "디자인"] },
  },
  {
    by: by(24, "영상·애니메이션디자인트랙"),
    title: "촬영하실 분 구했어요",
    body: "답글 주신 분과 같이 하기로 했어요. 다음에 또 올릴게요.",
    team: { contest: "영상 공모전 (예시)", due: 8, need: 1, roles: ["영상"], closed: true },
  },
];
/** ago는 보는 달에서 몇 달 전인지 */
const WORKS: { by: Writer & { at: null }; body: string; ago: number; card: FolioCard; reply?: { by: Writer & { at: null }; body: string } }[] = [
  {
    by: by(24, "웹공학트랙", "UX/UI디자인트랙"),
    body: "처음으로 끝까지 만들어 본 웹앱이에요. 써 보고 불편한 곳을 알려 주세요.",
    ago: 1,
    card: { kind: "project", title: "빈 강의실 찾기 웹앱 (예시)", org: "수업 팀 프로젝트", role: "화면 개발", body: "시간표를 요일과 시간으로 나눠 지금 비어 있는 강의실을 보여 줍니다.", tags: ["React", "TypeScript"] },
    reply: { by: by(25, "웹공학트랙"), body: "층으로도 고를 수 있으면 좋겠어요." },
  },
  {
    by: by(23, "기업경영트랙", "빅데이터트랙"),
    body: "발표 순서를 세 번 바꾸고 나서야 말이 이어졌어요.",
    ago: 2,
    card: { kind: "award", title: "교내 공모전 (예시)", award: "우수상", org: "교내", body: "설문 응답을 모아 학교 앞 가게의 붐비는 시간을 정리했습니다.", tags: ["기획", "데이터 분석"] },
  },
  {
    by: by(25, "모바일소프트웨어트랙"),
    body: "한 학기 동안 일주일에 한 번씩 만났어요. 다음 학기에 같이 하실 분은 답글 남겨 주세요.",
    ago: 1,
    card: { kind: "activity", title: "코딩 스터디 (예시)", org: "학과 스터디", role: "모임 진행", tags: ["파이썬"] },
  },
];

let shared: { day: string; posts: Post[] } = { day: "", posts: [] };
/** 함께 쓰는 창구의 예시 글. 날이 바뀌면 마감일을 다시 센다. 순번이 글의 id가 되어 순서를 바꾸지 않는 한 답글이 제자리에 남는다 */
export function sharedSamples(): Post[] {
  const day = dayAfter(0);
  if (shared.day === day) return shared.posts;
  const post = (id: string, d: { by: Writer & { at: null }; body: string; reply?: { by: Writer & { at: null }; body: string } }) => ({
    ...d.by,
    id: `ex:${ALL}:${id}`,
    room: ALL,
    body: d.body,
    replies: d.reply ? [{ ...d.reply.by, id: `ex:${ALL}:${id}:r`, body: d.reply.body }] : [],
    sample: true,
  });
  const monthAgo = (n: number) => new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1 - n)).toISOString().slice(0, 7);
  const posts: Post[] = [
    ...TEAMS.map((d, i): Post => ({ ...post(`t${i}`, d), kind: "team", title: d.title, team: { ...d.team, due: dayAfter(d.team.due) } })),
    ...WORKS.map((d, i): Post => ({ ...post(`w${i}`, d), kind: "work", title: d.card.title, work: { ...d.card, when: monthAgo(d.ago) } })),
  ];
  shared = { day, posts };
  return posts;
}
