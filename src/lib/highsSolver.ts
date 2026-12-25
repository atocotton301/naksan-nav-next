// 자동 설계가 쓰는 풀이기 HiGHS(MIT)를 처음 쓸 때 한 번만 불러온다.
// wasm 파일이 4MB라서 첫 화면 묶음에 넣지 않고 「자동 설계」를 열 때 받는다.
// 계산은 모두 이 기기 안에서 한다. 서버나 외부 서비스로 보내는 것은 없다.
import type { LpSolver } from "./autoPlan";

let loading: Promise<LpSolver> | null = null;

export function loadSolver(): Promise<LpSolver> {
  loading ??= Promise.all([import("highs"), import("highs/runtime?url")])
    .then(([mod, wasm]) => mod.default({ locateFile: () => wasm.default }))
    .then((highs) => highs as unknown as LpSolver)
    .catch((error: unknown) => {
      loading = null;
      throw error;
    });
  return loading;
}

/** 풀이 중에 오류가 나면 wasm 상태를 믿을 수 없으므로 다음에 새로 불러오게 한다. */
export function resetSolver() {
  loading = null;
}
