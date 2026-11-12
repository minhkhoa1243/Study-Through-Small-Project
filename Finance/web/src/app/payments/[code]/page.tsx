"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { OrderStatus } from "@/components/OrderStatus";
import { Button, Card, ErrorNote, LinkButton, Loading, Notice, PageHeader } from "@/components/ui";
import { api, apiBlob, openBlob } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { errorText, fmtDate, fmtDateTime, money, useI18n } from "@/lib/i18n";

export default function PaymentPage() {
  return (
    <AppShell roles={["business"]}>
      <Inner />
    </AppShell>
  );
}

function Inner() {
  const { code } = useParams<{ code: string }>();
  const { tr } = useI18n();
  const router = useRouter();
  const { data: o, error, reload } = useApi<any>(`/orders/${code}`, (d) => d.status === "pending");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (error) return <ErrorNote error={errorText(error, tr)} />;
  if (!o) return <Loading />;
  const deep = o.service === "deep_check";

  async function simulate() {
    setBusy(true);
    setErr("");
    try {
      await api(`/dev/pay/${code}`, { method: "POST" });
      const d = await reload();
      if (d?.status === "paid") router.push(deep ? `/assessments/${o.assessment_id}/processing` : `/assessments/${o.assessment_id}/booking`);
    } catch (e) {
      setErr(errorText(e, tr));
    } finally {
      setBusy(false);
    }
  }

  const gets = deep
    ? [tr("Điểm 0–100 và điểm E, S, G", "Score 0–100 with E, S, G"), tr("Kết luận đủ hay chưa đủ điều kiện", "Eligibility conclusion"), tr("Lý do và bằng chứng có số trang cho từng tiêu chí", "Reasons and page-cited evidence"), tr("Gợi ý hướng đi, số điểm tăng nếu khắc phục", "Next steps with points gained"), tr("Báo cáo PDF", "PDF report")]
    : [tr("Chuyên viên kiểm tra từng mục trong phạm vi", "A verifier checks each item in scope"), tr("Bản cam kết chịu trách nhiệm của chuyên viên", "The verifier's signed commitment"), tr("Biên bản thẩm tra PDF", "Verification report PDF"), tr("Mức xác thực cao nhất: Đã được chuyên viên xác nhận", "Highest level: Verifier-confirmed")];

  return (
    <>
      <PageHeader title={tr("Thanh toán", "Payment")} sub={`${tr("Mã đơn", "Order")} ${o.code} · ${o.period}`} />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_1fr]">
        <Card className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="m-0 text-[18px] font-semibold">{deep ? tr("Kiểm tra chuyên sâu (một lần chạy)", "Deep check (one run)") : tr("Thẩm tra bởi chuyên viên", "Verification by a verifier")}</h2>
            <OrderStatus status={o.status} />
          </div>
          <span className="text-[30px] font-bold">{money(o.amount)}</span>
          <p className="m-0 text-[14px]">{tr("Bên cung cấp dịch vụ và xuất hoá đơn", "Service provider and invoice issuer")}: <b>{o.seller.name}</b>{o.seller.tax_code ? ` · ${tr("MST", "Tax code")} ${o.seller.tax_code}` : ""}</p>
          {!deep && <p className="m-0 text-[13px] text-muted">{tr("Chuyên viên thẩm tra là cộng tác viên của nền tảng và được nền tảng trả thù lao. Bạn không thanh toán trực tiếp cho chuyên viên.", "The verifier is the platform's contractor and is paid by the platform. You never pay the verifier directly.")}</p>}
          <div>
            <p className="m-0 mb-2 text-[14px] font-semibold">{tr("Bạn nhận được", "You get")}</p>
            <ul className="m-0 flex flex-col gap-1 pl-5 text-[14px]">{gets.map((g) => <li key={g}>{g}</li>)}</ul>
          </div>
          {o.booking && (
            <div className="rounded-[10px] bg-page p-4 text-[14px]">
              <p className="m-0">{tr("Chuyên viên", "Verifier")}: <b>{o.booking.verifier.name}</b></p>
              <p className="m-0">{tr("Ngày hẹn", "Appointment")}: <b>{fmtDate(o.booking.appointment)}</b> · {tr("dự kiến có kết quả", "results by")} <b>{fmtDate(o.booking.result_date)}</b></p>
              <p className="m-0 mt-1 text-muted">{tr("Lịch chỉ được giữ sau khi thanh toán thành công.", "The slot is held only after payment succeeds.")}</p>
            </div>
          )}
          {deep && <p className="m-0 text-[13px] text-warn">{tr("Phí tính theo từng lần chạy; hoá đơn xuất tại bước này.", "Charged per run; the invoice is issued at this step.")}</p>}
          {o.status !== "pending" && (
            <div className="flex flex-col gap-2 text-[14px]">
              <p className="m-0">{tr("Thanh toán lúc", "Paid at")} {fmtDateTime(o.paid_at)} · {tr("mã giao dịch", "transaction")} {o.txn_id}</p>
              {o.refund_amount > 0 && <p className="m-0">{tr("Đã hoàn", "Refunded")} <b>{money(o.refund_amount)}</b> · {o.refund_note}</p>}
              <div className="flex flex-wrap gap-3">
                <Button variant="secondary" onClick={async () => openBlob(await apiBlob(`/orders/${code}/receipt.pdf`))}>{tr("Xem biên nhận", "View receipt")}</Button>
                {o.status === "paid" && <LinkButton href={deep ? `/assessments/${o.assessment_id}/processing` : `/assessments/${o.assessment_id}/booking`}>{deep ? tr("Xem tiến độ chấm", "See progress") : tr("Xem lịch thẩm tra", "Open booking")}</LinkButton>}
              </div>
            </div>
          )}
        </Card>
        {o.status === "pending" && o.transfer && (
          <Card className="flex flex-col items-center gap-4 text-center">
            <h2 className="m-0 text-[18px] font-semibold">{tr("Quét mã để chuyển khoản", "Scan to transfer")}</h2>
            <div className="rounded-[12px] border border-line p-2" dangerouslySetInnerHTML={{ __html: o.transfer.qr_svg }} aria-label="QR" />
            <dl className="m-0 grid w-full grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-left text-[14px]">
              <dt className="text-muted">{tr("Ngân hàng", "Bank")}</dt><dd className="m-0 font-semibold">{o.transfer.bank}</dd>
              <dt className="text-muted">{tr("Số tài khoản", "Account")}</dt><dd className="m-0 font-semibold">{o.transfer.account}</dd>
              <dt className="text-muted">{tr("Chủ tài khoản", "Holder")}</dt><dd className="m-0 font-semibold">{o.transfer.holder}</dd>
              <dt className="text-muted">{tr("Số tiền", "Amount")}</dt><dd className="m-0 font-semibold">{money(o.transfer.amount)}</dd>
              <dt className="text-muted">{tr("Nội dung", "Memo")}</dt><dd className="m-0 font-mono font-semibold">{o.transfer.memo}</dd>
            </dl>
            <Notice>{tr("Giữ nguyên nội dung chuyển khoản. Hệ thống tự đối soát và mở dịch vụ khi tiền về; trang này tự cập nhật.", "Keep the memo unchanged. The service opens automatically when the money arrives; this page updates itself.")}</Notice>
            {o.can_simulate && (
              <div className="flex w-full flex-col gap-2 rounded-[12px] border border-dashed border-[#ecd9a8] bg-warn-soft/60 p-4">
                <p className="m-0 text-[13px] text-warn"><b>{tr("Cổng thanh toán mô phỏng.", "Simulated gateway.")}</b> {tr("Chưa nối đơn vị trung gian thật; bấm để gửi thông báo “tiền về” có chữ ký như cổng thật.", "No real provider yet; click to send a signed “payment received” notice like a real gateway.")}</p>
                <Button busy={busy} onClick={simulate}>{tr("Mô phỏng chuyển khoản thành công", "Simulate a successful transfer")}</Button>
              </div>
            )}
            {err && <Notice tone="bad">{err}</Notice>}
          </Card>
        )}
      </div>
      <Link href="/payments" className="text-[14px] font-semibold">{tr("Lịch sử thanh toán", "Payment history")}</Link>
    </>
  );
}
