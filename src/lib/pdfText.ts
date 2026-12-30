// PDF에서 글자와 자리를 꺼낸다. 종합정보시스템 화면을 브라우저에서 PDF로 저장한 파일을 읽는 데 쓴다 (lib/gradePdf).
// 파일은 이 기기 안에서만 읽는다. 어디에도 보내지 않고 저장하지 않는다.
// 글자만 읽는다. 그림과 선은 건너뛰고, 사진으로 된 PDF와 암호가 걸린 PDF는 읽지 못한다.
import { inflate } from "./inflate";

/** 한 번에 이어 찍은 글. 자리는 쪽의 왼쪽 위에서 잰 pt다 */
export interface PdfRun {
  text: string;
  x: number;
  /** 글자가 앉은 줄(baseline) */
  y: number;
  /** 글이 끝나는 자리 */
  end: number;
  /** 글자 크기 */
  size: number;
}
export interface PdfPage {
  width: number;
  height: number;
  runs: PdfRun[];
}

/** 읽지 못한 까닭. 화면에 그대로 적는다 */
export class PdfError extends Error {}

const MAX_FILE = 20 * 1024 * 1024;
const MAX_STREAM = 40 * 1024 * 1024;
const MAX_PAGES = 30;

/* ───────── 값 읽기 ───────── */

class Name {
  constructor(readonly name: string) {}
}
class Ref {
  constructor(readonly id: number) {}
}
/** 내용 스트림의 명령어 */
class Op {
  constructor(readonly op: string) {}
}
type Dict = Map<string, Value>;
type Value = number | string | boolean | null | Name | Ref | Op | Dict | Value[];
interface Stream {
  dict: Dict;
  raw: Uint8Array;
}

const SPACE = /[\0\t\n\f\r ]/;
const DELIM = /[()<>[\]{}/%]/;
const END = Symbol("끝");

/** 파일이나 내용 스트림을 한 값씩 읽는다. s는 바이트 하나가 글자 하나인 글이다 */
class Reader {
  constructor(
    readonly s: string,
    public pos = 0,
  ) {}
  skip() {
    for (;;) {
      const ch = this.s[this.pos];
      if (ch === undefined) return;
      if (SPACE.test(ch)) this.pos++;
      else if (ch === "%") while (this.pos < this.s.length && !/[\r\n]/.test(this.s[this.pos]!)) this.pos++;
      else return;
    }
  }
  word(): string {
    const from = this.pos;
    while (this.pos < this.s.length && !SPACE.test(this.s[this.pos]!) && !DELIM.test(this.s[this.pos]!)) this.pos++;
    return this.s.slice(from, this.pos);
  }
  /** refs가 참이면 「12 0 R」을 가리킴으로 읽는다. 내용 스트림에는 가리킴이 없다 */
  next(refs: boolean, depth = 0): Value | typeof END {
    if (depth > 60) throw new PdfError("PDF의 짜임을 읽지 못했습니다.");
    this.skip();
    const { s } = this;
    const ch = s[this.pos];
    if (ch === undefined) return END;
    if (ch === "/") {
      this.pos++;
      return new Name(this.word().replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))));
    }
    if (ch === "(") return this.text();
    if (ch === "<" && s[this.pos + 1] === "<") {
      this.pos += 2;
      const dict: Dict = new Map();
      for (;;) {
        this.skip();
        if (s.startsWith(">>", this.pos)) {
          this.pos += 2;
          return dict;
        }
        const key = this.next(refs, depth + 1);
        if (key === END) return dict;
        if (!(key instanceof Name)) continue;
        const value = this.next(refs, depth + 1);
        if (value === END) return dict;
        dict.set(key.name, value);
      }
    }
    if (ch === "<") {
      const to = s.indexOf(">", this.pos);
      const hex = s.slice(this.pos + 1, to < 0 ? s.length : to).replace(/[^0-9a-fA-F]/g, "");
      this.pos = to < 0 ? s.length : to + 1;
      let out = "";
      for (let i = 0; i < hex.length; i += 2) out += String.fromCharCode(parseInt((hex.slice(i, i + 2) + "0").slice(0, 2), 16));
      return out;
    }
    if (ch === "[") {
      this.pos++;
      const list: Value[] = [];
      for (;;) {
        this.skip();
        if (s[this.pos] === "]") {
          this.pos++;
          return list;
        }
        const value = this.next(refs, depth + 1);
        if (value === END) return list;
        list.push(value);
      }
    }
    if (DELIM.test(ch)) {
      this.pos++;
      return new Op(ch);
    }
    const word = this.word();
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) {
      if (refs && /^\d+$/.test(word)) {
        const more = /^[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+R(?![A-Za-z0-9])/.exec(s.slice(this.pos, this.pos + 24));
        if (more) {
          this.pos += more[0].length;
          return new Ref(Number(word));
        }
      }
      return Number(word);
    }
    if (word === "true" || word === "false") return word === "true";
    if (word === "null") return null;
    return new Op(word);
  }
  private text(): string {
    let out = "";
    let open = 1;
    for (this.pos++; this.pos < this.s.length; this.pos++) {
      const ch = this.s[this.pos]!;
      if (ch === "\\") {
        const next = this.s[++this.pos] ?? "";
        if (/[0-7]/.test(next)) {
          const oct = /^[0-7]{1,3}/.exec(this.s.slice(this.pos, this.pos + 3))![0];
          this.pos += oct.length - 1;
          out += String.fromCharCode(parseInt(oct, 8) & 255);
        } else if (next === "\r") {
          if (this.s[this.pos + 1] === "\n") this.pos++;
        } else if (next !== "\n") out += ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" } as Record<string, string>)[next] ?? next;
        continue;
      }
      if (ch === "(") open++;
      if (ch === ")" && --open === 0) {
        this.pos++;
        break;
      }
      out += ch;
    }
    return out;
  }
}

const latin = (bytes: Uint8Array): string => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return out;
};

/* ───────── 파일의 객체 ───────── */

class File {
  private readonly objects = new Map<number, Value | Stream>();
  constructor(bytes: Uint8Array) {
    const s = latin(bytes);
    if (!/^[\s\S]{0,1024}%PDF-/.test(s.slice(0, 1100))) throw new PdfError("PDF 파일이 아닙니다.");
    const find = /(\d+)[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+obj(?![A-Za-z0-9])/g;
    // 찾아보기 표를 믿지 않고 처음부터 훑는다. 같은 번호가 다시 나오면 뒤의 것이 고친 것이다
    for (let m = find.exec(s); m; m = find.exec(s)) {
      const r = new Reader(s, find.lastIndex);
      const value = r.next(true);
      if (value === END) break;
      r.skip();
      if (!(value instanceof Map) || !s.startsWith("stream", r.pos)) {
        this.objects.set(Number(m[1]), value);
        find.lastIndex = Math.max(find.lastIndex, r.pos);
        continue;
      }
      const from = r.pos + 6 + (s[r.pos + 6] === "\r" ? (s[r.pos + 7] === "\n" ? 2 : 1) : 1);
      const len = value.get("Length");
      let to = typeof len === "number" ? from + len : -1;
      // 길이가 다른 객체에 적혀 있거나 틀렸으면 끝 표시를 찾는다
      if (to < 0 || !/^[\0\t\n\f\r ]*endstream/.test(s.slice(to, to + 24))) to = s.indexOf("endstream", from);
      if (to < 0) break;
      this.objects.set(Number(m[1]), { dict: value, raw: bytes.subarray(from, to) });
      find.lastIndex = to;
    }
    if (/\/Encrypt[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+R/.test(s)) throw new PdfError("암호가 걸린 PDF는 읽을 수 없습니다.");
    this.unpack();
  }
  /** 여러 객체를 한데 눌러 담은 묶음(ObjStm)을 푼다 */
  private unpack() {
    for (const o of [...this.objects.values()]) {
      if (!isStream(o) || nameOf(o.dict.get("Type")) !== "ObjStm") continue;
      const text = latin(this.bytes(o));
      const [n, first] = [this.num(o.dict.get("N")), this.num(o.dict.get("First"))];
      const r = new Reader(text);
      const at = Array.from({ length: Math.min(n, 100_000) }, () => [r.next(false), r.next(false)]);
      for (const [id, offset] of at) {
        if (typeof id !== "number" || typeof offset !== "number" || this.objects.has(id)) continue;
        const value = new Reader(text, first + offset).next(true);
        if (value !== END) this.objects.set(id, value);
      }
    }
  }
  get(v: Value | undefined): Value | Stream | undefined {
    for (let i = 0; v instanceof Ref && i < 20; i++) {
      const next = this.objects.get(v.id);
      if (next !== undefined && isStream(next)) return next;
      v = next;
    }
    return v;
  }
  dict(v: Value | undefined): Dict | undefined {
    const o = this.get(v);
    return o instanceof Map ? o : isStream(o) ? o.dict : undefined;
  }
  stream(v: Value | undefined): Stream | undefined {
    const o = this.get(v);
    return isStream(o) ? o : undefined;
  }
  list(v: Value | undefined): Value[] {
    const o = this.get(v);
    return Array.isArray(o) ? o : [];
  }
  num(v: Value | undefined, or = 0): number {
    const o = this.get(v);
    return typeof o === "number" ? o : or;
  }
  nums(v: Value | undefined): number[] {
    return this.list(v).map((x) => this.num(x));
  }
  bytes({ dict, raw }: Stream): Uint8Array {
    const f = this.get(dict.get("Filter"));
    const names = (Array.isArray(f) ? f : f === undefined || f === null || isStream(f) ? [] : [f]).map((x) => nameOf(this.get(x) as Value));
    return names.reduce((acc, name) => {
      if (name === "FlateDecode" || name === "Fl") return inflate(acc, MAX_STREAM);
      throw new PdfError("이 PDF의 글자는 읽을 수 없는 방식으로 저장되어 있습니다.");
    }, raw);
  }
  /** 쪽 순서대로. 위 묶음에서 물려받는 값(크기, 글꼴)을 채워 준다 */
  pages(): Dict[] {
    const out: Dict[] = [];
    const seen = new Set<Dict>();
    const walk = (node: Dict | undefined, from: Dict) => {
      if (!node || seen.has(node) || out.length >= MAX_PAGES) return;
      seen.add(node);
      const own: Dict = new Map([...[...from].filter(([k]) => k === "Resources" || k === "MediaBox"), ...node]);
      if (node.has("Kids")) for (const kid of this.list(node.get("Kids"))) walk(this.dict(kid), own);
      else if (nameOf(node.get("Type")) === "Page") out.push(own);
    };
    const all = [...this.objects.values()].filter((o): o is Dict => o instanceof Map);
    for (const o of all) if (nameOf(o.get("Type")) === "Catalog") walk(this.dict(o.get("Pages")), new Map());
    if (!out.length) for (const o of all) if (nameOf(o.get("Type")) === "Page") walk(o, new Map());
    return out;
  }
}
const isStream = (v: unknown): v is Stream => typeof v === "object" && v !== null && "raw" in v;
const nameOf = (v: Value | undefined) => (v instanceof Name ? v.name : "");

/* ───────── 글꼴 ───────── */

interface Font {
  /** 글자 번호의 바이트 수 */
  bytes: 1 | 2;
  text: (code: number) => string;
  /** 글자 크기 1일 때의 폭 */
  width: (code: number) => number;
}

/** 글자 번호 → 글자. 글꼴에 함께 적혀 있는 ToUnicode 표를 읽는다 */
function readToUnicode(source: string): Map<number, string> {
  const map = new Map<number, string>();
  const code = (hex: string) => parseInt(hex, 16);
  const text = (hex: string) => (hex.match(/.{4}/g) ?? [hex]).map((h) => String.fromCharCode(code(h))).join("");
  for (const [, body = ""] of source.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
    for (const [, a = "", b = ""] of body.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) map.set(code(a), text(b));
  for (const [, body = ""] of source.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))
    for (const [, a = "", b = "", one, many] of body.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]*)>|\[([^\]]*)\])/g)) {
      const [from, to] = [code(a), Math.min(code(b), code(a) + 0xffff)];
      const list = many?.match(/<([0-9a-fA-F]*)>/g)?.map((h) => text(h.slice(1, -1)));
      for (let c = from; c <= to; c++) {
        if (list) map.set(c, list[c - from] ?? "");
        else if (one) {
          const base = text(one);
          map.set(c, base.slice(0, -1) + String.fromCharCode(base.charCodeAt(base.length - 1) + c - from));
        }
      }
    }
  return map;
}

function readFont(file: File, dict: Dict | undefined): Font {
  const uni = file.stream(dict?.get("ToUnicode"));
  const map = uni ? readToUnicode(latin(file.bytes(uni))) : new Map<number, string>();
  if (nameOf(dict?.get("Subtype")) === "Type0") {
    const child = file.dict(file.list(dict?.get("DescendantFonts"))[0]);
    const base = file.num(child?.get("DW"), 1000);
    const widths = new Map<number, number>();
    const w = file.list(child?.get("W"));
    for (let i = 0; i < w.length; ) {
      const from = file.num(w[i]);
      const next = file.get(w[i + 1]);
      if (Array.isArray(next)) {
        next.forEach((v, k) => widths.set(from + k, file.num(v)));
        i += 2;
      } else {
        const to = Math.min(file.num(w[i + 1]), from + 0xffff);
        for (let c = from; c <= to; c++) widths.set(c, file.num(w[i + 2]));
        i += 3;
      }
    }
    return { bytes: 2, text: (c) => map.get(c) ?? "", width: (c) => (widths.get(c) ?? base) / 1000 };
  }
  const first = file.num(dict?.get("FirstChar"));
  const widths = file.nums(dict?.get("Widths"));
  // 그림처럼 그리는 글꼴(Type3)은 제 눈금이 따로 있다
  const unit = nameOf(dict?.get("Subtype")) === "Type3" ? Math.abs(file.nums(dict?.get("FontMatrix"))[0] ?? 0.001) : 0.001;
  // 표가 없는 글꼴은 영문과 숫자만 그대로 읽는다
  return { bytes: 1, text: (c) => map.get(c) ?? (map.size === 0 && c >= 32 && c < 127 ? String.fromCharCode(c) : ""), width: (c) => (widths[c - first] ?? 0) * unit };
}

/* ───────── 내용 그리기 ───────── */

type Matrix = readonly [number, number, number, number, number, number];
const ONE: Matrix = [1, 0, 0, 1, 0, 0];
const mul = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];

interface Gfx {
  ctm: Matrix;
  font?: Font;
  size: number;
  char: number;
  word: number;
  scale: number;
  lead: number;
  rise: number;
}

function draw(file: File, source: string, resources: Dict | undefined, start: Gfx, fonts: Map<Dict, Font>, put: (run: Omit<PdfRun, "y"> & { y: number }) => void, depth: number) {
  const r = new Reader(source);
  const stack: Gfx[] = [];
  let g: Gfx = { ...start };
  let tm: Matrix = ONE;
  let line: Matrix = ONE;
  let args: Value[] = [];
  const n = (i: number) => (typeof args[i] === "number" ? (args[i] as number) : 0);
  const matrix = (): Matrix => [n(0), n(1), n(2), n(3), n(4), n(5)];
  const move = (x: number, y: number) => {
    line = mul([1, 0, 0, 1, x, y], line);
    tm = line;
  };
  const show = (codes: string) => {
    const { font } = g;
    if (!font) return;
    let text = "";
    let wide = 0;
    for (let i = 0; i + font.bytes <= codes.length; i += font.bytes) {
      const code = font.bytes === 2 ? codes.charCodeAt(i) * 256 + codes.charCodeAt(i + 1) : codes.charCodeAt(i);
      text += font.text(code);
      wide += (font.width(code) * g.size + g.char + (font.bytes === 1 && code === 32 ? g.word : 0)) * g.scale;
    }
    const at = mul([g.size * g.scale, 0, 0, g.size, 0, g.rise], mul(tm, g.ctm));
    tm = mul([1, 0, 0, 1, wide, 0], tm);
    const to = mul(tm, g.ctm);
    if (text) put({ text, x: at[4], y: at[5], end: to[4], size: Math.hypot(at[2], at[3]) });
  };
  for (;;) {
    const v = r.next(false);
    if (v === END) return;
    if (!(v instanceof Op)) {
      if (args.length < 64) args.push(v);
      continue;
    }
    const last = args[args.length - 1];
    if (v.op === "q") stack.push({ ...g });
    else if (v.op === "Q") g = stack.pop() ?? g;
    else if (v.op === "cm") g.ctm = mul(matrix(), g.ctm);
    else if (v.op === "BT") tm = line = ONE;
    else if (v.op === "Tf") {
      const dict = file.dict(file.dict(resources?.get("Font"))?.get(nameOf(args[0])));
      if (dict && !fonts.has(dict)) fonts.set(dict, readFont(file, dict));
      g.font = dict && fonts.get(dict);
      g.size = n(1);
    } else if (v.op === "Tc") g.char = n(0);
    else if (v.op === "Tw") g.word = n(0);
    else if (v.op === "Tz") g.scale = n(0) / 100;
    else if (v.op === "TL") g.lead = n(0);
    else if (v.op === "Ts") g.rise = n(0);
    else if (v.op === "Td") move(n(0), n(1));
    else if (v.op === "TD") {
      g.lead = -n(1);
      move(n(0), n(1));
    } else if (v.op === "Tm") tm = line = matrix();
    else if (v.op === "T*") move(0, -g.lead);
    else if (v.op === "Tj") {
      if (typeof last === "string") show(last);
    } else if (v.op === "'" || v.op === '"') {
      if (v.op === '"') [g.word, g.char] = [n(0), n(1)];
      move(0, -g.lead);
      if (typeof last === "string") show(last);
    } else if (v.op === "TJ") {
      for (const x of Array.isArray(last) ? last : [])
        if (typeof x === "string") show(x);
        else if (typeof x === "number") tm = mul([1, 0, 0, 1, (-x / 1000) * g.size * g.scale, 0], tm);
    } else if (v.op === "Do" && depth < 12) {
      const form = file.stream(file.dict(resources?.get("XObject"))?.get(nameOf(args[0])));
      if (form && nameOf(form.dict.get("Subtype")) === "Form") {
        const m = file.nums(form.dict.get("Matrix"));
        const inner = m.length === 6 ? mul(m as unknown as Matrix, g.ctm) : g.ctm;
        draw(file, latin(file.bytes(form)), file.dict(form.dict.get("Resources")) ?? resources, { ...g, ctm: inner }, fonts, put, depth + 1);
      }
    } else if (v.op === "ID") {
      // 글 사이에 낀 그림은 끝 표시까지 건너뛴다
      const to = /[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g;
      to.lastIndex = r.pos;
      const m = to.exec(source);
      r.pos = m ? m.index + 3 : source.length;
    }
    args = [];
  }
}

/** PDF의 글자를 쪽마다 꺼낸다. 읽을 수 없는 파일이면 PdfError를 던진다 */
export function readPdf(bytes: Uint8Array): PdfPage[] {
  if (bytes.length > MAX_FILE) throw new PdfError("파일이 너무 큽니다. 20MB까지 읽습니다.");
  const file = new File(bytes);
  const fonts = new Map<Dict, Font>();
  return file.pages().map((page) => {
    const [x0 = 0, y0 = 0, x1 = 595, y1 = 842] = file.nums(page.get("MediaBox"));
    const runs: PdfRun[] = [];
    const body = file.get(page.get("Contents"));
    const parts = Array.isArray(body) ? body.flatMap((p) => file.stream(p) ?? []) : isStream(body) ? [body] : [];
    const source = parts.map((p) => latin(file.bytes(p))).join("\n");
    const start: Gfx = { ctm: ONE, size: 1, char: 0, word: 0, scale: 1, lead: 0, rise: 0 };
    draw(file, source, file.dict(page.get("Resources")), start, fonts, (run) => runs.push({ ...run, x: run.x - x0, end: run.end - x0, y: y1 - run.y }), 0);
    return { width: x1 - x0, height: y1 - y0, runs };
  });
}
