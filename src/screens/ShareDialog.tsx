// 내 로드맵 공유. 로드맵 하나를 주소 하나에 담아 복사하거나 보낸다 (lib/share). 서버가 없어서 따로 올리지 않는다.
import "./peers.css";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { roadData } from "../lib/roadmapData";
import { decodeShare, encodeShare, entryText, NAME_MAX, NOTE_MAX, shareOf, shareUrl } from "../lib/share";
import { privateText } from "../lib/talk";
import { useApp } from "../state/store";
import { Icon } from "../ui/icons";
import { Button, Note } from "../ui/kit";
import { AreaTotals, StackKey, TermStack } from "./peers-charts";
import { longTerm } from "./peers-data";

/** 공유 아이콘 (Remix Icon 4 share-line, Apache License 2.0) */
function ShareIcon() {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M13.1202 17.0228L8.92129 14.7324C8.19135 15.5125 7.15261 16 6 16C3.79086 16 2 14.2091 2 12C2 9.79086 3.79086 8 6 8C7.15255 8 8.19125 8.48746 8.92118 9.26746L13.1202 6.97713C13.0417 6.66441 13 6.33707 13 6C13 3.79086 14.7909 2 17 2C19.2091 2 21 3.79086 21 6C21 8.20914 19.2091 10 17 10C15.8474 10 14.8087 9.51251 14.0787 8.73246L9.87977 11.0228C9.9583 11.3355 10 11.6629 10 12C10 12.3371 9.95831 12.6644 9.87981 12.9771L14.0788 15.2675C14.8087 14.4875 15.8474 14 17 14C19.2091 14 21 15.7909 21 18C21 20.2091 19.2091 22 17 22C14.7909 22 13 20.2091 13 18C13 17.6629 13.0417 17.3355 13.1202 17.0228ZM6 14C7.10457 14 8 13.1046 8 12C8 10.8954 7.10457 10 6 10C4.89543 10 4 10.8954 4 12C4 13.1046 4.89543 14 6 14ZM17 8C18.1046 8 19 7.10457 19 6C19 4.89543 18.1046 4 17 4C15.8954 4 15 4.89543 15 6C15 7.10457 15.8954 8 17 8ZM17 20C18.1046 20 19 19.1046 19 18C19 16.8954 18.1046 16 17 16C15.8954 16 15 16.8954 15 18C15 19.1046 15.8954 20 17 20Z" />
    </svg>
  );
}

export function ShareButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className="pr-share" onClick={() => setOpen(true)}>
        <ShareIcon />내 로드맵 공유
      </Button>
      {open && <ShareDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareDialog({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const ref = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const entry = entryText(app.student.entryYear);
  const [name, setName] = useState(entry);
  const [note, setNote] = useState("");
  /** copied: 복사함. blocked: 막혀서 주소를 직접 고르게 함 */
  const [state, setState] = useState<"" | "copied" | "blocked">("");
  const road = useMemo(() => roadData(app), [app]);
  const shared = useMemo(() => shareOf(app, name.trim() || entry, note), [app, name, note, entry]);
  const url = useMemo(() => shareUrl(shared), [shared]);
  /** 받은 사람이 열지 못할 주소면 보내지 않는다 */
  const broken = useMemo(() => !decodeShare(encodeShare(shared)), [shared]);
  const empty = app.lastPlanned < 0;
  /** 별명이나 한마디에 연락처나 학번처럼 보이는 글이 있으면 무엇인지 */
  const found = privateText(name) ?? privateText(note);
  const stopped = !!found || broken;
  const canSend = typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;
  const tracks = [app.student.track1, app.student.track2].flatMap((r) => (r ? [r.track.name] : []));

  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);
  useEffect(() => {
    if (state !== "blocked") return;
    field.current?.focus();
    field.current?.select();
  }, [state]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      setState("blocked");
    }
  };
  const send = async () => {
    try {
      await navigator.share({ title: `${name.trim() || entry}의 로드맵`, url });
    } catch (e) {
      // 보내기를 그만둔 것은 그대로 두고, 막힌 것이면 주소를 고르게 한다
      if ((e as DOMException).name !== "AbortError") setState("blocked");
    }
  };

  return (
    <dialog
      ref={ref}
      className="dlg pr-dlg noprint"
      aria-labelledby={`${id}-h`}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
    >
      <div className="dlg__in">
        <div className="dlg__hd">
          <h2 id={`${id}-h`}>내 로드맵 공유</h2>
          <button type="button" className="dlg__x" aria-label="닫기" onClick={() => ref.current?.close()}>
            <Icon name="close" />
          </button>
        </div>
        {empty ? (
          <>
            <p className="pr-dlg__none">담은 과목이 없어 공유할 로드맵이 없습니다.</p>
            <Button variant="pri" icon="plan" href="#/plan" onClick={() => ref.current?.close()}>
              과목 담기
            </Button>
          </>
        ) : (
          <>
            <div className="field">
              <label htmlFor={`${id}-name`}>별명</label>
              <input
                id={`${id}-name`}
                value={name}
                maxLength={NAME_MAX}
                placeholder={entry}
                autoComplete="off"
                onChange={(e) => {
                  setName(e.target.value);
                  setState("");
                }}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-note`}>
                한마디 <small>선택</small>
              </label>
              <textarea
                id={`${id}-note`}
                rows={2}
                value={note}
                maxLength={NOTE_MAX}
                onChange={(e) => {
                  setNote(e.target.value.replace(/\n/g, " "));
                  setState("");
                }}
              />
              <small className="pr-dlg__len">
                {note.length} / {NOTE_MAX}자
              </small>
            </div>
            <div className="pr-dlg__what">
              <TermStack road={road} />
              <StackKey states={(["done", "now", "plan"] as const).filter((state) => road.stops.some((s) => s.state === state && s.total > 0))} />
              <AreaTotals road={road} dots />
              <dl>
                <div>
                  <dt>담는 것</dt>
                  <dd>
                    <ul>
                      <li>
                        {entry} {longTerm(app.current)}
                      </li>
                      <li>{tracks.join(" + ")}</li>
                      <li>학기별 과목</li>
                      <li>휴학, 교환학생, 학점교류, 계절학기, 조기졸업</li>
                      <li>별명과 한마디</li>
                    </ul>
                  </dd>
                </div>
                <div>
                  <dt>담지 않는 것</dt>
                  <dd>학번 전체, 관심 분야, 신청 한도, 교환학교 이름. 질병휴학과 출산·육아휴학은 「휴학」으로 담습니다.</dd>
                </div>
              </dl>
            </div>
            {found ? (
              <p className="error" role="alert">
                「{found.hit}」 부분이 {found.what}처럼 보여 공유할 수 없습니다.
              </p>
            ) : broken ? (
              <p className="error" role="alert">
                과목이 많아 주소 하나에 담을 수 없습니다.
              </p>
            ) : (
              <Note>별명과 한마디에 실명과 연락처를 적지 않습니다.</Note>
            )}
            {state === "blocked" && !stopped && (
              <div className="field">
                <label htmlFor={`${id}-url`}>공유 주소</label>
                <textarea ref={field} id={`${id}-url`} className="pr-dlg__url" rows={3} readOnly value={url} onFocus={(e) => e.target.select()} />
                <small>복사가 막혀 있습니다. 주소를 직접 복사합니다.</small>
              </div>
            )}
            <div className={canSend ? "dlg__btns" : "dlg__btns pr-dlg__one"}>
              <Button variant="pri" icon={state === "copied" ? "check" : undefined} disabled={stopped} onClick={copy}>
                {state === "copied" ? "복사함" : "링크 복사"}
              </Button>
              {canSend && (
                <Button variant="soft" disabled={stopped} onClick={send}>
                  보내기
                </Button>
              )}
            </div>
            <p className="sr" role="status">
              {state === "copied" ? "공유 링크를 복사했습니다." : ""}
            </p>
          </>
        )}
      </div>
    </dialog>
  );
}
