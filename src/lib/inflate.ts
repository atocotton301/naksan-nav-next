// DEFLATE 풀기 (RFC 1950, 1951). PDF 안의 글이 이 방식으로 눌려 있다.
// 브라우저의 DecompressionStream은 오래된 아이폰에 없고 뒤에 남는 글자가 있으면 멈춰서 직접 푼다.

const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_BITS = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** 길이마다 부호의 수(count)와, 부호 순서로 늘어놓은 글자(symbol) */
interface Huffman {
  count: Uint16Array;
  symbol: Uint16Array;
}
function huffman(lengths: number[]): Huffman {
  const count = new Uint16Array(16);
  for (const n of lengths) count[n]! += 1;
  count[0] = 0;
  const at = new Uint16Array(16);
  for (let i = 1; i < 16; i++) at[i] = at[i - 1]! + count[i - 1]!;
  const symbol = new Uint16Array(lengths.length);
  lengths.forEach((n, s) => {
    if (n) symbol[at[n]!++] = s;
  });
  return { count, symbol };
}
const FIXED_LEN = huffman(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8)));
const FIXED_DIST = huffman(Array.from({ length: 30 }, () => 5));

/** zlib로 누른 자료를 푼다. max를 넘으면 그만둔다 (작은 파일이 끝없이 커지지 않게) */
export function inflate(src: Uint8Array, max: number): Uint8Array {
  let pos = 2;
  let hold = 0;
  let bits = 0;
  let out = new Uint8Array(Math.min(max, Math.max(1024, src.length * 4)));
  let size = 0;

  const need = (n: number) => {
    while (bits < n) {
      if (pos >= src.length) throw new Error("눌린 자료가 중간에 끊겼습니다.");
      hold |= src[pos++]! << bits;
      bits += 8;
    }
    const v = hold & ((1 << n) - 1);
    hold >>>= n;
    bits -= n;
    return v;
  };
  const room = (n: number) => {
    if (size + n <= out.length) return;
    if (size + n > max) throw new Error("파일이 너무 큽니다.");
    const next = new Uint8Array(Math.min(max, Math.max(out.length * 2, size + n)));
    next.set(out.subarray(0, size));
    out = next;
  };
  const decode = ({ count, symbol }: Huffman) => {
    let code = 0;
    let first = 0;
    let index = 0;
    for (let len = 1; len < 16; len++) {
      code |= need(1);
      const n = count[len]!;
      if (code - n < first) return symbol[index + (code - first)]!;
      index += n;
      first = (first + n) << 1;
      code <<= 1;
    }
    throw new Error("눌린 자료를 풀지 못했습니다.");
  };

  for (let last = 0; !last; ) {
    last = need(1);
    const type = need(2);
    if (type === 0) {
      hold = 0;
      bits = 0;
      const n = src[pos]! | (src[pos + 1]! << 8);
      pos += 4;
      if (pos + n > src.length) throw new Error("눌린 자료가 중간에 끊겼습니다.");
      room(n);
      out.set(src.subarray(pos, pos + n), size);
      size += n;
      pos += n;
      continue;
    }
    if (type === 3) throw new Error("눌린 자료를 풀지 못했습니다.");
    let lens = FIXED_LEN;
    let dists = FIXED_DIST;
    if (type === 2) {
      const [hlit, hdist, hclen] = [need(5) + 257, need(5) + 1, need(4) + 4];
      const small = Array<number>(19).fill(0);
      for (let i = 0; i < hclen; i++) small[ORDER[i]!] = need(3);
      const table = huffman(small);
      const all: number[] = [];
      while (all.length < hlit + hdist) {
        const s = decode(table);
        if (s < 16) all.push(s);
        else {
          const v = s === 16 ? (all[all.length - 1] ?? 0) : 0;
          for (let n = s === 16 ? 3 + need(2) : s === 17 ? 3 + need(3) : 11 + need(7); n > 0; n--) all.push(v);
        }
      }
      lens = huffman(all.slice(0, hlit));
      dists = huffman(all.slice(hlit, hlit + hdist));
    }
    for (;;) {
      const s = decode(lens);
      if (s === 256) break;
      if (s < 256) {
        room(1);
        out[size++] = s;
        continue;
      }
      if (s > 285) throw new Error("눌린 자료를 풀지 못했습니다.");
      const n = LEN_BASE[s - 257]! + need(LEN_BITS[s - 257]!);
      const d = decode(dists);
      if (d > 29) throw new Error("눌린 자료를 풀지 못했습니다.");
      const back = DIST_BASE[d]! + need(DIST_BITS[d]!);
      if (back > size) throw new Error("눌린 자료를 풀지 못했습니다.");
      room(n);
      for (let i = 0; i < n; i++, size++) out[size] = out[size - back]!;
    }
  }
  return out.subarray(0, size);
}
