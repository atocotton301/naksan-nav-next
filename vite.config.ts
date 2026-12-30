import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { BUILT_IN, toIcs } from "./src/lib/calendar";

/** 학사일정 자료에서 휴대폰 캘린더가 구독하는 calendar.ics를 만든다. 자료를 바꿔 다시 배포하면 구독한 캘린더도 따라 바뀐다 */
const calendarFile = (): Plugin => ({
  name: "calendar-ics",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "calendar.ics", source: toIcs(BUILT_IN) });
  },
  configureServer(server) {
    server.middlewares.use("/calendar.ics", (_req, res) => {
      res.setHeader("Content-Type", "text/calendar; charset=utf-8");
      res.end(toIcs(BUILT_IN));
    });
  },
});

export default defineConfig({
  plugins: [react(), calendarFile()],
  base: "./",
  server: { port: 5174 },
});
