/** 글자에 받침이 있는지. 한글 음절과 숫자(읽는 소리)만 보고 나머지는 모른다(null) */
function hasFinal(ch: string): boolean | null {
  const code = ch.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 !== 0;
  if (ch >= "0" && ch <= "9") return "013678".includes(ch);
  return null;
}

/** 「은」이나 「는」을 받침에 맞춰 붙인다. 로마자로 끝나면 「은(는)」 */
export function withTopic(word: string): string {
  const final = hasFinal(word.slice(-1));
  return word + (final === null ? "은(는)" : final ? "은" : "는");
}
