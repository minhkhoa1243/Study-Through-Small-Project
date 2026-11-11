"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { OrderStatus } from "@/components/OrderStatus";
import { Card, Empty, Loading, PageHeader } from "@/components/ui";
import { useApi } from "@/lib/hooks";
import { fmtDateTime, money, useI18n } from "@/lib/i18n";

export default function Payments() {
  return (
    <AppShell roles={["business"]}>
      <Inner />
    </AppShell>
  );
}

function Inner() {
  const { tr } = useI18n();
  const { data } = useApi<any[]>("/orders");
  return (
    <>
      <PageHeader title={tr("Thanh toán", "Payments")} sub={tr("Phí luôn thu trước khi dịch vụ chạy. Mỗi giao dịch có biên nhận.", "Fees are always collected before the service runs. Every transaction has a receipt.")} />
      {!data ? <Loading /> : data.length === 0 ? <Empty>{tr("Chưa có giao dịch nào.", "No transactions yet.")}</Empty> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-[14px]">
            <thead><tr className="text-[13px] text-muted"><th className="py-2 font-semibold">{tr("Mã đơn", "Order")}</th><th className="font-semibold">{tr("Dịch vụ", "Service")}</th><th className="font-semibold">{tr("Số tiền", "Amount")}</th><th className="font-semibold">{tr("Trạng thái", "Status")}</th><th className="font-semibold">{tr("Thời điểm", "Time")}</th><th className="font-semibold">{tr("Hoàn", "Refund")}</th></tr></thead>
            <tbody>
              {data.map((o) => (
                <tr key={o.code} className="border-t border-line">
                  <td className="py-2.5 font-mono"><Link href={`/payments/${o.code}`}>{o.code}</Link></td>
                  <td>{o.service === "deep_check" ? tr("Kiểm tra chuyên sâu", "Deep check") : tr("Thẩm tra chuyên viên", "Verification")}</td>
                  <td className="font-semibold">{money(o.amount)}</td>
                  <td><OrderStatus status={o.status} /></td>
                  <td className="text-muted">{fmtDateTime(o.paid_at ?? o.created_at)}</td>
                  <td className="text-muted">{o.refund_amount ? money(o.refund_amount) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
