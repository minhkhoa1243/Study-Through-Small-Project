"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, Empty, inputCls, INDUSTRY, Loading, Notice, PageHeader, SIZE } from "@/components/ui";
import { useApi } from "@/lib/hooks";
import { fmtDate, useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";

export default function Banks() {
  return (
    <AppShell roles={["business"]}>
      <Inner />
    </AppShell>
  );
}

const PTYPE: Record<string, [string, string]> = { loan: ["Vay vốn", "Loan"], investment: ["Vay đầu tư", "Investment loan"], trade_finance: ["Tài trợ thương mại", "Trade finance"] };

function Inner() {
  const { tr } = useI18n();
  const { me } = useSession();
  const { data } = useApi<any[]>("/banks");
  const [industry, setIndustry] = useState("");
  const [size, setSize] = useState("");
  const [ptype, setPtype] = useState("");
  const [onlyMatch, setOnlyMatch] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!data) return <Loading />;
  const rows = data.filter((b) => (!industry || !b.industries.length || b.industries.includes(industry)) && (!size || !b.sizes.length || b.sizes.includes(size)) && (!ptype || b.product_type === ptype) && (!onlyMatch || b.match));
  return (
    <>
      <PageHeader title={tr("Danh bạ ngân hàng và tín dụng xanh", "Bank and green credit directory")} sub={tr("Thông tin để tham khảo. Bạn tự liên hệ ngân hàng; nền tảng không nộp hồ sơ thay.", "For reference only. You contact the bank yourself; the platform never applies on your behalf.")} />
      {data.some((b) => b.sample) && <Notice tone="warn">{tr("Danh bạ đang chứa dữ liệu mẫu để minh hoạ (tên ngân hàng hư cấu). Đội vận hành sẽ thay bằng thông tin đã công bố của từng ngân hàng.", "The directory currently holds illustrative sample entries (fictional banks). Operators will replace them with published bank information.")}</Notice>}
      <Card className="flex flex-wrap items-end gap-4 !p-5">
        <label className="flex flex-col gap-1 text-[14px] font-semibold">{tr("Ngành", "Industry")}
          <select value={industry} onChange={(e) => setIndustry(e.target.value)} className={inputCls + " max-w-56 font-normal"}><option value="">{tr("Tất cả", "All")}</option>{Object.entries(INDUSTRY).map(([k, v]) => <option key={k} value={k}>{tr(...v)}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1 text-[14px] font-semibold">{tr("Quy mô", "Size")}
          <select value={size} onChange={(e) => setSize(e.target.value)} className={inputCls + " max-w-56 font-normal"}><option value="">{tr("Tất cả", "All")}</option>{Object.entries(SIZE).map(([k, v]) => <option key={k} value={k}>{tr(...v)}</option>)}</select>
        </label>
        <label className="flex flex-col gap-1 text-[14px] font-semibold">{tr("Loại sản phẩm", "Product type")}
          <select value={ptype} onChange={(e) => setPtype(e.target.value)} className={inputCls + " max-w-56 font-normal"}><option value="">{tr("Tất cả", "All")}</option>{Object.entries(PTYPE).map(([k, v]) => <option key={k} value={k}>{tr(...v)}</option>)}</select>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-[14px] font-semibold"><input type="checkbox" checked={onlyMatch} onChange={(e) => setOnlyMatch(e.target.checked)} />{tr("Chỉ gói phù hợp với tôi", "Only products that fit me")}</label>
      </Card>
      {rows.length === 0 ? <Empty>{tr("Không có gói nào khớp bộ lọc.", "No product matches the filters.")}</Empty> : (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map((b) => (
            <Card key={b.id} className="flex flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><p className="m-0 text-[13px] font-semibold text-muted">{b.bank}</p><h2 className="m-0 text-[17px] font-semibold">{b.product}</h2></div>
                <div className="flex flex-wrap gap-2">
                  {b.match && <Badge tone="ok" icon="check">{tr("Có vẻ phù hợp", "Looks relevant")}</Badge>}
                  {b.needs_review && <Badge tone="warn" icon="alert">{tr("Cần kiểm tra lại", "Needs re-check")}</Badge>}
                </div>
              </div>
              <p className="m-0 text-[14px]"><b>{tr("Đối tượng", "Target")}:</b> {b.target || "—"}</p>
              <p className="m-0 text-[14px]"><b>{tr("Điều kiện đã công bố", "Published conditions")}:</b> {b.conditions || "—"}</p>
              <p className="m-0 text-[13px] text-muted">{tr(...(PTYPE[b.product_type] ?? [b.product_type, b.product_type]))} · {tr("Nguồn", "Source")}: {b.source || "—"} · {tr("Cập nhật", "Updated")} {fmtDate(b.reviewed_at)}</p>
              <div className="mt-auto flex flex-wrap gap-3">
                {b.url ? <a href={b.url} target="_blank" rel="noreferrer" className="self-center text-[14px] font-semibold">{tr("Trang chính thức", "Official page")} ↗</a> : <span className="self-center text-[13px] text-muted">{tr("Chưa có đường dẫn chính thức", "No official link yet")}</span>}
                <Button variant="secondary" className="!min-h-10" onClick={() => { navigator.clipboard.writeText(`${location.origin}/lookup`); setCopied(true); }}>{copied ? tr("Đã sao chép", "Copied") : tr("Sao chép đường dẫn tra cứu mã", "Copy lookup link")}</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <p className="m-0 text-[13px] text-muted">{tr(`Đánh dấu “phù hợp” dựa trên ngành và quy mô của ${me?.company?.name ?? "doanh nghiệp"}; không phải cam kết của ngân hàng. Mục quá 90 ngày chưa rà soát mang nhãn “Cần kiểm tra lại”.`, `“Relevant” is based on your industry and size; it is not a bank commitment. Entries not reviewed for 90 days are flagged.`)}</p>
    </>
  );
}
