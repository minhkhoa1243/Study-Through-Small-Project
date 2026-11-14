"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useEffect, useState } from "react";
import { DqiBadge, StateBadge, Table, TestNotice, TierBadge } from "@/components/bits";
import { Shell } from "@/components/Shell";
import { Button, Card, cx, inputCls, Loading, Notice } from "@/components/ui";
import { api, download, errorText } from "@/lib/api";
import { useApp } from "@/lib/app";
import { dt, kg, monthLabel, short, vn } from "@/lib/fmt";
import { useApi } from "@/lib/hooks";

export default function ReportsPage() {
  return (
    <Shell eyebrow="Bước 3 · Tính và báo cáo" needsPeriod title="Báo cáo phát thải" sub="Mỗi lần tính đóng băng snapshot input cùng method, factor set và dqi_version; chạy lại cùng snapshot cho cùng kết quả. Báo cáo có phiên bản; bản đã phát hành không sửa được, đính chính tạo phiên bản mới.">
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { period, periods, tick, refresh, me } = useApp();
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
  const run = () => act("run", async () => setSel((await api("/calculation-runs", { json: { period } })).id), "Đã tính xong.");

  return (
    <>
      <Card className="flex flex-wrap items-center justify-between gap-4 !p-5">
        <div className="flex flex-col gap-1">
          <b className="text-[16px]">Calculation Run kỳ {monthLabel(period!)}</b>
          <span className="text-[14px] text-muted">
            {cur?.state === "DATA_READY" ? "Dữ liệu sẵn sàng. Tính trên snapshot đóng băng của dữ liệu hiện tại." : <>Còn {cur?.blockers} ngoại lệ chặn tính. <Link href="/quality">Xử lý ở Chất lượng dữ liệu</Link>.</>}
          </span>
        </div>
        <Button busy={busy === "run"} disabled={cur?.state !== "DATA_READY"} onClick={run}>Tính phát thải</Button>
      </Card>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[18px] font-bold">Báo cáo và phiên bản</h2>
        {reports.length === 0 ? <p className="m-0 text-[14px] text-muted">Chưa có báo cáo. Tính xong thì bấm “Tạo báo cáo từ run này” ở phần chi tiết bên dưới.</p> : (
          <Table head={["Phiên bản", "Trạng thái", "Run", "Tổng", "DQI", "Ghi chú", "Thao tác"]}>
            {reports.map((r) => (
              <tr key={r.id}>
                <td className="font-semibold">v{r.version}</td><td><StateBadge s={r.status} /></td><td>#{r.run_id}</td><td className="whitespace-nowrap">{kg(r.run?.total?.kgco2e)}</td>
                <td><DqiBadge dqi={r.run?.dqi} /></td><td className="max-w-[200px] text-[13px] text-muted">{r.note}</td>
                <td>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] font-semibold">
                    {r.status === "DRAFT" && <button className="text-brand underline" onClick={() => act(`s${r.id}`, () => api(`/reports/${r.id}/submit`, { method: "POST" }), "Đã gửi duyệt.")}>Gửi duyệt</button>}
                    {r.status === "REVIEW" && (me?.role === "OWNER"
                      ? <button className="text-brand underline" onClick={() => act(`p${r.id}`, () => api(`/reports/${r.id}/publish`, { method: "POST" }), "Đã phát hành.")}>Phát hành</button>
                      : <span className="font-normal text-muted" title="Chỉ Chủ doanh nghiệp phát hành báo cáo">Chờ Chủ DN phát hành</span>)}
                    <ExportLink rid={r.id} format="pdf" label="PDF" onHash={(h) => setMsg({ tone: "ok", text: `Đã tải PDF. SHA-256: ${h}` })} />
                    <ExportLink rid={r.id} format="csv" label="CSV" onHash={(h) => setMsg({ tone: "ok", text: `Đã tải CSV. SHA-256: ${h}` })} />
                    <Link href="/readiness" className="text-brand">Readiness Pack</Link>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
        <p className="m-0 text-[12.5px] text-muted">Luồng: DRAFT → REVIEW → PUBLISHED; bản mới cùng kỳ làm bản cũ chuyển SUPERSEDED. Run dùng hệ số TEST không phát hành được (chặn theo đặc tả mục 3.1).</p>
      </Card>

      {runs.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="m-0 text-[18px] font-bold">Calculation Detail</h2>
            <select value={selected ?? ""} onChange={(e) => setSel(Number(e.target.value))} className={cx(inputCls, "!w-auto")} aria-label="Chọn run">
              {runs.map((r) => <option key={r.id} value={r.id}>Run #{r.id} · {dt(r.created_at)} · {r.status}</option>)}
            </select>
          </div>
          {selected && <RunDetail id={selected} busy={busy} onReport={(note) => act("rep", () => api("/reports", { json: { run_id: selected, note } }), "Đã tạo báo cáo.")}
            onReview={() => act("rev", () => api(`/calculation-runs/${selected}/review`, { method: "POST" }), "Run đã chuyển REVIEWED.")} />}
        </div>
      )}
    </>
  );
}

function ExportLink({ rid, format, label, onHash }: { rid: number; format: string; label: string; onHash: (h: string) => void }) {
  return <button className="text-brand underline" onClick={async () => { const h = await download(`/reports/${rid}/export?format=${format}`, `bao-cao.${format}`); if (h) onHash(h); }}>{label}</button>;
}

function RunDetail({ id, busy, onReport, onReview }: { id: number; busy: string; onReport: (note: string) => void; onReview: () => void }) {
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
        <div><span className="text-muted">Trạng thái:</span> <StateBadge s={r.status} /></div>
        <div><span className="text-muted">Tái lập:</span> {r.reproducible ? <b className="text-brand">chạy lại từ snapshot ra đúng result_hash</b> : <b className="text-bad">không khớp</b>}</div>
        <div><span className="text-muted">Method:</span> {r.method_version} · boundary {r.boundary}</div>
        <div><span className="text-muted">Factor set:</span> {r.factor_set_version}</div>
        <div><span className="text-muted">Snapshot SHA-256:</span> <span className="break-all font-mono text-[12.5px]">{short(r.snapshot_hash, 24)}…</span></div>
        <div><span className="text-muted">Result SHA-256:</span> <span className="break-all font-mono text-[12.5px]">{short(r.result_hash, 24)}…</span></div>
        <div><span className="text-muted">Tổng:</span> <b>{vn(res.total.kgco2e)} kgCO2e</b> · {vn(res.total.tkm, 0)} tkm · {res.total.intensity ? `${vn(res.total.intensity, 2)} gCO2e/tkm` : "N/A"}</div>
        <div><span className="text-muted">DQI:</span> <DqiBadge dqi={r.dqi} /> · ước tính {vn(res.total.estimated_share_pct)}%</div>
        <div className="flex flex-wrap items-center gap-2 md:col-span-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className={cx(inputCls, "min-w-[220px] flex-1")} placeholder="Ghi chú phiên bản (ví dụ: đính chính hóa đơn tháng 10)" />
          <Button busy={busy === "rep"} onClick={() => onReport(note)}>Tạo báo cáo từ run này</Button>
          {r.status === "COMPLETED" && <Button variant="secondary" busy={busy === "rev"} onClick={onReview}>Analyst đã duyệt run</Button>}
        </div>
      </Card>

      <div className="flex flex-wrap gap-1">
        {[["trips", "Theo chuyến"], ["ships", "Theo vận đơn"], ["vehicles", "Theo xe"], ...(res.subcontracted ? [["sub", "Thuê ngoài"]] : []), ["inputs", "Input đóng băng"], ["factors", "Hệ số"]].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} aria-pressed={tab === k} className={cx("rounded-full border px-3 py-1.5 text-[13.5px]", tab === k ? "border-brand bg-brand-soft font-semibold text-brand" : "border-line bg-white")}>{l}</button>
        ))}
      </div>
      {tab === "trips" && (
        <Table head={["Chuyến", "Xe", "Leg", "km", "km rỗng", "tkm", "kgCO2e", "gCO2e/tkm"]}>
          {res.by_trip.map((t: any) => <tr key={t.trip_ref}><td className="font-semibold">{t.trip_ref}</td><td>{t.plate}</td><td>{t.legs}</td><td>{vn(t.km)}</td><td>{vn(t.empty_km)}</td><td>{vn(t.tkm, 0)}</td><td>{vn(t.kgco2e, 2)}</td><td>{t.intensity ? vn(t.intensity, 2) : "N/A"}</td></tr>)}
        </Table>
      )}
      {tab === "ships" && (
        <Table head={["Vận đơn", "Chuyến", "Khách hàng", "Tấn", "tkm", "kgCO2e (share of tkm)", "gCO2e/tkm"]}>
          {res.by_shipment.map((x: any) => <tr key={x.waybill}><td className="font-semibold">{x.waybill}</td><td>{x.trip_ref}</td><td>{x.customer}</td><td>{vn(x.mass_t, 3)}</td><td>{vn(x.tkm, 0)}</td><td>{vn(x.kgco2e, 3)}</td><td>{x.intensity ? vn(x.intensity, 2) : "N/A"}</td></tr>)}
        </Table>
      )}
      {tab === "vehicles" && (
        <Table head={["Xe", "Cấp", "Lượng", "km", "tkm", "kgCO2e", "kgCO2e/km", "gCO2e/tkm"]}>
          {res.by_vehicle.map((v: any) => <tr key={v.plate}><td className="whitespace-nowrap font-semibold">{v.plate}</td><td><TierBadge tier={v.tier} /></td><td>{vn(v.quantity)} {v.unit}</td><td>{vn(v.km)}</td><td>{vn(v.tkm, 0)}</td><td>{vn(v.kgco2e, 2)}</td><td>{vn(v.kg_per_vkm, 3)}</td><td>{v.intensity ? vn(v.intensity, 2) : "N/A"}</td></tr>)}
        </Table>
      )}
      {tab === "sub" && res.subcontracted && (
        <div className="flex flex-col gap-2">
          <Table head={["Nhà thầu", "Chuyến", "km", "Tấn", "tkm", "gCO2e/tkm", "kgCO2e"]}>
            {res.subcontracted.rows.map((x: any) => <tr key={x.carrier_id + x.trip_ref}><td>{x.carrier_name || x.carrier_id}</td><td>{x.trip_ref}</td><td>{vn(x.km, 0)}</td><td>{vn(x.mass_t)}</td><td>{vn(x.tkm, 0)}</td><td>{x.intensity ? vn(x.intensity, 1) : "chưa có"}</td><td>{x.kgco2e ? vn(x.kgco2e, 1) : "—"}</td></tr>)}
          </Table>
          <p className="m-0 text-[13px] text-muted">Tổng {vn(res.subcontracted.tkm, 0)} tkm; {vn(res.subcontracted.kgco2e, 1)} kgCO2e cho {vn(res.subcontracted.covered_tkm_pct, 1)}% tkm có cường độ do nhà thầu cung cấp. {res.subcontracted.note}</p>
        </div>
      )}
      {tab === "inputs" && (
        <div className="flex flex-col gap-3">
          <Table head={["Xe", "Nguồn số liệu", "Cấp", "Lượng", "Hợp lý", "Đầy đủ", "Truy xuất", "Kịp thời"]}>
            {s.activities.map((a: any) => <tr key={a.plate}><td className="whitespace-nowrap font-semibold">{a.plate}</td><td className="text-[13px]">{a.source}</td><td><TierBadge tier={a.tier} /></td><td>{vn(a.quantity)} {a.unit}</td><td>{a.plausible ? "Đạt" : <b className="text-bad">Không</b>}</td><td>{vn(Number(a.completeness) * 100, 0)}%</td><td>{vn(Number(a.traceable) * 100, 0)}%</td><td>{vn(Number(a.timely) * 100, 0)}%</td></tr>)}
          </Table>
          <Table head={["Ngoại lệ đã xử lý khi đóng băng", "Đối tượng", "Cách xử lý", "Lý do"]}>
            {s.exceptions.map((e: any, i: number) => <tr key={i}><td>{e.rule}</td><td>{e.target}</td><td>{e.resolution ?? e.status}</td><td className="text-[13px] text-muted">{e.reason}</td></tr>)}
          </Table>
          <p className="m-0 text-[12.5px] text-muted">Snapshot còn gồm {s.legs.length} leg và {s.shipments.length} vận đơn, mỗi dòng mang raw_hash trỏ về dòng gốc trong tệp đã nhập.</p>
        </div>
      )}
      {tab === "factors" && (
        <Table head={["Năng lượng", "Mã", "Giá trị", "Đơn vị", "Boundary", "TEST", "Nguồn"]}>
          {Object.entries(s.factors).map(([en, f]: any) => <tr key={en}><td>{en}</td><td>{f.code} v{f.version}</td><td>{f.value}</td><td>{f.unit}</td><td>{f.boundary}</td><td>{f.is_test ? "Có" : "Không"}</td><td className="text-[13px] text-muted">{f.source}</td></tr>)}
        </Table>
      )}
    </div>
  );
}
