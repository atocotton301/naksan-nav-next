// 종합정보시스템에서 저장한 성적 PDF 고르기. 파일은 이 기기 안에서만 읽고 어디에도 보내거나 저장하지 않는다 (lib/gradePdf).
import { useId, useRef, useState } from "react";
import { readGradePdf, type GradeSheet } from "../lib/gradePdf";
import { PdfError } from "../lib/pdfText";
import { Icon } from "./icons";

const BIG = 20 * 1024 * 1024;

/** 저장된 학번과 다른 PDF를 고른 까닭. typo: 내 성적표인데 학번을 잘못 적어 두었다 · other: 다른 학생이라 새로 시작한다 */
export type Whose = "typo" | "other";
/** 다른 학번의 PDF를 시작 화면으로 넘길 때 잠깐 들고 있는 자리. 저장하지 않는다 */
let handed: { sheet: GradeSheet; whose?: Whose } | null = null;
export const handSheet = (sheet: GradeSheet | null, whose?: Whose) => void (handed = sheet && { sheet, whose });
export const takeSheet = () => {
  const got = handed;
  handed = null;
  return got;
};

/** now면 「성적조회(현학기)」를 저장한 PDF도 읽는다. 학기 하나뿐이라 다닌 학기를 정하는 시작 화면에서는 쓰지 않는다 */
export function SheetPick({ onRead, onFail, now, variant = "btn--soft", children = "성적 PDF 고르기" }: { onRead: (sheet: GradeSheet) => void; onFail?: () => void; now?: boolean; variant?: string; children?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const read = async (file: File) => {
    setBusy(true);
    setError("");
    try {
      if (file.size > BIG) throw new PdfError("파일이 너무 큽니다. 종합정보시스템에서 저장한 성적 PDF를 고르시기 바랍니다.");
      onRead(readGradePdf(new Uint8Array(await file.arrayBuffer()), now));
    } catch (e) {
      setError(e instanceof PdfError ? e.message : "PDF를 읽지 못했습니다. 종합정보시스템에서 다시 저장한 뒤 고르시기 바랍니다.");
      onFail?.();
    }
    setBusy(false);
  };
  return (
    <div className="sheet noprint">
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="sheet__file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // 같은 파일을 다시 골라도 읽게 비운다
          e.target.value = "";
          if (file) void read(file);
        }}
      />
      <button type="button" className={`btn ${variant}`} disabled={busy} aria-describedby={error ? id : undefined} onClick={() => input.current?.click()}>
        <Icon name="paste" />
        {busy ? "읽는 중" : children}
      </button>
      {error && (
        <p className="error" role="alert" id={id}>
          {error}
        </p>
      )}
    </div>
  );
}
