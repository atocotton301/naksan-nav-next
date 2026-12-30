// 시험에 쓸 PDF를 만든다. 종합정보시스템의 「성적조회(누적)」처럼 두 단으로 학기 상자를 놓는다. 학번과 과목과 성적은 지어낸 것이다.
export interface SampleRow {
  kind: string;
  /** 칸 안에서 접힌 줄마다 하나씩 */
  name: string[];
  credits: number;
  grade: string;
  note?: string[];
}
export interface SampleTerm {
  title: string;
  rows: SampleRow[];
  /** 요약에 적을 신청학점. 없으면 과목의 합 */
  applied?: number;
}

const FAILED = new Set(["F", "N"]);
const W = 680;
const H = 842;

/** cut은 한 쪽에 들어가는 높이다. 그보다 아래로 내려간 줄은 다음 쪽 위에서 이어진다. url을 주면 브라우저처럼 쪽마다 머리글과 바닥글을 조금 큰 글자로 적는다 */
export function samplePdf(head: string, terms: SampleTerm[], { cut = H, scale = 1, url = "" } = {}): Uint8Array {
  const pages: string[][] = [[]];
  const codes = new Map<string, number>();
  const hex = (s: string) =>
    [...s]
      .map((c) => {
        if (!codes.has(c)) codes.set(c, codes.size + 1);
        return codes.get(c)!.toString(16).padStart(4, "0");
      })
      .join("");
  const sizeOf = (s: string, size: number) => s.length * size;
  /** y는 첫 쪽의 위에서부터 잰 자리다 */
  const put = (text: string, x: number, y: number, size = 7.5, page = Math.floor(y / cut)) => {
    while (pages.length <= page) pages.push([]);
    pages[page]!.push(`BT /F1 ${size * scale} Tf ${(x * scale).toFixed(2)} ${((H - 20 - (y - page * cut)) * scale).toFixed(2)} Td <${hex(text)}> Tj ET`);
  };
  const mid = (text: string, x: number, y: number, size = 7.5) => put(text, x - sizeOf(text, size) / 2, y, size);
  const earned = (t: SampleTerm) => t.rows.reduce((acc, r) => acc + (FAILED.has(r.grade) ? 0 : r.credits), 0);

  put(head, 40, 40, 10);
  mid("취득학점", 120, 60);
  mid(String(terms.reduce((acc, t) => acc + earned(t), 0)), 120, 70);
  let y = 120;
  for (let i = 0; i < terms.length; i += 2) {
    const ends = [terms[i], terms[i + 1]].map((t, side) => {
      if (!t) return y;
      const x = side ? 350 : 40;
      let at = y;
      mid(t.title, x + 145, at, 11);
      mid("신청학점", x + 25, (at += 16));
      mid("취득학점", x + 75, at);
      mid(String(t.applied ?? t.rows.reduce((acc, r) => acc + r.credits, 0)), x + 25, (at += 11));
      mid(String(earned(t)), x + 75, at);
      at += 11;
      for (const [word, dx] of [["구분", 14], ["교과명", 95], ["학점", 172], ["성적", 198], ["현재트랙(변경시)", 250]] as const) mid(word, x + dx, at);
      at += 6;
      for (const r of t.rows) {
        const lines = Math.max(r.name.length, r.note?.length ?? 0, 1);
        const center = at + (lines * 8 + 5) / 2;
        const stack = (list: string[], draw: (line: string, y: number) => void) => list.forEach((line, k) => draw(line, center + (k - (list.length - 1) / 2) * 8));
        mid(r.kind, x + 14, center);
        stack(r.name, (line, ly) => put(line, x + 38, ly));
        mid(String(r.credits), x + 172, center);
        mid(r.grade, x + 198, center);
        stack(r.note ?? [], (line, ly) => mid(line, x + 250, ly, 7));
        at += lines * 8 + 5;
      }
      return at;
    });
    y = Math.max(...ends) + 24;
  }

  if (url)
    pages.forEach((_, i) => {
      put("26. 12. 30. 오후 5:44", 20, i * cut - 12, 8, i);
      put("성적조회(누적)", 300, i * cut - 12, 8, i);
      put(url, 20, i * cut + cut + 14, 8, i);
      put(`${i + 1}/${pages.length}`, 640, i * cut + cut + 14, 8, i);
    });

  const objects: string[] = [];
  const add = (body: string) => objects.push(body);
  const stream = (body: string) => `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
  const first = 6;
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first + i * 2} 0 R`).join(" ")}] >>`);
  add("<< /Type /Font /Subtype /Type0 /BaseFont /Sample /Encoding /Identity-H /DescendantFonts [4 0 R] /ToUnicode 5 0 R >>");
  add("<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Sample /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /DW 1000 >>");
  const map = [...codes].map(([c, n]) => `<${n.toString(16).padStart(4, "0")}> <${[...Array(c.length).keys()].map((k) => c.charCodeAt(k).toString(16).padStart(4, "0")).join("")}>`);
  const parts = Array.from({ length: Math.ceil(map.length / 100) }, (_, i) => map.slice(i * 100, i * 100 + 100));
  add(stream(`begincmap\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n${parts.map((p) => `${p.length} beginbfchar\n${p.join("\n")}\nendbfchar`).join("\n")}\nendcmap`));
  pages.forEach((page, i) => {
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W * scale} ${H * scale}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${first + i * 2 + 1} 0 R >>`);
    add(stream(page.join("\n")));
  });
  let out = "%PDF-1.4\n";
  const at = objects.map((body, i) => {
    const pos = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return pos;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0));
}
