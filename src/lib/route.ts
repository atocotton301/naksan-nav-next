// 주소의 # 뒤를 / 로 나눠 읽는다. 「#/road/peers/p3」이면 ["road", "peers", "p3"].
// 화면 안에서 나뉘는 자리(탭, 고른 로드맵, 창구)를 주소에 두면 뒤로 가기와 링크 보내기가 그대로 된다.
import { useEffect, useState } from "react";

export const hashParts = () => window.location.hash.replace(/^#\/?/, "").split("/");

export function useHashParts(): string[] {
  const [path, setPath] = useState(() => hashParts().join("/"));
  useEffect(() => {
    const on = () => setPath(hashParts().join("/"));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return path.split("/");
}
