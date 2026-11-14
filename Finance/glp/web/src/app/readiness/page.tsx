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

const FIELDS: [string, string, string][] = [
  ["vehicles", "Số xe diesel thay bằng xe điện", "xe"],
  ["km_per_year", "Km mỗi xe mỗi năm", "km"],
  ["diesel_l_per_100km", "Diesel hiện tại", "L/100 km"],
  ["ev_kwh_per_100km", "Xe điện thay thế", "kWh/100 km"],
  ["diesel_ef", "Hệ số diesel", "kgCO2e/L"],
  ["grid_ef", "Hệ số lưới điện", "kgCO2e/kWh"],
  ["capex_per_vehicle_vnd", "CAPEX mỗi xe (xe + sạc)", "đồng"],
  ["uncertainty_pct", "Độ bất định suất tiêu hao", "±%"],
];

const SECTIONS = [
  "Hồ sơ doanh nghiệp", "Baseline đội xe", "Baseline phát thải kèm DQI (CSV + PDF báo cáo)", "Kế hoạch đầu tư (input kịch bản)",
  "Kết quả kịch bản", "Chứng từ nguồn (tệp đã nhập, SHA-256)", "Đối chiếu loại hình dự án xanh (QĐ 46/2026 Phụ lục I Mục B, QĐ 21/2025, TT 17/2022 sửa bởi TT 35/2026)", "Manifest: phiên bản, SHA-256 từng tệp",
];

export default function ReadinessPage() {
  return (
    <Shell eyebrow="Bước 4 · Hồ sơ tài trợ" title="Tài trợ đội xe xanh" sub="Fleet Scenario Simulator và Green Fleet Financing Readiness Pack. GLP chỉ chuẩn bị dữ liệu; ngân hàng và cơ quan có thẩm quyền tự xác nhận dự án xanh và quyết định cho vay.">
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { tick } = useApp();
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
          <h2 className="m-0 text-[18px] font-bold">Kịch bản: thay xe diesel bằng xe điện</h2>
          <p className="m-0 text-[14px] text-muted">Chỉ tính từ các ô dưới đây; thiếu ô bắt buộc thì không chạy. {defaults.basis?.length ? `Gợi ý sẵn: ${defaults.basis.join("; ")}.` : "Chưa có kỳ đã tính nên chưa có gợi ý sẵn."}</p>
        </div>
        <form onSubmit={simulate} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FIELDS.map(([k, label, unit]) => (
            <Field key={k} label={`${label} (${unit})`}>
              <input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} inputMode="decimal" className={inputCls} />
            </Field>
          ))}
          <div className="flex items-end sm:col-span-2 lg:col-span-4">
            <Button type="submit" busy={busy === "sim"}>Chạy kịch bản</Button>
          </div>
        </form>
        {err && <Notice tone="bad">{err}</Notice>}
        {res && (
          <div className="flex flex-col gap-3">
            <p className="m-0 rounded-[10px] bg-warn-soft px-4 py-2 text-[14px] font-semibold">{res.label}</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Kpi label="Baseline (diesel)" value={`${vn(Number(res.baseline_kgco2e_per_year) / 1000, 1)} t`} sub="tCO2e/năm" />
              <Kpi label="Kịch bản (xe điện)" value={`${vn(Number(res.scenario_kgco2e_per_year) / 1000, 1)} t`} sub="tCO2e/năm" />
              <Kpi label="Giảm (ΔE)" value={`${vn(Number(res.delta_kgco2e_per_year) / 1000, 1)} t`}
                sub={`${vn(res.delta_pct)}% · khoảng ${vn(Number(res.delta_range_kgco2e[0]) / 1000, 1)} đến ${vn(Number(res.delta_range_kgco2e[1]) / 1000, 1)} t`} />
              <Kpi label="CAPEX" value={`${vn(Number(res.capex_total_vnd) / 1e9, 2)} tỷ`} sub={res.capex_vnd_per_tco2e_year ? `${vn(Number(res.capex_vnd_per_tco2e_year) / 1e6, 1)} triệu đồng cho mỗi tCO2e giảm/năm` : "Không giảm được phát thải với giả định này"} />
            </div>
            <ul className="m-0 pl-5 text-[13.5px] text-muted">{res.assumptions.map((a: string) => <li key={a}>{a}</li>)}</ul>
            <p className="m-0 text-[13px] text-muted">Đã lưu input này làm “kế hoạch đầu tư” trong Readiness Pack.</p>
          </div>
        )}
      </Card>

      {dash?.latest?.improvement_plan?.length > 0 && (
        <Card className="flex flex-col gap-3 !p-5">
          <h2 className="m-0 text-[18px] font-bold">Kế hoạch cải thiện</h2>
          <p className="m-0 text-[13.5px] text-muted">Theo dữ liệu kỳ {monthLabel(dash.latest.period)}. Mỗi gợi ý gắn với một tín hiệu đo được; không hứa mức tiết kiệm.</p>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {dash.latest.improvement_plan.map((x: any, i: number) => (
              <li key={i} className="rounded-[10px] bg-page px-4 py-2.5 text-[14px]"><b>{x.topic}.</b> <span className="text-muted">Tín hiệu: {x.signal}.</span> {x.suggestion}</li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="flex flex-col gap-4 !p-5">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-[18px] font-bold">Green Fleet Financing Readiness Pack</h2>
          <p className="m-0 text-[14px] text-muted">Gói ZIP tải về, gồm 8 phần kèm manifest SHA-256 từng tệp. Bản demo chưa chia sẻ trực tiếp cho ngân hàng; doanh nghiệp tự gửi gói.</p>
        </div>
        <ol className="m-0 grid gap-1 pl-5 text-[14px] md:grid-cols-2">{SECTIONS.map((s) => <li key={s}>{s}</li>)}</ol>
        {live.length === 0 ? <Notice>Cần một báo cáo trước. <Link href="/reports">Tính và tạo báo cáo</Link>.</Notice> : (
          <div className="flex flex-col gap-2">
            {live.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-[10px] bg-page px-4 py-2.5">
                <b>{monthLabel(r.period)} · phiên bản {r.version}</b><StateBadge s={r.status} />
                <Button className="ml-auto" busy={busy === `p${r.id}`} onClick={() => pack(r.id)}>Tải Readiness Pack</Button>
              </div>
            ))}
            {hash && <p className="m-0 text-[13px] text-muted">Đã tải. SHA-256 của gói: <span className="font-mono">{hash}</span></p>}
          </div>
        )}
        <p className="m-0 text-[12.5px] text-muted">Gói không chứa kết luận tín dụng và không dùng cụm “đủ điều kiện vay”. Báo cáo dùng hệ số TEST sẽ mang nhãn TEST / ILLUSTRATIVE ONLY.</p>
      </Card>
    </>
  );
}
