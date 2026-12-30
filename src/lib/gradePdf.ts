// 종합정보시스템의 「개인별 교육과정 이수 현황」을 PDF로 저장한 것에서 학기와 과목을 읽는다.
// 글자와 자리는 lib/pdfText가 꺼내고 여기서는 자리를 보고 표를 다시 짠다. 읽은 표는 lib/pasteImport에 넘겨 붙여 넣은 표와 똑같이 확인한다.
//
// 종이 한 장에 학기 상자가 두 단으로 놓인다. 상자마다 「2026 학년도 1 학기」 제목, 학점 요약, 표 머리(구분, 교과명, 학점, 성적, 현재트랙), 과목 줄이 있다.
// 학점이 적힌 줄을 과목 하나로 본다. 긴 이름은 칸 안에서 여러 줄로 접히는데 칸의 글은 늘 가운데에 놓이므로 접힌 줄들의 한가운데가 학점 줄과 맞게 나눈다.
// 학기가 많으면 상자가 다음 쪽으로 넘어간다. 넘어간 쪽의 첫 제목 위에 있는 글은 같은 단에서 앞서 열린 학기의 것이라 그 아래에 이어 붙인 뒤 읽는다.
// 읽지 못한 학기와 과목은 조용히 넘기지 않는다. 학교가 적은 신청학점과 취득학점에 맞춰 보고 다르면 알린다 (sheetGaps).
// 「성적조회(현학기)」를 저장한 PDF는 학기 하나가 열한 칸짜리 표로 놓인다. 칸이 모두 제자리에 있을 때만 읽고 하나라도 어긋나면 표를 붙여 넣으라고 알린다 (readNow).
// 이 기기 안에서만 읽는다. 파일을 어디에도 보내지 않는다.
import { calIndex } from "../state/store";
import { gradeOf, KIND_WORDS, NOW_HEAD, RE_CODE, SHEET_HEAD, splitAgain } from "./pasteImport";
import { PdfError, readPdf, type PdfPage } from "./pdfText";

export interface GradeRow {
  /** 표의 구분: 교필, 선필교, 일교, 전기, 전필, 전선, 일선. 부전공이나 교직처럼 다른 구분은 적힌 그대로다 */
  kind: string;
  name: string;
  credits: number;
  grade: string;
  /** 선택필수교양의 분야. 「선필교(인문학 분야)」의 괄호 안이다 */
  area?: string;
  /** 「현재 : 제1트랙」처럼 어느 트랙에 세는지 */
  slot?: 1 | 2;
  /** 이름 앞에 재수강 표시 (R)이 있었는지 */
  again?: boolean;
  /** 현학기 표에만 있다 */
  code?: string;
}
export interface GradeTerm {
  year: number;
  term: 1 | 2;
  /** 그 학기 뒤 방학의 계절학기 */
  season: boolean;
  rows: GradeRow[];
  /** 상자 위의 학점 요약에 적힌 신청학점과 취득학점. 읽은 과목의 합과 맞춰 본다 */
  applied?: number;
  earned?: number;
}
export interface GradeSheet {
  studentId?: string;
  /** 학번 옆에 적힌 학과나 트랙 이름 */
  dept?: string;
  /** 앞 학기부터. 과목을 하나도 읽지 못한 학기도 rows가 빈 채로 남긴다 */
  terms: GradeTerm[];
  /** 맨 위에 적힌 전체 취득학점 */
  earned?: number;
  /** 몇 학기인지 알 수 없는 제목. 그 상자의 과목은 담지 않고 알린다 */
  unread?: string[];
  /** 「성적조회(현학기)」의 표. 학기가 하나뿐이라 다닌 학기를 알 수 없고 분야와 트랙도 적혀 있지 않다 */
  now?: boolean;
}

interface Word {
  text: string;
  x: number;
  end: number;
  y: number;
  size: number;
}

const HALF: Record<string, [1 | 2, boolean]> = { "1": [1, false], "2": [2, false], 여름: [1, true], 하계: [1, true], 겨울: [2, true], 동계: [2, true] };
const RE_TITLE = /^(20\d{2})학년도(?:제)?(?:(1|2|여름|하계|겨울|동계)(?:계절)?(?:학기|수업)|계절(?:학기|수업)\((여름|하계|겨울|동계)\))$/;
/** 학기 상자의 제목처럼 생긴 글. 위의 꼴이 아니면 몇 학기인지 모르는 상자다 */
const RE_BOX = /^20\d{2}학년도.{0,12}(?:학기|수업)(?:\(.{1,8}\))?$/;
const tight = (s: string) => s.replace(/\s+/g, "");
/** 학점 칸의 숫자. 편입이나 교류로 인정받은 학점은 소수일 수 있다 */
const RE_SUM = /^\d{1,3}(\.\d+)?$/;

/** 표의 글자 크기. 자리를 재는 값은 모두 이 크기일 때의 pt다 */
const BODY = 7.5;
/** 칸 안에서 접힌 줄의 간격 */
const LINE = 9;
/** 용지나 배율이 다르게 저장한 PDF도 같은 자로 잰다. 가장 많이 나온 글자 크기가 표의 글자다. 과목이 몇 줄뿐인 쪽은 머리글이 더 많을 수 있어 쪽마다 재지 않고 파일 전체에서 한 번만 잰다 */
function scaled(pages: PdfPage[]): PdfPage[] {
  const count = new Map<number, number>();
  for (const r of pages.flatMap((p) => p.runs)) {
    const size = Math.round(r.size * 10) / 10;
    count.set(size, (count.get(size) ?? 0) + r.text.trim().length);
  }
  const [size = BODY] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [];
  const k = size > 0 ? BODY / size : 1;
  if (Math.abs(k - 1) < 0.03) return pages;
  return pages.map((page) => ({ ...page, width: page.width * k, height: page.height * k, runs: page.runs.map((r) => ({ ...r, x: r.x * k, end: r.end * k, y: r.y * k, size: r.size * k })) }));
}

/** 글자마다 나온 조각을 이어 붙인다. gap은 글자 크기의 몇 배까지 한 덩어리로 볼지다 */
function joinRuns(page: PdfPage, gap: number): Word[] {
  const runs = page.runs.filter((r) => r.text.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: (typeof runs)[] = [];
  for (const r of runs) {
    const line = lines[lines.length - 1];
    if (line && Math.abs(line[0]!.y - r.y) < 1) line.push(r);
    else lines.push([r]);
  }
  return lines.flatMap((line) => {
    const out: Word[] = [];
    for (const r of line.sort((a, b) => a.x - b.x)) {
      const last = out[out.length - 1];
      const space = last ? r.x - last.end : Infinity;
      if (last && space < r.size * gap && Math.abs(last.size - r.size) < 1) {
        last.text += (space > r.size * 0.15 ? " " : "") + r.text;
        last.end = r.end;
      } else out.push({ text: r.text, x: r.x, end: r.end, y: r.y, size: r.size });
    }
    return out;
  });
}

const mid = (w: Word) => (w.x + w.end) / 2;
/** 첫 과목의 위와 마지막 과목의 아래로 이만큼까지가 표다. 이름이 여섯 줄로 접혀도 이 안에 있다 */
const FAR = 26;
const joined = (list: Word[]) =>
  list
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((w) => w.text.trim())
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

/** 한 칸짜리 글들을 과목마다 나눈다. 줄의 차례는 바뀌지 않으므로 차례대로 끊되, 묶음의 한가운데가 과목 줄(ys)에서 가장 덜 벗어나고 덜 벌어지게 끊는다. blank는 빈 칸의 벌점이다 */
function deal(words: Word[], ys: number[], blank = 30): Word[][] {
  const lines: { y: number; words: Word[] }[] = [];
  for (const w of [...words].sort((a, b) => a.y - b.y)) {
    const last = lines[lines.length - 1];
    if (last && w.y - last.y < 2) last.words.push(w);
    else lines.push({ y: w.y, words: [w] });
  }
  /** cost[i][j]: 앞의 i개 과목에 앞의 j줄을 나누었을 때 벗어난 만큼. from은 마지막 묶음이 시작하는 줄이다 */
  const cost = [[0, ...lines.map(() => Infinity)]];
  const from: number[][] = [[]];
  // 칸 안의 줄 간격보다 많이 떨어진 두 줄은 다른 칸일 때가 많다
  const gap = lines.map((l, k) => (k ? Math.max(0, l.y - lines[k - 1]!.y - LINE - 1) * 2 : 0));
  ys.forEach((y, i) => {
    cost.push(cost[i]!.map((c) => c + blank));
    from.push(lines.map((_, j) => j).concat(lines.length));
    for (let a = 0; a < lines.length; a++) {
      let apart = 0;
      for (let b = a + 1; b <= lines.length; b++) {
        if (b > a + 1) apart += gap[b - 1]!;
        const [top, low] = [lines[a]!.y, lines[b - 1]!.y];
        const off = cost[i]![a]! + Math.abs((top + low) / 2 - y) + (low - top) * 0.1 + apart;
        if (off < cost[i + 1]![b]!) {
          cost[i + 1]![b] = off;
          from[i + 1]![b] = a;
        }
      }
    }
  });
  const out: Word[][] = [];
  for (let i = ys.length, j = lines.length; i > 0; i--) {
    const a = from[i]![j]!;
    out.unshift(lines.slice(a, j).flatMap((l) => l.words));
    j = a;
  }
  return out;
}

/** 학기 상자 하나의 과목과 학점 요약. inside는 제목 아래의 글이다 */
function readBox(inside: Word[]): Pick<GradeTerm, "rows" | "applied" | "earned"> {
  const [head, ...again] = inside.filter((w) => /^교과목?명$/.test(tight(w.text))).sort((a, b) => a.y - b.y);
  /** 요약의 머리 아래에 적힌 숫자 */
  const under = (name: string) => {
    const at = head && inside.find((w) => tight(w.text) === name && w.y < head.y);
    const hit = at && inside.find((w) => w.y > at.y + 3 && w.y < head.y - 3 && Math.abs(mid(w) - mid(at)) < 14 && RE_SUM.test(tight(w.text)));
    return hit ? Number(hit.text) : undefined;
  };
  // 칸이 좁으면 「학점」이 두 줄로 접힌다. 위아래로 놓인 글자를 한 칸으로 잇는다
  const heads = head ? inside.filter((w) => Math.abs(w.y - head.y) < 8) : [];
  const cell = (re: RegExp) => heads.find((w) => re.test(tight(joined(heads.filter((o) => Math.abs(mid(o) - mid(w)) < 5)))));
  const [kind, credit, grade] = [cell(/^구분$/), cell(/^학점$/), cell(/^성적$/)];
  const sums = { applied: under("신청학점"), earned: under("취득학점") };
  if (!kind || !credit || !grade) return { rows: [], ...sums };
  const floor = Math.max(...heads.map((w) => w.y)) + 4;
  // 쪽마다 표의 머리가 되풀이되기도 한다
  const all = inside.filter((w) => w.y > floor && !again.some((h) => Math.abs(h.y - w.y) < 5));
  const near = (w: Word, h: Word, reach = 12) => Math.abs(mid(w) - mid(h)) < reach;
  // 학점 칸의 숫자가 있는 줄이 과목 하나다
  const rows = all.filter((w) => RE_SUM.test(w.text.trim()) && near(w, credit)).sort((a, b) => a.y - b.y);
  if (!rows.length) return { rows: [], ...sums };
  const body = all.filter((w) => !rows.includes(w) && w.y > rows[0]!.y - FAR && w.y < rows[rows.length - 1]!.y + FAR);
  const ys = rows.map((w) => w.y);
  // 이름이 「전기전자회로실험」처럼 구분과 같은 글자로 시작하기도 하므로 글자가 아니라 자리로 가른다
  const grades = deal(body.filter((w) => near(w, grade)), ys);
  const notes = deal(body.filter((w) => w.x > grade.end && !near(w, grade)), ys, 4);
  const kinds = deal(body.filter((w) => near(w, kind, 14)), ys);
  const titles = deal(body.filter((w) => w.x > kind.end && w.x < credit.x && !near(w, kind, 14) && !near(w, credit)), ys);
  const list = rows.flatMap((r, i): GradeRow[] => {
    const { name, again } = splitAgain(joined(titles[i]!));
    if (!name) return [];
    const note = tight(joined(notes[i]!));
    const area = (/선필교\((.+?)(?:분야)?\)/.exec(note) ?? /^(.+?)분야$/.exec(note))?.[1];
    const slot = /제([12])트랙/.exec(note)?.[1];
    return [{ kind: tight(joined(kinds[i]!)), name, credits: Number(r.text), grade: tight(joined(grades[i]!)), ...(again && { again }), ...(area && { area }), ...(slot && { slot: Number(slot) as 1 | 2 }) }];
  });
  return { rows: list, ...sums };
}

/** 브라우저가 쪽마다 위에 적는 날짜와 제목, 아래에 적는 주소와 쪽 번호를 뺀다 */
function trimmed(words: Word[]): Word[] {
  if (!words.length) return words;
  const [top, low] = [Math.min(...words.map((w) => w.y)), Math.max(...words.map((w) => w.y))];
  const lineAt = (y: number) => words.filter((w) => Math.abs(w.y - y) < 3);
  const dated = lineAt(top).some((w) => /^\d{1,4}\s*[./-]\s*\d{1,2}\s*[./-]\s*\d{1,4}.*\d:\d\d/.test(w.text));
  const paged = lineAt(low).some((w) => /^\d+\s*\/\s*\d+$|^(?:https?|file):/.test(w.text.trim()));
  return words.filter((w) => !(dated && w.y - top < 3) && !(paged && low - w.y < 3));
}

/** 「성적조회(현학기) 및 이의신청」을 저장한 것인지. 메뉴까지 찍힌 누적 성적표에도 이 이름이 있을 수 있어 표의 머리로 가른다 */
const isNow = (pages: PdfPage[]) => {
  const texts = pages.map((p) => tight(joinRuns(p, 2).map((w) => w.text).join("")));
  return texts.some((t) => /과목코드/.test(t) && /분반/.test(t) && /성적이의|담당교수/.test(t)) || (texts.some((t) => /현학기/.test(t)) && !texts.some((t) => /누적/.test(t)));
};
const RE_NOW_TERM = /(20\d{2})학년도(?:제)?(1|2|여름|하계|겨울|동계)(?:계절)?(?:학기|수업)/;

/**
 * 현학기 표를 읽는다. 과목코드가 있는 줄이 과목 하나다. 번호가 1부터 빠짐없이 이어지고 줄마다 이수구분과 학점이 하나씩 있고 이름이 그 줄 가운데에 놓여야 한다.
 * 하나라도 다르면 null이다. 담당교수와 전화, 이메일 칸은 읽지 않는다
 */
function readNow(pages: PdfPage[]): GradeTerm | null {
  const terms = new Map<string, Pick<GradeTerm, "year" | "term" | "season">>();
  const rows: GradeRow[] = [];
  let heads: Record<"code" | "section" | "kind" | "credit" | "grade", Word> | null = null;
  for (const page of pages) {
    const words = trimmed(joinRuns(page, 0.7));
    for (const w of joinRuns(page, 2)) {
      const m = RE_NOW_TERM.exec(tight(w.text));
      if (m) terms.set(m[0], { year: Number(m[1]), term: HALF[m[2]!]![0], season: HALF[m[2]!]![1] });
    }
    // 머리는 쪽마다 되풀이되기도 한다
    const code = words.find((w) => tight(w.text) === "과목코드");
    if (code) {
      const cell = (re: RegExp) => words.find((w) => Math.abs(w.y - code.y) < 3 && re.test(tight(w.text)));
      const [section, kind, credit, grade] = [cell(/^분반$/), cell(/^이수(?:구분)?$/), cell(/^학점$/), cell(/^성적$/)];
      if (!section || !kind || !credit || !grade) return null;
      heads = { code, section, kind, credit, grade };
    }
    const codes = words.filter((w) => RE_CODE.test(tight(w.text)) && (!code || w.y > code.y)).sort((a, b) => a.y - b.y);
    if (!codes.length) continue;
    if (!heads) return null;
    const { section, kind, credit, grade } = heads;
    if (codes.some((w) => Math.abs(mid(w) - mid(heads!.code)) > 12)) return null;
    const [top, low] = [codes[0]!.y - FAR, codes[codes.length - 1]!.y + FAR];
    const body = words.filter((w) => w.y > Math.max(top, code ? code.y + 3 : -Infinity) && w.y < low && !codes.includes(w));
    /** 그 칸의 글을 과목마다 하나씩. 과목 줄이 아닌 곳에 글이 있거나 둘이면 null이다 */
    const column = (head: Word, reach: number): (Word | undefined)[] | null => {
      const mine = body.filter((w) => Math.abs(mid(w) - mid(head)) < reach);
      const list = codes.map((c) => mine.filter((w) => Math.abs(w.y - c.y) < 2));
      return list.every((l) => l.length < 2) && list.flat().length === mine.length ? list.map((l) => l[0]) : null;
    };
    const [kinds, credits, grades] = [column(kind, 12), column(credit, 10), column(grade, 12)];
    if (!kinds || !credits || !grades) return null;
    const names = body.filter((w) => w.x > heads!.code.end && mid(w) < section.x - 4);
    const titles = deal(names, codes.map((w) => w.y), 1000);
    for (const [i, c] of codes.entries()) {
      const no = body.filter((w) => Math.abs(w.y - c.y) < 2 && w.end < c.x);
      const lines = [...new Set(titles[i]!.map((w) => Math.round(w.y)))].sort((a, b) => a - b);
      const [k, n, g] = [tight(kinds[i]?.text ?? ""), credits[i]?.text.trim() ?? "", tight(grades[i]?.text ?? "")];
      if (no.length !== 1 || Number(no[0]!.text) !== rows.length + 1) return null;
      if (!(KIND_WORDS.has(k) || /^[가-힣]{2,5}$/.test(k)) || !RE_SUM.test(n) || Number(n) > 18 || (g && !gradeOf(g))) return null;
      if (!lines.length || Math.abs((lines[0]! + lines[lines.length - 1]!) / 2 - c.y) > 3 || lines.some((y, j) => j > 0 && y - lines[j - 1]! > LINE + 3)) return null;
      const { name, again } = splitAgain(joined(titles[i]!));
      rows.push({ kind: k, name, credits: Number(n), grade: g, ...(again && { again }), code: tight(c.text) });
    }
  }
  const [term, more] = [...terms.values()];
  return term && !more && rows.length ? { ...term, rows } : null;
}

/** 현학기 PDF에서 까닭과 할 일을 알리는 말. 붙여 넣기 칸이 있는 화면(now)과 없는 시작 화면이 다르다 */
const NOW_ONLY = "「성적조회(현학기)」 화면을 저장한 PDF입니다. 표를 복사해 아래 칸에 붙여 넣으면 담을 수 있습니다.";
const NOW_LATER = "「성적조회(현학기)」 화면을 저장한 PDF입니다. 여기서는 「성적조회(누적)」을 저장한 PDF를 고르시기 바랍니다. 현학기 과목은 시작한 뒤 지난 학기 담기에서 담습니다.";

/** PDF를 읽는다. 학기 상자가 하나도 없으면 까닭을 적은 PdfError를 던진다. now면 현학기 표 하나짜리 PDF도 읽는다 */
export function readGradePdf(bytes: Uint8Array, now = false): GradeSheet {
  const terms = new Map<string, GradeTerm>();
  let studentId: string | undefined;
  let dept: string | undefined;
  let earned: number | undefined;
  /** 두 단의 경계. 오른쪽 단의 「구분」 칸 바로 앞이다. 한 단짜리 쪽이면 없다 */
  let edge: number | undefined;
  /** 학기 상자의 글. 다음 쪽으로 넘어간 글은 앞쪽 글의 바로 아래에 오게 자리를 옮겨 붙인다 */
  const boxes: { key: string; words: Word[] }[] = [];
  /** 단마다 마지막으로 열린 상자 */
  const open: ((typeof boxes)[number] | undefined)[] = [undefined, undefined];
  const pages = readPdf(bytes);
  if (!pages.some((p) => p.runs.some((r) => r.text.trim()))) throw new PdfError("글자가 없는 PDF입니다. 사진이나 스캔이 아니라 종합정보시스템에서 PDF로 저장한 파일을 고르시기 바랍니다.");
  const unread: string[] = [];
  for (const page of scaled(pages)) {
    // 칸 안의 낱말은 좁게, 제목처럼 띄엄띄엄 놓인 글은 넓게 잇는다
    const words = trimmed(joinRuns(page, 0.7));
    const wide = joinRuns(page, 2);
    if (!studentId) {
      const head = wide.find((w) => /\(\d{7}\)/.test(tight(w.text)));
      if (head) {
        studentId = /\((\d{7})\)/.exec(tight(head.text))![1];
        const line = wide.filter((w) => Math.abs(w.y - head.y) < 3 && w.x >= head.x).map((w) => w.text);
        dept = /\(\d{7}\)\s*(.+?)\s*\d\s*학년/.exec(line.join(" ").replace(/\(\s*/g, "(").replace(/\s*\)/g, ")"))?.[1];
      }
    }
    const titles = wide
      .flatMap((w) => {
        const m = RE_TITLE.exec(tight(w.text));
        if (m) return [{ w, year: Number(m[1]), half: HALF[(m[2] ?? m[3])!]! }];
        return RE_BOX.test(tight(w.text)) ? [{ w, year: 0, half: HALF["1"]! }] : [];
      })
      .sort((a, b) => a.w.y - b.w.y);
    if (earned === undefined && titles[0]) {
      const at = words.find((w) => tight(w.text) === "취득학점" && w.y < titles[0]!.w.y);
      const hit = at && words.find((w) => w.y > at.y + 3 && w.y < at.y + 20 && Math.abs(mid(w) - mid(at)) < 14 && RE_SUM.test(tight(w.text)));
      if (hit) earned = Number(hit.text);
    }
    const half = page.width / 2;
    const right = words.filter((w) => tight(w.text) === "구분" && w.x > half - 20 && (!titles[0] || w.y > titles[0].w.y || open[0])).reduce((acc, w) => Math.min(acc, w.x - 12), Infinity);
    if (right < Infinity) edge = right;
    else if (edge === undefined && titles.some((t) => t.w.x > half)) edge = half;
    const split = edge;
    for (const side of split === undefined ? [0] : [0, 1]) {
      const [from, to] = side ? [split!, page.width] : [0, split ?? page.width];
      const mine = titles.filter((t) => split === undefined || (t.w.x < half ? 0 : 1) === side);
      const within = (top: number, next?: { w: Word }) => words.filter((w) => w.y > top && w.y < (next ? next.w.y - 3 : Infinity) && w.x >= from && w.x < to);
      const before = open[side];
      const rest = before ? within(-Infinity, mine[0]) : [];
      if (rest.length) {
        // 한 과목의 줄이 두 쪽으로 갈라지기도 해서 접힌 줄의 간격만큼 띄운다
        const by = Math.max(...before!.words.map((w) => w.y), 0) + LINE - Math.min(...rest.map((w) => w.y));
        before!.words.push(...rest.map((w) => ({ ...w, y: w.y + by })));
      }
      mine.forEach((t, i) => {
        if (!t.year) {
          // 몇 학기인지 모르는 상자가 앞 학기에 붙지 않게 따로 연다
          unread.push(t.w.text.replace(/\s+/g, " ").trim());
          open[side] = { key: "", words: within(t.w.y + 2, mine[i + 1]) };
          return;
        }
        const key = `${t.year}/${t.half[0]}/${t.half[1]}`;
        if (!terms.has(key)) terms.set(key, { year: t.year, term: t.half[0], season: t.half[1], rows: [] });
        boxes.push((open[side] = { key, words: within(t.w.y + 2, mine[i + 1]) }));
      });
    }
  }
  for (const { key, words } of boxes) {
    const [t, box] = [terms.get(key)!, readBox(words)];
    terms.set(key, { ...t, rows: [...t.rows, ...box.rows], applied: t.applied ?? box.applied, earned: t.earned ?? box.earned });
  }
  // 신청학점이 0인 학기는 과목이 없는 것이 맞다
  const list = [...terms.values()].filter((t) => t.rows.length || t.applied !== 0).sort((a, b) => orderOf(a) - orderOf(b));
  if (!list.some((t) => t.rows.length) && isNow(pages)) {
    const table = now ? readNow(scaled(pages)) : null;
    if (table) return { studentId, terms: [table], now: true };
    throw new PdfError(now ? NOW_ONLY : NOW_LATER);
  }
  if (!list.some((t) => t.rows.length)) throw new PdfError("학기별 성적을 찾지 못했습니다. 종합정보시스템의 「성적조회(누적)」을 PDF로 저장한 파일인지 확인하시기 바랍니다.");
  return { studentId, dept, terms: list, earned, ...(unread.length && { unread }) };
}

/** 읽은 과목이 학교가 적은 학점보다 모자란 학기. 빠뜨린 과목이 있다는 뜻이다. 신청학점이 적혀 있지 않으면 과목을 하나도 못 읽은 학기만 알 수 있다 */
export const sheetGaps = (sheet: GradeSheet) =>
  sheet.terms.flatMap((t) => {
    const read = t.rows.reduce((acc, r) => acc + r.credits, 0);
    return (t.applied !== undefined && t.applied !== read) || !t.rows.length ? [{ ...t, read }] : [];
  });

/** 성적 칸을 읽지 못한 과목. F인지 알 수 없어서 알린다. 취득학점이 아직 없는 학기는 성적이 나오기 전이다. 현학기 표에는 취득학점이 없어 모두 본다 */
export const sheetBlank = (sheet: GradeSheet) => sheet.terms.flatMap((t) => (t.earned || sheet.now ? t.rows.filter((r) => !r.grade) : []));

/** 학기마다의 취득학점을 더해도 맨 위의 취득학점에 못 미치는 만큼. 학기가 통째로 빠졌다는 뜻이다. 재수강으로 앞 성적이 빠지면 더한 값이 더 클 수 있어 모자랄 때만 본다 */
export const sheetShort = (sheet: GradeSheet) => {
  const sum = sheet.terms.reduce((acc, t) => acc + (t.earned ?? 0), 0);
  return sheet.earned !== undefined && sheet.terms.every((t) => t.earned !== undefined) && sum < sheet.earned ? sheet.earned - sum : 0;
};

const orderOf = (t: GradeTerm) => calIndex(t) * 2 + Number(t.season);

/** 다닌 정규 학기의 달력 (calIndex). 과목을 못 읽은 학기도 다닌 학기다 */
export const sheetSlots = (sheet: GradeSheet) => [...new Set(sheet.terms.filter((t) => !t.season).map(calIndex))];

/** 0학점 과목. 졸업학점에 들어가지 않아 담지 않고 알리기만 한다 */
export const sheetZero = (sheet: GradeSheet) => sheet.terms.flatMap((t) => t.rows.filter((r) => !r.credits));

/** 붙여 넣기 칸에 넣을 표. 마지막 줄의 빈 칸도 칸 수에 들어가므로 끝에서는 줄바꿈만 뗀다. 구분이 일교나 교필이어도 분야가 적혀 있으면 학교가 선택필수교양으로 센 과목이다 */
export const sheetText = (sheet: GradeSheet) =>
  sheet.terms
    .map((t) => ({ ...t, rows: t.rows.filter((r) => r.credits) }))
    .filter((t) => t.rows.length)
    .flatMap((t) => [
      `${t.year}년 ${t.season ? (t.term === 1 ? "여름학기" : "겨울학기") : `${t.term}학기`}`,
      sheet.now ? NOW_HEAD : SHEET_HEAD,
      ...t.rows.map((r) => {
        const name = `${r.again ? "(R)" : ""}${r.name}`;
        return (sheet.now ? [r.code, name, r.kind, r.credits, r.grade] : [r.area ? "선필교" : r.kind, name, r.credits, r.grade, r.area ?? "", r.slot ? `제${r.slot}트랙` : ""]).join("\t");
      }),
      "",
    ])
    .join("\n")
    .replace(/\n+$/, "");
