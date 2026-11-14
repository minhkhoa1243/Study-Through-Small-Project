"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { OrderStatus } from "@/components/OrderStatus";
import { Badge, Button, Card, cx, ErrorNote, Field, inputCls, LevelBadge, LinkButton, Loading, Notice, PageHeader, StatusBadge } from "@/components/ui";
import { api, apiBlob, openBlob } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { errorText, fmtDate, money, useI18n } from "@/lib/i18n";

export default function BookingPage() {
  return (
    <AppShell roles={["business"]}>
      <Inner />
    </AppShell>
  );
}

const BSTATUS: Record<string, [any, string, string]> = {
  pending_payment: ["warn", "Chờ thanh toán", "Awaiting payment"], confirmed: ["ok", "Đã xác nhận lịch", "Confirmed"], in_progress: ["info", "Đang thẩm tra", "In progress"],
  needs_supplement: ["warn", "Cần bổ sung", "Supplements needed"], completed: ["ok", "Đã ký biên bản", "Report signed"], cancelled: ["neutral", "Đã huỷ", "Cancelled"],
};

function Inner() {
  const { id } = useParams<{ id: string }>();
  const { tr, pick } = useI18n();
  const router = useRouter();
  const { data: a, error, reload } = useApi<any>(`/assessments/${id}`);
  const [scope, setScope] = useState("all");
  const [mode, setMode] = useState("desk");
  const [from, setFrom] = useState("");
  const [quote, setQuote] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  if (error) return <ErrorNote error={errorText(error, tr)} />;
  if (!a) return <Loading />;
  const b = a.booking;
  const crit = Object.fromEntries(a.criteria.map((c: any) => [c.id, c]));

  async function getQuote() {
    setBusy("quote");
    setErr("");
    setQuote(null);
    try {
      setQuote(await api(`/assessments/${id}/booking/quote`, { json: { scope, mode, from_date: from || null } }));
    } catch (e) {
      setErr(errorText(e, tr));
    } finally {
      setBusy("");
    }
  }
  async function book() {
    setBusy("book");
    setErr("");
    try {
      const r = await api(`/assessments/${id}/booking`, { json: { scope, mode, from_date: from || null } });
      router.push(`/payments/${r.order.code}`);
    } catch (e) {
      setErr(errorText(e, tr));
      setBusy("");
    }
  }
  async function cancel() {
    const rate = b.order?.status === "paid" ? b.refund_rate_now : 0;
    if (!confirm(b.order?.status === "paid" ? tr(`Huỷ lịch ngày ${fmtDate(b.appointment)}? Bạn được hoàn ${Math.round(rate * 100)}% (${money(Math.round(b.order.amount * rate))}).`, `Cancel the ${fmtDate(b.appointment)} booking? You will be refunded ${Math.round(rate * 100)}%.`) : tr("Huỷ yêu cầu đặt lịch chưa thanh toán?", "Cancel the unpaid booking?"))) return;
    setBusy("cancel");
    try {
      await api(`/bookings/${b.id}/cancel`, { method: "POST" });
      reload();
    } catch (e) {
      setErr(errorText(e, tr));
    } finally {
      setBusy("");
    }
  }
  async function resubmit() {
    setBusy("resubmit");
    try {
      await api(`/bookings/${b.id}/resubmit`, { method: "POST" });
      reload();
    } catch (e) {
      setErr(errorText(e, tr));
    } finally {
      setBusy("");
    }
  }

  const refundTable = (
    <table className="w-full border-collapse text-left text-[14px]">
      <thead><tr className="text-[13px] text-muted"><th className="py-1.5 font-semibold">{tr("Thời điểm huỷ", "When you cancel")}</th><th className="font-semibold">{tr("Hoàn phí", "Refund")}</th></tr></thead>
      <tbody>
        <tr className="border-t border-line"><td className="py-1.5">{tr("Trong 2 ngày trước ngày hẹn", "Within 2 days of the appointment")}</td><td>{tr("Không hoàn", "None")}</td></tr>
        <tr className="border-t border-line"><td className="py-1.5">{tr("Trước từ trên 2 đến 7 ngày", "More than 2 and up to 7 days before")}</td><td>50%</td></tr>
        <tr className="border-t border-line"><td className="py-1.5">{tr("Sớm hơn 7 ngày", "Earlier than 7 days")}</td><td>{Math.round((quote?.refund_early_rate ?? 0.8) * 100)}%</td></tr>
        <tr className="border-t border-line"><td className="py-1.5">{tr("Chuyên viên huỷ hoặc trễ hẹn", "Verifier cancels or is late")}</td><td>{tr("Hoàn đủ hoặc xếp lịch mới", "Full refund or a new slot")}</td></tr>
      </tbody>
    </table>
  );

  return (
    <>
      <PageHeader title={tr("Thẩm tra bởi chuyên viên", "Verification by a verifier")} sub={`${a.period} · ${a.company.name}`} />
      <p className="m-0 max-w-3xl text-[15px] leading-relaxed text-muted">{tr("Chuyên viên thẩm tra là người thật, đối chiếu bản gốc, tra cứu với cơ quan cấp và ký biên bản kèm bản cam kết chịu trách nhiệm. Đây là bước tuỳ chọn khi bạn cần mức xác thực cao nhất cho ngân hàng.", "A verifier is a real person who checks originals, confirms with issuing agencies and signs a report with a liability commitment. It's optional, for when you need the highest assurance for banks.")}</p>

      {b && b.status !== "cancelled" ? (
        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="m-0 text-[18px] font-semibold">{tr("Lịch thẩm tra", "Your booking")}</h2>
            <Badge tone={BSTATUS[b.status][0]}>{tr(BSTATUS[b.status][1], BSTATUS[b.status][2])}</Badge>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-[12px] bg-page p-4"><span className="block text-[13px] text-muted">{tr("Ngày hẹn", "Appointment")}</span><span className="text-[24px] font-bold">{fmtDate(b.appointment)}</span></div>
            <div className="rounded-[12px] bg-page p-4"><span className="block text-[13px] text-muted">{tr("Ngày dự kiến có kết quả", "Results expected")}</span><span className="text-[24px] font-bold">{fmtDate(b.result_date)}</span></div>
            <div className="rounded-[12px] bg-page p-4"><span className="block text-[13px] text-muted">{tr("Chuyên viên", "Verifier")}</span><span className="text-[17px] font-bold">{b.verifier.name}</span><span className="block text-[13px] text-muted">{b.verifier.expertise.join(", ")}</span></div>
          </div>
          <p className="m-0 text-[14px]">{tr("Phạm vi", "Scope")}: <b>{b.scope === "all" ? tr("toàn bộ hồ sơ", "whole dossier") : tr("các mục còn nhãn Tự khai", "self-declared items")}</b> ({b.items.length} {tr("mục", "items")}) · {tr("Hình thức", "Mode")}: <b>{b.mode === "desk" ? tr("trên hồ sơ", "desk review") : tr("khảo sát tại cơ sở", "on-site")}</b></p>
          {b.order && <p className="m-0 flex flex-wrap items-center gap-2 text-[14px]">{tr("Phí", "Fee")} <b>{money(b.order.amount)}</b> <OrderStatus status={b.order.status} /> <Link href={`/payments/${b.order.code}`} className="font-semibold">{b.order.status === "pending" ? tr("Thanh toán để giữ lịch", "Pay to hold the slot") : tr("Biên nhận", "Receipt")}</Link></p>}
          {b.status === "pending_payment" && <Notice tone="warn">{tr("Lịch chưa được giữ cho tới khi thanh toán thành công.", "The slot is not held until payment succeeds.")}</Notice>}
          {["confirmed", "in_progress", "needs_supplement"].includes(b.status) && <Notice>{tr("Phần hồ sơ trong phạm vi thẩm tra đang bị khoá sửa. Mục bị yêu cầu bổ sung sẽ được mở lại.", "Items in scope are locked. Items returned for supplements are unlocked.")}</Notice>}
          {b.status === "needs_supplement" && (
            <Notice tone="warn" title={tr("Chuyên viên yêu cầu bổ sung", "The verifier requested supplements")}>
              <ul className="m-0 mb-3 flex flex-col gap-1 pl-5">
                {Object.entries(a.reviews).filter(([, r]: any) => r.verdict === "supplement").map(([cid, r]: any) => (
                  <li key={cid}><Link href={`/assessments/${id}/criteria/${cid}`} className="font-semibold">{pick(crit[cid].title)}</Link>: {r.reason}</li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-3"><LinkButton variant="secondary" href={`/assessments/${id}/upload`}>{tr("Tải bổ sung", "Upload supplements")}</LinkButton><Button busy={busy === "resubmit"} onClick={resubmit}>{tr("Đã bổ sung xong, gửi lại", "Done, resubmit")}</Button></div>
            </Notice>
          )}
          {b.status === "completed" && (
            <Notice tone="ok" title={tr("Đã có kết quả thẩm tra", "Verification complete")}>
              {tr("Chuyên viên đã xác nhận bản cam kết và ký biên bản.", "The verifier confirmed the commitment and signed the report.")} <LevelBadge level="verified" />
              <div className="mt-3 flex flex-wrap gap-3">
                <Button variant="secondary" onClick={async () => openBlob(await apiBlob(`/bookings/${b.id}/report.pdf`))}>{tr("Xem biên bản PDF", "View report PDF")}</Button>
                <LinkButton href={`/assessments/${id}/codes`}>{tr("Phát hành mã hồ sơ", "Issue dossier code")}</LinkButton>
              </div>
            </Notice>
          )}
          {Object.keys(a.reviews).length > 0 && b.status !== "needs_supplement" && (
            <details className="text-[14px]">
              <summary className="cursor-pointer font-semibold text-brand">{tr("Kết quả từng mục", "Per-item results")}</summary>
              <ul className="m-0 mt-2 flex list-none flex-col gap-1.5 p-0">
                {Object.entries(a.reviews).map(([cid, r]: any) => (
                  <li key={cid} className="flex flex-wrap items-center gap-2 border-t border-line pt-1.5">
                    <StatusBadge status={r.verdict === "confirm" ? "pass" : r.verdict === "reject" ? "fail" : "missing"} /> {pick(crit[cid].title)} {r.reason && <span className="text-muted">— {r.reason}</span>}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {["pending_payment", "confirmed"].includes(b.status) && (
            <div className="flex flex-col gap-3 border-t border-line pt-4">
              {b.order?.status === "paid" && <p className="m-0 text-[14px]">{tr(`Nếu huỷ hôm nay (còn ${b.days_before} ngày), bạn được hoàn ${Math.round(b.refund_rate_now * 100)}%.`, `If you cancel today (${b.days_before} days before), you get ${Math.round(b.refund_rate_now * 100)}% back.`)}</p>}
              <div><Button variant="danger" busy={busy === "cancel"} onClick={cancel}>{tr("Huỷ lịch", "Cancel booking")}</Button></div>
            </div>
          )}
        </Card>
      ) : null}

      {(!b || b.status === "cancelled" || b.status === "completed") && (
        <Card className="flex flex-col gap-5">
          <h2 className="m-0 text-[18px] font-semibold">{b?.status === "completed" ? tr("Đặt lịch thẩm tra mới", "Book another verification") : tr("Đặt lịch thẩm tra", "Book a verification")}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-2 text-[14px] font-semibold">{tr("Phạm vi", "Scope")}</legend>
              {[["all", tr("Toàn bộ hồ sơ", "Whole dossier"), tr("Mọi tiêu chí bắt buộc và tự nguyện đã chọn", "All mandatory and selected voluntary criteria")], ["self_declared", tr("Chỉ các mục còn nhãn “Tự khai”", "Only “Self-declared” items"), tr("Các mục chưa được đối chiếu tự động", "Items not yet cross-checked")]].map(([k, t, d]) => (
                <label key={k} className={cx("flex cursor-pointer flex-col rounded-[12px] border-2 p-3", scope === k ? "border-brand bg-brand-soft" : "border-line")}>
                  <span className="flex items-center gap-2 font-semibold"><input type="radio" name="scope" checked={scope === k} onChange={() => { setScope(k); setQuote(null); }} />{t}</span><span className="text-[13px] text-muted">{d}</span>
                </label>
              ))}
            </fieldset>
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-2 text-[14px] font-semibold">{tr("Hình thức", "Mode")}</legend>
              {[["desk", tr("Thẩm tra trên hồ sơ", "Desk review"), tr("Đối chiếu tài liệu, tra cứu với cơ quan cấp", "Documents and agency checks")], ["onsite", tr("Khảo sát tại cơ sở", "On-site visit"), tr("Thêm kiểm tra thực tế tại nhà máy, văn phòng", "Adds a physical site inspection")]].map(([k, t, d]) => (
                <label key={k} className={cx("flex cursor-pointer flex-col rounded-[12px] border-2 p-3", mode === k ? "border-brand bg-brand-soft" : "border-line")}>
                  <span className="flex items-center gap-2 font-semibold"><input type="radio" name="mode" checked={mode === k} onChange={() => { setMode(k); setQuote(null); }} />{t}</span><span className="text-[13px] text-muted">{d} · {money(a.fees[`verification_${k}`])}</span>
                </label>
              ))}
            </fieldset>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Field label={tr("Muốn hẹn từ ngày", "Earliest date")}><input type="date" value={from} min={new Date(Date.now() + 864e5).toISOString().slice(0, 10)} onChange={(e) => { setFrom(e.target.value); setQuote(null); }} className={inputCls + " max-w-56"} /></Field>
            <Button variant="secondary" busy={busy === "quote"} onClick={getQuote}>{tr("Tìm lịch", "Find a slot")}</Button>
          </div>
          {err && <Notice tone="bad">{err}</Notice>}
          {quote && (
            <div className="flex flex-col gap-4 rounded-[14px] border-2 border-brand p-5">
              <div className="grid gap-4 md:grid-cols-4">
                <div><span className="block text-[13px] text-muted">{tr("Chuyên viên", "Verifier")}</span><b>{quote.verifier.name}</b><span className="block text-[13px] text-muted">{quote.verifier.expertise.join(", ")}</span></div>
                <div><span className="block text-[13px] text-muted">{tr("Ngày hẹn", "Appointment")}</span><b className="text-[20px]">{fmtDate(quote.appointment)}</b></div>
                <div><span className="block text-[13px] text-muted">{tr("Dự kiến có kết quả", "Results by")}</span><b className="text-[20px]">{fmtDate(quote.result_date)}</b><span className="block text-[12px] text-muted">{tr(`ngày hẹn + ${quote.duration_days} ngày`, `appointment + ${quote.duration_days} days`)}</span></div>
                <div><span className="block text-[13px] text-muted">{tr("Phí", "Fee")}</span><b className="text-[20px]">{money(quote.fee)}</b><span className="block text-[12px] text-muted">{quote.items.length} {tr("mục", "items")}</span></div>
              </div>
              {refundTable}
              <Notice tone="warn">{tr("Chuyển tiền trước để giữ lịch. Phần hồ sơ gửi thẩm tra sẽ bị khoá sửa cho tới khi chuyên viên xong.", "Pay first to hold the slot. Items in scope are locked until the verifier finishes.")}</Notice>
              <p className="m-0 text-[13px] text-muted">{tr("Dịch vụ thẩm tra do nền tảng cung cấp và xuất hoá đơn; chuyên viên là cộng tác viên của nền tảng. Bạn chỉ thanh toán cho nền tảng, không thanh toán cho chuyên viên.", "The verification service is sold and invoiced by the platform; the verifier is the platform's contractor. You pay only the platform, never the verifier.")}</p>
              <div><Button busy={busy === "book"} onClick={book}>{tr("Đặt lịch và thanh toán", "Book and pay")}</Button></div>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
