"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { vn } from "@/lib/fmt";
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
    <div className={cx("overflow-x-auto rounded-[12px] border border-line bg-white", className)}>
      <table className="w-full border-collapse text-left text-[14px]">
        <thead className="bg-page text-[13px] text-muted">
          <tr>{head.map((h, i) => <th key={i} className="whitespace-nowrap px-3 py-2.5 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="[&_td]:border-t [&_td]:border-line [&_td]:px-3 [&_td]:py-2 [&_td]:align-top">{children}</tbody>
      </table>
    </div>
  );
}

const TIER: Record<string, [Tone, string]> = { A: ["ok", "Tier A · đo thực"], B: ["info", "Tier B · suất tiêu hao"], C: ["neutral", "Tier C"], EST: ["warn", "ESTIMATED"] };
export const TierBadge = ({ tier }: { tier?: string | null }) => (tier ? <Badge tone={TIER[tier]?.[0] ?? "neutral"}>{TIER[tier]?.[1] ?? tier}</Badge> : <Badge tone="bad">Chưa có số liệu</Badge>);

const SEV: Record<string, [Tone, string]> = { HIGH: ["bad", "Nghiêm trọng · chặn tính"], MEDIUM: ["warn", "Cần xem"], INFO: ["neutral", "Thông tin"] };
export const SeverityBadge = ({ s }: { s: string }) => <Badge tone={SEV[s]?.[0] ?? "neutral"}>{SEV[s]?.[1] ?? s}</Badge>;

const STATE: Record<string, [Tone, string]> = {
  DATA_READY: ["ok", "DATA_READY · sẵn sàng tính"], NEEDS_DATA: ["warn", "NEEDS_DATA · còn ngoại lệ"],
  COMPLETED: ["ok", "Hoàn tất"], COMPLETED_WITH_WARNINGS: ["warn", "Hoàn tất, có dòng lỗi"], FAILED: ["bad", "Thất bại"], REVERTED: ["neutral", "Đã hoàn tác"],
  REVIEWED: ["ok", "Đã duyệt"], DRAFT: ["neutral", "Nháp"], REVIEW: ["info", "Chờ duyệt"], PUBLISHED: ["ok", "Đã phát hành"],
  SUPERSEDED: ["neutral", "Đã thay thế"], OPEN: ["warn", "Đang mở"], RESOLVED: ["ok", "Đã xử lý"], APPROVED: ["ok", "Đã duyệt"],
};
export const StateBadge = ({ s }: { s: string }) => <Badge tone={STATE[s]?.[0] ?? "neutral"}>{STATE[s]?.[1] ?? s}</Badge>;

export function DqiBadge({ dqi }: { dqi?: any }) {
  if (!dqi?.dqi) return <Badge tone="neutral">DQI N/A</Badge>;
  const tone: Tone = dqi.band === "normal" ? "ok" : dqi.band === "warning" ? "warn" : "bad";
  return <Badge tone={tone}>DQI {vn(dqi.dqi)}{dqi.band === "low" ? " · DQI thấp" : ""}</Badge>;
}

export function Kpi({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-[12px] border border-line bg-white p-4">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="text-[26px] font-bold leading-tight tabular-nums">{value}</span>
      {sub && <span className="text-[13px] text-muted">{sub}</span>}
    </div>
  );
}

export function TestNotice({ show }: { show?: boolean }) {
  if (!show) return null;
  return (
    <div className="rounded-[12px] border border-[#ecd9a8] bg-warn-soft px-4 py-3 text-[14px]">
      <b>HỆ SỐ TEST / ILLUSTRATIVE ONLY.</b> Bản demo tính bằng hệ số minh họa của đặc tả (diesel 3,00 kgCO2e/L; điện 0,65 kgCO2e/kWh). Số liệu chỉ để xem luồng; báo cáo không phát hành được cho tới khi có hệ số thật đã qua maker-checker.
    </div>
  );
}
