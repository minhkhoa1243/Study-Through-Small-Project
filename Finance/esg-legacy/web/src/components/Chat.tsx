"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { errorText, useI18n } from "@/lib/i18n";
import { Button, cx, inputCls } from "./ui";

export function suggestionsFor(path: string, tr: (vi: string, en: string) => string): string[] {
  // Chế độ gọn: ba trang "/", "/legal", "/assistant".
  if (path === "/" || path === "")
    return [tr("Tôi cần bổ sung gì để đạt?", "What do I need to add to pass?"), tr("Điểm số được tính thế nào?", "How is the score calculated?"), tr("Doanh nghiệp vừa cần bao nhiêu tiêu chí tự nguyện?", "How many voluntary criteria does a medium enterprise need?")];
  if (path.startsWith("/legal"))
    return [tr("Giấy phép môi trường có thời hạn bao lâu?", "How long is an environmental permit valid?"), tr("Khám sức khỏe định kỳ bao lâu một lần?", "How often are health checks required?"), tr("Hợp đồng lao động có mấy loại?", "What types of employment contracts exist?")];
  if (path.startsWith("/assistant"))
    return [tr("Quyết định 46/2026 quy định gì về ESG?", "What does Decision 46/2026 say about ESG?"), tr("Tôi cần bổ sung gì để đạt?", "What do I need to add to pass?"), tr("Doanh nghiệp vừa cần bao nhiêu tiêu chí tự nguyện?", "How many voluntary criteria does a medium enterprise need?")];
  if (path.includes("/results") || path.includes("/criteria/"))
    return [tr("Tôi cần bổ sung gì để đạt?", "What do I need to add to pass?"), tr("Vì sao tiêu chí này chưa đạt?", "Why is this criterion not met?"), tr("Điểm số được tính thế nào?", "How is the score calculated?")];
  if (path.includes("/upload"))
    return [tr("Biên bản PCCC cần những gì?", "What does a fire safety report need?"), tr("Tải tài liệu dạng nào thì hệ thống đọc được?", "Which file types can the system read?"), tr("Giấy phép môi trường khác đăng ký môi trường thế nào?", "How does an environmental permit differ from registration?")];
  if (path.includes("/criteria"))
    return [tr("Doanh nghiệp vừa cần bao nhiêu tiêu chí tự nguyện?", "How many voluntary criteria does a medium enterprise need?"), tr("Khi nào nên bật CBAM?", "When should I enable CBAM?"), tr("Gợi ý tiêu chí tự nguyện dễ đạt", "Suggest easy voluntary criteria")];
  if (path.includes("/booking"))
    return [tr("Huỷ lịch thẩm tra được hoàn bao nhiêu?", "How much is refunded if I cancel?"), tr("Chuyên viên thẩm tra làm gì?", "What does a verifier do?"), tr("Mức xác thực là gì?", "What are verification levels?")];
  if (path.includes("/codes") || path.includes("/banks"))
    return [tr("Ngân hàng xem được gì qua mã hồ sơ?", "What can a bank see with the dossier code?"), tr("Mã hồ sơ có hết hạn không?", "Does a dossier code expire?"), tr("Mức xác thực là gì?", "What are verification levels?")];
  return [tr("Doanh nghiệp vừa cần bao nhiêu tiêu chí tự nguyện?", "How many voluntary criteria does a medium enterprise need?"), tr("Quyết định 46/2026 quy định gì về ESG?", "What does Decision 46/2026 say about ESG?"), tr("Kiểm tra cơ bản khác kiểm tra chuyên sâu thế nào?", "Basic vs deep check?")];
}

export function SourceChip({ s }: { s: any }) {
  const cls = "inline-flex items-center rounded-full border border-line bg-white px-3 py-1 text-[13px] font-semibold no-underline hover:border-brand";
  if (s.url?.startsWith("/")) return <Link href={s.url} className={cls}>{s.label}</Link>;
  if (s.url) return <a href={s.url} target="_blank" rel="noreferrer" className={cls}>{s.label}</a>;
  return <span className={cx(cls, "text-ink")}>{s.label}</span>;
}

export function ChatThread({ assessmentId, path, full }: { assessmentId: number | null; path: string; full?: boolean }) {
  const { tr } = useI18n();
  const [msgs, setMsgs] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const qs = assessmentId ? `?assessment_id=${assessmentId}` : "";

  useEffect(() => {
    api(`/assistant/history${qs}`).then(setMsgs).catch(() => setMsgs([]));
  }, [qs]);
  useEffect(() => {
    // Cuộn trong khung hội thoại, không kéo cả trang. Không trả về gì: Chrome mới cho scrollIntoView trả Promise.
    const box = end.current?.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [msgs, busy]);

  async function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setBusy(true);
    setErr("");
    setQ("");
    setMsgs((m) => [...m, { id: `tmp-${Date.now()}`, role: "user", content: question }]);
    try {
      const r = await api("/assistant/ask", { json: { question, assessment_id: assessmentId } });
      setMsgs((m) => [...m.filter((x) => !String(x.id).startsWith("tmp-")), r.question, r.answer]);
    } catch (e) {
      setErr(errorText(e, tr));
    } finally {
      setBusy(false);
    }
  }

  async function rate(id: number, rating: "up" | "down") {
    const r = await api(`/assistant/messages/${id}/rate`, { json: { rating } });
    setMsgs((m) => m.map((x) => (x.id === id ? { ...x, rating: r.rating } : x)));
  }

  async function clear() {
    await api(`/assistant/history${qs}`, { method: "DELETE" });
    setMsgs([]);
  }

  return (
    <div className={cx("flex min-h-0 flex-col", full ? "h-full" : "h-[min(560px,70vh)]")}>
      <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {msgs.length === 0 && (
          <p className="m-0 text-[14px] leading-relaxed text-muted">
            {tr("Hỏi về quy định ESG, cách chuẩn bị hồ sơ hoặc kết quả hồ sơ đang mở. Trợ lý luôn kèm nguồn và nói rõ khi không có căn cứ.", "Ask about ESG rules, dossier preparation or the open dossier's results. Answers always cite sources and say so when there is no basis.")}
          </p>
        )}
        {msgs.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="ml-auto max-w-[86%] rounded-[14px_14px_4px_14px] bg-brand px-4 py-3 text-[15px] leading-relaxed text-white">{m.content}</div>
          ) : (
            <div key={m.id} className="flex max-w-[92%] flex-col gap-2">
              <div className="whitespace-pre-line rounded-[14px_14px_14px_4px] bg-page px-4 py-3 text-[15px] leading-relaxed">{m.content}</div>
              {m.sources?.length > 0 && <div className="flex flex-wrap gap-2">{m.sources.map((s: any, i: number) => <SourceChip key={i} s={s} />)}</div>}
              <div className="flex gap-2 text-[13px]">
                <button onClick={() => rate(m.id, "up")} aria-pressed={m.rating === "up"} className={cx("rounded-full border px-3 py-1", m.rating === "up" ? "border-brand bg-brand-soft text-brand" : "border-line text-muted")}>{tr("Hữu ích", "Helpful")}</button>
                <button onClick={() => rate(m.id, "down")} aria-pressed={m.rating === "down"} className={cx("rounded-full border px-3 py-1", m.rating === "down" ? "border-bad-line bg-bad-soft text-bad" : "border-line text-muted")}>{tr("Chưa đúng", "Not right")}</button>
              </div>
            </div>
          ),
        )}
        {busy && <div className="w-24 animate-pulse rounded-[14px] bg-page px-4 py-3 text-muted">…</div>}
        <div ref={end} />
      </div>
      <div className="flex flex-col gap-3 border-t border-line p-4">
        <div className="flex flex-wrap gap-2">
          {suggestionsFor(path, tr).map((s) => (
            <button key={s} onClick={() => ask(s)} className="rounded-full border border-line bg-white px-3 py-1.5 text-left text-[13px] hover:border-brand">{s}</button>
          ))}
        </div>
        {err && <p className="m-0 text-[13px] font-semibold text-bad">{err}</p>}
        <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), ask(q))}>
          <label htmlFor="chat-q" className="sr-only">{tr("Câu hỏi của bạn", "Your question")}</label>
          <input id="chat-q" value={q} onChange={(e) => setQ(e.target.value)} maxLength={1000} className={inputCls} placeholder={tr("Nhập câu hỏi về ESG hoặc hồ sơ của bạn", "Ask about ESG or your dossier")} />
          <Button type="submit" busy={busy} aria-label={tr("Gửi câu hỏi", "Send")}>{tr("Gửi", "Send")}</Button>
        </form>
        <div className="flex items-center justify-between gap-3 text-[12px] text-muted">
          <span>{tr("Trợ lý không thay kết luận của ngân hàng và không phải tư vấn pháp lý.", "The assistant does not replace the bank's decision and is not legal advice.")}</span>
          {msgs.length > 0 && <button onClick={clear} className="whitespace-nowrap underline">{tr("Xoá lịch sử", "Clear history")}</button>}
        </div>
      </div>
    </div>
  );
}

export function ChatWidget({ assessmentId, path }: { assessmentId: number | null; path: string }) {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className="no-print fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      {open && (
        <div className="w-[min(420px,calc(100vw-40px))] overflow-hidden rounded-[16px] border border-line bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <p className="m-0 font-bold">{tr("Trợ lý ESG", "ESG assistant")}</p>
              <p className="m-0 text-[12px] text-muted">{assessmentId ? tr("Đang hỏi về hồ sơ đang mở", "Asking about the open dossier") : tr("Hỏi chung về ESG", "General ESG questions")}</p>
            </div>
            <button onClick={() => setOpen(false)} className="rounded-md px-2 py-1 text-muted hover:text-ink" aria-label={tr("Đóng", "Close")}>✕</button>
          </div>
          <ChatThread assessmentId={assessmentId} path={path} />
        </div>
      )}
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex min-h-12 items-center gap-2.5 rounded-full bg-ink px-5 text-[15px] font-semibold text-white shadow-lg hover:bg-black">
        <svg aria-hidden width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 5.5A2.5 2.5 0 015.5 3h9A2.5 2.5 0 0117 5.5v6a2.5 2.5 0 01-2.5 2.5H9l-4 3v-3.2A2.5 2.5 0 013 11.5z" /></svg>
        {tr("Hỏi trợ lý ESG", "Ask the ESG assistant")}
      </button>
    </div>
  );
}
