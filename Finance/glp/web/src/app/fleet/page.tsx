"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Table } from "@/components/bits";
import { Shell } from "@/components/Shell";
import { Button, Card, Field, inputCls, Loading, Notice } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useApp } from "@/lib/app";
import { useApi } from "@/lib/hooks";

export default function FleetPage() {
  return (
    <Shell eyebrow="Danh mục" title="Đội xe" sub="Danh mục xe có kiểm soát loại xe và nhiên liệu. Biển số trùng bị chặn, không ghi đè im lặng. Tải trọng thiết kế không bao giờ được dùng làm khối lượng hàng.">
      <Inner />
    </Shell>
  );
}

const EMPTY = { plate: "", vehicle_type: "TRUCK_HEAVY", payload_t: "", fuel_type: "DIESEL", year: "", ownership: "OWNED", rate_per_100km: "" };

function Inner() {
  const { tick, refresh } = useApp();
  const { data: meta } = useApi<any>("/meta");
  const { data: list } = useApi<any[]>("/vehicles", [tick]);
  const [f, setF] = useState(EMPTY);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!meta || !list) return <Loading />;
  async function add(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/vehicles", { json: f });
      setF(EMPTY);
      setMsg({ ok: true, text: "Đã thêm xe." });
      refresh();
    } catch (x) {
      setMsg({ ok: false, text: errorText(x) });
    }
  }
  const up = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      {list.length === 0 ? <Notice>Chưa có xe. Nhập tệp vehicles.csv ở trang Nhập dữ liệu, hoặc thêm từng xe bên dưới.</Notice> : (
        <Table head={["Biển số", "Loại", "Tải trọng thiết kế", "Nhiên liệu", "Năm", "Sở hữu", "Suất tiêu hao đã xác thực", "Trạng thái"]}>
          {list.map((v) => (
            <tr key={v.id}>
              <td className="whitespace-nowrap font-semibold">{v.plate}</td><td>{meta.vehicle_types[v.vehicle_type]}</td><td>{v.payload_t} t</td><td>{meta.fuel_types[v.fuel_type]}</td>
              <td>{v.year ?? "—"}</td><td>{v.ownership}</td><td>{v.rate_per_100km ? `${v.rate_per_100km} ${v.fuel_type === "ELECTRIC" ? "kWh" : "L"}/100 km (Tier B)` : "—"}</td><td>{v.status}</td>
            </tr>
          ))}
        </Table>
      )}
      <Card className="!p-5">
        <form onSubmit={add} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <h2 className="m-0 text-[17px] font-bold sm:col-span-2 lg:col-span-4">Thêm xe</h2>
          <Field label="Biển số"><input required value={f.plate} onChange={up("plate")} className={inputCls} placeholder="51C-123.45" /></Field>
          <Field label="Loại xe"><select value={f.vehicle_type} onChange={up("vehicle_type")} className={inputCls}>{Object.entries(meta.vehicle_types).map(([k, l]: any) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Tải trọng thiết kế (t)"><input required value={f.payload_t} onChange={up("payload_t")} inputMode="decimal" className={inputCls} /></Field>
          <Field label="Nhiên liệu"><select value={f.fuel_type} onChange={up("fuel_type")} className={inputCls}>{Object.entries(meta.fuel_types).map(([k, l]: any) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Năm sản xuất"><input value={f.year} onChange={up("year")} inputMode="numeric" className={inputCls} /></Field>
          <Field label="Sở hữu"><select value={f.ownership} onChange={up("ownership")} className={inputCls}><option value="OWNED">Sở hữu</option><option value="LEASED">Thuê dài hạn</option></select></Field>
          <Field label="Suất tiêu hao đã xác thực (/100 km)" hint="Chỉ điền khi đã đo/xác thực; dùng cho Tier B"><input value={f.rate_per_100km} onChange={up("rate_per_100km")} inputMode="decimal" className={inputCls} /></Field>
          <div className="flex items-end gap-3"><Button type="submit">Thêm xe</Button>{msg && <span className={msg.ok ? "text-[13px] font-semibold text-brand" : "text-[13px] font-semibold text-bad"}>{msg.text}</span>}</div>
        </form>
      </Card>
      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[17px] font-bold">Dải mức tiêu hao theo loại xe</h2>
        <p className="m-0 text-[13px] text-muted">{meta.bands_version}. Ngoài dải thì bản ghi bị đánh dấu SUSPECT và chờ người duyệt (G4, GLP-027).</p>
        <Table head={["Loại xe", "Năng lượng", "Dải"]}>
          {meta.bands.map((b: any) => <tr key={b.vehicle_type + b.energy}><td>{meta.vehicle_types[b.vehicle_type]}</td><td>{b.energy}</td><td>{b.low}–{b.high} {b.energy === "ELECTRICITY" ? "kWh" : "L"}/100 km</td></tr>)}
        </Table>
      </Card>
    </>
  );
}
