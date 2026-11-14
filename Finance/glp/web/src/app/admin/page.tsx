"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { Table } from "@/components/bits";
import { Shell } from "@/components/Shell";
import { Badge, Button, Card, cx, Field, inputCls, Loading, Notice } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useApp } from "@/lib/app";
import { useApi } from "@/lib/hooks";

const UNIT: Record<string, string> = { DIESEL: "kgCO2e/L", GASOLINE: "kgCO2e/L", ELECTRICITY: "kgCO2e/kWh" };
const EMPTY = { code: "", energy: "DIESEL", value: "", unit: UNIT.DIESEL, boundary: "WTW", gas_coverage: "CO2e (GWP AR5)", geography: "VN", valid_from: "", valid_to: "", source: "", license: "" };

export default function AdminPage() {
  return (
    <Shell eyebrow="Quản trị" title="Quản trị hệ số" sub="Factor Registry có maker-checker: một Admin tạo hệ số ở trạng thái DRAFT, một Admin khác duyệt. Chỉ hệ số đã duyệt, đúng đơn vị và boundary WTW mới được dùng để tính; hệ số TEST tính được nhưng chặn phát hành.">
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { me, tick, refresh } = useApp();
  const { data: factors } = useApi<any[]>("/factors", [tick]);
  const [f, setF] = useState<Record<string, string>>(EMPTY);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ tone: "ok" | "bad" | "warn"; text: string } | null>(null);
  const [retire, setRetire] = useState<{ id: number; reason: string } | null>(null);
  const isAdmin = me?.role === "ADMIN";
  if (!factors) return <Loading />;

  async function act(key: string, fn: () => Promise<any>, ok: (r: any) => string) {
    setBusy(key);
    setMsg(null);
    try {
      const r = await fn();
      setMsg({ tone: r?.issues?.length ? "warn" : "ok", text: ok(r) });
      refresh();
      return r;
    } catch (e) {
      setMsg({ tone: "bad", text: errorText(e) });
    } finally {
      setBusy("");
    }
  }
  const create = (e: React.FormEvent) => {
    e.preventDefault();
    act("create", () => api("/factors", { json: { ...f, valid_to: f.valid_to || null } }), (r) => {
      setF(EMPTY);
      return r.issues?.length ? `Đã tạo ${r.code} v${r.version} (DRAFT) nhưng chưa duyệt được: ${r.issues.join(" ")}` : `Đã tạo ${r.code} v${r.version} ở trạng thái DRAFT. Đăng nhập Admin bằng phiên khác để duyệt.`;
    });
  };
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((cur) => ({ ...cur, [k]: e.target.value, ...(k === "energy" ? { unit: UNIT[e.target.value] } : {}) }));

  return (
    <>
      {!isAdmin && (
        <Notice tone="warn" title="Cần vai trò Quản trị hệ số">
          Mở menu người dùng ở góc trên bên phải → <b>Đăng nhập nhanh (tester)</b> → <b>Quản trị hệ số</b> và nhập mã Admin. Không có mã thì vẫn xem được registry bên dưới.
        </Notice>
      )}
      <Card className="flex flex-col gap-2 !p-5">
        <h2 className="m-0 text-[17px] font-bold">Quy trình maker-checker</h2>
        <ol className="m-0 grid gap-2 pl-5 text-[14px] md:grid-cols-3">
          <li><b>Tạo (maker).</b> Admin nhập giá trị, đơn vị, boundary, hiệu lực và nguồn. Hệ số ở DRAFT, chưa dùng để tính.</li>
          <li><b>Duyệt (checker).</b> Admin khác duyệt. Máy chủ từ chối nếu cùng người tạo, sai đơn vị hoặc không phải WTW.</li>
          <li><b>Dùng.</b> Kỳ nằm trong hiệu lực dùng hệ số thật thay hệ số TEST; báo cáo tính lại thì phát hành được.</li>
        </ol>
        {me && <p className="m-0 text-[13px] text-muted">Bạn đang là <span className="font-mono">{me.actor}</span>.</p>}
      </Card>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[17px] font-bold">Factor Registry ({factors.length})</h2>
        <Table head={["Mã", "Giá trị", "Boundary", "Hiệu lực", "Trạng thái", "Người tạo / duyệt", ""]}>
          {factors.map((x) => (
            <tr key={x.id}>
              <td className="font-semibold">{x.code} v{x.version}<span className="block text-[12px] font-normal text-muted">{x.energy}</span>{x.is_test && <span className="block text-[12px] font-bold text-bad">TEST</span>}</td>
              <td className="whitespace-nowrap">{x.value} {x.unit}</td>
              <td>{x.boundary}</td>
              <td className="whitespace-nowrap">{x.valid_from} → {x.valid_to ?? "nay"}</td>
              <td><Badge tone={x.status === "APPROVED" ? "ok" : x.status === "RETIRED" ? "neutral" : "warn"}>{x.status}</Badge></td>
              <td className="text-[13px]"><span className="block">{x.created_by || "—"}</span><span className="block text-muted">{x.approved_by || "chưa duyệt"}</span></td>
              <td className="whitespace-nowrap">
                <span className="flex flex-col items-start gap-1">
                {isAdmin && x.status === "DRAFT" && (
                  <Button className="!min-h-9 !px-3 !text-[13px]" busy={busy === `a${x.id}`} disabled={x.created_by === me?.actor}
                    title={x.created_by === me?.actor ? "Người tạo không tự duyệt" : undefined}
                    onClick={() => act(`a${x.id}`, () => api(`/factors/${x.id}/approve`, { method: "POST" }), (r) => `Đã duyệt ${r.code} v${r.version}.`)}>Duyệt</Button>
                )}
                {isAdmin && x.status !== "RETIRED" && !x.is_test && (
                  <Button variant="ghost" className="!min-h-9 !px-3 !text-[13px]" onClick={() => setRetire({ id: x.id, reason: "" })}>Ngừng dùng</Button>
                )}
                </span>
              </td>
            </tr>
          ))}
        </Table>
        {retire && (
          <form className="flex flex-wrap items-center gap-2 rounded-[10px] bg-page p-3"
            onSubmit={(e) => (e.preventDefault(), act("retire", () => api(`/factors/${retire.id}/retire`, { json: { reason: retire.reason } }), (r) => (setRetire(null), `Đã ngừng dùng ${r.code} v${r.version}.`)))}>
            <input autoFocus value={retire.reason} onChange={(e) => setRetire({ ...retire, reason: e.target.value })} className={cx(inputCls, "min-w-[200px] flex-1")} placeholder="Lý do ngừng dùng (bắt buộc)" aria-label="Lý do ngừng dùng" />
            <Button type="submit" variant="danger" busy={busy === "retire"} disabled={retire.reason.trim().length < 5}>Ngừng dùng</Button>
            <Button variant="secondary" onClick={() => setRetire(null)}>Hủy</Button>
          </form>
        )}
        <p className="m-0 text-[12.5px] text-muted">Ngừng dùng chỉ ảnh hưởng các lần tính mới; báo cáo cũ giữ hệ số trong snapshot đã đóng băng.</p>
      </Card>

      {isAdmin && (
        <Card className="flex flex-col gap-4 !p-5">
          <h2 className="m-0 text-[17px] font-bold">Tạo hệ số mới (DRAFT)</h2>
          <form onSubmit={create} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Mã (chữ in hoa, số, - _ .)"><input required value={f.code} onChange={set("code")} className={inputCls} placeholder="VN-DO-WTW-2026" /></Field>
            <Field label="Năng lượng">
              <select value={f.energy} onChange={set("energy")} className={inputCls}><option value="DIESEL">Diesel</option><option value="GASOLINE">Xăng</option><option value="ELECTRICITY">Điện</option></select>
            </Field>
            <Field label={`Giá trị (${f.unit})`}><input required inputMode="decimal" value={f.value} onChange={set("value")} className={inputCls} placeholder="3,17" /></Field>
            <Field label="Đơn vị"><input required value={f.unit} onChange={set("unit")} className={inputCls} /></Field>
            <Field label="Boundary">
              <select value={f.boundary} onChange={set("boundary")} className={inputCls}><option>WTW</option><option>TTW</option><option>WTT</option></select>
            </Field>
            <Field label="Khí bao phủ"><input value={f.gas_coverage} onChange={set("gas_coverage")} className={inputCls} /></Field>
            <Field label="Hiệu lực từ"><input required type="date" value={f.valid_from} onChange={set("valid_from")} className={inputCls} /></Field>
            <Field label="Hiệu lực đến (trống = chưa hết)"><input type="date" value={f.valid_to} onChange={set("valid_to")} className={inputCls} /></Field>
            <Field label="Phạm vi địa lý"><input value={f.geography} onChange={set("geography")} className={inputCls} /></Field>
            <div className="sm:col-span-2 lg:col-span-3">
              <Field label="Nguồn (văn bản, bảng, trang; tối thiểu 10 ký tự)"><textarea required rows={2} value={f.source} onChange={set("source")} className={cx(inputCls, "py-2")} /></Field>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <Field label="Giấy phép / điều kiện dùng"><input value={f.license} onChange={set("license")} className={inputCls} /></Field>
            </div>
            <div className="sm:col-span-2 lg:col-span-3"><Button type="submit" busy={busy === "create"}>Tạo hệ số DRAFT</Button></div>
          </form>
        </Card>
      )}
    </>
  );
}
