// 계획 말고 이 기기에 남긴 것(커뮤니티, 받은 설계, 포트폴리오, 학사일정)을 지운다. 자료 지우기와 다른 학생이 이어 쓸 때 부른다.
import { resetCalendar } from "./calendarStore";
import { clearFolio } from "./folio";
import { clearReceived } from "./share";
import { clearTimetable } from "./timetableStore";
import { clearTalk, dropTalk } from "./talk";

/** 서버의 커뮤니티 글을 지우지 못하면 아무것도 지우지 않고 까닭을 돌려준다. onlyHere면 서버의 글은 두고 이 기기의 것만 지운다 */
export async function wipeRest(onlyHere: boolean): Promise<string | null> {
  const why = onlyHere ? dropTalk() : await clearTalk();
  if (why) return why;
  clearReceived();
  clearFolio();
  clearTimetable();
  resetCalendar();
  return null;
}
