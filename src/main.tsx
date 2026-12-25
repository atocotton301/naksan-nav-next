import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AppProvider } from "./state/store";
// Pretendard: 한성대 공식 홈페이지가 쓰는 글꼴. 저장소 안에서 내려 주고 바깥 서버를 부르지 않는다. (SIL OFL 1.1)
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./styles/app.css";
import "./styles/print.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </StrictMode>,
);
