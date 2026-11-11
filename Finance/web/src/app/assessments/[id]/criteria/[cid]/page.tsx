"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useParams } from "next/navigation";
import { useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, ErrorNote, GainChip, LevelBadge, Loading, Notice, PageHeader, StatusBadge } from "@/components/ui";
import { uploadFile } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { errorText, fmtDate, fmtDateTime, useI18n } from "@/lib/i18n";

export default function CriterionPage() {
  return (
    <AppShell roles={["business"]}>
      <Inner />
    </AppShell>
  );
}

function Inner() {
  const { id, cid } = useParams<{ id: string; cid: string }>();
  const { tr, pick } = useI18n();
  const { data: a, error, reload } = useApi<any>(`/assessments/${id}`);
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (error) return <ErrorNote error={errorText(error, tr)} />;
  if (!a) return <Loading />;
  const c = a.criteria.find((x: any) => x.id === Number(cid));
  if (!c) return <ErrorNote error={tr("Không tìm thấy tiêu chí.", "Criterion not found.")} />;
  const r = a.results[cid];
  const review = a.reviews[cid];
  const docs = a.documents.filter((d: any) => !d.superseded && d.criteria.includes(c.id));
  const locked = a.locked.includes(c.id);
  const gain = a.summary?.gains?.[cid];

  async function onFiles(files: File[]) {
    setBusy(true);
    setMsg(null);
    try {
      for (const f of files) {
        const res = await uploadFile(a.id, f, { criterion_id: String(c.id), kind: "evidence" }, () => {});
        if (res.rejected?.length) throw new Error(res.rejected[0].reason);
      }
      setMsg({ tone: "ok", text: tr("Đã tải bổ sung. Chạy kiểm tra cơ bản (miễn phí) để cập nhật “Đủ/Thiếu”, hoặc kiểm tra chuyên sâu để chấm lại.", "Uploaded. Run the free basic check to refresh, or the deep check to re-score.") });
      reload();
    } catch (e: any) {
      setMsg({ tone: "bad", text: e?.message === "duplicate" ? tr("Tệp này đã có.", "This file already exists.") : errorText(e, tr) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Link href={`/assessments/${id}/results`} className="text-[14px] font-semibold">← {tr("Về kết quả", "Back to results")}</Link>
      <PageHeader title={pick(c.title)} sub={`${c.code} · ${c.grp} · ${c.kind === "mandatory" ? tr("Bắt buộc", "Mandatory") : tr("Tự nguyện", "Voluntary")}${c.legal_basis ? ` · ${tr("Căn cứ", "Basis")}: ${c.legal_basis}` : ""}`} />
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge status={r?.status ?? (a.basic_result?.items?.[cid] === "enough" ? "enough" : "missing")} />
          {r && <LevelBadge level={r.level} />}
          {r?.source === "ai" && <Badge tone="info">{tr("Đề xuất tự động", "Automated proposal")}</Badge>}
          {r?.source === "human" && <Badge tone="ok" icon="shield">{tr("Chuyên viên đã kiểm tra", "Checked by a verifier")}</Badge>}
          {gain ? <GainChip gain={gain} /> : null}
        </div>
        {r ? (
          <dl className="m-0 grid gap-4 text-[15px] md:grid-cols-[180px_1fr]">
            <dt className="font-semibold text-muted">{tr("Lý do", "Reason")}</dt><dd className="m-0 leading-relaxed">{pick(r.reason)}</dd>
            <dt className="font-semibold text-muted">{tr("Bằng chứng", "Evidence")}</dt>
            <dd className="m-0 flex flex-col gap-2">
              {r.evidence.length === 0 ? "—" : r.evidence.map((e: any, i: number) => (
                <blockquote key={i} className="m-0 rounded-[10px] border-l-4 border-brand bg-page px-4 py-2 text-[14px]">
                  <a href={`/api/documents/${e.doc_id}/file${e.page ? `#page=${e.page}` : ""}`} target="_blank" rel="noreferrer" className="font-semibold">{e.filename}{e.page ? `, ${tr("trang", "page")} ${e.page}` : ""}</a>
                  {e.excerpt && <p className="m-0 mt-1 italic text-muted">“{e.excerpt}”</p>}
                </blockquote>
              ))}
            </dd>
            <dt className="font-semibold text-muted">{tr("Trường đọc được", "Extracted fields")}</dt>
            <dd className="m-0 text-[14px]">
              {r.fields && Object.keys(r.fields).length ? (
                <ul className="m-0 flex list-none flex-col gap-1 p-0">
                  {r.fields.doc_number && <li>{tr("Số văn bản", "Document no.")}: <b>{r.fields.doc_number}</b></li>}
                  {r.fields.issue_date && <li>{tr("Ngày cấp", "Issued")}: <b>{fmtDate(r.fields.issue_date)}</b></li>}
                  {r.fields.expiry_date && <li>{tr("Hiệu lực đến", "Valid until")}: <b>{fmtDate(r.fields.expiry_date)}</b></li>}
                  {r.fields.issuer && <li>{tr("Cơ quan cấp", "Issuer")}: <b>{r.fields.issuer}</b></li>}
                  {r.fields.tax_codes?.length > 0 && <li>{tr("Mã số thuế", "Tax code")}: <b>{r.fields.tax_codes.join(", ")}</b></li>}
                  {r.fields.expiring_soon && <li className="font-semibold text-warn">{tr("Sắp hết hạn trong 90 ngày", "Expires within 90 days")}</li>}
                </ul>
              ) : "—"}
              <p className="m-0 mt-1 text-[12px] text-muted">{tr("Hãy so các giá trị với tài liệu gốc. Nếu đọc sai, tải bản rõ hơn hoặc PDF có lớp chữ.", "Compare these with the original. If misread, upload a clearer copy or a text PDF.")}</p>
            </dd>
            <dt className="font-semibold text-muted">{tr("Độ tin cậy", "Confidence")}</dt><dd className="m-0">{Math.round(r.confidence * 100)}% · {fmtDateTime(r.updated_at)}</dd>
          </dl>
        ) : <p className="m-0 text-[15px] text-muted">{tr("Chưa có kết quả chuyên sâu cho tiêu chí này.", "No deep result for this criterion yet.")}</p>}
        {review && (
          <Notice tone={review.verdict === "confirm" ? "ok" : review.verdict === "supplement" ? "warn" : "bad"} title={tr("Chuyên viên thẩm tra", "Verifier")}>
            {{ confirm: tr("Xác nhận", "Confirmed"), supplement: tr("Yêu cầu bổ sung", "Supplement requested"), reject: tr("Không xác nhận", "Not confirmed") }[review.verdict as string]}{review.reason ? `: ${review.reason}` : ""}
          </Notice>
        )}
      </Card>
      <Card className="flex flex-col gap-3">
        <h2 className="m-0 text-[18px] font-semibold">{tr("Tài liệu chấp nhận", "Accepted evidence")}</h2>
        <p className="m-0 text-[15px]">{pick(c.evidence) || "—"}</p>
        <h3 className="m-0 mt-2 text-[15px] font-semibold">{tr("Tài liệu đang gắn", "Attached documents")}</h3>
        {docs.length === 0 ? <p className="m-0 text-[14px] text-muted">{tr("Chưa có.", "None.")}</p> : docs.map((d: any) => (
          <a key={d.id} href={`/api/documents/${d.id}/file`} target="_blank" rel="noreferrer" className="text-[14px] font-semibold">{d.filename}</a>
        ))}
        <input ref={input} type="file" multiple className="hidden" accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx,.zip" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) onFiles(f); }} />
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button busy={busy} disabled={locked} onClick={() => input.current?.click()}>{tr("Tải bổ sung tại đây", "Upload here")}</Button>
          <Link href={`/assessments/${id}/upload`} className="self-center text-[14px] font-semibold">{tr("Mở trang tải tài liệu", "Open documents page")}</Link>
        </div>
        {locked && <p className="m-0 text-[13px] text-warn">{tr("Tiêu chí đang được thẩm tra nên tạm khoá.", "Locked while under verification.")}</p>}
      </Card>
    </>
  );
}
