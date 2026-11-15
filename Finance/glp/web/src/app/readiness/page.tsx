"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useEffect, useState } from "react";
import { Kpi, StateBadge } from "@/components/bits";
import { Shell } from "@/components/Shell";
import { Button, Card, Field, inputCls, Loading, Notice } from "@/components/ui";
import { api, download, errorText } from "@/lib/api";
import { useApp } from "@/lib/app";
import { monthLabel, vn } from "@/lib/fmt";
import { useApi } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";

const FIELDS: [string, string, string, string, string][] = [
  ["vehicles", "Số xe diesel thay bằng xe điện", "Diesel vehicles replaced by EVs", "xe", "vehicles"],
  ["km_per_year", "Km mỗi xe mỗi năm", "Km per vehicle per year", "km", "km"],
  ["diesel_l_per_100km", "Diesel hiện tại", "Current diesel", "L/100 km", "L/100 km"],
  ["ev_kwh_per_100km", "Xe điện thay thế", "Replacement EV", "kWh/100 km", "kWh/100 km"],
  ["diesel_ef", "Hệ số diesel", "Diesel factor", "kgCO2e/L", "kgCO2e/L"],
  ["grid_ef", "Hệ số lưới điện", "Grid factor", "kgCO2e/kWh", "kgCO2e/kWh"],
  ["capex_per_vehicle_vnd", "CAPEX mỗi xe (xe + sạc)", "CAPEX per vehicle (vehicle + charger)", "đồng", "VND"],
  ["uncertainty_pct", "Độ bất định suất tiêu hao", "Consumption uncertainty", "±%", "±%"],
];

const SECTIONS: [string, string][] = [
  ["Hồ sơ doanh nghiệp", "Company profile"], ["Baseline đội xe", "Fleet baseline"], ["Baseline phát thải kèm DQI (CSV + PDF báo cáo)", "Emission baseline with DQI (CSV + PDF report)"],
  ["Kế hoạch đầu tư (input kịch bản)", "Investment plan (scenario inputs)"], ["Kết quả kịch bản", "Scenario results"],
  ["Chứng từ nguồn (tệp đã nhập, SHA-256)", "Source documents (imported files, SHA-256)"],
  ["Đối chiếu loại hình dự án xanh (QĐ 46/2026 Phụ lục I Mục B, QĐ 21/2025, TT 17/2022 sửa bởi TT 35/2026)", "Green project taxonomy mapping (Decision 46/2026 Annex I Section B, Decision 21/2025, Circular 17/2022 as amended by Circular 35/2026)"],
  ["Manifest: phiên bản, SHA-256 từng tệp", "Manifest: versions, SHA-256 of every file"],
];

export default function ReadinessPage() {
  const { tr } = useI18n();
  return (
    <Shell eyebrow={tr("Bước 4 · Hồ sơ tài trợ", "Step 4 · Financing dossier")} title={tr("Tài trợ đội xe xanh", "Green fleet financing")}
      sub={tr("Fleet Scenario Simulator và Green Fleet Financing Readiness Pack. LogisTrust chỉ chuẩn bị dữ liệu; ngân hàng và cơ quan có thẩm quyền tự xác nhận dự án xanh và quyết định cho vay.",
        "Fleet Scenario Simulator and Green Fleet Financing Readiness Pack. LogisTrust only prepares the data; banks and competent authorities confirm green eligibility and make lending decisions.")}>
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { tick } = useApp();
  const { tr, lang } = useI18n();
  const { data: defaults } = useApi<any>("/scenario/defaults", [tick]);
  const { data: reports } = useApi<any[]>("/reports", [tick]);
  const { data: dash } = useApi<any>("/dashboard", [tick]);
  const [f, setF] = useState<Record<string, string> | null>(null);
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [hash, setHash] = useState("");
  useEffect(() => {
    if (defaults && !f) setF(Object.fromEntries(FIELDS.map(([k]) => [k, defaults[k] ?? ""])));
  }, [defaults, f]);
  if (!defaults || !reports || !f) return <Loading />;
  const live = reports.filter((r) => r.status !== "SUPERSEDED");

  async function simulate(e: React.FormEvent) {
    e.preventDefault();
    setBusy("sim");
    setErr("");
    try {
      setRes(await api("/scenario", { json: f }));
    } catch (x) {
      setErr(errorText(x));
      setRes(null);
    } finally {
      setBusy("");
    }
  }
  async function pack(id: number) {
    setBusy(`p${id}`);
    try {
      setHash((await download(`/reports/${id}/readiness-pack.zip`, "readiness-pack.zip")) ?? "");
    } catch (x) {
      setErr(errorText(x));
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      <Card className="flex flex-col gap-4 !p-5">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-[18px] font-bold">{tr("Kịch bản: thay xe diesel bằng xe điện", "Scenario: replace diesel vehicles with EVs")}</h2>
          <p className="m-0 text-[14px] text-muted">{tr("Chỉ tính từ các ô dưới đây; thiếu ô bắt buộc thì không chạy.", "Calculated only from the fields below; it will not run with a required field missing.")}{" "}
            {defaults.basis?.length ? (lang === "en" ? "Prefilled from your calculated data (editable)." : `Gợi ý sẵn: ${defaults.basis.join("; ")}.`) : tr("Chưa có kỳ đã tính nên chưa có gợi ý sẵn.", "No calculated period yet, so nothing is prefilled.")}</p>
        </div>
        <form onSubmit={simulate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FIELDS.map(([k, vi, en, uvi, uen]) => (
            <Field key={k} label={`${tr(vi, en)} (${tr(uvi, uen)})`}>
              <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} inputMode="decimal" className={inputCls} />
            </Field>
          ))}
          <div className="flex items-end sm:col-span-2 lg:col-span-4">
            <Button type="submit" busy={busy === "sim"}>{tr("Chạy kịch bản", "Run scenario")}</Button>
          </div>
        </form>
        {err && <Notice tone="bad">{err}</Notice>}
        {res && (
          <div className="flex flex-col gap-3">
            <p className="m-0 rounded-[10px] bg-warn-soft px-4 py-2 text-[14px] font-semibold">{tr(res.label, "SCENARIO: an estimate from your inputs, not a measurement or a commitment.")}</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi label="Baseline (diesel)" value={`${vn(Number(res.baseline_kgco2e_per_year) / 1000, 1)} t`} sub={tr("tCO2e/năm", "tCO2e/year")} />
              <Kpi label={tr("Kịch bản (xe điện)", "Scenario (EV)")} value={`${vn(Number(res.scenario_kgco2e_per_year) / 1000, 1)} t`} sub={tr("tCO2e/năm", "tCO2e/year")} />
              <Kpi label={tr("Giảm (ΔE)", "Reduction (ΔE)")} value={`${vn(Number(res.delta_kgco2e_per_year) / 1000, 1)} t`}
                sub={tr(`${vn(res.delta_pct)}% · khoảng ${vn(Number(res.delta_range_kgco2e[0]) / 1000, 1)} đến ${vn(Number(res.delta_range_kgco2e[1]) / 1000, 1)} t`, `${vn(res.delta_pct)}% · range ${vn(Number(res.delta_range_kgco2e[0]) / 1000, 1)} to ${vn(Number(res.delta_range_kgco2e[1]) / 1000, 1)} t`)} />
              <Kpi label="CAPEX" value={tr(`${vn(Number(res.capex_total_vnd) / 1e9, 2)} tỷ`, `VND ${vn(Number(res.capex_total_vnd) / 1e9, 2)} bn`)}
                sub={res.capex_vnd_per_tco2e_year ? tr(`${vn(Number(res.capex_vnd_per_tco2e_year) / 1e6, 1)} triệu đồng cho mỗi tCO2e giảm/năm`, `VND ${vn(Number(res.capex_vnd_per_tco2e_year) / 1e6, 1)} m per tCO2e reduced per year`) : tr("Không giảm được phát thải với giả định này", "No reduction under these assumptions")} />
            </div>
            {lang !== "en" && <ul className="m-0 pl-5 text-[13.5px] text-muted">{res.assumptions.map((a: string) => <li key={a}>{a}</li>)}</ul>}
            <p className="m-0 text-[13px] text-muted">{tr("Đã lưu input này làm “kế hoạch đầu tư” trong Readiness Pack.", "These inputs were saved as the “investment plan” in the Readiness Pack.")}</p>
          </div>
        )}
      </Card>

      {dash?.latest?.improvement_plan?.length > 0 && (
        <Card className="flex flex-col gap-3 !p-5">
          <h2 className="m-0 text-[18px] font-bold">{tr("Kế hoạch cải thiện", "Improvement plan")}</h2>
          <p className="m-0 text-[13.5px] text-muted">{tr(`Theo dữ liệu kỳ ${monthLabel(dash.latest.period)}. Mỗi gợi ý gắn với một tín hiệu đo được; không hứa mức tiết kiệm.`, `Based on ${monthLabel(dash.latest.period)} data. Each suggestion is tied to a measured signal; no savings are promised.`)}{lang === "en" ? " Suggestions are written by the server in Vietnamese." : ""}</p>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {dash.latest.improvement_plan.map((x: any, i: number) => (
              <li key={i} className="rounded-[10px] bg-page px-4 py-2.5 text-[14px]"><b>{x.topic}.</b> <span className="text-muted">{tr("Tín hiệu", "Signal")}: {x.signal}.</span> {x.suggestion}</li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="flex flex-col gap-4 !p-5">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-[18px] font-bold">Green Fleet Financing Readiness Pack</h2>
          <p className="m-0 text-[14px] text-muted">{tr("Gói ZIP tải về, gồm 8 phần kèm manifest SHA-256 từng tệp. Bản demo chưa chia sẻ trực tiếp cho ngân hàng; doanh nghiệp tự gửi gói.", "A downloadable ZIP with 8 sections and a SHA-256 manifest of every file. The demo does not share directly with banks; the company sends the pack itself.")}</p>
        </div>
        <ol className="m-0 grid gap-1 pl-5 text-[14px] md:grid-cols-2">{SECTIONS.map(([vi, en]) => <li key={vi}>{tr(vi, en)}</li>)}</ol>
        {live.length === 0 ? <Notice>{tr("Cần một báo cáo trước.", "A report is needed first.")} <Link href="/reports">{tr("Tính và tạo báo cáo", "Calculate and create a report")}</Link>.</Notice> : (
          <div className="flex flex-col gap-2">
            {live.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-[10px] bg-page px-4 py-2.5">
                <b>{monthLabel(r.period)} · {tr("phiên bản", "version")} {r.version}</b><StateBadge s={r.status} />
                <Button className="ml-auto" busy={busy === `p${r.id}`} onClick={() => pack(r.id)}>{tr("Tải Readiness Pack", "Download Readiness Pack")}</Button>
              </div>
            ))}
            {hash && <p className="m-0 text-[13px] text-muted">{tr("Đã tải. SHA-256 của gói:", "Downloaded. Pack SHA-256:")} <span className="font-mono">{hash}</span></p>}
          </div>
        )}
        <p className="m-0 text-[12.5px] text-muted">{tr("Gói không chứa kết luận tín dụng và không dùng cụm “đủ điều kiện vay”. Báo cáo dùng hệ số TEST sẽ mang nhãn TEST / ILLUSTRATIVE ONLY.", "The pack contains no credit conclusion and never states loan eligibility. Reports using TEST factors carry the TEST / ILLUSTRATIVE ONLY label.")}</p>
      </Card>
    </>
  );
}
