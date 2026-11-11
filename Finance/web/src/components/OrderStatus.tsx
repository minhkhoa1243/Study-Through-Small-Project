"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useI18n } from "@/lib/i18n";
import { Badge } from "./ui";

export function OrderStatus({ status }: { status: string }) {
  const { tr } = useI18n();
  const m: Record<string, [any, string, string]> = { pending: ["warn", "Chờ thanh toán", "Awaiting payment"], paid: ["ok", "Đã thanh toán", "Paid"], refunded: ["info", "Đã hoàn tiền", "Refunded"], cancelled: ["neutral", "Đã huỷ", "Cancelled"] };
  const [tone, vi, en] = m[status] ?? ["neutral", status, status];
  return <Badge tone={tone}>{tr(vi, en)}</Badge>;
}
