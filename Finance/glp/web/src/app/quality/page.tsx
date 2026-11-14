"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useState } from "react";
import { DqiBadge, SeverityBadge, StateBadge, Table, TierBadge } from "@/components/bits";
import { Shell } from "@/components/Shell";
import { Button, Card, cx, inputCls, Loading, Notice } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useApp } from "@/lib/app";
import { monthLabel, vn } from "@/lib/fmt";
import { useApi } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";

const ACTION: Record<string, [string, string]> = {
  ACCEPT: ["Chấp nhận giá trị (đã kiểm tra)", "Accept value (checked)"], ESTIMATE: ["Dùng ước tính có nhãn ESTIMATED", "Use an estimate labelled ESTIMATED"],
  MARK_EMPTY: ["Xác nhận leg chạy rỗng", "Confirm empty leg"],
};
const WEIGHTS: Record<string, number> = { completeness: 25, plausibility: 20, traceability: 20, timeliness: 10, reconciliation: 25 };
const DQI_LABEL: Record<string, [string, string]> = {
  completeness: ["Đầy đủ", "Completeness"], plausibility: ["Hợp lý", "Plausibility"], traceability: ["Truy xuất", "Traceability"],
  timeliness: ["Kịp thời", "Timeliness"], reconciliation: ["Đối soát", "Reconciliation"],
};
/** Tên quy tắc kiểm tra bằng tiếng Anh; nội dung chi tiết do máy chủ ghi bằng tiếng Việt. */
const RULE_EN: Record<string, string> = {
  MASS_MISSING: "Missing cargo mass", NO_ACTIVITY: "Missing fuel/electricity data", RATE_OUT_OF_BAND: "Consumption out of band (SUSPECT)",
  NEGATIVE_STOCK: "Stock does not reconcile", MISSING_FACTOR: "No valid emission factor", SPECIAL_CARGO: "Special cargo out of scope",
  UNASSIGNED_FUEL: "Fuel not assigned to a vehicle", UNASSIGNED_ELECTRICITY: "Charging not assigned to a vehicle", ROUTE_ESTIMATE: "Estimated distance",
  GPS_DISTANCE_GAP: "Declared km differs from GPS km", GPS_SUSPECT: "Implausible GPS jump", SUBCON_NO_INTENSITY: "Subcontract without emission intensity",
};

export default function QualityPage() {
  const { tr } = useI18n();
  return (
    <Shell eyebrow={tr("Bước 2 · Chấm chất lượng", "Step 2 · Quality scoring")} needsPeriod title={tr("Chất lượng dữ liệu", "Data quality")}
      sub={tr("Hàng đợi ngoại lệ và Data Quality Index (dqi_v1). Ngoại lệ nghiêm trọng chặn tính toán cho tới khi được xử lý kèm lý do; không bản ghi nghi ngờ nào tự được cho qua.",
        "Exception queue and Data Quality Index (dqi_v1). Critical exceptions block calculation until resolved with a reason; no suspect record passes automatically.")}>
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { period, tick, refresh } = useApp();
  const { tr, lang } = useI18n();
  const { data: q, error } = useApi<any>(period ? `/periods/${period}/quality` : null, [tick]);
  const [filter, setFilter] = useState<"open" | "all">("open");
  if (error) return <Notice tone="bad">{errorText(error)}</Notice>;
  if (!q) return <Loading />;
  const list = q.exceptions.filter((e: any) => filter === "all" || e.status === "OPEN");
  const dqi = q.preview?.dqi;
  return (
    <>
      <Card className="flex flex-wrap items-center justify-between gap-4 !p-5">
        <div className="flex flex-col gap-1">
          <span className="text-[13px] text-muted">{tr("Kỳ", "Period")} {monthLabel(q.period)}</span>
          <span className="flex flex-wrap items-center gap-2"><StateBadge s={q.state} /> {q.blockers > 0 && <b className="text-bad">{tr(`${q.blockers} ngoại lệ chặn tính toán`, `${q.blockers} exceptions block calculation`)}</b>}</span>
        </div>
        {q.state === "DATA_READY" ? <Link href="/reports" className="rounded-[10px] bg-brand px-4 py-2.5 font-semibold !text-white no-underline">{tr("Sang bước tính phát thải →", "Go to emission calculation →")}</Link>
          : <span className="text-[14px] text-muted">{tr("Xử lý các ngoại lệ “Nghiêm trọng” bên dưới để mở bước tính.", "Resolve the “Critical” exceptions below to unlock calculation.")}</span>}
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card className="flex flex-col gap-3 !p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 text-[17px] font-bold">{tr("DQI xem trước", "DQI preview")}</h2>
            <DqiBadge dqi={dqi} />
          </div>
          {!dqi?.dqi ? <p className="m-0 text-[14px] text-muted">{tr("Chưa tính được: cần ít nhất một xe có số liệu nhiên liệu/điện và hệ số hợp lệ.", "Not available yet: needs at least one vehicle with fuel/electricity data and a valid factor.")}</p> : (
            <>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {Object.keys(WEIGHTS).map((k) => (
                  <li key={k} className="grid grid-cols-[minmax(84px,110px)_minmax(0,1fr)_44px] items-center gap-3 text-[14px]">
                    <span>{tr(...DQI_LABEL[k])} <span className="text-[12px] text-muted">×{WEIGHTS[k]}</span></span>
                    <span className="h-2.5 rounded-full bg-brand-soft"><span className="block h-full rounded-full bg-leaf" style={{ width: `${dqi.components[k]}%` }} /></span>
                    <b className="text-right tabular-nums">{vn(dqi.components[k])}</b>
                  </li>
                ))}
              </ul>
              <p className="m-0 text-[12.5px] leading-relaxed text-muted">
                {tr("DQI = 0,25·Đầy đủ + 0,20·Hợp lý + 0,20·Truy xuất + 0,10·Kịp thời + 0,25·Đối soát, mỗi thành phần có trọng số theo kgCO2e. Từ 80: phát hành bình thường; 60–79: kèm cảnh báo; dưới 60: Owner phải ghi lý do. Trọng số và ngưỡng là đề xuất chờ Product Owner duyệt (D-12).",
                  "DQI = 0.25·Completeness + 0.20·Plausibility + 0.20·Traceability + 0.10·Timeliness + 0.25·Reconciliation, each weighted by kgCO2e. 80+: publish normally; 60–79: with a warning; below 60: the owner must give a reason. Weights and thresholds are proposals pending Product Owner approval (D-12).")}
              </p>
            </>
          )}
        </Card>
        <Card className="flex flex-col gap-3 !p-5">
          <h2 className="m-0 text-[17px] font-bold">{tr("Bản ghi hoạt động theo xe", "Activity records by vehicle")}</h2>
          <Table head={[tr("Xe", "Vehicle"), tr("Cấp", "Tier"), tr("Lượng", "Quantity"), "km", tr("Mức tiêu hao", "Rate"), tr("Dải loại xe", "Type band")]}>
            {q.activities.map((a: any) => {
              const out = a.band && a.rate && (Number(a.rate) < a.band[0] || Number(a.rate) > a.band[1]);
              return (
                <tr key={a.plate}>
                  <td className="whitespace-nowrap font-semibold">{a.plate}</td><td><TierBadge tier={a.tier} /></td><td className="whitespace-nowrap">{vn(a.quantity)} {a.unit}</td><td>{vn(a.km, 0)}</td>
                  <td className={cx("whitespace-nowrap", out && "font-semibold text-bad")}>{a.rate ? `${vn(a.rate)} ${a.unit}/100 km` : "—"}{out ? " · SUSPECT" : ""}</td>
                  <td className="whitespace-nowrap text-muted">{a.band ? `${a.band[0]}–${a.band[1]}` : "—"}</td>
                </tr>
              );
            })}
          </Table>
        </Card>
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="m-0 text-[18px] font-bold">{tr("Hàng đợi ngoại lệ", "Exception queue")}</h2>
          <div className="inline-flex rounded-full border border-line bg-surface p-0.5 text-[13px] font-semibold">
            {(["open", "all"] as const).map((k) => (
              <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k} className={cx("rounded-full px-3 py-1.5", filter === k ? "bg-brand text-white" : "")}>
                {k === "open" ? `${tr("Đang mở", "Open")} (${q.exceptions.filter((e: any) => e.status === "OPEN").length})` : `${tr("Tất cả", "All")} (${q.exceptions.length})`}
              </button>
            ))}
          </div>
        </div>
        {lang === "en" && list.length > 0 && <p className="m-0 text-[12.5px] text-muted">Exception details are written by the server in Vietnamese.</p>}
        {list.length === 0 && <Notice tone="ok">{tr("Không còn ngoại lệ đang mở.", "No open exceptions.")}</Notice>}
        {list.map((e: any) => <ExceptionCard key={e.id} e={e} onDone={refresh} />)}
      </section>
    </>
  );
}

function ExceptionCard({ e, onDone }: { e: any; onDone: () => void }) {
  const { tr, lang } = useI18n();
  const [action, setAction] = useState(e.actions[0] ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function resolve(ev: React.FormEvent) {
    ev.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api(`/quality/exceptions/${e.id}/resolve`, { json: { action, reason } });
      onDone();
    } catch (x) {
      setErr(errorText(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className={cx("flex flex-col gap-2 !p-4", e.status === "OPEN" && e.severity === "HIGH" && "border-bad-line")}>
      <div className="flex flex-wrap items-center gap-2">
        <SeverityBadge s={e.severity} />
        <b>{lang === "en" ? RULE_EN[e.rule_code] ?? e.rule : e.rule}</b>
        <span className="text-[14px] text-muted">· {e.target}</span>
        <span className="ml-auto"><StateBadge s={e.status} /></span>
      </div>
      <p className="m-0 text-[14px] leading-relaxed">{e.message}</p>
      {e.status === "RESOLVED" && <p className="m-0 text-[13px] text-muted">{tr("Đã xử lý", "Resolved")}: {ACTION[e.resolution] ? tr(...ACTION[e.resolution]) : e.resolution}. {tr("Lý do", "Reason")}: {e.reason}</p>}
      {e.status === "OPEN" && e.actions.length > 0 && (
        <form onSubmit={resolve} className="flex flex-wrap items-center gap-2">
          <select value={action} onChange={(x) => setAction(x.target.value)} className={cx(inputCls, "!w-auto max-w-full")} aria-label={tr("Cách xử lý", "Resolution")}>
            {e.actions.map((a: string) => <option key={a} value={a}>{ACTION[a] ? tr(...ACTION[a]) : a}</option>)}
          </select>
          <input value={reason} onChange={(x) => setReason(x.target.value)} className={cx(inputCls, "min-w-0 flex-[1_1_220px]")} placeholder={tr("Lý do (bắt buộc, ghi vào nhật ký audit)", "Reason (required, written to the audit log)")} aria-label={tr("Lý do", "Reason")} />
          <Button type="submit" busy={busy} disabled={reason.trim().length < 5}>{tr("Xử lý", "Resolve")}</Button>
          {err && <span className="w-full text-[13px] font-semibold text-bad">{err}</span>}
        </form>
      )}
      {e.status === "OPEN" && e.actions.length === 0 && e.severity === "HIGH" && <p className="m-0 text-[13px] text-muted">{tr("Cần sửa dữ liệu nguồn hoặc cấu hình hệ số; không có cách cho qua.", "Fix the source data or factor configuration; this cannot be waived.")}</p>}
    </Card>
  );
}
