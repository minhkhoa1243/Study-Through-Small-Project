"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Table } from "@/components/bits";
import { Shell } from "@/components/Shell";
import { Button, Card, Field, inputCls, Loading, Notice } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useApp } from "@/lib/app";
import { useApi } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";

/** Nhãn danh mục bằng tiếng Anh (máy chủ trả tiếng Việt). */
const VT_EN: Record<string, string> = { VAN: "Van / very light truck", TRUCK_LIGHT: "Light truck (under 3.5 t)", TRUCK_MEDIUM: "Medium truck (3.5–15 t)", TRUCK_HEAVY: "Heavy truck (over 15 t)", TRACTOR: "Tractor unit / semi-trailer" };
const FT_EN: Record<string, string> = { DIESEL: "Diesel", ELECTRIC: "Electric", GASOLINE: "Gasoline" };

export default function FleetPage() {
  const { tr } = useI18n();
  return (
    <Shell eyebrow={tr("Danh mục", "Master data")} title={tr("Đội xe", "Fleet")}
      sub={tr("Danh mục xe có kiểm soát loại xe và nhiên liệu. Biển số trùng bị chặn, không ghi đè im lặng. Tải trọng thiết kế không bao giờ được dùng làm khối lượng hàng.",
        "Vehicle register with controlled vehicle and fuel types. Duplicate plates are blocked, never silently overwritten. Design payload is never used as cargo mass.")}>
      <Inner />
    </Shell>
  );
}

const EMPTY = { plate: "", vehicle_type: "TRUCK_HEAVY", payload_t: "", fuel_type: "DIESEL", year: "", ownership: "OWNED", rate_per_100km: "" };

function Inner() {
  const { tick, refresh } = useApp();
  const { tr, lang } = useI18n();
  const { data: meta } = useApi<any>("/meta");
  const { data: list } = useApi<any[]>("/vehicles", [tick]);
  const [f, setF] = useState(EMPTY);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!meta || !list) return <Loading />;
  const vt = (k: string) => (lang === "en" ? VT_EN[k] ?? k : meta.vehicle_types[k]);
  const ft = (k: string) => (lang === "en" ? FT_EN[k] ?? k : meta.fuel_types[k]);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/vehicles", { json: f });
      setF(EMPTY);
      setMsg({ ok: true, text: tr("Đã thêm xe.", "Vehicle added.") });
      refresh();
    } catch (x) {
      setMsg({ ok: false, text: errorText(x) });
    }
  }
  const up = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      {list.length === 0 ? <Notice>{tr("Chưa có xe. Nhập tệp vehicles.csv ở trang Nhập dữ liệu, hoặc thêm từng xe bên dưới.", "No vehicles yet. Import vehicles.csv on the Data import page, or add vehicles below.")}</Notice> : (
        <Table head={[tr("Biển số", "Plate"), tr("Loại", "Type"), tr("Tải trọng thiết kế", "Design payload"), tr("Nhiên liệu", "Fuel"), tr("Năm", "Year"), tr("Sở hữu", "Ownership"), tr("Suất tiêu hao đã xác thực", "Verified consumption rate"), tr("Trạng thái", "Status")]}>
          {list.map((v) => (
            <tr key={v.id}>
              <td className="whitespace-nowrap font-semibold">{v.plate}</td><td>{vt(v.vehicle_type)}</td><td>{v.payload_t} t</td><td>{ft(v.fuel_type)}</td>
              <td>{v.year ?? "—"}</td><td>{v.ownership}</td><td>{v.rate_per_100km ? `${v.rate_per_100km} ${v.fuel_type === "ELECTRIC" ? "kWh" : "L"}/100 km (Tier B)` : "—"}</td><td>{v.status}</td>
            </tr>
          ))}
        </Table>
      )}
      <Card className="!p-5">
        <form onSubmit={add} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <h2 className="m-0 text-[17px] font-bold sm:col-span-2 lg:col-span-4">{tr("Thêm xe", "Add vehicle")}</h2>
          <Field label={tr("Biển số", "Plate")}><input required value={f.plate} onChange={up("plate")} className={inputCls} placeholder="51C-123.45" /></Field>
          <Field label={tr("Loại xe", "Vehicle type")}><select value={f.vehicle_type} onChange={up("vehicle_type")} className={inputCls}>{Object.keys(meta.vehicle_types).map((k) => <option key={k} value={k}>{vt(k)}</option>)}</select></Field>
          <Field label={tr("Tải trọng thiết kế (t)", "Design payload (t)")}><input required value={f.payload_t} onChange={up("payload_t")} inputMode="decimal" className={inputCls} /></Field>
          <Field label={tr("Nhiên liệu", "Fuel")}><select value={f.fuel_type} onChange={up("fuel_type")} className={inputCls}>{Object.keys(meta.fuel_types).map((k) => <option key={k} value={k}>{ft(k)}</option>)}</select></Field>
          <Field label={tr("Năm sản xuất", "Year built")}><input value={f.year} onChange={up("year")} inputMode="numeric" className={inputCls} /></Field>
          <Field label={tr("Sở hữu", "Ownership")}><select value={f.ownership} onChange={up("ownership")} className={inputCls}><option value="OWNED">{tr("Sở hữu", "Owned")}</option><option value="LEASED">{tr("Thuê dài hạn", "Leased")}</option></select></Field>
          <Field label={tr("Suất tiêu hao đã xác thực (/100 km)", "Verified consumption (/100 km)")} hint={tr("Chỉ điền khi đã đo/xác thực; dùng cho Tier B", "Fill in only if measured/verified; used for Tier B")}><input value={f.rate_per_100km} onChange={up("rate_per_100km")} inputMode="decimal" className={inputCls} /></Field>
          <div className="flex items-end gap-3"><Button type="submit">{tr("Thêm xe", "Add vehicle")}</Button>{msg && <span className={msg.ok ? "text-[13px] font-semibold text-brand" : "text-[13px] font-semibold text-bad"}>{msg.text}</span>}</div>
        </form>
      </Card>
      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[17px] font-bold">{tr("Dải mức tiêu hao theo loại xe", "Consumption bands by vehicle type")}</h2>
        <p className="m-0 text-[13px] text-muted">{tr(`${meta.bands_version}. Ngoài dải thì bản ghi bị đánh dấu SUSPECT và chờ người duyệt (G4, GLP-027).`, "bands_v1 (illustrative, pending Data Lead approval). Records outside the band are flagged SUSPECT and wait for review (G4, GLP-027).")}</p>
        <Table head={[tr("Loại xe", "Vehicle type"), tr("Năng lượng", "Energy"), tr("Dải", "Band")]}>
          {meta.bands.map((b: any) => <tr key={b.vehicle_type + b.energy}><td>{vt(b.vehicle_type)}</td><td>{b.energy}</td><td>{b.low}–{b.high} {b.energy === "ELECTRICITY" ? "kWh" : "L"}/100 km</td></tr>)}
        </Table>
      </Card>
    </>
  );
}
