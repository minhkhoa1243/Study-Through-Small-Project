"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { PrefsControls, Shell } from "@/components/Shell";
import { Button, Card, Field, inputCls, Notice } from "@/components/ui";
import { api, download, errorText } from "@/lib/api";
import { useApp } from "@/lib/app";
import { useI18n } from "@/lib/i18n";

export default function SettingsPage() {
  const { tr } = useI18n();
  return (
    <Shell eyebrow={tr("Không gian làm việc", "Workspace")} title={tr("Cài đặt", "Settings")}
      sub={tr("Giao diện, ngôn ngữ, thông tin tổ chức, dữ liệu mẫu và không gian làm việc. Bản demo không cần đăng nhập: mỗi trình duyệt là một tổ chức riêng, dữ liệu tách biệt với người khác.",
        "Appearance, language, organization details, sample data and workspace. The demo needs no sign-in: each browser is its own organization, isolated from others.")}>
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { org, setOrg, refresh, setPeriod } = useApp();
  const { tr } = useI18n();
  const [f, setF] = useState({ legal_name: org.legal_name, tax_id: org.tax_id, transport_type: org.transport_type });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  const bad = !!f.tax_id && !/^\d{10}(-\d{3})?$/.test(f.tax_id);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      setOrg(await api("/org", { method: "PUT", json: f }));
      setMsg({ ok: true, text: tr("Đã lưu.", "Saved.") });
    } catch (x) {
      setMsg({ ok: false, text: errorText(x) });
    }
  }
  async function sample(full: boolean) {
    setBusy(full ? "full" : "load");
    try {
      const r: any = await api("/samples/load", { json: { full } });
      setPeriod(r.period);
      refresh();
      setMsg({ ok: true, text: full ? tr("Đã nạp và tính 6 kỳ mẫu. Mở Tổng quan để xem.", "Loaded and calculated 6 sample periods. Open Overview to see them.") : tr("Đã nạp dữ liệu mẫu. Mở Nhập dữ liệu để xem dòng lỗi.", "Sample data loaded. Open Data import to see row errors.") });
    } catch (x) {
      setMsg({ ok: false, text: errorText(x) });
    } finally {
      setBusy("");
    }
  }
  async function reset() {
    if (!window.confirm(tr("Bắt đầu không gian làm việc mới, trống? Trình duyệt này sẽ không còn thấy dữ liệu hiện tại.", "Start a new, empty workspace? This browser will no longer see the current data."))) return;
    await api("/session/reset", { method: "POST" });
    window.location.href = "/";
  }
  return (
    <>
      {msg && <Notice tone={msg.ok ? "ok" : "bad"}>{msg.text}</Notice>}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <b className="text-[17px]">{tr("Giao diện và ngôn ngữ", "Appearance and language")}</b>
          <p className="m-0 text-[14px] text-muted">{tr("Lưu trên trình duyệt này. “Theo hệ thống” đổi sáng/tối theo cài đặt của máy. Nội dung do máy chủ tạo (chi tiết ngoại lệ, văn bản pháp lý, trợ lý, PDF) vẫn bằng tiếng Việt.", "Saved in this browser. “System” follows your device's light/dark setting. Server-generated content (exception details, legal texts, assistant, PDF) stays in Vietnamese.")}</p>
        </div>
        <div className="max-w-[460px]"><PrefsControls /></div>
      </Card>
      <Card>
        <form onSubmit={save} className="grid gap-4 md:grid-cols-[2fr_1fr_1.4fr_auto] md:items-end">
          <Field label={tr("Tên pháp lý của tổ chức", "Legal name of the organization")}><input value={f.legal_name} onChange={(e) => setF({ ...f, legal_name: e.target.value })} maxLength={255} className={inputCls} placeholder={tr("Công ty TNHH Vận tải ABC", "ABC Transport Co., Ltd")} /></Field>
          <Field label={tr("Mã số thuế", "Tax ID")} error={bad ? tr("10 chữ số, hoặc 10 số kèm -xxx", "10 digits, or 10 digits plus -xxx") : undefined}><input value={f.tax_id} onChange={(e) => setF({ ...f, tax_id: e.target.value })} inputMode="numeric" className={inputCls} /></Field>
          <Field label={tr("Loại hình vận tải", "Transport type")}><input value={f.transport_type} onChange={(e) => setF({ ...f, transport_type: e.target.value })} maxLength={60} className={inputCls} /></Field>
          <Button type="submit" disabled={bad}>{tr("Lưu", "Save")}</Button>
        </form>
      </Card>
      <Card className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <b className="text-[17px]">{tr("Dữ liệu mẫu", "Sample data")}</b>
          <p className="m-0 text-[14px] text-muted">{tr("Nhà xe hư cấu 6 tháng: 6 xe (diesel, xe điện, đầu kéo), 13 chuyến mỗi tháng có tuyến đường, vận đơn, sổ nhiên liệu, điện sạc, GPS và vận chuyển thuê ngoài. Tháng gần nhất cố ý có lỗi: biển số trùng, hóa đơn nhập hai lần, vận đơn ghi kg, xe 160 L/100 km, xe chỉ có hóa đơn mua, nhiên liệu về bồn depot, hàng hóa chất, chuyến thiếu vận đơn, km lệch GPS.",
            "A fictional 6-month fleet: 6 vehicles (diesel, EV, tractor), 13 trips a month with routes, waybills, fuel ledger, charging, GPS and subcontracted transport. The latest month has deliberate errors: duplicate plate, invoice imported twice, waybill in kg, a vehicle at 160 L/100 km, a vehicle with purchases only, fuel to a depot tank, chemical cargo, a trip without waybill, km differing from GPS.")}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button busy={busy === "full"} disabled={!!busy} onClick={() => sample(true)}>{tr("Nạp mẫu và chấm luôn", "Load sample and score")}</Button>
          <Button variant="secondary" busy={busy === "load"} disabled={!!busy} onClick={() => sample(false)}>{tr("Chỉ nạp dữ liệu mẫu", "Load sample data only")}</Button>
          <Button variant="ghost" onClick={() => download("/samples.zip", "logistrust-du-lieu-mau.zip")}>{tr("Tải CSV mẫu (.zip)", "Download sample CSVs (.zip)")}</Button>
        </div>
      </Card>
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <b className="text-[17px]">{tr("Không gian làm việc mới", "New workspace")}</b>
          <span className="text-[14px] text-muted">{tr("Bắt đầu lại từ đầu với một tổ chức trống. Dữ liệu hiện tại vẫn được lưu trên máy chủ nhưng trình duyệt này không còn thấy.", "Start over with an empty organization. Current data stays on the server, but this browser will no longer see it.")}</span>
        </div>
        <Button variant="danger" onClick={reset}>{tr("Tạo không gian mới", "Create new workspace")}</Button>
      </Card>
    </>
  );
}
