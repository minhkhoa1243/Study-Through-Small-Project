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

const ACTION: Record<string, string> = { ACCEPT: "Chấp nhận giá trị (đã kiểm tra)", ESTIMATE: "Dùng ước tính có nhãn ESTIMATED", MARK_EMPTY: "Xác nhận leg chạy rỗng" };
const WEIGHTS: Record<string, number> = { completeness: 25, plausibility: 20, traceability: 20, timeliness: 10, reconciliation: 25 };
const LABEL: Record<string, string> = { completeness: "Đầy đủ", plausibility: "Hợp lý", traceability: "Truy xuất", timeliness: "Kịp thời", reconciliation: "Đối soát" };

export default function QualityPage() {
  return (
    <Shell eyebrow="Bước 2 · Chấm chất lượng" needsPeriod title="Chất lượng dữ liệu" sub="Hàng đợi ngoại lệ và Data Quality Index (dqi_v1). Ngoại lệ nghiêm trọng chặn tính toán cho tới khi được xử lý kèm lý do; không bản ghi nghi ngờ nào tự được cho qua.">
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { period, tick, refresh } = useApp();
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
          <span className="text-[13px] text-muted">Kỳ {monthLabel(q.period)}</span>
          <span className="flex items-center gap-2"><StateBadge s={q.state} /> {q.blockers > 0 && <b className="text-bad">{q.blockers} ngoại lệ chặn tính toán</b>}</span>
        </div>
        {q.state === "DATA_READY" ? <Link href="/reports" className="rounded-[10px] bg-brand px-4 py-2.5 font-semibold !text-white no-underline">Sang bước tính phát thải →</Link>
          : <span className="text-[14px] text-muted">Xử lý các ngoại lệ “Nghiêm trọng” bên dưới để mở bước tính.</span>}
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Card className="flex flex-col gap-3 !p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 text-[17px] font-bold">DQI xem trước</h2>
            <DqiBadge dqi={dqi} />
          </div>
          {!dqi?.dqi ? <p className="m-0 text-[14px] text-muted">Chưa tính được: cần ít nhất một xe có số liệu nhiên liệu/điện và hệ số hợp lệ.</p> : (
            <>
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {Object.keys(WEIGHTS).map((k) => (
                  <li key={k} className="grid grid-cols-[minmax(84px,110px)_minmax(0,1fr)_44px] items-center gap-3 text-[14px]">
                    <span>{LABEL[k]} <span className="text-[12px] text-muted">×{WEIGHTS[k]}</span></span>
                    <span className="h-2.5 rounded-full bg-brand-soft"><span className="block h-full rounded-full bg-leaf" style={{ width: `${dqi.components[k]}%` }} /></span>
                    <b className="text-right tabular-nums">{vn(dqi.components[k])}</b>
                  </li>
                ))}
              </ul>
              <p className="m-0 text-[12.5px] leading-relaxed text-muted">
                DQI = 0,25·Đầy đủ + 0,20·Hợp lý + 0,20·Truy xuất + 0,10·Kịp thời + 0,25·Đối soát, mỗi thành phần có trọng số theo kgCO2e. Từ 80: phát hành bình thường; 60–79: kèm cảnh báo; dưới 60: Owner phải ghi lý do. Trọng số và ngưỡng là đề xuất chờ Product Owner duyệt (D-12).
              </p>
            </>
          )}
        </Card>
        <Card className="flex flex-col gap-3 !p-5">
          <h2 className="m-0 text-[17px] font-bold">Bản ghi hoạt động theo xe</h2>
          <Table head={["Xe", "Cấp", "Lượng", "km", "Mức tiêu hao", "Dải loại xe"]}>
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
          <h2 className="m-0 text-[18px] font-bold">Hàng đợi ngoại lệ</h2>
          <div className="inline-flex rounded-full border border-line bg-white p-0.5 text-[13px] font-semibold">
            {(["open", "all"] as const).map((k) => (
              <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k} className={cx("rounded-full px-3 py-1.5", filter === k ? "bg-brand text-white" : "")}>
                {k === "open" ? `Đang mở (${q.exceptions.filter((e: any) => e.status === "OPEN").length})` : `Tất cả (${q.exceptions.length})`}
              </button>
            ))}
          </div>
        </div>
        {list.length === 0 && <Notice tone="ok">Không còn ngoại lệ đang mở.</Notice>}
        {list.map((e: any) => <ExceptionCard key={e.id} e={e} onDone={refresh} />)}
      </section>
    </>
  );
}

function ExceptionCard({ e, onDone }: { e: any; onDone: () => void }) {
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
        <b>{e.rule}</b>
        <span className="text-[14px] text-muted">· {e.target}</span>
        <span className="ml-auto"><StateBadge s={e.status} /></span>
      </div>
      <p className="m-0 text-[14px] leading-relaxed">{e.message}</p>
      {e.status === "RESOLVED" && <p className="m-0 text-[13px] text-muted">Đã xử lý: {ACTION[e.resolution] ?? e.resolution}. Lý do: {e.reason}</p>}
      {e.status === "OPEN" && e.actions.length > 0 && (
        <form onSubmit={resolve} className="flex flex-wrap items-center gap-2">
          <select value={action} onChange={(x) => setAction(x.target.value)} className={cx(inputCls, "!w-auto max-w-full")} aria-label="Cách xử lý">
            {e.actions.map((a: string) => <option key={a} value={a}>{ACTION[a] ?? a}</option>)}
          </select>
          <input value={reason} onChange={(x) => setReason(x.target.value)} className={cx(inputCls, "min-w-0 flex-[1_1_220px]")} placeholder="Lý do (bắt buộc, ghi vào nhật ký audit)" aria-label="Lý do" />
          <Button type="submit" busy={busy} disabled={reason.trim().length < 5}>Xử lý</Button>
          {err && <span className="w-full text-[13px] font-semibold text-bad">{err}</span>}
        </form>
      )}
      {e.status === "OPEN" && e.actions.length === 0 && e.severity === "HIGH" && <p className="m-0 text-[13px] text-muted">Cần sửa dữ liệu nguồn hoặc cấu hình hệ số; không có cách cho qua.</p>}
    </Card>
  );
}
