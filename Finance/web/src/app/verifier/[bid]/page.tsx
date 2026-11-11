"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, cx, ErrorNote, INDUSTRY, inputCls, LevelBadge, Loading, Modal, Notice, PageHeader, SIZE, StatusBadge } from "@/components/ui";
import { api, apiBlob, openBlob } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { errorText, fmtDate, useI18n } from "@/lib/i18n";

export default function Workbench() {
  return (
    <AppShell roles={["verifier"]} wide>
      <Inner />
    </AppShell>
  );
}

const VERDICTS: [string, string, string, string][] = [
  ["confirm", "Xác nhận", "Confirm", "pass"],
  ["supplement", "Yêu cầu bổ sung", "Request supplement", "missing"],
  ["reject", "Không xác nhận", "Do not confirm", "fail"],
];

function Inner() {
  const { bid } = useParams<{ bid: string }>();
  const { tr, pick } = useI18n();
  const { data: b, error, reload } = useApi<any>(`/verifier/bookings/${bid}`);
  const [cur, setCur] = useState<number | null>(null);
  const [doc, setDoc] = useState<{ id: number; page?: number; excerpt?: string } | null>(null);
  const [verdict, setVerdict] = useState("confirm");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [signOpen, setSignOpen] = useState(false);
  const [commit, setCommit] = useState(false);

  useEffect(() => {
    if (b?.criteria?.length && cur === null) setCur(b.criteria[0].id);
  }, [b, cur]);
  useEffect(() => {
    if (!b || cur === null || !b.criteria) return;
    const r = b.reviews[cur];
    setVerdict(r?.verdict ?? "confirm");
    setReason(r?.reason ?? "");
    const ev = b.results[cur]?.evidence?.[0];
    const first = b.documents.find((d: any) => d.criteria.includes(cur));
    setDoc(ev?.doc_id ? { id: ev.doc_id, page: ev.page, excerpt: ev.excerpt } : first ? { id: first.id } : null);
    setErr("");
  }, [cur, b]);

  if (error) return <ErrorNote error={errorText(error, tr)} />;
  if (!b) return <Loading />;

  const head = (
    <PageHeader title={b.company.name} sub={`${b.period} · ${tr("MST", "Tax code")} ${b.company.tax_code} · ${tr(...(INDUSTRY[b.company.industry] ?? ["", ""]))} · ${tr(...(SIZE[b.company.size_group] ?? ["", ""]))} · ${tr("hẹn", "appointment")} ${fmtDate(b.appointment)}`}
      actions={<Link href="/verifier" className="self-center text-[14px] font-semibold">← {tr("Danh sách", "List")}</Link>} />
  );

  if (b.needs_conflict_declaration) {
    return (
      <>
        {head}
        <Card className="flex max-w-2xl flex-col gap-4">
          <h2 className="m-0 text-[18px] font-semibold">{tr("Khai báo xung đột lợi ích", "Conflict of interest declaration")}</h2>
          <p className="m-0 text-[15px] leading-relaxed">{tr(`Trước khi xem hồ sơ, hãy xác nhận bạn không có quan hệ lợi ích (sở hữu, làm việc, họ hàng, tư vấn có thù lao) với ${b.company.name}. Nếu có, hệ thống huỷ lịch và hoàn đủ phí cho doanh nghiệp.`, `Before viewing the dossier, confirm you have no interest (ownership, employment, family, paid advisory) in ${b.company.name}. If you do, the booking is cancelled and fully refunded.`)}</p>
          {err && <Notice tone="bad">{err}</Notice>}
          <div className="flex flex-wrap gap-3">
            <Button busy={busy === "c"} onClick={async () => { setBusy("c"); try { await api(`/verifier/bookings/${bid}/conflict`, { json: { no_conflict: true } }); reload(); } catch (e) { setErr(errorText(e, tr)); } finally { setBusy(""); } }}>{tr("Tôi không có quan hệ lợi ích", "I have no conflict of interest")}</Button>
            <Button variant="danger" onClick={async () => { if (confirm(tr("Xác nhận có quan hệ lợi ích? Lịch sẽ bị huỷ.", "Confirm a conflict? The booking will be cancelled."))) { await api(`/verifier/bookings/${bid}/conflict`, { json: { no_conflict: false } }); window.location.href = "/verifier"; } }}>{tr("Tôi có quan hệ lợi ích", "I have a conflict")}</Button>
          </div>
        </Card>
      </>
    );
  }

  const crit = b.criteria as any[];
  const done = crit.filter((c) => b.reviews[c.id]).length;
  const supplements = crit.filter((c) => b.reviews[c.id]?.verdict === "supplement").length;
  const editable = b.status === "in_progress";
  const c = crit.find((x) => x.id === cur);
  const r = c ? b.results[c.id] : null;
  const docsFor = c ? b.documents.filter((d: any) => d.criteria.includes(c.id)) : [];

  async function saveReview(next: boolean) {
    setBusy("save");
    setErr("");
    try {
      await api(`/verifier/bookings/${bid}/reviews/${cur}`, { method: "PUT", json: { verdict, reason } });
      const fresh = await reload();
      if (next && fresh) {
        const nxt = fresh.criteria.find((x: any) => !fresh.reviews[x.id]);
        if (nxt) setCur(nxt.id);
      }
    } catch (e) {
      setErr(errorText(e, tr));
    } finally {
      setBusy("");
    }
  }
  async function act(path: string, body?: any) {
    setBusy(path);
    setErr("");
    try {
      await api(`/verifier/bookings/${bid}/${path}`, { json: body ?? {} });
      setSignOpen(false);
      reload();
    } catch (e) {
      setErr(errorText(e, tr));
    } finally {
      setBusy("");
    }
  }

  return (
    <>
      {head}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-line bg-white px-5 py-3">
        <span className="text-[15px]"><b>{done}/{crit.length}</b> {tr("mục đã có kết quả", "items reviewed")}{supplements ? ` · ${supplements} ${tr("yêu cầu bổ sung", "supplement requests")}` : ""} · {b.scope === "all" ? tr("toàn bộ hồ sơ", "whole dossier") : tr("các mục tự khai", "self-declared items")} · {b.mode === "onsite" ? tr("tại cơ sở", "on-site") : tr("trên hồ sơ", "desk review")}</span>
        <div className="flex flex-wrap gap-3">
          {b.status === "completed" ? (
            <Button variant="secondary" onClick={async () => openBlob(await apiBlob(`/bookings/${bid}/report.pdf`))}>{tr("Xem biên bản", "View report")}</Button>
          ) : b.status === "needs_supplement" ? <Badge tone="warn">{tr("Đang chờ doanh nghiệp bổ sung", "Waiting for supplements")}</Badge> : (
            <>
              <Button variant="secondary" disabled={!supplements} busy={busy === "return"} onClick={() => act("return")}>{tr("Trả hồ sơ để bổ sung", "Return for supplements")}</Button>
              <Button disabled={done < crit.length || supplements > 0} onClick={() => setSignOpen(true)}>{tr("Ký biên bản", "Sign report")}</Button>
            </>
          )}
        </div>
      </div>
      {err && <Notice tone="bad">{err}</Notice>}
      <div className="grid items-start gap-5 xl:grid-cols-[380px_1fr]">
        <Card className="flex max-h-[calc(100vh-200px)] flex-col gap-1 overflow-auto !p-3" aria-label={tr("Danh sách tiêu chí", "Criteria")}>
          {crit.map((x) => {
            const rv = b.reviews[x.id];
            return (
              <button key={x.id} onClick={() => setCur(x.id)} aria-current={cur === x.id}
                className={cx("flex flex-col gap-1 rounded-[10px] border p-3 text-left", cur === x.id ? "border-brand bg-brand-soft" : "border-transparent hover:bg-page")}>
                <span className="text-[14px] font-semibold">{x.code} · {pick(x.title)}</span>
                <span className="flex flex-wrap gap-1.5">
                  <StatusBadge status={b.results[x.id]?.status ?? "missing"} />
                  {rv && <Badge tone={rv.verdict === "confirm" ? "ok" : rv.verdict === "reject" ? "bad" : "warn"} icon="shield">{tr(...(VERDICTS.find((v) => v[0] === rv.verdict)!.slice(1, 3) as [string, string]))}</Badge>}
                </span>
              </button>
            );
          })}
        </Card>
        {c && (
          <div className="flex min-w-0 flex-col gap-4">
            <Card className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="m-0 text-[18px] font-semibold">{pick(c.title)}</h2>
                <span className="text-[13px] text-muted">{c.grp} · {c.kind === "mandatory" ? tr("Bắt buộc", "Mandatory") : tr("Tự nguyện", "Voluntary")}{c.legal_basis ? ` · ${c.legal_basis}` : ""}</span>
              </div>
              <p className="m-0 text-[14px]"><b>{tr("Tài liệu chấp nhận", "Accepted evidence")}:</b> {pick(c.evidence) || "—"}</p>
              {r && (
                <div className="rounded-[10px] bg-page p-3 text-[14px]">
                  <p className="m-0 mb-1 flex flex-wrap items-center gap-2"><b>{tr("Đề xuất tự động", "Automated proposal")}</b> <StatusBadge status={r.status} /> <LevelBadge level={r.level} /> <span className="text-muted">{Math.round(r.confidence * 100)}%</span></p>
                  <p className="m-0">{pick(r.reason)}</p>
                  {r.fields?.doc_number && <p className="m-0 mt-1 text-muted">{tr("Số", "No.")} {r.fields.doc_number} · {tr("cấp", "issued")} {fmtDate(r.fields.issue_date)} · {tr("hạn", "valid to")} {fmtDate(r.fields.expiry_date)} · {tr("MST", "tax")} {(r.fields.tax_codes ?? []).join(", ") || "—"}</p>}
                </div>
              )}
              {editable ? (
                <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
                  <legend className="mb-2 text-[14px] font-semibold">{tr("Kết luận của bạn", "Your verdict")}</legend>
                  <div className="flex flex-wrap gap-2">
                    {VERDICTS.map(([k, vi, en]) => (
                      <label key={k} className={cx("flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border-2 px-3 text-[14px] font-semibold", verdict === k ? (k === "confirm" ? "border-brand bg-brand-soft text-brand" : k === "reject" ? "border-bad bg-bad-soft text-bad" : "border-warn bg-warn-soft text-warn") : "border-line")}>
                        <input type="radio" name="verdict" checked={verdict === k} onChange={() => setVerdict(k)} />{tr(vi, en)}
                      </label>
                    ))}
                  </div>
                  <label className="flex flex-col gap-1.5 text-[14px]">
                    <span className="font-semibold">{tr("Lý do", "Reason")} {verdict !== "confirm" && <span className="text-bad">*</span>}</span>
                    <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} className={inputCls + " py-2"} placeholder={verdict === "confirm" ? tr("Không bắt buộc. Ví dụ: đã đối chiếu bản gốc và tra cứu với cơ quan cấp.", "Optional. e.g. checked the original and with the issuing agency.") : tr("Bắt buộc: ghi rõ cần gì hoặc vì sao không xác nhận.", "Required: say what is needed or why.")} />
                  </label>
                  <div className="flex flex-wrap gap-3">
                    <Button busy={busy === "save"} onClick={() => saveReview(true)}>{tr("Lưu và sang mục tiếp", "Save and next")}</Button>
                    <Button variant="secondary" busy={busy === "save"} onClick={() => saveReview(false)}>{tr("Lưu", "Save")}</Button>
                  </div>
                </fieldset>
              ) : b.reviews[c.id] && <Notice>{tr("Kết luận", "Verdict")}: <b>{tr(...(VERDICTS.find((v) => v[0] === b.reviews[c.id].verdict)!.slice(1, 3) as [string, string]))}</b>{b.reviews[c.id].reason ? ` — ${b.reviews[c.id].reason}` : ""}</Notice>}
            </Card>
            <Card className="flex flex-col gap-3 !p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[14px] font-semibold">{tr("Tài liệu gốc", "Original document")}:</span>
                {docsFor.length === 0 ? <span className="text-[14px] text-muted">{tr("Không có tài liệu gắn với tiêu chí này.", "No document attached.")}</span> : docsFor.map((d: any) => (
                  <button key={d.id} onClick={() => setDoc({ id: d.id, page: r?.evidence?.find((e: any) => e.doc_id === d.id)?.page, excerpt: r?.evidence?.find((e: any) => e.doc_id === d.id)?.excerpt })}
                    className={cx("rounded-full border px-3 py-1 text-[13px] font-semibold", doc?.id === d.id ? "border-brand bg-brand text-white" : "border-line")}>{d.filename}</button>
                ))}
              </div>
              {doc?.excerpt && <p className="m-0 rounded-[10px] border-l-4 border-warn bg-warn-soft px-3 py-2 text-[14px]"><b>{tr("Vùng bằng chứng", "Evidence region")}{doc.page ? `, ${tr("trang", "page")} ${doc.page}` : ""}:</b> “{doc.excerpt}”</p>}
              {doc && <iframe key={`${doc.id}-${doc.page}`} title={tr("Tài liệu gốc", "Original document")} src={`/api/documents/${doc.id}/file#page=${doc.page ?? 1}`} className="h-[70vh] w-full rounded-[10px] border border-line bg-page" />}
            </Card>
          </div>
        )}
      </div>
      <Modal open={signOpen} onClose={() => setSignOpen(false)} title={tr("Ký biên bản thẩm tra", "Sign the verification report")}>
        <div className="flex flex-col gap-4">
          <p className="m-0 text-[14px]">{tr(`Bạn đã xác nhận ${crit.filter((x) => b.reviews[x.id]?.verdict === "confirm").length} mục và không xác nhận ${crit.filter((x) => b.reviews[x.id]?.verdict === "reject").length} mục. Biên bản ghi tên bạn, phạm vi, thời điểm và danh sách mục đã xác nhận.`, `You confirmed ${crit.filter((x) => b.reviews[x.id]?.verdict === "confirm").length} and rejected ${crit.filter((x) => b.reviews[x.id]?.verdict === "reject").length} items. The report records your name, scope, time and items.`)}</p>
          <blockquote className="m-0 rounded-[10px] border-l-4 border-brand bg-page p-3 text-[14px] leading-relaxed">{b.commitment}</blockquote>
          <label className="flex items-start gap-2 text-[14px] font-semibold"><input type="checkbox" className="mt-1" checked={commit} onChange={(e) => setCommit(e.target.checked)} />{tr("Tôi xác nhận bản cam kết trên và chịu trách nhiệm về kết luận của mình.", "I confirm the commitment above and take responsibility for my conclusions.")}</label>
          <p className="m-0 text-[12px] text-muted">{tr("Nội dung cam kết cần luật sư soát trước khi dùng thật.", "The commitment text needs legal review before production.")}</p>
          {err && <Notice tone="bad">{err}</Notice>}
          <div className="flex justify-end gap-3"><Button variant="secondary" onClick={() => setSignOpen(false)}>{tr("Huỷ", "Cancel")}</Button><Button disabled={!commit} busy={busy === "sign"} onClick={() => act("sign", { commitment: commit })}>{tr("Ký biên bản", "Sign")}</Button></div>
        </div>
      </Modal>
    </>
  );
}
