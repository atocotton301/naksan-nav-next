// 내 포트폴리오. 수상, 프로젝트, 자격증, 활동을 이 기기에 모아 두고 골라서 커뮤니티에 올린다 (lib/folio).
// 놓는 순서: 종류별 개수(누르면 그 종류만 보인다) → 연도별 카드. 졸업요건에는 넣지 않는다.
import "./folio.css";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  FOLIO_ASK,
  FOLIO_KINDS,
  FOLIO_LABEL,
  FOLIO_LIMIT,
  folioText,
  leaveWork,
  leftDraft,
  removeFolio,
  restoreFolio,
  saveFolio,
  sortFolio,
  useFolio,
  type FolioCard,
  type FolioDraft,
  type FolioItem,
  type FolioKind,
} from "../lib/folio";
import { cardProblem } from "../lib/talk";
import { line, safeLink } from "../lib/text";
import { useApp } from "../state/store";
import { Icon } from "../ui/icons";
import { Button, Empty, Note, PageTools, Panel } from "../ui/kit";
import { FOLIO_ICON, FolioView } from "./folio-card";

/** 종류를 고르는 칸에 적는 보기 */
const LIKE: Record<FolioKind, string> = { award: "공모전, 경진대회", project: "수업 과제, 팀 작업", cert: "국가자격, 어학시험", activity: "동아리, 봉사, 인턴" };

const draftOf = (item?: FolioItem, kind: FolioKind | null = null): FolioDraft => ({
  id: item?.id,
  kind: item?.kind ?? kind,
  title: item?.title ?? "",
  award: item?.award ?? "",
  org: item?.org ?? "",
  year: item?.when?.slice(0, 4) ?? "",
  month: item?.when?.slice(5) ?? "",
  role: item?.role ?? "",
  body: item?.body ?? "",
  link: item?.link ?? "",
  tags: item?.tags.join(", ") ?? "",
});

/** 연도마다 묶는다. 때를 적지 않은 것은 이미 맨 뒤에 있다 */
function byYear(list: FolioItem[]): { year: string; items: FolioItem[] }[] {
  const out = new Map<string, FolioItem[]>();
  for (const x of list) {
    const year = x.when?.slice(0, 4) ?? "";
    out.set(year, [...(out.get(year) ?? []), x]);
  }
  return [...out].map(([year, items]) => ({ year, items }));
}

export function Folio() {
  const items = useFolio();
  const id = useId();
  const [kind, setKind] = useState<FolioKind | null>(null);
  const [write, setWrite] = useState(leftDraft.now);
  /** 방금 지운 것. 있던 자리에 「되돌리기」를 둔다 */
  const [gone, setGone] = useState<FolioItem | null>(null);
  /** 되돌리지 못한 까닭 */
  const [stuck, setStuck] = useState("");
  /** 마지막에 복사한 글. 목록이 바뀌면 단추가 「글로 복사」로 돌아온다 */
  const [copied, setCopied] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [say, setSay] = useState("");
  /** 다시 그린 뒤 초점을 받을 곳. 누른 단추가 사라지거나 다른 연도로 옮겨 갈 때 쓴다 */
  const [next, setNext] = useState<{ id: string } | null>(null);
  useEffect(() => {
    const el = next && document.getElementById(next.id);
    el?.focus();
    if (el instanceof HTMLTextAreaElement) el.select();
  }, [next]);

  const only = (list: FolioItem[]) => (kind ? list.filter((x) => x.kind === kind) : list);
  const mine = only(items);
  const shown = gone && !items.some((x) => x.id === gone.id) ? only(sortFolio([...items, gone])) : mine;
  const text = folioText(mine);
  const label = kind ? FOLIO_LABEL[kind] : "전체";

  const open = (start: FolioDraft) => {
    setSay("");
    setWrite({ start, draft: start });
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setBlocked(false);
      setSay(`${mine.length}건을 글로 복사했습니다.`);
    } catch {
      setNext({ id: `${id}-text` });
      setBlocked(true);
    }
  };
  const remove = (item: FolioItem) => {
    const why = removeFolio(item.id);
    if (why) return why;
    setNext({ id: `${id}-undo` });
    setGone(item);
    setStuck("");
    setSay(`「${item.title}」 삭제함`);
    return null;
  };
  const undo = (item: FolioItem) => {
    const why = restoreFolio(item);
    if (why) return setStuck(why);
    setNext({ id: `fo-${item.id}-edit` });
    setGone(null);
    setSay(`「${item.title}」 되돌림`);
  };

  return (
    <>
      <p className="sr" role="status">
        {say}
      </p>
      {items.length === 0 && !gone ? (
        <Panel title="첫 항목 추가">
          <p className="text">적어 둔 항목은 골라서 커뮤니티에 올리거나 인쇄해 제출할 수 있습니다.</p>
          <div className="fo-picks">
            {FOLIO_KINDS.map((k) => (
              <button key={k} type="button" className="fo-pick" aria-haspopup="dialog" onClick={() => open(draftOf(undefined, k))}>
                <Icon name={FOLIO_ICON[k]} />
                <b>{FOLIO_LABEL[k]}</b>
                <small>{LIKE[k]}</small>
              </button>
            ))}
          </div>
        </Panel>
      ) : (
        <>
          <PageTools>
            <div className="pg__acts">
              <button type="button" id={`${id}-copy`} className="btn fo-copy" disabled={!mine.length} onClick={copy}>
                <Icon name={copied === text ? "check" : "paste"} />
                {copied === text && text ? "복사함" : "글로 복사"}
              </button>
              <Button variant="pri" icon="add" onClick={() => open(draftOf(undefined, kind))}>
                추가
              </Button>
            </div>
          </PageTools>
          {blocked && (
            <Panel title="글로 복사" className="noprint">
              <p className="text">복사가 막혀 있습니다. 아래 글을 직접 복사합니다.</p>
              <div className="field">
                <textarea id={`${id}-text`} rows={8} readOnly aria-label="복사할 글" value={text} onFocus={(e) => e.target.select()} />
              </div>
              <Button
                className="fo-shut"
                onClick={() => {
                  setNext({ id: `${id}-copy` });
                  setBlocked(false);
                }}
              >
                닫기
              </Button>
            </Panel>
          )}
          <div className="fo-kinds" role="group" aria-label="종류로 거르기">
            {FOLIO_KINDS.map((k) => {
              const n = items.filter((x) => x.kind === k).length;
              return (
                <button key={k} id={`${id}-${k}`} type="button" className="fo-kind" aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>
                  <Icon name={FOLIO_ICON[k]} />
                  <span>{FOLIO_LABEL[k]}</span>
                  <b>
                    {n}
                    <span className="sr">건</span>
                  </b>
                </button>
              );
            })}
          </div>
          <section className="fo-list" aria-labelledby={`${id}-h`}>
            <div className="fo-hd">
              <h2 id={`${id}-h`}>
                {label} <span>{mine.length}건</span>
              </h2>
              {kind && (
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => {
                    setNext({ id: `${id}-${kind}` });
                    setKind(null);
                  }}
                >
                  전체 보기
                </Button>
              )}
            </div>
            {shown.length === 0 && kind && (
              <Empty title={`${label} 없음`}>
                <Button size="sm" variant="soft" icon="add" onClick={() => open(draftOf(undefined, kind))}>
                  {label} 추가
                </Button>
              </Empty>
            )}
            {byYear(shown).map((g) => (
              <section key={g.year} className="fo-year" aria-label={g.year ? `${g.year}년` : "연도 없음"}>
                <h3>{g.year || "연도 없음"}</h3>
                <ul>
                  {g.items.map((x) =>
                    x === gone ? (
                      <li key={x.id} className="fo-gone noprint">
                        <span>「{x.title}」 삭제함</span>
                        {stuck && (
                          <p className="error" role="alert">
                            {stuck}
                          </p>
                        )}
                        <button type="button" id={`${id}-undo`} className="btn btn--sm btn--soft" onClick={() => undo(x)}>
                          되돌리기
                        </button>
                      </li>
                    ) : (
                      <Item key={x.id} item={x} onEdit={() => open(draftOf(x))} onRemove={() => remove(x)} />
                    ),
                  )}
                </ul>
              </section>
            ))}
          </section>
        </>
      )}
      <div className="noprint">
        <Note>이 기기의 브라우저에만 저장됩니다.{items.length > 0 && " 다른 기기로 옮길 때는 「글로 복사」를 씁니다."}</Note>
      </div>
      {write && (
        <WriteDialog
          {...write}
          onClose={(saved) => {
            setWrite(null);
            if (!saved) return;
            setGone(null);
            if (saved.kind !== kind) setKind(null);
            // 고친 것은 누른 「수정」으로, 새로 적은 것은 그 카드로 간다
            setNext({ id: write.start.id ? `fo-${saved.id}-edit` : `fo-${saved.id}` });
            setSay("저장했습니다.");
          }}
        />
      )}
    </>
  );
}

/** 커뮤니티에 올릴 수 없는 까닭. 어느 칸인지 적어 주려고 칸마다 따로 본다 */
function workProblem(item: FolioItem): string | null {
  const ask = FOLIO_ASK[item.kind];
  const parts: [string, Partial<FolioCard>][] = [
    [ask.title, { title: item.title }],
    ["상 이름", { award: item.award }],
    [ask.org, { org: item.org }],
    ["맡은 일", { role: item.role }],
    ["설명", { body: item.body }],
    [ask.tags ?? "분야", { tags: item.tags }],
    ["링크", { link: item.link }],
  ];
  for (const [name, part] of parts) {
    const why = cardProblem({ kind: item.kind, title: "", tags: [], ...part });
    if (why) return `${name}에 ${why}`;
  }
  return null;
}

/** 카드 하나와 그 단추 */
function Item({ item, onEdit, onRemove }: { item: FolioItem; onEdit: () => void; onRemove: () => string | null }) {
  const id = `fo-${item.id}`;
  /** back은 취소하고 돌아온 것이다. 초점을 「삭제」에 되돌린다 */
  const [step, setStep] = useState<"idle" | "ask" | "back">("idle");
  const [why, setWhy] = useState("");
  return (
    <li id={id} className="fo-card" tabIndex={-1}>
      <FolioView card={item} />
      {why && (
        <p className="error noprint" role="alert">
          {why}
        </p>
      )}
      {step === "ask" ? (
        <div className="confirm noprint" role="group" aria-label={`${item.title} 삭제 확인`}>
          <b>이 항목을 삭제합니다.</b>
          <div className="confirm__btns">
            <button type="button" className="btn btn--sm btn--danger" onClick={() => setWhy(onRemove() ?? "")}>
              삭제
            </button>
            <button type="button" className="btn btn--sm" autoFocus onClick={() => setStep("back")}>
              취소
            </button>
          </div>
        </div>
      ) : (
        <div className="fo-card__acts noprint">
          <button
            type="button"
            className="btn btn--sm btn--soft"
            onClick={() => {
              const found = workProblem(item);
              setWhy(found ?? "");
              if (found) return;
              leaveWork(item);
              window.location.hash = "#/talk/work";
            }}
          >
            커뮤니티에 올리기
          </button>
          <button
            type="button"
            id={`${id}-edit`}
            className="btn btn--sm btn--quiet"
            aria-haspopup="dialog"
            aria-label={`${item.title} 수정`}
            onClick={() => {
              setWhy("");
              onEdit();
            }}
          >
            수정
          </button>
          <button
            type="button"
            className="btn btn--sm btn--quiet"
            aria-label={`${item.title} 삭제`}
            autoFocus={step === "back"}
            onClick={() => {
              setWhy("");
              setStep("ask");
            }}
          >
            삭제
          </button>
        </div>
      )}
    </li>
  );
}

const tagsOf = (text: string) => [...new Set(text.split(/[,，、\n]/).flatMap((t) => line(t, 200) || []))];

type Field = "title" | "when" | "tags" | "link";

/** 칸마다 저장할 수 없는 까닭. 잘라서 저장하지 않고 고치게 한다 */
function problemsOf(d: FolioDraft, kind: FolioKind): Partial<Record<Field, string>> {
  const ask = FOLIO_ASK[kind];
  const tags = ask.tags ? tagsOf(d.tags) : [];
  const long = tags.find((t) => [...t].length > FOLIO_LIMIT.tag);
  const link = d.link.trim();
  const out: Partial<Record<Field, string>> = {};
  if (!line(d.title, 1)) out.title = `${ask.title}을 입력해야 저장할 수 있습니다.`;
  if (!d.year !== !d.month) out.when = "연도와 달을 함께 고릅니다.";
  if (long) out.tags = `「${long}」 글자 수를 ${FOLIO_LIMIT.tag}자까지 줄입니다.`;
  else if (tags.length > FOLIO_LIMIT.tags) out.tags = `${FOLIO_LIMIT.tags}개까지 저장할 수 있습니다.`;
  if (link && !safeLink(link, FOLIO_LIMIT.link))
    out.link = /^http:/i.test(link)
      ? "http 주소는 저장할 수 없습니다. https로 시작하는 주소를 넣습니다."
      : safeLink(link, Infinity)
        ? "주소가 너무 길어 저장할 수 없습니다. 짧은 주소를 넣습니다."
        : "주소가 맞는지 확인합니다. https로 시작하는 주소만 저장할 수 있습니다.";
  return out;
}

function WriteDialog({ start, draft: from, onClose }: { start: FolioDraft; draft: FolioDraft; onClose: (saved?: { id: string; kind: FolioKind }) => void }) {
  const { student } = useApp();
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(from);
  const [wrong, setWrong] = useState<Partial<Record<Field | "all", string>>>({});
  /** 저장하지 않고 닫을지 묻는 중(ask). back은 「계속 쓰기」로 돌아온 것이고 초점을 「저장」에 둔다 */
  const [leaving, setLeaving] = useState<"" | "ask" | "back">("");
  /** 저장한 것. 창이 닫힌 뒤에 알린다. 그래야 브라우저가 되돌린 초점을 다시 옮길 수 있다 */
  const saved = useRef<{ id: string; kind: FolioKind }>();
  /** 버리고 닫기로 했는지 */
  const drop = useRef(false);
  /** 창 바깥에서 누르기 시작했는지. 글자를 끌어 고르다가 밖에서 놓아도 닫히지 않는다 */
  const outside = useRef(false);

  // 새로 적을 때 종류만 고른 것은 쓴 것으로 치지 않는다
  const dirty = JSON.stringify(draft) !== JSON.stringify(start.id ? start : { ...start, kind: draft.kind });
  const left = useRef<typeof leftDraft.now>(null);
  left.current = dirty ? { start, draft } : null;
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) {
      el.showModal();
      el.querySelector<HTMLElement>("input:checked, input")?.focus();
    }
    return () => void (leftDraft.now = left.current);
  }, []);

  const put = (more: Partial<FolioDraft>) => {
    const now = { ...draft, ...more };
    setDraft(now);
    // 틀린 것을 알린 뒤에는 고치는 대로 지워 준다
    if (now.kind && Object.keys(wrong).length) setWrong(problemsOf(now, now.kind));
    setLeaving("");
  };
  const leave = () => (dirty ? setLeaving("ask") : ref.current?.close());
  const { kind } = draft;
  const ask = kind && FOLIO_ASK[kind];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!kind || !ask) return;
    const found = problemsOf(draft, kind);
    setWrong(found);
    const first = (["title", "when", "tags", "link"] as const).find((k) => found[k]);
    if (first) return document.getElementById(`${id}-${first}`)?.focus();
    // 이 종류에서 묻지 않는 칸은 보이지 않으므로 저장하지 않는다
    const got = saveFolio(
      {
        kind,
        title: draft.title,
        award: ask.award && draft.award,
        org: draft.org,
        when: draft.year && `${draft.year}-${draft.month}`,
        role: ask.role && draft.role,
        body: draft.body,
        link: draft.link,
        tags: ask.tags ? tagsOf(draft.tags) : [],
      },
      draft.id,
    );
    if ("why" in got) return setWrong({ all: got.why });
    saved.current = { id: got.id, kind };
    ref.current?.close();
  };

  /** 입력 칸에 붙이는 것. 틀렸으면 까닭을 함께 읽는다 */
  const at = (name: Field) => ({ id: `${id}-${name}`, "aria-invalid": !!wrong[name], "aria-describedby": wrong[name] ? `${id}-${name}-why` : undefined });
  const whyOf = (name: Field) =>
    wrong[name] && (
      <p id={`${id}-${name}-why`} className="error" role="alert">
        {wrong[name]}
      </p>
    );
  const input = (name: "award" | "org" | "role", label: string) => (
    <label className="field">
      {label}
      <input value={draft[name]} maxLength={FOLIO_LIMIT[name]} autoComplete="off" onChange={(e) => put({ [name]: e.target.value })} />
    </label>
  );
  const thisYear = new Date().getFullYear();
  const years = [thisYear, student.entryYear - 3, ...(draft.year ? [Number(draft.year)] : [])];
  const [last, count] = [Math.max(...years), Math.max(...years) - Math.min(...years) + 1];

  return (
    <dialog
      ref={ref}
      className="dlg fo-dlg noprint"
      aria-labelledby={`${id}-h`}
      onCancel={(e) => {
        if (!dirty) return;
        e.preventDefault();
        setLeaving("ask");
      }}
      onClose={() => {
        // Esc를 두 번 누르면 브라우저가 묻지 않고 닫는다. 쓰던 것이 있으면 다시 열어 묻는다
        if (!saved.current && dirty && !drop.current) {
          ref.current?.showModal();
          return setLeaving("ask");
        }
        left.current = null;
        onClose(saved.current);
      }}
      onPointerDown={(e) => (outside.current = e.target === ref.current)}
      onClick={(e) => {
        if (outside.current && e.target === ref.current) leave();
      }}
    >
      <form className="dlg__in" onSubmit={submit} noValidate>
        <div className="dlg__hd">
          <h2 id={`${id}-h`}>{start.id ? "항목 수정" : "항목 추가"}</h2>
          <button type="button" className="dlg__x" aria-label="닫기" onClick={leave}>
            <Icon name="close" />
          </button>
        </div>
        <fieldset className={`fo-picks ${kind ? "is-set" : ""}`}>
          <legend className="sr">종류</legend>
          {FOLIO_KINDS.map((k) => (
            <label key={k} className={`fo-pick ${k === kind ? "is-on" : ""}`}>
              <input
                type="radio"
                name={`${id}-kind`}
                checked={k === kind}
                onChange={() => put({ kind: k })}
              />
              <Icon name={FOLIO_ICON[k]} />
              <b>{FOLIO_LABEL[k]}</b>
              {!kind && <small>{LIKE[k]}</small>}
            </label>
          ))}
        </fieldset>
        {ask && (
          <>
            <div className="fo-form">
              <div className="field fo-form__all">
                <label htmlFor={`${id}-title`}>
                  {ask.title} <small>필수</small>
                </label>
                <input {...at("title")} required value={draft.title} maxLength={FOLIO_LIMIT.title} autoComplete="off" onChange={(e) => put({ title: e.target.value })} />
                {whyOf("title")}
              </div>
              {ask.award && input("award", ask.award)}
              {input("org", ask.org)}
              {ask.role && input("role", ask.role)}
              <div className="field" role="group" aria-label={ask.when}>
                <span aria-hidden="true">{ask.when}</span>
                <div className="fo-when">
                  <select {...at("when")} aria-label={`${ask.when} 연도`} value={draft.year} onChange={(e) => put({ year: e.target.value })}>
                    <option value="">연도</option>
                    {Array.from({ length: count }, (_, i) => String(last - i)).map((y) => (
                      <option key={y} value={y}>
                        {y}년
                      </option>
                    ))}
                  </select>
                  <select aria-label={`${ask.when} 달`} aria-invalid={!!wrong.when} value={draft.month} onChange={(e) => put({ month: e.target.value })}>
                    <option value="">달</option>
                    {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")).map((m) => (
                      <option key={m} value={m}>
                        {Number(m)}월
                      </option>
                    ))}
                  </select>
                </div>
                {whyOf("when")}
              </div>
              <div className="field fo-form__all">
                <label htmlFor={`${id}-body`}>
                  설명
                  <small className="num">
                    {[...draft.body].length} / {FOLIO_LIMIT.body}
                  </small>
                </label>
                <textarea id={`${id}-body`} rows={4} value={draft.body} maxLength={FOLIO_LIMIT.body} onChange={(e) => put({ body: e.target.value })} />
              </div>
              {ask.tags && (
                <div className="field fo-form__all">
                  <label htmlFor={`${id}-tags`}>
                    {ask.tags} <small>쉼표로 나눠 {FOLIO_LIMIT.tags}개까지</small>
                  </label>
                  <input {...at("tags")} value={draft.tags} autoComplete="off" onChange={(e) => put({ tags: e.target.value })} />
                  {whyOf("tags")}
                </div>
              )}
              <div className="field fo-form__all">
                <label htmlFor={`${id}-link`}>링크</label>
                <input {...at("link")} type="url" inputMode="url" placeholder="https://" value={draft.link} autoComplete="off" autoCapitalize="none" onChange={(e) => put({ link: e.target.value })} />
                {whyOf("link")}
              </div>
            </div>
            {wrong.all && (
              <p className="error" role="alert">
                {wrong.all}
              </p>
            )}
            {leaving === "ask" ? (
              <div key="ask" className="dlg__btns fo-leave" role="group" aria-labelledby={`${id}-leave`}>
                <p id={`${id}-leave`} role="alert">
                  저장하지 않고 닫으면 쓴 내용이 사라집니다.
                </p>
                <button
                  type="button"
                  className="btn btn--danger"
                  onClick={() => {
                    drop.current = true;
                    ref.current?.close();
                  }}
                >
                  버리고 닫기
                </button>
                <button type="button" className="btn btn--pri" autoFocus onClick={() => setLeaving("back")}>
                  계속 쓰기
                </button>
              </div>
            ) : (
              <div key="acts" className="dlg__btns">
                <button type="button" className="btn" onClick={leave}>
                  취소
                </button>
                <button type="submit" className="btn btn--pri" autoFocus={leaving === "back"}>
                  저장
                </button>
              </div>
            )}
          </>
        )}
      </form>
    </dialog>
  );
}
