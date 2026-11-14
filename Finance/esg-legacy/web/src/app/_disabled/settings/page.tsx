"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Button, Card, Field, inputCls, LangSwitch, Notice, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { errorText, useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";

export default function SettingsPage() {
  return (
    <AppShell roles={["business", "verifier", "admin"]}>
      <Inner />
    </AppShell>
  );
}

const KINDS: [string, string, string][] = [
  ["processing_done", "Xử lý xong", "Processing finished"], ["receipt", "Biên nhận thanh toán", "Payment receipts"],
  ["booking_confirmed", "Xác nhận lịch thẩm tra", "Booking confirmations"], ["supplement_requested", "Yêu cầu bổ sung", "Supplement requests"],
  ["verification_done", "Có kết quả thẩm tra", "Verification results"], ["booking_changed", "Lịch thẩm tra thay đổi", "Booking changes"],
  ["booking_assigned", "Hồ sơ mới được giao (chuyên viên)", "New assignments (verifiers)"],
];

function Inner() {
  const { tr, lang } = useI18n();
  const { me, reload } = useSession();
  const u = me!.user;
  const [name, setName] = useState(u.name);
  const [phone, setPhone] = useState(u.phone);
  const [prefs, setPrefs] = useState<Record<string, boolean>>(u.email_prefs ?? {});
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  async function save() {
    try {
      await api("/me", { method: "PATCH", json: { name, phone, locale: lang, email_prefs: prefs } });
      await reload();
      setMsg({ tone: "ok", text: tr("Đã lưu.", "Saved.") });
    } catch (e) {
      setMsg({ tone: "bad", text: errorText(e, tr) });
    }
  }
  async function logoutAll() {
    if (!confirm(tr("Đăng xuất khỏi mọi thiết bị?", "Sign out of all devices?"))) return;
    await api("/auth/logout-all", { method: "POST" });
    window.location.href = "/login";
  }
  return (
    <>
      <PageHeader title={tr("Cài đặt", "Settings")} />
      <Card className="grid gap-4 md:grid-cols-2">
        <h2 className="m-0 text-[18px] font-semibold md:col-span-2">{tr("Hồ sơ cá nhân", "Personal profile")}</h2>
        <Field label={tr("Tên hiển thị", "Display name")}><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></Field>
        <Field label={tr("Số điện thoại", "Phone")}><input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} /></Field>
        <Field label="Email" hint={tr("Lấy từ tài khoản Google, không đổi được.", "From your Google account; cannot be changed.")}><input value={u.email} disabled className={inputCls + " bg-page"} /></Field>
        <div className="flex flex-col gap-1.5 text-[14px]"><span className="font-semibold">{tr("Ngôn ngữ", "Language")}</span><LangSwitch className="self-start" /><span className="text-[13px] text-muted">{tr("Email thông báo gửi theo ngôn ngữ này sau khi lưu.", "Notification emails use this language after saving.")}</span></div>
      </Card>
      <Card className="flex flex-col gap-3">
        <h2 className="m-0 text-[18px] font-semibold">{tr("Email thông báo", "Email notifications")}</h2>
        <p className="m-0 text-[14px] text-muted">{tr("Thông báo trong ứng dụng luôn bật; bạn tắt được từng loại email.", "In-app notifications are always on; you can turn off each email type.")}</p>
        <div className="grid gap-2 md:grid-cols-2">
          {KINDS.map(([k, vi, en]) => (
            <label key={k} className="flex items-center gap-2 text-[15px]"><input type="checkbox" checked={prefs[k] !== false} onChange={(e) => setPrefs((p) => ({ ...p, [k]: e.target.checked }))} />{tr(vi, en)}</label>
          ))}
        </div>
      </Card>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div><Button onClick={save}>{tr("Lưu cài đặt", "Save settings")}</Button></div>
      <Card className="flex flex-col gap-3">
        <h2 className="m-0 text-[18px] font-semibold">{tr("Phiên đăng nhập", "Sessions")}</h2>
        <p className="m-0 text-[14px] text-muted">{tr(`Bạn đang đăng nhập trên ${me!.sessions} thiết bị. Phiên tự hết hạn sau 30 phút không thao tác.`, `You are signed in on ${me!.sessions} device(s). Sessions expire after 30 minutes of inactivity.`)}</p>
        <div><Button variant="danger" onClick={logoutAll}>{tr("Đăng xuất khỏi mọi thiết bị", "Sign out of all devices")}</Button></div>
      </Card>
    </>
  );
}
