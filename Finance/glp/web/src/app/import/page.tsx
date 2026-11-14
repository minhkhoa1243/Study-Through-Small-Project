"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useRef, useState } from "react";
import { cx, inputCls } from "@/components/ui";
import { StateBadge, Table } from "@/components/bits";
import { Shell } from "@/components/Shell";
import { Button, Card, Loading, Notice } from "@/components/ui";
import { api, download, errorText } from "@/lib/api";
import { useApp } from "@/lib/app";
import { dt, short } from "@/lib/fmt";
import { useApi } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";

/** Tiêu đề và ghi chú template bằng tiếng Anh (máy chủ trả tiếng Việt). */
const EN_TEMPLATE: Record<string, [string, string]> = {
  vehicles: ["Vehicles", "vehicle_type: VAN, TRUCK_LIGHT, TRUCK_MEDIUM, TRUCK_HEAVY, TRACTOR. fuel_type: DIESEL, ELECTRIC, GASOLINE. rate_per_100km: verified consumption (L or kWh per 100 km), leave blank if unknown. payload_t is design payload, never used as cargo mass."],
  trips: ["Trips / legs", "One row per leg; multi-drop trips have several rows with the same trip_id and leg_no 1, 2, 3… distance_source: GPS, ODO, MAP (map estimate), MANUAL. is_empty = 1 for an empty leg. origin and destination are optional. Times in Vietnam time."],
  shipments: ["Waybills", "cargo_mass_unit: t or kg (kg is converted to tonnes, original value kept). drop_leg: leg where the cargo is delivered (blank = last leg). cargo_type: fill in for special cargo."],
  fuel: ["Fuel", "Needs plate or depot_id. kind: PURCHASE (default), CONSUMPTION (issued/consumed per vehicle), STOCK_OPEN / STOCK_CLOSE (opening/closing stock). A purchase invoice is not consumption."],
  electricity: ["Charging", "plate if metered per vehicle; otherwise kept at depot level, never split across vehicles."],
  gps_points: ["GPS points", "Exported from your tracking system. plate maps the device to a vehicle (required the first time a device appears). GPS is used only to reconcile declared trip km; duplicates are dropped and implausible jumps (over 150 km/h) are flagged and not counted. Times in Vietnam time."],
  subcontracted_transport: ["Subcontracted transport", "service_period as YYYY-MM. intensity_gco2e_per_tkm: emission intensity provided by the carrier (data_source = CARRIER). Reported separately, never added to your own fleet total; without intensity only tkm is reported."],
};

const ORDER = ["vehicles", "trips", "shipments", "fuel", "electricity", "gps_points", "subcontracted_transport"];

export default function ImportPage() {
  const { tr } = useI18n();
  return (
    <Shell eyebrow={tr("Bước 1 · Nhập dữ liệu", "Step 1 · Import")} title={tr("Nhập dữ liệu", "Data import")}
      sub={tr("Bảy template CSV/XLSX. Nhập theo thứ tự: xe → chuyến → vận đơn → nhiên liệu → điện; GPS và vận chuyển thuê ngoài là tùy chọn. Mỗi tệp được kiểm định dạng, quét, lưu bản gốc theo SHA-256; dòng lỗi được báo theo số dòng.",
        "Seven CSV/XLSX templates. Import in order: vehicles → trips → waybills → fuel → charging; GPS and subcontracted transport are optional. Every file is format-checked, scanned and stored by SHA-256; errors are reported per row.")}>
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { tick, refresh, me } = useApp();
  const { tr } = useI18n();
  const { data: meta } = useApi<any>("/meta");
  const { data: jobs } = useApi<any[]>("/imports", [tick]);
  const [revert, setRevert] = useState<{ id: number; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  if (!meta || !jobs) return <Loading />;
  async function doRevert(e: React.FormEvent) {
    e.preventDefault();
    if (!revert) return;
    setBusy(true);
    setMsg(null);
    try {
      const r: any = await api(`/imports/${revert.id}/revert`, { json: { reason: revert.reason } });
      setMsg({ tone: "ok", text: tr(`Đã hoàn tác lần nhập #${r.id}: xóa ${r.counts?.reverted ?? 0} bản ghi. Kỳ bị ảnh hưởng cần tính lại; báo cáo cũ giữ nguyên snapshot.`,
        `Import #${r.id} reverted: ${r.counts?.reverted ?? 0} records deleted. Recalculate affected periods; earlier reports keep their snapshot.`) });
      setRevert(null);
      refresh();
    } catch (x) {
      setMsg({ tone: "bad", text: errorText(x) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {ORDER.map((name, i) => <TemplateCard key={name} n={i + 1} name={name} t={meta.templates[name]} last={jobs.find((j) => j.template === name)} onDone={refresh} />)}
      </div>
      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[18px] font-bold">{tr("Lịch sử nhập", "Import history")}</h2>
        <p className="m-0 text-[13px] text-muted">{tr("Nhập nhầm tệp thì bấm “Hoàn tác”: bản ghi của lần nhập đó bị xóa, tệp gốc và lịch sử vẫn giữ để truy vết.", "Imported the wrong file? Click “Revert”: that import's records are deleted; the original file and history are kept for traceability.")}</p>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        {revert && (
          <form onSubmit={doRevert} className="flex flex-wrap items-center gap-2 rounded-[10px] bg-page p-3">
            <b className="text-[14px]">{tr("Hoàn tác lần nhập", "Revert import")} #{revert.id}</b>
            <input autoFocus value={revert.reason} onChange={(e) => setRevert({ ...revert, reason: e.target.value })} className={cx(inputCls, "min-w-[200px] flex-1")}
              placeholder={tr("Lý do (bắt buộc, ghi vào nhật ký audit)", "Reason (required, written to the audit log)")} aria-label={tr("Lý do hoàn tác", "Revert reason")} />
            <Button type="submit" variant="danger" busy={busy} disabled={revert.reason.trim().length < 5}>{tr("Hoàn tác", "Revert")}</Button>
            <Button variant="secondary" onClick={() => setRevert(null)}>{tr("Hủy", "Cancel")}</Button>
          </form>
        )}
        {jobs.length === 0 ? <p className="m-0 text-[14px] text-muted">{tr("Chưa có tệp nào.", "No files yet.")}</p> : (
          <Table head={["#", "Template", tr("Tệp", "File"), tr("Trạng thái", "Status"), tr("Dòng", "Rows"), tr("Ghi", "Written"), tr("Lỗi", "Errors"), "SHA-256", tr("Lúc", "Time"), ""]}>
            {jobs.map((j) => (
              <tr key={j.id}>
                <td>{j.id}</td><td>{j.template}</td><td className="max-w-[200px] truncate">{j.filename}</td><td><StateBadge s={j.status} /></td>
                <td>{j.counts?.rows ?? "—"}</td><td>{j.counts?.created ?? 0}</td><td className={j.error_count ? "font-semibold text-bad" : ""}>{j.error_count}</td>
                <td className="font-mono text-[12px]">{short(j.file_hash)}</td><td className="whitespace-nowrap">{dt(j.created_at)}</td>
                <td className="whitespace-nowrap">
                  <span className="flex gap-3">
                    {j.error_count > 0 && <button className="text-[13px] font-semibold text-brand underline" onClick={() => download(`/imports/${j.id}/errors.csv`, "loi.csv")}>{tr("Tải báo lỗi", "Error report")}</button>}
                    {me?.role !== "VIEWER" && (j.status === "COMPLETED" || j.status === "COMPLETED_WITH_WARNINGS") && (
                      <button className="inline-flex items-center gap-1 text-[13px] font-semibold text-bad underline" onClick={() => setRevert({ id: j.id, reason: "" })}>{tr("Hoàn tác", "Revert")}</button>
                    )}
                  </span>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}

function TemplateCard({ n, name, t, last, onDone }: { n: number; name: string; t: any; last?: any; onDone: () => void }) {
  const { tr, lang } = useI18n();
  const en = lang === "en" ? EN_TEMPLATE[name] : null;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState("");
  async function upload(file?: File) {
    if (!file) return;
    setBusy(true);
    setErr("");
    setRes(null);
    const form = new FormData();
    form.append("template", name);
    form.append("file", file, file.name);
    try {
      setRes(await api("/imports", { form }));
      onDone();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const shown = res ?? null;
  return (
    <Card className="flex flex-col gap-3 !p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <span className="text-[13px] font-semibold text-muted">{n <= 5 ? tr(`Bước ${n}`, `Step ${n}`) : tr("Tùy chọn", "Optional")}</span>
          <b className="text-[16px]">{en?.[0] ?? t.title}</b>
          <span className="break-all font-mono text-[12.5px] text-muted">{name}.csv</span>
        </div>
        {last && <StateBadge s={last.status} />}
      </div>
      <div className="flex flex-col gap-1.5 text-[13px]">
        <Cols label={tr("Cột bắt buộc", "Required")} cols={t.required} strong />
        {t.optional.length > 0 && <Cols label={tr("Tùy chọn", "Optional")} cols={t.optional} />}
      </div>
      <p className="m-0 flex-1 text-[13px] leading-relaxed text-muted">{en?.[1] ?? t.notes}</p>
      <div className="flex flex-wrap gap-2">
        <Button busy={busy} onClick={() => input.current?.click()}>{tr("Chọn tệp", "Choose file")}</Button>
        <Button variant="ghost" onClick={() => download(`/templates/${name}.csv`, `${name}.csv`)}>{tr("Tải template", "Download template")}</Button>
        <input ref={input} type="file" hidden accept=".csv,.xlsx" onChange={(e) => (upload(e.target.files?.[0]), (e.target.value = ""))} />
      </div>
      {err && <Notice tone="bad">{err}</Notice>}
      {shown && (
        <Notice tone={shown.status === "COMPLETED" ? "ok" : shown.status === "FAILED" ? "bad" : "warn"}
          title={shown.reused ? tr("Tệp này đã được nhập trước đó: không ghi trùng.", "This file was already imported: nothing duplicated.") : tr(`${shown.counts?.created ?? 0} dòng được ghi, ${shown.error_count} dòng lỗi`, `${shown.counts?.created ?? 0} rows written, ${shown.error_count} rows with errors`)}>
          {shown.errors.slice(0, 6).map((e: any, i: number) => <div key={i}>{tr("Dòng", "Row")} {e.row}: {e.message}</div>)}
          {shown.error_count > 6 && <div>{tr(`… và ${shown.error_count - 6} dòng khác (tải báo lỗi ở bảng dưới).`, `… and ${shown.error_count - 6} more (download the error report below).`)}</div>}
        </Notice>
      )}
    </Card>
  );
}

function Cols({ label, cols, strong }: { label: string; cols: string[]; strong?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline gap-1">
      <b className="mr-1">{label}:</b>
      {cols.map((c) => <code key={c} className={cx("break-all rounded px-1.5 py-0.5 font-mono text-[12px]", strong ? "bg-brand-soft text-brand-dark" : "bg-page text-ink")}>{c}</code>)}
    </div>
  );
}
