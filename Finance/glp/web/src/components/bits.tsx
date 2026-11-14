"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { vn } from "@/lib/fmt";
import { useI18n } from "@/lib/i18n";
import { Badge, cx, type Tone } from "./ui";

export function Bars({ rows, unit, digits = 1 }: { rows: { label: string; value: number; note?: string }[]; unit?: string; digits?: number }) {
  const max = Math.max(...rows.map((r) => r.value), 0) || 1;
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(90px,150px)_1fr_auto] items-center gap-3 text-[14px]">
          <span className="truncate" title={r.label}>{r.label}</span>
          <span className="h-3 rounded-full bg-brand-soft">
            <span className="block h-full rounded-full bg-leaf" style={{ width: `${(100 * r.value) / max}%` }} />
          </span>
          <span className="whitespace-nowrap text-right font-semibold tabular-nums">
            {vn(r.value, digits)}{unit ? ` ${unit}` : ""}{r.note ? <span className="ml-1 font-normal text-muted">{r.note}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Table({ head, children, className }: { head: React.ReactNode[]; children: React.ReactNode; className?: string }) {
  return (
    <div className={cx("overflow-x-auto rounded-[12px] border border-line bg-surface", className)}>
      <table className="w-full border-collapse text-left text-[14px]">
        <thead className="bg-page text-[13px] text-muted">
          <tr>{head.map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-2.5 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="[&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-2 [&_td]:align-top">{children}</tbody>
      </table>
    </div>
  );
}

const TIER: Record<string, [Tone, string, string]> = {
  A: ["ok", "Tier A · đo thực", "Tier A · measured"], B: ["info", "Tier B · suất tiêu hao", "Tier B · verified rate"], C: ["neutral", "Tier C", "Tier C"],
  EST: ["warn", "ESTIMATED", "ESTIMATED"],
};
export const TierBadge = ({ tier }: { tier?: string | null }) => {
  const { tr } = useI18n();
  const t = tier ? TIER[tier] : null;
  return tier ? <Badge tone={t?.[0] ?? "neutral"}>{t ? tr(t[1], t[2]) : tier}</Badge> : <Badge tone="bad">{tr("Chưa có số liệu", "No data")}</Badge>;
};

const SEV: Record<string, [Tone, string, string]> = {
  HIGH: ["bad", "Nghiêm trọng · chặn tính", "Critical · blocks calculation"], MEDIUM: ["warn", "Cần xem", "Review"], INFO: ["neutral", "Thông tin", "Info"],
};
export const SeverityBadge = ({ s }: { s: string }) => {
  const { tr } = useI18n();
  const x = SEV[s];
  return <Badge tone={x?.[0] ?? "neutral"}>{x ? tr(x[1], x[2]) : s}</Badge>;
};

const STATE: Record<string, [Tone, string, string]> = {
  DATA_READY: ["ok", "DATA_READY · sẵn sàng tính", "DATA_READY · ready to calculate"], NEEDS_DATA: ["warn", "NEEDS_DATA · còn ngoại lệ", "NEEDS_DATA · open exceptions"],
  COMPLETED: ["ok", "Hoàn tất", "Completed"], COMPLETED_WITH_WARNINGS: ["warn", "Hoàn tất, có dòng lỗi", "Completed with row errors"],
  FAILED: ["bad", "Thất bại", "Failed"], REVERTED: ["neutral", "Đã hoàn tác", "Reverted"],
  REVIEWED: ["ok", "Đã duyệt", "Reviewed"], DRAFT: ["neutral", "Nháp", "Draft"], REVIEW: ["info", "Chờ duyệt", "In review"], PUBLISHED: ["ok", "Đã phát hành", "Published"],
  SUPERSEDED: ["neutral", "Đã thay thế", "Superseded"], OPEN: ["warn", "Đang mở", "Open"], RESOLVED: ["ok", "Đã xử lý", "Resolved"], APPROVED: ["ok", "Đã duyệt", "Approved"],
  RETIRED: ["neutral", "Ngừng dùng", "Retired"],
};
export const StateBadge = ({ s }: { s: string }) => {
  const { tr } = useI18n();
  const x = STATE[s];
  return <Badge tone={x?.[0] ?? "neutral"}>{x ? tr(x[1], x[2]) : s}</Badge>;
};

export function DqiBadge({ dqi }: { dqi?: any }) {
  const { tr } = useI18n();
  if (!dqi?.dqi) return <Badge tone="neutral">DQI N/A</Badge>;
  const tone: Tone = dqi.band === "normal" ? "ok" : dqi.band === "warning" ? "warn" : "bad";
  return <Badge tone={tone}>DQI {vn(dqi.dqi)}{dqi.band === "low" ? tr(" · DQI thấp", " · low DQI") : ""}</Badge>;
}

export function Kpi({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-[12px] border border-line bg-surface p-4">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="text-[26px] font-bold leading-tight tabular-nums">{value}</span>
      {sub && <span className="text-[13px] text-muted">{sub}</span>}
    </div>
  );
}

export function TestNotice({ show }: { show?: boolean }) {
  const { tr } = useI18n();
  if (!show) return null;
  return (
    <div className="rounded-[12px] border border-warn-line bg-warn-soft px-4 py-3 text-[14px]">
      <b>{tr("HỆ SỐ TEST / ILLUSTRATIVE ONLY.", "TEST FACTORS / ILLUSTRATIVE ONLY.")}</b>{" "}
      {tr("Bản demo tính bằng hệ số minh họa của đặc tả (diesel 3,00 kgCO2e/L; điện 0,65 kgCO2e/kWh). Số liệu chỉ để xem luồng; báo cáo không phát hành được cho tới khi có hệ số thật đã qua maker-checker.",
        "The demo uses the specification's illustrative factors (diesel 3.00 kgCO2e/L; electricity 0.65 kgCO2e/kWh). Figures only show the flow; reports cannot be published until real factors pass maker-checker.")}
    </div>
  );
}
