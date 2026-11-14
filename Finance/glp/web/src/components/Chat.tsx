"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "@/lib/api";
import { Ico } from "./icons";
import { Button, cx, inputCls } from "./ui";

const SUGGEST = ["DQI tính thế nào?", "Hóa đơn mua nhiên liệu có phải lượng tiêu thụ không?", "Template trips.csv cần những cột nào?", "Readiness Pack gồm những gì?"];

export function ChatThread({ full }: { full?: boolean }) {
  const [msgs, setMsgs] = useState<{ role: string; text: string; sources?: any[]; grounded?: boolean }[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [msgs, busy]);
  async function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setQ("");
    setBusy(true);
    setMsgs((m) => [...m, { role: "user", text: question }]);
    try {
      const r = await api("/assistant/ask", { json: { question } });
      setMsgs((m) => [...m, { role: "ai", text: r.answer, sources: r.sources, grounded: r.grounded }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "ai", text: errorText(e), sources: [] }]);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={cx("flex min-h-0 flex-col", full ? "h-full" : "h-[min(540px,70vh)]")}>
      <p className="m-0 border-b border-line bg-warn-soft px-4 py-2 text-[13px]">
        <b>Bạn đang hỏi trợ lý AI.</b> Câu trả lời là trích đoạn từ tài liệu công khai của GLP, có nguồn; không dùng dữ liệu doanh nghiệp, không phải tư vấn pháp lý.
      </p>
      <div ref={box} className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {msgs.length === 0 && <p className="m-0 text-[14px] text-muted">Hỏi về cách nhập dữ liệu, cách tính phát thải, DQI, báo cáo, Readiness Pack hoặc văn bản pháp lý liên quan.</p>}
        {msgs.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="ml-auto max-w-[86%] rounded-[14px_14px_4px_14px] bg-brand px-4 py-2.5 text-[15px] text-white">{m.text}</div>
          ) : (
            <div key={i} className="flex max-w-[94%] flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-muted">Nội dung do trợ lý AI trích xuất</span>
              <div className="whitespace-pre-line rounded-[14px_14px_14px_4px] bg-page px-4 py-2.5 text-[14.5px] leading-relaxed">{m.text}</div>
              {m.sources?.map((s, j) => <span key={j} className="self-start rounded-full border border-line bg-white px-3 py-1 text-[12.5px] font-semibold">Nguồn: {s.label}</span>)}
            </div>
          ),
        )}
        {busy && <div className="w-16 animate-pulse rounded-[14px] bg-page px-4 py-2 text-muted">…</div>}
      </div>
      <div className="flex flex-col gap-2 border-t border-line p-3">
        <div className="flex flex-wrap gap-1.5">
          {SUGGEST.map((s) => <button key={s} onClick={() => ask(s)} className="rounded-full border border-line bg-white px-3 py-1 text-[12.5px] hover:border-brand">{s}</button>)}
        </div>
        <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), ask(q))}>
          <label htmlFor="ask" className="sr-only">Câu hỏi</label>
          <input id="ask" value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} className={inputCls} placeholder="Nhập câu hỏi" />
          <Button type="submit" busy={busy}>Gửi</Button>
        </form>
      </div>
    </div>
  );
}

export function ChatWidget() {
  const [open, setOpen] = useState(false);
  return (
    <div className="no-print fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3">
      {open && (
        <div className="w-[min(420px,calc(100vw-32px))] overflow-hidden rounded-[16px] border border-line bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <b>Trợ lý GLP</b>
            <button onClick={() => setOpen(false)} aria-label="Đóng" className="px-2 text-muted hover:text-ink">✕</button>
          </div>
          <ChatThread />
        </div>
      )}
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Hỏi trợ lý" title="Hỏi trợ lý"
        className="flex size-12 items-center justify-center rounded-full bg-navy text-white shadow-lg ring-4 ring-white hover:bg-navy-2">
        <Ico name="chat" size={22} />
      </button>
    </div>
  );
}
