"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Ico } from "@/components/icons";
import { RunMeta, Shell } from "@/components/Shell";
import { cx, Loading, Notice } from "@/components/ui";
import { api, download, errorText } from "@/lib/api";
import { useApp } from "@/lib/app";
import { monthShort, vn } from "@/lib/fmt";
import { useI18n } from "@/lib/i18n";
import { useApi } from "@/lib/hooks";

export default function Home() {
  const { org, period, tick } = useApp();
  const { tr } = useI18n();
  const { data: d, error } = useApi<any>(org ? "/dashboard" : null, [tick]);
  const runId = d?.trend.find((t: any) => t.period === period)?.run_id ?? d?.latest?.id ?? null;
  const { data: run } = useApi<any>(runId ? `/calculation-runs/${runId}` : null, [tick]);
  const { data: reports } = useApi<any[]>(run ? `/reports?period=${run.period}` : null, [tick]);
  const report = reports?.find((r) => r.status !== "SUPERSEDED");
  const [msg, setMsg] = useState("");
  const exportBtn = (
    <button disabled={!report} title={report ? tr("Tải báo cáo PDF của kỳ này", "Download this period's PDF report") : tr("Chưa có báo cáo cho kỳ này", "No report for this period yet")}
      onClick={() => report && download(`/reports/${report.id}/export?format=pdf`, "bao-cao.pdf").catch((e) => setMsg(errorText(e)))}
      className="min-h-11 rounded-[10px] bg-navy px-5 text-[14px] font-semibold text-white hover:bg-navy-2">
      {tr("Xuất báo cáo", "Export report")}
    </button>
  );
  return (
    <Shell eyebrow={tr("Tổng quan vận hành", "Operations overview")} title={tr("Đội xe của bạn, nhìn toàn cảnh.", "Your fleet at a glance.")} crumb={tr("Tổng quan", "Overview")}
      sub={tr("Đo tác động của hoạt động vận tải. Biến dữ liệu tin cậy thành cơ hội tiếp theo.", "Measure the impact of your transport operations. Turn trusted data into your next opportunity.")}
      actions={run ? exportBtn : undefined} meta={run ? <RunMeta r={run} /> : undefined}>
      {error ? <Notice tone="bad">{errorText(error)}</Notice>
        : !d ? <Loading />
          : !d.latest ? <Onboarding counts={d.counts} />
            : !run ? <Loading />
              : <Dashboard d={d} run={run} report={report} />}
      {msg && <Notice tone="bad">{msg}</Notice>}
    </Shell>
  );
}

function Onboarding({ counts }: { counts: any }) {
  const { refresh, setPeriod } = useApp();
  const { tr } = useI18n();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const hasData = counts.vehicles + counts.legs > 0;
  async function sample() {
    setBusy(true);
    setErr("");
    try {
      const r: any = await api("/samples/load", { json: { full: true } });
      setPeriod(r.period);
      refresh();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const steps = [
    ["upload", tr("Nhập dữ liệu", "Import data"), tr("Đội xe, chuyến, vận đơn, nhiên liệu, điện sạc, GPS và thuê ngoài theo 7 template CSV/XLSX.", "Fleet, trips, waybills, fuel, charging, GPS and subcontracted transport via 7 CSV/XLSX templates.")],
    ["shield", tr("Chấm chất lượng", "Score quality"), tr("Đối soát, xử lý ngoại lệ có lý do, Data Quality Index 0–100.", "Reconcile, resolve exceptions with reasons, Data Quality Index 0–100.")],
    ["report", tr("Tính và báo cáo", "Calculate and report"), tr("Phát thải GLEC/ISO 14083 trên snapshot đóng băng, báo cáo có phiên bản.", "GLEC/ISO 14083 emissions on a frozen snapshot, versioned reports.")],
    ["bank", tr("Hồ sơ tài trợ xanh", "Green finance dossier"), tr("Kịch bản thay xe điện và Readiness Pack 8 phần kèm mã băm.", "EV replacement scenario and an 8-part Readiness Pack with hashes.")],
  ];
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <section className="flex flex-col gap-5 rounded-[12px] border border-line bg-surface p-6">
        <div className="flex flex-col gap-1.5">
          <b className="text-[19px]">{hasData ? tr("Dữ liệu đã có, chưa có kết quả tính", "Data imported, not calculated yet") : tr("Bắt đầu với dữ liệu đội xe", "Start with your fleet data")}</b>
          <p className="m-0 text-[14.5px] text-muted">{hasData ? tr("Xử lý ngoại lệ ở Chất lượng dữ liệu rồi tính ở Báo cáo.", "Resolve exceptions in Data quality, then calculate in Reports.") : tr("Nhập dữ liệu của bạn, hoặc nạp một nhà xe mẫu 6 tháng để xem toàn bộ luồng trong vài giây.", "Import your data, or load a 6-month sample fleet to see the whole flow in seconds.")}</p>
        </div>
        <ol className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
          {steps.map(([icon, t, s], i) => (
            <li key={t} className="flex gap-3 rounded-[10px] bg-page p-3.5">
              <span className="mt-0.5 text-teal-dark"><Ico name={icon} /></span>
              <span><b className="block text-[14px]">{i + 1}. {t}</b><span className="text-[13px] text-muted">{s}</span></span>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2.5">
          {!hasData && <button onClick={sample} disabled={busy} className="min-h-11 rounded-[10px] bg-brand px-5 text-[14px] font-semibold text-white hover:bg-brand-dark">{busy ? tr("Đang nạp và tính 6 kỳ…", "Loading and calculating 6 periods…") : tr("Nạp mẫu và chấm luôn", "Load sample and score")}</button>}
          <Link href={hasData ? "/quality" : "/import"} className="flex min-h-11 items-center rounded-[10px] border border-line px-5 text-[14px] font-semibold !text-ink no-underline hover:border-brand">
            {hasData ? tr("Mở Chất lượng dữ liệu", "Open Data quality") : tr("Nhập dữ liệu của bạn", "Import your data")}
          </Link>
        </div>
        {err && <Notice tone="bad">{err}</Notice>}
      </section>
      <GreenCard checks={null} />
    </div>
  );
}

function Kpi({ label, value, unit, sub, subTone }: { label: string; value: string; unit: string; sub: string; subTone?: "ok" }) {
  return (
    <section className="flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-5">
      <span className="text-[13.5px] font-medium text-muted">{label}</span>
      <span className="flex items-baseline gap-2"><b className="text-[34px] font-bold leading-none tracking-tight tabular-nums">{value}</b><span className="text-[14px] text-muted">{unit}</span></span>
      <span className={cx("text-[12.5px]", subTone === "ok" ? "font-medium text-brand" : "text-muted")}>{sub}</span>
    </section>
  );
}

function Dashboard({ d, run, report }: { d: any; run: any; report?: any }) {
  const { tr } = useI18n();
  const t = run.results.total;
  const kgv = Number(t.kgco2e);
  const big = kgv >= 1000;
  const dq = run.dqi;
  const comp = dq?.components ?? {};
  const checks = [
    { ok: !!dq?.dqi && Number(dq.dqi) >= 80, text: dq?.dqi ? tr(`DQI ${vn(dq.dqi)}/100 (ngưỡng phát hành 80)`, `DQI ${vn(dq.dqi)}/100 (publish threshold 80)`) : tr("Chưa có DQI", "No DQI yet") },
    { ok: !!report, text: report ? tr("Đã có baseline phát thải và báo cáo", "Emission baseline and report ready") : tr("Chưa có báo cáo cho kỳ này", "No report for this period yet") },
    { ok: d.counts.imports > 0, text: tr("Có chứng từ nguồn kèm mã băm SHA-256", "Source documents with SHA-256 hashes") },
    { ok: !run.uses_test_factors, text: run.uses_test_factors ? tr("Còn dùng hệ số TEST, cần hệ số đã duyệt", "Still using TEST factors; approved factors needed") : tr("Hệ số phát thải đã duyệt", "Approved emission factors") },
  ];
  return (
    <>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.15fr)]">
        <Kpi label={tr("Tổng CO2e (chuẩn GLEC)", "Total CO2e (GLEC)")} value={big ? vn(kgv / 1000, 1) : vn(kgv, 0)} unit={big ? tr("tấn CO2e", "t CO2e") : "kgCO2e"} sub={tr("Well-to-wheel · Vận tải đường bộ", "Well-to-wheel · Road freight")} />
        <Kpi label="Data Quality Index (DQI)" value={dq?.dqi ? vn(dq.dqi, 1) : "N/A"} unit="/ 100" subTone="ok"
          sub={tr(`Đầy đủ ${vn(comp.completeness, 0)}% · Ước tính ${vn(t.estimated_share_pct, 1)}%`, `Completeness ${vn(comp.completeness, 0)}% · Estimated ${vn(t.estimated_share_pct, 1)}%`)} />
        <Kpi label={tr("Hoạt động vận tải", "Transport activity")} value={vn(t.tkm, 0)} unit="tkm"
          sub={tr(`${run.results.by_trip.length} chuyến · ${run.results.by_vehicle.length} xe · ${vn(t.vehicle_km, 0)} km`, `${run.results.by_trip.length} trips · ${run.results.by_vehicle.length} vehicles · ${vn(t.vehicle_km, 0)} km`)} />
        <div className="lg:row-span-2"><GreenCard checks={checks} /></div>
        <Trend trend={d.trend} period={run.period} />
      </div>
      <Trips run={run} />
    </>
  );
}

function GreenCard({ checks }: { checks: { ok: boolean; text: string }[] | null }) {
  const { tr } = useI18n();
  const n = checks?.filter((c) => c.ok).length ?? 0;
  const level = !checks ? tr("CHƯA ĐO", "NOT YET") : n === 4 ? tr("CAO", "HIGH") : n === 3 ? tr("KHÁ", "GOOD") : n === 2 ? tr("TRUNG BÌNH", "MEDIUM") : tr("THẤP", "LOW");
  const good = n >= 3;
  return (
    <section className="flex h-full flex-col gap-4 rounded-[12px] bg-navy p-6 text-white">
      <div className="flex items-center justify-between">
        <span className="rounded-full bg-navy-2 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-lime">{tr("Tài trợ xanh", "Green finance")}</span>
        <span className="text-lime"><Ico name="bank" size={22} /></span>
      </div>
      <div>
        <b className="block text-[19px] leading-snug">{tr("Mức sẵn sàng hồ sơ tài trợ:", "Financing dossier readiness:")}</b>
        <b className={cx("block text-[38px] leading-tight tracking-tight", good ? "text-lime" : "text-[#f2c56b]")}>{level}</b>
      </div>
      <p className="m-0 text-[14px] leading-relaxed text-white/80">
        {checks ? tr("Mức chuẩn bị của dữ liệu vận hành cho bước lập hồ sơ tài trợ đội xe xanh.", "How prepared your operating data is for a green fleet financing dossier.") : tr("Có dữ liệu và kết quả tính thì hệ thống mới đánh giá được mức sẵn sàng.", "Readiness is assessed once there is data and a calculation result.")}
      </p>
      {checks && (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0 text-[13.5px]">
          {checks.map((c) => (
            <li key={c.text} className="flex items-start gap-2.5">
              <span className={cx("mt-0.5", c.ok ? "text-lime" : "text-white/40")}><Ico name={c.ok ? "check" : "circle"} size={16} /></span>
              <span className={c.ok ? "text-white/90" : "text-white/60"}>{c.text}</span>
            </li>
          ))}
        </ul>
      )}
      <Link href="/readiness" className="mt-auto flex min-h-12 items-center justify-between rounded-[10px] bg-lime px-4 text-[14px] font-semibold !text-[#17262b] no-underline hover:bg-[#bad98b]">
        {tr("Mở hồ sơ tài trợ xanh", "Open green finance dossier")} <Ico name="arrow" />
      </Link>
      <p className="m-0 text-[12px] text-white/55">{tr("Chỉ phản ánh mức sẵn sàng của dữ liệu. Ngân hàng tự thẩm định và quyết định cho vay.", "Reflects data readiness only. Banks run their own appraisal and lending decisions.")}</p>
    </section>
  );
}

function Trend({ trend, period }: { trend: any[]; period: string }) {
  const { tr } = useI18n();
  const rows = trend.slice(-6).map((x) => ({ p: x.period, t: Number(x.kgco2e) / 1000 }));
  const max = Math.max(...rows.map((r) => r.t), 0);
  const step = max > 40 ? 20 : max > 8 ? 5 : max > 4 ? 2 : 1;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => top - i * step);
  const i = rows.findIndex((r) => r.p === period);
  const prev = i > 0 ? rows[i - 1] : null;
  const delta = prev && prev.t ? ((rows[i].t - prev.t) / prev.t) * 100 : null;
  return (
    <section className="flex flex-col gap-4 rounded-[12px] border border-line bg-surface p-5 lg:col-span-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <b className="block text-[16px]">{tr("Xu hướng phát thải", "Emission trend")}</b>
          <span className="text-[13px] text-muted">{tr("Tổng theo tháng · tấn CO2e", "Monthly total · t CO2e")}</span>
        </div>
        {delta !== null && (
          <span className={cx("rounded-full px-3 py-1 text-[12.5px] font-semibold", delta <= 0 ? "bg-brand-soft text-brand" : "bg-warn-soft text-warn")}>
            {delta > 0 ? "+" : "−"}{vn(Math.abs(delta), 1)}% {tr(`so với tháng ${Number(prev!.p.split("-")[1])}`, `vs ${monthShort(prev!.p)}`)}
          </span>
        )}
      </div>
      {rows.length < 2 ? <p className="m-0 text-[14px] text-muted">{tr("Cần ít nhất hai kỳ đã tính để thấy xu hướng.", "At least two calculated periods are needed to show a trend.")}</p> : (
        <div className="grid grid-cols-[32px_minmax(0,1fr)] gap-x-2">
          <div className="relative h-[190px]">
            {ticks.map((v, k) => <span key={v} className="absolute right-0 -translate-y-1/2 text-[11.5px] text-muted" style={{ top: `${(100 * k) / (ticks.length - 1)}%` }}>{vn(v, 0)}</span>)}
          </div>
          <div className="relative h-[190px] border-b border-line">
            {ticks.map((v, k) => <span key={v} className="absolute inset-x-0 border-t border-dashed border-line" style={{ top: `${(100 * k) / (ticks.length - 1)}%` }} />)}
            <div className="absolute inset-0 flex items-end justify-around gap-3 px-2">
              {rows.map((r) => {
                const sel = r.p === period;
                return (
                  <div key={r.p} className="flex h-full w-full max-w-[64px] flex-col items-center justify-end">
                    {sel && <b className="mb-1 text-[12.5px] text-brand tabular-nums">{vn(r.t, 2)}</b>}
                    <div title={`${monthShort(r.p)}: ${vn(r.t, 2)} ${tr("tấn CO2e", "t CO2e")}`} className={cx("w-full rounded-t-[4px]", sel ? "bg-leaf" : "bg-bar")} style={{ height: `${(100 * r.t) / top}%` }} />
                  </div>
                );
              })}
            </div>
          </div>
          <span />
          <div className="flex justify-around gap-3 px-2 pt-2">
            {rows.map((r) => <span key={r.p} className={cx("w-full max-w-[64px] text-center text-[12px]", r.p === period ? "font-semibold text-ink" : "text-muted")}>{monthShort(r.p)}</span>)}
          </div>
        </div>
      )}
    </section>
  );
}

const SRC: Record<string, [string, string]> = { GPS: ["GPS", "GPS"], ODO: ["Odometer", "Odometer"], MAP: ["Bản đồ", "Map"], MANUAL: ["Nhập tay", "Manual"] };

function Trips({ run }: { run: any }) {
  const { tr } = useI18n();
  const snap = run.snapshot;
  const act = Object.fromEntries(snap.activities.map((a: any) => [a.plate, a]));
  const flagged = (snap.exceptions as any[]).filter((e) => e.rule !== "SPECIAL_CARGO").map((e) => e.target as string);
  const rows = run.results.by_trip.slice(0, 6).map((t: any) => {
    const a = act[t.plate];
    const fuel = !a ? tr("chưa có số liệu", "no data") : a.tier === "EST" ? tr("ước tính", "estimate") : a.tier === "B" ? tr("suất tiêu hao", "verified rate") : a.energy === "ELECTRICITY" ? tr("điện", "electricity") : tr("nhiên liệu", "fuel");
    const review = t.distance_sources.some((s: string) => s === "MAP" || s === "MANUAL") || a?.tier === "EST" || a?.plausible === false
      || flagged.some((f) => f.startsWith(`Chuyến ${t.trip_ref} `) || f === `Xe ${t.plate}`);
    return { ...t, source: `${t.distance_sources.map((s: string) => (SRC[s] ? tr(...SRC[s]) : s)).join(", ")} + ${fuel}`, review };
  });
  return (
    <section className="flex flex-col gap-3 rounded-[12px] border border-line bg-surface p-5">
      <div className="flex items-center justify-between">
        <b className="text-[16px]">{tr("Chuyến gần đây", "Recent trips")}</b>
        <Link href="/operations" className="flex items-center gap-1 text-[13.5px] font-semibold no-underline">{tr("Xem tất cả chuyến", "View all trips")} <Ico name="arrow" size={15} /></Link>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] border-collapse text-left text-[14px]">
          <thead>
            <tr className="bg-page text-[11.5px] font-semibold uppercase tracking-[0.05em] text-muted">
              {[tr("Chuyến / xe", "Trip / vehicle"), tr("Tuyến", "Route"), tr("Quãng đường", "Distance"), tr("Hoạt động", "Activity"), "CO2e · WTW", tr("Nguồn dữ liệu", "Data source"), tr("Trạng thái", "Status")].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((t: any) => (
              <tr key={t.trip_ref} className="border-t border-line">
                <td className="px-3 py-3"><b className="text-brand">{t.trip_ref}</b><span className="block text-[12px] text-muted">{t.plate}</span></td>
                <td className="px-3 py-3">{t.route || "—"}</td>
                <td className="px-3 py-3 tabular-nums">{vn(t.km, 0)} km</td>
                <td className="px-3 py-3 tabular-nums">{vn(t.tkm, 0)} tkm</td>
                <td className="px-3 py-3 tabular-nums">{vn(t.kgco2e, 1)} kg</td>
                <td className="px-3 py-3">{t.source}</td>
                <td className="px-3 py-3">
                  <span className={cx("rounded-full px-2.5 py-1 text-[12.5px] font-semibold", t.review ? "bg-warn-soft text-warn" : "bg-brand-soft text-brand-dark")}>{t.review ? tr("Cần xem", "Review") : tr("Đã khớp", "Matched")}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
