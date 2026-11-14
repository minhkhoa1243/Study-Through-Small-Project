"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useEffect, useState } from "react";
import { DqiBadge, StateBadge, Table, TestNotice, TierBadge } from "@/components/bits";
import { Shell } from "@/components/Shell";
import { Button, Card, cx, inputCls, Loading, Notice } from "@/components/ui";
import { api, download, errorText } from "@/lib/api";
import { useApp } from "@/lib/app";
import { dt, kg, monthLabel, short, srcText, vn } from "@/lib/fmt";
import { useApi } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";

export default function ReportsPage() {
  const { tr } = useI18n();
  return (
    <Shell eyebrow={tr("Bước 3 · Tính và báo cáo", "Step 3 · Calculate and report")} needsPeriod title={tr("Báo cáo phát thải", "Emission reports")}
      sub={tr("Mỗi lần tính đóng băng snapshot input cùng method, factor set và dqi_version; chạy lại cùng snapshot cho cùng kết quả. Báo cáo có phiên bản; bản đã phát hành không sửa được, đính chính tạo phiên bản mới.",
        "Each calculation freezes an input snapshot with the method, factor set and dqi_version; rerunning the same snapshot gives the same result. Reports are versioned; a published report cannot be edited, corrections create a new version.")}>
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { period, periods, tick, refresh, me } = useApp();
  const { tr } = useI18n();
  const { data: runs } = useApi<any[]>(period ? `/calculation-runs?period=${period}` : null, [tick, period]);
  const { data: reports } = useApi<any[]>(period ? `/reports?period=${period}` : null, [tick, period]);
  const [sel, setSel] = useState<number | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ tone: "ok" | "bad" | "warn"; text: string } | null>(null);
  const cur = periods.find((p) => p.period === period);
  useEffect(() => setSel(null), [period]);
  if (!runs || !reports) return <Loading />;
  const selected = sel ?? runs[0]?.id ?? null;

  async function act(key: string, fn: () => Promise<any>, ok?: string) {
    setBusy(key);
    setMsg(null);
    try {
      const r = await fn();
      if (ok) setMsg({ tone: "ok", text: ok });
      refresh();
      return r;
    } catch (e) {
      setMsg({ tone: "bad", text: errorText(e) });
    } finally {
      setBusy("");
    }
  }
  const run = () => act("run", async () => setSel((await api("/calculation-runs", { json: { period } })).id), tr("Đã tính xong.", "Calculation finished."));

  return (
    <>
      <Card className="flex flex-wrap items-center justify-between gap-4 !p-5">
        <div className="flex flex-col gap-1">
          <b className="text-[16px]">{tr("Calculation Run kỳ", "Calculation run for")} {monthLabel(period!)}</b>
          <span className="text-[14px] text-muted">
            {cur?.state === "DATA_READY" ? tr("Dữ liệu sẵn sàng. Tính trên snapshot đóng băng của dữ liệu hiện tại.", "Data is ready. The calculation runs on a frozen snapshot of the current data.")
              : <>{tr(`Còn ${cur?.blockers} ngoại lệ chặn tính.`, `${cur?.blockers} exceptions still block calculation.`)} <Link href="/quality">{tr("Xử lý ở Chất lượng dữ liệu", "Resolve them in Data quality")}</Link>.</>}
          </span>
        </div>
        <Button busy={busy === "run"} disabled={cur?.state !== "DATA_READY"} onClick={run}>{tr("Tính phát thải", "Calculate emissions")}</Button>
      </Card>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[18px] font-bold">{tr("Báo cáo và phiên bản", "Reports and versions")}</h2>
        {reports.length === 0 ? <p className="m-0 text-[14px] text-muted">{tr("Chưa có báo cáo. Tính xong thì bấm “Tạo báo cáo từ run này” ở phần chi tiết bên dưới.", "No reports yet. After calculating, click “Create report from this run” in the details below.")}</p> : (
          <Table head={[tr("Phiên bản", "Version"), tr("Trạng thái", "Status"), "Run", tr("Tổng", "Total"), "DQI", tr("Ghi chú", "Note"), tr("Thao tác", "Actions")]}>
            {reports.map((r) => (
              <tr key={r.id}>
                <td className="font-semibold">v{r.version}</td><td><StateBadge s={r.status} /></td><td>#{r.run_id}</td><td className="whitespace-nowrap">{kg(r.run?.total?.kgco2e)}</td>
                <td><DqiBadge dqi={r.run?.dqi} /></td><td className="max-w-[200px] text-[13px] text-muted">{r.note}</td>
                <td>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] font-semibold">
                    {r.status === "DRAFT" && <button className="text-brand underline" onClick={() => act(`s${r.id}`, () => api(`/reports/${r.id}/submit`, { method: "POST" }), tr("Đã gửi duyệt.", "Submitted for review."))}>{tr("Gửi duyệt", "Submit for review")}</button>}
                    {r.status === "REVIEW" && (me?.role === "OWNER"
                      ? <button className="text-brand underline" onClick={() => act(`p${r.id}`, () => api(`/reports/${r.id}/publish`, { method: "POST" }), tr("Đã phát hành.", "Published."))}>{tr("Phát hành", "Publish")}</button>
                      : <span className="font-normal text-muted" title={tr("Chỉ Chủ doanh nghiệp phát hành báo cáo", "Only the Owner can publish reports")}>{tr("Chờ Chủ DN phát hành", "Waiting for Owner to publish")}</span>)}
                    <ExportLink rid={r.id} format="pdf" label="PDF" onHash={(h) => setMsg({ tone: "ok", text: `${tr("Đã tải PDF", "PDF downloaded")}. SHA-256: ${h}` })} />
                    <ExportLink rid={r.id} format="csv" label="CSV" onHash={(h) => setMsg({ tone: "ok", text: `${tr("Đã tải CSV", "CSV downloaded")}. SHA-256: ${h}` })} />
                    <Link href="/readiness" className="text-brand">Readiness Pack</Link>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
        <p className="m-0 text-[12.5px] text-muted">{tr("Luồng: DRAFT → REVIEW → PUBLISHED; bản mới cùng kỳ làm bản cũ chuyển SUPERSEDED. Run dùng hệ số TEST không phát hành được (chặn theo đặc tả mục 3.1).", "Flow: DRAFT → REVIEW → PUBLISHED; a new version for the same period marks the old one SUPERSEDED. Runs using TEST factors cannot be published (spec section 3.1).")}</p>
      </Card>

      {runs.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="m-0 text-[18px] font-bold">Calculation Detail</h2>
            <select value={selected ?? ""} onChange={(e) => setSel(Number(e.target.value))} className={cx(inputCls, "!w-auto")} aria-label={tr("Chọn run", "Select run")}>
              {runs.map((r) => <option key={r.id} value={r.id}>Run #{r.id} · {dt(r.created_at)} · {r.status}</option>)}
            </select>
          </div>
          {selected && <RunDetail id={selected} busy={busy} onReport={(note) => act("rep", () => api("/reports", { json: { run_id: selected, note } }), tr("Đã tạo báo cáo.", "Report created."))}
            onReview={() => act("rev", () => api(`/calculation-runs/${selected}/review`, { method: "POST" }), tr("Run đã chuyển REVIEWED.", "Run marked REVIEWED."))} />}
        </div>
      )}
    </>
  );
}

function ExportLink({ rid, format, label, onHash }: { rid: number; format: string; label: string; onHash: (h: string) => void }) {
  return <button className="text-brand underline" onClick={async () => { const h = await download(`/reports/${rid}/export?format=${format}`, `bao-cao.${format}`); if (h) onHash(h); }}>{label}</button>;
}

function RunDetail({ id, busy, onReport, onReview }: { id: number; busy: string; onReport: (note: string) => void; onReview: () => void }) {
  const { tr } = useI18n();
  const { tick } = useApp();
  const { data: r } = useApi<any>(`/calculation-runs/${id}`, [tick]);
  const [note, setNote] = useState("");
  const [tab, setTab] = useState("trips");
  if (!r) return <Loading />;
  const res = r.results;
  const s = r.snapshot;
  return (
    <div className="flex flex-col gap-4">
      <TestNotice show={r.uses_test_factors} />
      <Card className="grid gap-x-6 gap-y-2 !p-5 text-[14px] md:grid-cols-2 [&>div]:min-w-0 [&>div]:break-words">
        <div><span className="text-muted">{tr("Trạng thái", "Status")}:</span> <StateBadge s={r.status} /></div>
        <div><span className="text-muted">{tr("Tái lập", "Reproducible")}:</span> {r.reproducible ? <b className="text-brand">{tr("chạy lại từ snapshot ra đúng result_hash", "rerun from snapshot matches result_hash")}</b> : <b className="text-bad">{tr("không khớp", "mismatch")}</b>}</div>
        <div><span className="text-muted">Method:</span> {r.method_version} · boundary {r.boundary}</div>
        <div><span className="text-muted">Factor set:</span> {r.factor_set_version}</div>
        <div><span className="text-muted">Snapshot SHA-256:</span> <span className="break-all font-mono text-[12.5px]">{short(r.snapshot_hash, 24)}…</span></div>
        <div><span className="text-muted">Result SHA-256:</span> <span className="break-all font-mono text-[12.5px]">{short(r.result_hash, 24)}…</span></div>
        <div><span className="text-muted">{tr("Tổng", "Total")}:</span> <b>{vn(res.total.kgco2e)} kgCO2e</b> · {vn(res.total.tkm, 0)} tkm · {res.total.intensity ? `${vn(res.total.intensity, 2)} gCO2e/tkm` : "N/A"}</div>
        <div><span className="text-muted">DQI:</span> <DqiBadge dqi={r.dqi} /> · {tr("ước tính", "estimated")} {vn(res.total.estimated_share_pct)}%</div>
        <div className="flex flex-wrap items-center gap-2 md:col-span-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className={cx(inputCls, "min-w-[220px] flex-1")} placeholder={tr("Ghi chú phiên bản (ví dụ: đính chính hóa đơn tháng 10)", "Version note (e.g. corrected October invoice)")} />
          <Button busy={busy === "rep"} onClick={() => onReport(note)}>{tr("Tạo báo cáo từ run này", "Create report from this run")}</Button>
          {r.status === "COMPLETED" && <Button variant="secondary" busy={busy === "rev"} onClick={onReview}>{tr("Analyst đã duyệt run", "Analyst reviewed run")}</Button>}
        </div>
      </Card>

      <div className="flex flex-wrap gap-1">
        {[["trips", tr("Theo chuyến", "By trip")], ["ships", tr("Theo vận đơn", "By waybill")], ["vehicles", tr("Theo xe", "By vehicle")], ...(res.subcontracted ? [["sub", tr("Thuê ngoài", "Subcontracted")]] : []), ["inputs", tr("Input đóng băng", "Frozen inputs")], ["factors", tr("Hệ số", "Factors")]].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={cx("rounded-full border px-3 py-1.5 text-[13.5px]", tab === k ? "border-brand bg-brand-soft font-semibold text-brand-dark" : "border-line bg-surface")}>{l}</button>
        ))}
      </div>
      {tab === "trips" && (
        <Table head={[tr("Chuyến", "Trip"), tr("Xe", "Vehicle"), "Leg", "km", tr("km rỗng", "Empty km"), "tkm", "kgCO2e", "gCO2e/tkm"]}>
          {res.by_trip.map((t: any) => <tr key={t.trip_ref}><td className="font-semibold">{t.trip_ref}</td><td>{t.plate}</td><td>{t.legs}</td><td>{vn(t.km)}</td><td>{vn(t.empty_km)}</td><td>{vn(t.tkm, 0)}</td><td>{vn(t.kgco2e, 2)}</td><td>{t.intensity ? vn(t.intensity, 2) : "N/A"}</td></tr>)}
        </Table>
      )}
      {tab === "ships" && (
        <Table head={[tr("Vận đơn", "Waybill"), tr("Chuyến", "Trip"), tr("Khách hàng", "Customer"), tr("Tấn", "Tonnes"), "tkm", "kgCO2e (share of tkm)", "gCO2e/tkm"]}>
          {res.by_shipment.map((x: any) => <tr key={x.waybill}><td className="font-semibold">{x.waybill}</td><td>{x.trip_ref}</td><td>{x.customer}</td><td>{vn(x.mass_t, 3)}</td><td>{vn(x.tkm, 0)}</td><td>{vn(x.kgco2e, 3)}</td><td>{x.intensity ? vn(x.intensity, 2) : "N/A"}</td></tr>)}
        </Table>
      )}
      {tab === "vehicles" && (
        <Table head={[tr("Xe", "Vehicle"), tr("Cấp", "Tier"), tr("Lượng", "Quantity"), "km", "tkm", "kgCO2e", "kgCO2e/km", "gCO2e/tkm"]}>
          {res.by_vehicle.map((v: any) => <tr key={v.plate}><td className="whitespace-nowrap font-semibold">{v.plate}</td><td><TierBadge tier={v.tier} /></td><td>{vn(v.quantity)} {v.unit}</td><td>{vn(v.km)}</td><td>{vn(v.tkm, 0)}</td><td>{vn(v.kgco2e, 2)}</td><td>{vn(v.kg_per_vkm, 3)}</td><td>{v.intensity ? vn(v.intensity, 2) : "N/A"}</td></tr>)}
        </Table>
      )}
      {tab === "sub" && res.subcontracted && (
        <div className="flex flex-col gap-2">
          <Table head={[tr("Nhà thầu", "Carrier"), tr("Chuyến", "Trip"), "km", tr("Tấn", "Tonnes"), "tkm", "gCO2e/tkm", "kgCO2e"]}>
            {res.subcontracted.rows.map((x: any) => <tr key={x.carrier_id + x.trip_ref}><td>{x.carrier_name || x.carrier_id}</td><td>{x.trip_ref}</td><td>{vn(x.km, 0)}</td><td>{vn(x.mass_t)}</td><td>{vn(x.tkm, 0)}</td><td>{x.intensity ? vn(x.intensity, 1) : tr("chưa có", "none")}</td><td>{x.kgco2e ? vn(x.kgco2e, 1) : "—"}</td></tr>)}
          </Table>
          <p className="m-0 text-[13px] text-muted">{tr(`Tổng ${vn(res.subcontracted.tkm, 0)} tkm; ${vn(res.subcontracted.kgco2e, 1)} kgCO2e cho ${vn(res.subcontracted.covered_tkm_pct, 1)}% tkm có cường độ do nhà thầu cung cấp. Phần thuê ngoài, tách riêng, không cộng vào tổng đội xe tự vận hành.`,
            `Total ${vn(res.subcontracted.tkm, 0)} tkm; ${vn(res.subcontracted.kgco2e, 1)} kgCO2e for the ${vn(res.subcontracted.covered_tkm_pct, 1)}% of tkm with carrier-provided intensity. Reported separately, not added to your own fleet total.`)}</p>
        </div>
      )}
      {tab === "inputs" && (
        <div className="flex flex-col gap-3">
          <Table head={[tr("Xe", "Vehicle"), tr("Nguồn số liệu", "Data source"), tr("Cấp", "Tier"), tr("Lượng", "Quantity"), tr("Hợp lý", "Plausible"), tr("Đầy đủ", "Completeness"), tr("Truy xuất", "Traceability"), tr("Kịp thời", "Timeliness")]}>
            {s.activities.map((a: any) => <tr key={a.plate}><td className="whitespace-nowrap font-semibold">{a.plate}</td><td className="text-[13px]">{srcText(a.source)}</td><td><TierBadge tier={a.tier} /></td><td>{vn(a.quantity)} {a.unit}</td><td>{a.plausible ? tr("Đạt", "Yes") : <b className="text-bad">{tr("Không", "No")}</b>}</td><td>{vn(Number(a.completeness) * 100, 0)}%</td><td>{vn(Number(a.traceable) * 100, 0)}%</td><td>{vn(Number(a.timely) * 100, 0)}%</td></tr>)}
          </Table>
          <Table head={[tr("Ngoại lệ đã xử lý khi đóng băng", "Exceptions at freeze time"), tr("Đối tượng", "Target"), tr("Cách xử lý", "Resolution"), tr("Lý do", "Reason")]}>
            {s.exceptions.map((e: any, i: number) => <tr key={i}><td>{e.rule}</td><td>{e.target}</td><td>{e.resolution ?? e.status}</td><td className="text-[13px] text-muted">{e.reason}</td></tr>)}
          </Table>
          <p className="m-0 text-[12.5px] text-muted">{tr(`Snapshot còn gồm ${s.legs.length} leg và ${s.shipments.length} vận đơn, mỗi dòng mang raw_hash trỏ về dòng gốc trong tệp đã nhập.`, `The snapshot also holds ${s.legs.length} legs and ${s.shipments.length} waybills, each with a raw_hash pointing to its source row.`)}</p>
        </div>
      )}
      {tab === "factors" && (
        <Table head={[tr("Năng lượng", "Energy"), tr("Mã", "Code"), tr("Giá trị", "Value"), tr("Đơn vị", "Unit"), "Boundary", "TEST", tr("Nguồn", "Source")]}>
          {Object.entries(s.factors).map(([en, f]: any) => <tr key={en}><td>{en}</td><td>{f.code} v{f.version}</td><td>{f.value}</td><td>{f.unit}</td><td>{f.boundary}</td><td>{f.is_test ? tr("Có", "Yes") : tr("Không", "No")}</td><td className="text-[13px] text-muted">{f.source}</td></tr>)}
        </Table>
      )}
    </div>
  );
}
