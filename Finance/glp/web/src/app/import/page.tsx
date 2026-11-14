"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useRef, useState } from "react";
import { cx, inputCls } from "@/components/ui";
import { StateBadge, Table } from "@/components/bits";
import { Shell } from "@/components/Shell";
import { Button, Card, Loading, Notice } from "@/components/ui";
import { api, download, errorText } from "@/lib/api";
import { useApp } from "@/lib/app";
import { dt, short } from "@/lib/fmt";
import { useApi } from "@/lib/hooks";

const ORDER = ["vehicles", "trips", "shipments", "fuel", "electricity", "gps_points", "subcontracted_transport"];

export default function ImportPage() {
  return (
    <Shell eyebrow="Bước 1 · Nhập dữ liệu" title="Nhập dữ liệu" sub="Bảy template CSV/XLSX. Nhập theo thứ tự: xe → chuyến → vận đơn → nhiên liệu → điện; GPS và vận chuyển thuê ngoài là tùy chọn. Mỗi tệp được kiểm định dạng, quét, lưu bản gốc theo SHA-256; dòng lỗi được báo theo số dòng.">
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { tick, refresh, me } = useApp();
  const { data: meta } = useApi<any>("/meta");
  const { data: jobs } = useApi<any[]>("/imports", [tick]);
  const [revert, setRevert] = useState<{ id: number; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  if (!meta || !jobs) return <Loading />;
  async function doRevert(e: React.FormEvent) {
    e.preventDefault();
    if (!revert) return;
    setBusy(true);
    setMsg(null);
    try {
      const r: any = await api(`/imports/${revert.id}/revert`, { json: { reason: revert.reason } });
      setMsg({ tone: "ok", text: `Đã hoàn tác lần nhập #${r.id}: xóa ${r.counts?.reverted ?? 0} bản ghi. Kỳ bị ảnh hưởng cần tính lại; báo cáo cũ giữ nguyên snapshot.` });
      setRevert(null);
      refresh();
    } catch (x) {
      setMsg({ tone: "bad", text: errorText(x) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {ORDER.map((name, i) => <TemplateCard key={name} n={i + 1} name={name} t={meta.templates[name]} last={jobs.find((j) => j.template === name)} onDone={refresh} />)}
      </div>
      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[18px] font-bold">Lịch sử nhập</h2>
        <p className="m-0 text-[13px] text-muted">Nhập nhầm tệp thì bấm <b>Hoàn tác</b>: bản ghi của lần nhập đó bị xóa, tệp gốc và lịch sử vẫn giữ để truy vết.</p>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        {revert && (
          <form onSubmit={doRevert} className="flex flex-wrap items-center gap-2 rounded-[10px] bg-page p-3">
            <b className="text-[14px]">Hoàn tác lần nhập #{revert.id}</b>
            <input autoFocus value={revert.reason} onChange={(e) => setRevert({ ...revert, reason: e.target.value })} className={cx(inputCls, "min-w-[200px] flex-1")}
              placeholder="Lý do (bắt buộc, ghi vào nhật ký audit)" aria-label="Lý do hoàn tác" />
            <Button type="submit" variant="danger" busy={busy} disabled={revert.reason.trim().length < 5}>Hoàn tác</Button>
            <Button variant="secondary" onClick={() => setRevert(null)}>Hủy</Button>
          </form>
        )}
        {jobs.length === 0 ? <p className="m-0 text-[14px] text-muted">Chưa có tệp nào.</p> : (
          <Table head={["#", "Template", "Tệp", "Trạng thái", "Dòng", "Ghi", "Lỗi", "SHA-256", "Lúc", ""]}>
            {jobs.map((j) => (
              <tr key={j.id}>
                <td>{j.id}</td><td>{j.template}</td><td className="max-w-[200px] truncate">{j.filename}</td><td><StateBadge s={j.status} /></td>
                <td>{j.counts?.rows ?? "—"}</td><td>{j.counts?.created ?? 0}</td><td className={j.error_count ? "font-semibold text-bad" : ""}>{j.error_count}</td>
                <td className="font-mono text-[12px]">{short(j.file_hash)}</td><td className="whitespace-nowrap">{dt(j.created_at)}</td>
                <td className="whitespace-nowrap">
                  <span className="flex gap-3">
                    {j.error_count > 0 && <button className="text-[13px] font-semibold text-brand underline" onClick={() => download(`/imports/${j.id}/errors.csv`, "loi.csv")}>Tải báo lỗi</button>}
                    {me?.role !== "VIEWER" && (j.status === "COMPLETED" || j.status === "COMPLETED_WITH_WARNINGS") && (
                      <button className="inline-flex items-center gap-1 text-[13px] font-semibold text-bad underline" onClick={() => setRevert({ id: j.id, reason: "" })}>Hoàn tác</button>
                    )}
                  </span>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}

function TemplateCard({ n, name, t, last, onDone }: { n: number; name: string; t: any; last?: any; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState("");
  async function upload(file?: File) {
    if (!file) return;
    setBusy(true);
    setErr("");
    setRes(null);
    const form = new FormData();
    form.append("template", name);
    form.append("file", file, file.name);
    try {
      setRes(await api("/imports", { form }));
      onDone();
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const shown = res ?? null;
  return (
    <Card className="flex flex-col gap-3 !p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <span className="text-[13px] font-semibold text-muted">{n <= 5 ? `Bước ${n}` : "Tùy chọn"}</span>
          <b className="text-[16px]">{t.title}</b>
          <span className="break-all font-mono text-[12.5px] text-muted">{name}.csv</span>
        </div>
        {last && <StateBadge s={last.status} />}
      </div>
      <div className="flex flex-col gap-1.5 text-[13px]">
        <Cols label="Cột bắt buộc" cols={t.required} strong />
        {t.optional.length > 0 && <Cols label="Tùy chọn" cols={t.optional} />}
      </div>
      <p className="m-0 flex-1 text-[13px] leading-relaxed text-muted">{t.notes}</p>
      <div className="flex flex-wrap gap-2">
        <Button busy={busy} onClick={() => input.current?.click()}>Chọn tệp</Button>
        <Button variant="ghost" onClick={() => download(`/templates/${name}.csv`, `${name}.csv`)}>Tải template</Button>
        <input ref={input} type="file" hidden accept=".csv,.xlsx" onChange={(e) => (upload(e.target.files?.[0]), (e.target.value = ""))} />
      </div>
      {err && <Notice tone="bad">{err}</Notice>}
      {shown && (
        <Notice tone={shown.status === "COMPLETED" ? "ok" : shown.status === "FAILED" ? "bad" : "warn"}
          title={shown.reused ? "Tệp này đã được nhập trước đó: không ghi trùng." : `${shown.counts?.created ?? 0} dòng được ghi, ${shown.error_count} dòng lỗi`}>
          {shown.errors.slice(0, 6).map((e: any, i: number) => <div key={i}>Dòng {e.row}: {e.message}</div>)}
          {shown.error_count > 6 && <div>… và {shown.error_count - 6} dòng khác (tải báo lỗi ở bảng dưới).</div>}
        </Notice>
      )}
    </Card>
  );
}

function Cols({ label, cols, strong }: { label: string; cols: string[]; strong?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline gap-1">
      <b className="mr-1">{label}:</b>
      {cols.map((c) => <code key={c} className={cx("break-all rounded px-1.5 py-0.5 font-mono text-[12px]", strong ? "bg-brand-soft text-brand-dark" : "bg-page text-ink")}>{c}</code>)}
    </div>
  );
}
