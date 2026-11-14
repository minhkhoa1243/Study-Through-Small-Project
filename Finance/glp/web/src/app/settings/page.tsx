"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Shell } from "@/components/Shell";
import { Button, Card, Field, inputCls, Notice } from "@/components/ui";
import { api, download, errorText } from "@/lib/api";
import { useApp } from "@/lib/app";

export default function SettingsPage() {
  return (
    <Shell eyebrow="Không gian làm việc" title="Cài đặt" sub="Thông tin tổ chức, dữ liệu mẫu và không gian làm việc. Bản demo không cần đăng nhập: mỗi trình duyệt là một tổ chức riêng, dữ liệu tách biệt với người khác.">
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { org, setOrg, refresh, setPeriod } = useApp();
  const [f, setF] = useState({ legal_name: org.legal_name, tax_id: org.tax_id, transport_type: org.transport_type });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState("");
  const bad = !!f.tax_id && !/^\d{10}(-\d{3})?$/.test(f.tax_id);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      setOrg(await api("/org", { method: "PUT", json: f }));
      setMsg({ ok: true, text: "Đã lưu." });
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
      setMsg({ ok: true, text: full ? "Đã nạp và tính 6 kỳ mẫu. Mở Tổng quan để xem." : "Đã nạp dữ liệu mẫu. Mở Nhập dữ liệu để xem dòng lỗi." });
    } catch (x) {
      setMsg({ ok: false, text: errorText(x) });
    } finally {
      setBusy("");
    }
  }
  async function reset() {
    if (!window.confirm("Bắt đầu không gian làm việc mới, trống? Trình duyệt này sẽ không còn thấy dữ liệu hiện tại.")) return;
    await api("/session/reset", { method: "POST" });
    window.location.href = "/";
  }
  return (
    <>
      {msg && <Notice tone={msg.ok ? "ok" : "bad"}>{msg.text}</Notice>}
      <Card>
        <form onSubmit={save} className="grid gap-4 md:grid-cols-[2fr_1fr_1.4fr_auto] md:items-end">
          <Field label="Tên pháp lý của tổ chức"><input value={f.legal_name} onChange={(e) => setF({ ...f, legal_name: e.target.value })} maxLength={255} className={inputCls} placeholder="Công ty TNHH Vận tải ABC" /></Field>
          <Field label="Mã số thuế" error={bad ? "10 chữ số, hoặc 10 số kèm -xxx" : undefined}><input value={f.tax_id} onChange={(e) => setF({ ...f, tax_id: e.target.value })} inputMode="numeric" className={inputCls} /></Field>
          <Field label="Loại hình vận tải"><input value={f.transport_type} onChange={(e) => setF({ ...f, transport_type: e.target.value })} maxLength={60} className={inputCls} /></Field>
          <Button type="submit" disabled={bad}>Lưu</Button>
        </form>
      </Card>
      <Card className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <b className="text-[17px]">Dữ liệu mẫu</b>
          <p className="m-0 text-[14px] text-muted">Nhà xe hư cấu 6 tháng: 6 xe (diesel, xe điện, đầu kéo), 13 chuyến mỗi tháng có tuyến đường, vận đơn, sổ nhiên liệu và điện sạc. Tháng gần nhất cố ý có lỗi: biển số trùng, hóa đơn nhập hai lần, vận đơn ghi kg, xe 160 L/100 km, xe chỉ có hóa đơn mua, nhiên liệu về bồn depot, hàng hóa chất, chuyến thiếu vận đơn.</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Button busy={busy === "full"} disabled={!!busy} onClick={() => sample(true)}>Nạp mẫu và chấm luôn</Button>
          <Button variant="secondary" busy={busy === "load"} disabled={!!busy} onClick={() => sample(false)}>Chỉ nạp dữ liệu mẫu</Button>
          <Button variant="ghost" onClick={() => download("/samples.zip", "glp-du-lieu-mau.zip")}>Tải CSV mẫu (.zip)</Button>
        </div>
      </Card>
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <b className="text-[17px]">Không gian làm việc mới</b>
          <span className="text-[14px] text-muted">Bắt đầu lại từ đầu với một tổ chức trống. Dữ liệu hiện tại vẫn được lưu trên máy chủ nhưng trình duyệt này không còn thấy.</span>
        </div>
        <Button variant="danger" onClick={reset}>Tạo không gian mới</Button>
      </Card>
    </>
  );
}
