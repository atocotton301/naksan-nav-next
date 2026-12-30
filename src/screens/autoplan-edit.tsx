// 자동 설계를 담기 전에 고치는 부품. 학기 칸의 과목마다 옮기기, 바꾸기, 빼기를 두고 학기 끝에 더하기를 둔다.
// 고친 설계는 저장하지 않고 이 화면에만 둔다. 「계획에 담기」를 누르면 고친 그대로 담긴다. 요건과 학점은 고칠 때마다 다시 센다.
import { useEffect, useMemo, useRef, useState } from "react";
import type { AutoPlanResult, GraduationPlan } from "../lib/autoPlan";
import type { TermDatum } from "../lib/chartData";
import { editDesign, withEdit, type DesignOp } from "../lib/designEdit";
import { REGULAR } from "../lib/planView";
import { EARLY_AT } from "../lib/termPlan";
import { boostCap, type App, type DesignOpts } from "../state/store";
import type { Course } from "../types";
import { Icon } from "../ui/icons";
import { Button, countsAs } from "../ui/kit";
import { designView, optsFor, previewApp, type DesignView } from "./autoplan-data";
import { blockOf, Glyph } from "./roadmap-bits";
import { Picker } from "./roadmap-picker";

/** 학기 칸이 쓰는 것 */
export interface TermEdit {
  /** 옮길 수 있는 학기와, 못 옮기면 그 까닭 */
  targets: (course: Course, from: number) => { at: number; label: string; why: string | null }[];
  move: (course: Course, from: number, to: number) => void;
  drop: (course: Course, at: number) => void;
  swap: (course: Course, at: number) => void;
  pick: (at: number) => void;
  setFree: (at: number, credits: number) => void;
  /** 그 학기에 더 넣을 수 있는 학점 */
  roomOf: (at: number) => number;
}

export interface DesignFix {
  /** 화면에 그리는 설계. 고쳤으면 고친 것이다 */
  plan: GraduationPlan | null;
  view: DesignView | null;
  editing: boolean;
  setEditing: (on: boolean) => void;
  /** 고친 횟수 */
  changes: number;
  /** 방금 한 일 */
  said: string;
  undo: () => void;
  reset: () => void;
  edit: TermEdit | null;
  /** 열려 있는 과목 담기 창 */
  picker: JSX.Element | null;
}

type Step = { result: AutoPlanResult; said: string };
/** 다른 화면에 다녀와도 같은 설계가 나오면 고치던 것을 이어서 보인다. 새로고침하면 사라진다 */
let kept: { sign: string; steps: Step[] } | null = null;
const signOf = (plan: GraduationPlan, used: object) => JSON.stringify([used, (plan.extended ?? plan.result).semesters]);

export function useDesignEdit(app: App, solved: GraduationPlan | null, used: DesignOpts & { start: number; light: boolean }): DesignFix {
  const sign = useMemo(() => (solved ? signOf(solved, used) : ""), [solved, used]);
  const [state, setState] = useState<{ sign: string; steps: Step[] }>({ sign: "", steps: [] });
  const [editing, setEditing] = useState(false);
  const [undone, setUndone] = useState("");
  const steps = !sign ? [] : state.sign === sign ? state.steps : kept?.sign === sign ? kept.steps : [];
  const save = (next: Step[], text = "") => {
    kept = { sign, steps: next };
    setState(kept);
    setUndone(text);
  };

  const lastTerm = used.early ? EARLY_AT : REGULAR - 1;
  const final = steps[steps.length - 1]?.result;
  const plan = useMemo(() => (solved && final ? withEdit(solved, final, lastTerm) : solved), [solved, final, lastTerm]);
  const view = useMemo(() => (plan ? designView(app, plan, used) : null), [app, plan, used]);

  const [pick, setPick] = useState<{ at: number; instead?: Course } | null>(null);
  /** 누른 단추가 사라지면 초점을 둘 곳 */
  const focus = useRef<string | null>(null);
  useEffect(() => {
    if (!focus.current || pick) return;
    document.querySelector<HTMLElement>(focus.current)?.focus({ preventScroll: true });
    focus.current = null;
  });

  const now = plan && (plan.extended ?? plan.result);
  const freeAt = (r: AutoPlanResult, i: number) => r.semesters.find((s) => s.semester === i)?.free ?? 0;
  const run = (op: DesignOp, said: string) => {
    if (!now) return;
    const result = editDesign(now, op, app.byId, lastTerm);
    const at = op.kind === "move" ? op.to : op.kind === "add" ? op.at : -1;
    const gave = freeAt(now, at) - freeAt(result, at);
    const more = gave > 0 ? `. 자유 선택 ${gave}학점은 ${op.kind === "move" ? `${app.labelOf(op.from)}로 보냄` : "비움"}` : "";
    save([...steps, { result, said: said + more }]);
  };

  /** 설계할 때 고른 한도 */
  const capAt = (from: App, i: number) => (view?.designed.has(i) ? Math.max(from.capOf(i), boostCap(app, i, used.light ? false : used.boost)) : from.limitOf(i));
  /** 고치는 중인 설계를 담은 앱 값. 과목 담기 창과 옮길 학기가 이 값으로 자리를 따진다. 자유 선택은 과목이 들어오면 비켜 주므로 세지 않는다 */
  const editor = (from: App, more: Partial<App> = {}): App => ({
    ...from,
    limitOf: (i) => capAt(from, i),
    loadOf: (i) => from.loadOf(i) - (view?.designed.has(i) ? (from.saved.plans[i]?.free ?? 0) : 0),
    ...more,
  });

  const edit: TermEdit | null =
    editing && view && plan && now
      ? {
          targets: (course, from) =>
            [...view.designed].filter((i) => i !== from).map((at) => ({ at, label: app.labelOf(at), why: blockOf(editor(view.after), at, course) })),
          move: (course, from, to) => {
            focus.current = `[data-edit="add-${from}"]`;
            run({ kind: "move", id: course.id, from, to, limit: capAt(view.after, to) }, `${course.name}: ${app.labelOf(from)}에서 ${app.labelOf(to)}로 옮김`);
          },
          drop: (course, at) => {
            focus.current = `[data-edit="add-${at}"]`;
            run({ kind: "drop", at, id: course.id }, `${course.name}: ${app.labelOf(at)}에서 뺌`);
          },
          swap: (course, at) => setPick({ at, instead: course }),
          pick: (at) => setPick({ at }),
          setFree: (at, credits) => run({ kind: "free", at, credits }, `${app.labelOf(at)} 자유 선택 ${credits}학점`),
          roomOf: (at) => capAt(view.after, at) - view.after.loadOf(at),
        }
      : null;

  const term = pick && view?.terms[pick.at];
  const closePick = () => {
    if (pick) focus.current = `[data-edit="add-${pick.at}"]`;
    setPick(null);
  };
  const picker = () => {
    if (!pick || !term || !view || !plan || !now) return null;
    const { at, instead } = pick;
    // 대신 넣을 과목을 고를 때는 그 과목이 빠진 자리로 따진다
    const base = instead ? previewApp(app, editDesign(now, { kind: "drop", at, id: instead.id }, app.byId, REGULAR + 9), optsFor(plan, used)) : view.after;
    const shown: App = editor(base, {
      addCourse: (_, id) => {
        const course = app.byId.get(id);
        if (!course) return "과목을 찾지 못했습니다.";
        const why = blockOf(editor(base), at, course);
        if (why) return `${course.name}: ${why}`;
        run(
          { kind: "add", at, id, limit: capAt(base, at), instead: instead?.id, why: [countsAs(course)] },
          instead ? `${instead.name} 대신 ${course.name} 넣음` : `${course.name}: ${app.labelOf(at)}에 넣음`,
        );
        return null;
      },
      removeCourse: (_, id) => run({ kind: "drop", at, id }, `${app.byId.get(id)?.name ?? "과목"}: ${app.labelOf(at)}에서 뺌`),
      retake: (id, to) => {
        const from = view.after.saved.plans.findIndex((p) => p.courseIds.includes(id));
        run({ kind: "move", id, from, to, limit: capAt(view.after, to) }, `${app.byId.get(id)?.name ?? "과목"}: ${app.labelOf(from)}에서 ${app.labelOf(to)}로 옮김`);
        return null;
      },
    });
    return <Picker key={`${at}-${instead?.id ?? ""}`} app={shown} term={{ ...term, load: shown.loadOf(at) }} season={false} design={{ instead, movable: (i) => view.designed.has(i) }} onClose={closePick} />;
  };

  return {
    plan,
    view,
    editing,
    setEditing,
    changes: steps.length,
    said: undone || (steps[steps.length - 1]?.said ?? ""),
    undo: () => save(steps.slice(0, -1), "방금 고친 것을 되돌렸습니다."),
    reset: () => save([], "처음 설계로 되돌렸습니다."),
    edit,
    picker: picker(),
  };
}

/** 과목 줄의 단추: 옮길 학기, 바꾸기, 빼기. 모양은 학업계획의 「수정」과 같다 */
export function RowActs({ edit, course, at }: { edit: TermEdit; course: Course; at: number }) {
  return (
    <>
      <span className="au-acts">
        <span className="rm-sel rm-move">
          <span aria-hidden="true">옮길 학기</span>
          <Icon name="down" />
          <select aria-label={`${course.name} 옮길 학기`} value="" onChange={(e) => e.target.value !== "" && edit.move(course, at, Number(e.target.value))}>
            <option value="">옮길 학기</option>
            {edit.targets(course, at).map((x) => (
              <option key={x.at} value={x.at} disabled={x.why !== null}>
                {x.label}
                {x.why && ` (${x.why})`}
              </option>
            ))}
          </select>
        </span>
        <button type="button" className="au-swap" aria-label={`${course.name} 다른 과목으로 바꾸기`} onClick={() => edit.swap(course, at)}>
          바꾸기
        </button>
      </span>
      <button type="button" className="rm-round rm-del" aria-label={`${course.name} 빼기`} onClick={() => edit.drop(course, at)}>
        <Glyph name="minus" />
      </button>
    </>
  );
}

/** 자유 선택 학점을 줄이고 늘리는 단추 */
export function FreeStep({ edit, t }: { edit: TermEdit; t: TermDatum }) {
  return (
    <span className="rm-step">
      <button type="button" className="rm-round" aria-label={`${t.label} 자유 선택 1학점 줄이기`} disabled={t.free <= 0} onClick={() => edit.setFree(t.index, t.free - 1)}>
        <Glyph name="minus" />
      </button>
      <button type="button" className="rm-round" aria-label={`${t.label} 자유 선택 1학점 늘리기`} disabled={edit.roomOf(t.index) <= 0} onClick={() => edit.setFree(t.index, t.free + 1)}>
        <Icon name="add" />
      </button>
    </span>
  );
}

/** 판정 옆의 단추. 고치기를 켜고 설계 과목으로 내려간다 */
export function EditStart({ fix }: { fix: DesignFix }) {
  return (
    <Button
      className="btn--lg"
      icon="edit"
      onClick={() => {
        fix.setEditing(true);
        window.setTimeout(() => {
          const el = document.querySelector<HTMLElement>(".au-plan");
          el?.scrollIntoView({ block: "start" });
          el?.querySelector<HTMLElement>(".au-edit")?.focus({ preventScroll: true });
        }, 0);
      }}
    >
      과목 고치기
    </Button>
  );
}

/** 설계 과목 판의 맨 위. 고친 설계로 졸업할 수 있는지와 되돌리기를 보인다. 고친 것이 없고 고치는 중도 아니면 없다 */
export function EditBar({ fix, verdict }: { fix: DesignFix; verdict: { tone: "ok" | "bad"; title: string; sub: string } }) {
  if (!fix.editing && fix.changes === 0) return null;
  return (
    <div className="au-edit" tabIndex={-1} role="group" aria-label="설계 고치기">
      <div className={`au-edit__text is-${verdict.tone}`} role="status">
        <b>
          <Icon name={verdict.tone === "ok" ? "check" : "alert"} />
          {verdict.title}
        </b>
        <span>{fix.said || "과목마다 옮기기, 바꾸기, 빼기를 할 수 있습니다. 담기 전까지 학업계획은 그대로입니다."}</span>
      </div>
      {fix.changes > 0 && (
        <div className="au-edit__acts">
          <Button size="sm" onClick={fix.undo}>
            되돌리기
          </Button>
          <Button size="sm" onClick={fix.reset}>
            처음 설계로
          </Button>
        </div>
      )}
      {fix.picker}
    </div>
  );
}
