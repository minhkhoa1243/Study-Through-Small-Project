"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, cx, Empty, Loading, Notice, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { errorText, fmtDate, useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";

export default function VerifierHome() {
  return (
    <AppShell roles={["verifier"]}>
      <Inner />
    </AppShell>
  );
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function Inner() {
  const { tr } = useI18n();
  const { me } = useSession();
  const approved = me!.user.verifier_status === "approved";
  const { data } = useApi<any[]>("/verifier/bookings");
  const slots = useApi<any[]>("/verifier/slots");
  const [days, setDays] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (slots.data) setDays(new Set(slots.data.map((s) => s.day)));
  }, [slots.data]);
  const booked = new Set((slots.data ?? []).filter((s) => s.booked).map((s) => s.day));
  const next = Array.from({ length: 42 }, (_, i) => new Date(Date.now() + (i + 1) * 864e5));

  async function saveSlots() {
    try {
      await api("/verifier/slots", { method: "PUT", json: { days: [...days] } });
      slots.reload();
      setMsg(tr("Đã lưu lịch rảnh.", "Availability saved."));
    } catch (e) {
      setMsg(errorText(e, tr));
    }
  }

  return (
    <>
      <PageHeader title={tr("Hồ sơ được giao", "Assigned dossiers")} sub={`${me!.user.name} · ${me!.user.expertise.join(", ")}`} />
      <Notice>{tr("Bạn thẩm tra với tư cách cộng tác viên của nền tảng. Doanh nghiệp thanh toán cho nền tảng; thù lao của bạn do nền tảng trả theo hợp đồng cộng tác, không thu trực tiếp từ doanh nghiệp.", "You verify as the platform's contractor. Companies pay the platform; you are paid by the platform under your contractor agreement, never directly by the company.")}</Notice>
      {!approved ? (
        <Notice tone="warn" title={me!.user.verifier_status === "rejected" ? tr("Tài khoản chưa được duyệt", "Account not approved") : tr("Đang chờ quản trị duyệt", "Waiting for administrator approval")}>
          {tr("Bạn chưa nhận được hồ sơ cho tới khi quản trị kiểm tra chuyên môn và chứng chỉ. Trong lúc chờ, bạn có thể khai lịch rảnh bên dưới.", "You won't receive dossiers until an administrator checks your expertise and certificates. Meanwhile you can set your availability below.")}
        </Notice>
      ) : !data ? <Loading /> : data.length === 0 ? <Empty>{tr("Chưa có hồ sơ nào được giao. Hãy khai lịch rảnh để hệ thống xếp hồ sơ.", "No dossier assigned yet. Add availability so the system can schedule you.")}</Empty> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-[14px]">
            <thead><tr className="text-[13px] text-muted"><th className="py-2 font-semibold">{tr("Doanh nghiệp", "Company")}</th><th className="font-semibold">{tr("Ngày hẹn", "Appointment")}</th><th className="font-semibold">{tr("Hạn kết quả", "Due")}</th><th className="font-semibold">{tr("Phạm vi", "Scope")}</th><th className="font-semibold">{tr("Trạng thái", "Status")}</th><th /></tr></thead>
            <tbody>
              {data.map((b) => (
                <tr key={b.id} className="border-t border-line">
                  <td className="py-3 font-semibold">{b.company}<span className="block text-[13px] font-normal text-muted">{b.period}</span></td>
                  <td>{fmtDate(b.appointment)}</td>
                  <td>{fmtDate(b.result_date)}</td>
                  <td>{b.count} {tr("mục", "items")} · {b.mode === "onsite" ? tr("tại cơ sở", "on-site") : tr("trên hồ sơ", "desk")}</td>
                  <td><Badge tone={b.status === "completed" ? "ok" : b.status === "needs_supplement" ? "warn" : "info"}>{{ confirmed: tr("Mới", "New"), in_progress: tr("Đang thẩm tra", "In progress"), needs_supplement: tr("Chờ doanh nghiệp bổ sung", "Awaiting supplements"), completed: tr("Đã ký", "Signed") }[b.status as string] ?? b.status}</Badge></td>
                  <td><Link href={`/verifier/${b.id}`} className="font-semibold">{b.status === "completed" ? tr("Xem", "View") : tr("Mở bàn làm việc", "Open workbench")}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <Card className="flex flex-col gap-4">
        <h2 className="m-0 text-[18px] font-semibold">{tr("Lịch rảnh 6 tuần tới", "Availability, next 6 weeks")}</h2>
        <p className="m-0 text-[14px] text-muted">{tr("Bấm để bật hoặc tắt ngày rảnh. Ngày đã có lịch hẹn không bỏ được.", "Click to toggle a day. Booked days can't be removed.")}</p>
        <div className="grid grid-cols-7 gap-2 text-center text-[13px]">
          {[["T2", "Mon"], ["T3", "Tue"], ["T4", "Wed"], ["T5", "Thu"], ["T6", "Fri"], ["T7", "Sat"], ["CN", "Sun"]].map(([vi, en]) => <span key={vi} className="font-semibold text-muted">{tr(vi, en)}</span>)}
          {Array.from({ length: (next[0].getDay() + 6) % 7 }).map((_, i) => <span key={`pad${i}`} />)}
          {next.map((d) => {
            const k = iso(d);
            const on = days.has(k);
            const isBooked = booked.has(k);
            return (
              <button key={k} disabled={isBooked} aria-pressed={on} onClick={() => setDays((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
                className={cx("min-h-11 rounded-[10px] border font-semibold", isBooked ? "border-brand bg-brand text-white" : on ? "border-brand bg-brand-soft text-brand" : "border-line bg-white text-muted")}>
                {d.getDate()}/{d.getMonth() + 1}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[13px] text-muted">
          <span className="inline-flex items-center gap-1"><span className="size-3 rounded bg-brand-soft ring-1 ring-brand" />{tr("Rảnh", "Free")}</span>
          <span className="inline-flex items-center gap-1"><span className="size-3 rounded bg-brand" />{tr("Đã có lịch", "Booked")}</span>
        </div>
        {msg && <Notice>{msg}</Notice>}
        <div><Button onClick={saveSlots}>{tr("Lưu lịch rảnh", "Save availability")}</Button></div>
      </Card>
    </>
  );
}
