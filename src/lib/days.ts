// 날짜를 「2027-03-29」 글자로 다룬다. 글자끼리 견주면 그대로 날짜 순서다.

/** 하루의 번호. 시간대와 서머타임에 흔들리지 않게 UTC로만 센다 */
const dayNo = (d: string) => Math.round(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 86400000);
export const addDays = (d: string, n: number) => new Date((dayNo(d) + n) * 86400000).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => dayNo(b) - dayNo(a);
/** 달력에 있는 날인지. 2월 30일은 아니다 */
export const isDay = (v: unknown): v is string => typeof v === "string" && /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v) && addDays(v, 0) === v;
/** 이 기기의 오늘 */
export const todayOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const WEEK = "일월화수목금토";
export const weekday = (d: string) => WEEK[(dayNo(d) + 4) % 7]!;
