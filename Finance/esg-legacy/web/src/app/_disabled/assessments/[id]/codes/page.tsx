"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useParams } from "next/navigation";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Badge, Button, Card, Empty, ErrorNote, Field, inputCls, LevelBadge, Loading, Modal, Notice, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { errorText, fmtDate, fmtDateTime, useI18n } from "@/lib/i18n";

export default function CodesPage() {
  return (
    <AppShell roles={["business"]}>
      <Inner />
    </AppShell>
  );
}

function Inner() {
  const { id } = useParams<{ id: string }>();
  const { tr } = useI18n();
  const { data: a, error, reload } = useApi<any>(`/assessments/${id}`);
  const [days, setDays] = useState("30");
  const [recipient, setRecipient] = useState("");
  const [org, setOrg] = useState("");
  const [purpose, setPurpose] = useState("");
  const [withDocs, setWithDocs] = useState(false);
  const [confirmPd, setConfirmPd] = useState(false);
  const [issued, setIssued] = useState<any>(null);
  const [logs, setLogs] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  if (error) return <ErrorNote error={errorText(error, tr)} />;
  if (!a) return <Loading />;
  const level = a.summary?.level ?? "self";
  const hasLoan = a.documents.some((d: any) => !d.superseded && d.kind === "loan_contract");

  async function issue() {
    setBusy(true);
    setErr("");
    try {
      setIssued(await api(`/assessments/${id}/codes`, { json: { recipient_email: recipient.trim(), recipient_org: org.trim(), purpose: purpose.trim(), include_documents: withDocs, confirm_personal_data: confirmPd, expires_days: Number(days) } }));
      setConfirmPd(false);
      setWithDocs(false);
      reload();
    } catch (e) {
      setErr(errorText(e, tr));
    } finally {
      setBusy(false);
    }
  }
  async function revoke(cid: number) {
    if (!confirm(tr("Thu hồi mã này? Ngân hàng đang giữ mã sẽ không mở được nữa.", "Revoke this code? Banks holding it will no longer be able to open it."))) return;
    await api(`/codes/${cid}/revoke`, { method: "POST" });
    reload();
  }
  async function setExpiry(cid: number, v: string) {
    await api(`/codes/${cid}/expiry`, { json: { expires_days: Number(v) } });
    reload();
  }

  return (
    <>
      <PageHeader title={tr("Mã hồ sơ", "Dossier codes")} sub={`${a.period} · ${a.company.name}`} />
      <Card className="flex flex-col gap-4">
        <h2 className="m-0 text-[18px] font-semibold">{tr("Phát hành mã hồ sơ", "Issue a dossier code")}</h2>
        <p className="m-0 text-[15px] leading-relaxed text-muted">{tr("Mỗi mã dành cho đúng một người nhận. Người nhận nhập mã và email của mình, rồi nhập mã xác thực gửi tới email đó mới xem được. Mặc định chỉ chia sẻ bản tóm tắt (điểm, kết luận, kết quả và mức xác thực từng tiêu chí, biên bản thẩm tra nếu có); tài liệu gốc chỉ kèm khi bạn chọn. Nền tảng không gửi mã thay bạn.", "Each code is for one identified recipient. They enter the code and their email, then a verification code sent to that email. By default only the summary is shared (score, conclusion, per-criterion results and levels, the verification report if any); original documents are included only if you choose. The platform never sends the code for you.")}</p>
        <div className="flex flex-wrap items-center gap-3 text-[14px]">{tr("Mức xác thực sẽ hiện trên trang tra cứu:", "Level shown to the bank:")} <LevelBadge level={level} />{!a.summary && <Badge tone="warn">{tr("Chưa có điểm (chỉ kiểm tra cơ bản)", "No score (basic check only)")}</Badge>}</div>
        {level !== "verified" && <Notice tone="warn">{tr("Hồ sơ chưa được chuyên viên xác nhận. Mã vẫn dùng được nhưng trang tra cứu ghi rõ mức xác thực hiện tại.", "Not verifier-confirmed. The code still works, but the lookup page states the current level.")}</Notice>}
        <p className="m-0 text-[14px]">{hasLoan ? tr("✓ Có hợp đồng vay đính kèm.", "✓ Loan contract attached.") : tr("Chưa đính kèm hợp đồng vay (chỉ cần khi ngân hàng yêu cầu).", "No loan contract attached (only if the bank asks).")} <a href={`/assessments/${id}/upload`} className="font-semibold">{tr("Đính kèm", "Attach")}</a></p>
        <div className="flex flex-wrap items-end gap-4">
          <Field label={tr("Email người nhận", "Recipient email")} hint={tr("Email công việc của cán bộ ngân hàng. Chỉ email này nhận được mã xác thực.", "The bank officer's work email. Only this address receives the verification code.")}>
            <input id="recipient-email" type="email" required value={recipient} onChange={(e) => setRecipient(e.target.value)} className={inputCls + " min-w-[min(320px,100%)]"} placeholder="tindung@nganhang.vn" autoComplete="off" />
          </Field>
          <Field label={tr("Tổ chức nhận", "Recipient organisation")}>
            <input id="recipient-org" value={org} onChange={(e) => setOrg(e.target.value)} className={inputCls + " min-w-[min(260px,100%)]"} placeholder={tr("Ngân hàng, chi nhánh", "Bank, branch")} />
          </Field>
          <Field label={tr("Mục đích chia sẻ", "Purpose")}>
            <input id="share-purpose" value={purpose} maxLength={300} onChange={(e) => setPurpose(e.target.value)} className={inputCls + " min-w-[min(320px,100%)]"} placeholder={tr("Hồ sơ vay vốn lưu động xanh", "Green working-capital loan application")} />
          </Field>
          <Field label={tr("Hạn hiệu lực", "Valid for")}>
            <select id="share-days" value={days} onChange={(e) => setDays(e.target.value)} className={inputCls + " max-w-56"}>
              <option value="7">7 {tr("ngày", "days")}</option><option value="30">30 {tr("ngày", "days")}</option><option value="90">90 {tr("ngày", "days")}</option><option value="180">180 {tr("ngày (tối đa)", "days (max)")}</option>
            </select>
          </Field>
        </div>
        <label className="flex items-start gap-2 rounded-[12px] border border-line p-3 text-[14px]">
          <input id="share-docs" type="checkbox" className="mt-1" checked={withDocs} onChange={(e) => setWithDocs(e.target.checked)} />
          <span><b>{tr("Kèm tài liệu gốc", "Include original documents")}</b> {tr("(hợp đồng lao động, bảng lương, chứng từ BHXH…). Chỉ chọn khi ngân hàng thật sự cần; các tài liệu này thường có dữ liệu cá nhân của người lao động.", "(employment contracts, payroll, social insurance records…). Only when the bank really needs them; these often contain employees' personal data.")}</span>
        </label>
        <label className="flex items-start gap-2 rounded-[12px] bg-warn-soft p-3 text-[14px]">
          <input id="share-confirm" type="checkbox" className="mt-1" checked={confirmPd} onChange={(e) => setConfirmPd(e.target.checked)} />
          <span>{withDocs
            ? tr("Tôi đã rà các tài liệu có thông tin cá nhân của người lao động (số định danh, lương…), có căn cứ để chia sẻ chúng cho người nhận này và đúng mục đích đã ghi.", "I have reviewed documents containing employees' personal data (ID numbers, salaries…) and have a lawful basis to share them with this recipient for the stated purpose.")
            : tr("Tôi xác nhận chia sẻ bản tóm tắt hồ sơ cho đúng người nhận và mục đích đã ghi.", "I confirm sharing the dossier summary with this recipient for the stated purpose.")}</span>
        </label>
        {err && <Notice tone="bad">{err}</Notice>}
        <div><Button busy={busy} disabled={!confirmPd || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recipient.trim())} onClick={issue}>{tr("Phát hành mã hồ sơ", "Issue dossier code")}</Button></div>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="m-0 text-[18px] font-semibold">{tr("Các mã đã phát hành", "Issued codes")}</h2>
        {a.codes.length === 0 ? <Empty>{tr("Chưa phát hành mã nào.", "No code issued yet.")}</Empty> : a.codes.map((c: any) => {
          const state = c.revoked_at ? "revoked" : c.expires_at && new Date(c.expires_at + "Z") < new Date() ? "expired" : "active";
          return (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-[14px]">
              <div className="flex flex-col gap-1">
                <span className="font-mono font-semibold">ESG-•••••-•••••-•••••-•••••-{c.hint}</span>
                <span>{c.legacy ? <b className="text-warn">{tr("Mã cũ chưa gắn người nhận: không mở được nữa, hãy phát hành mã mới", "Old code without a recipient: no longer opens, issue a new one")}</b> : <>{tr("Người nhận", "Recipient")} <b>{c.recipient_email}</b>{c.recipient_org ? ` · ${c.recipient_org}` : ""}{c.purpose ? ` · ${c.purpose}` : ""}</>}</span>
                <span className="text-muted">{tr("Phát hành", "Issued")} {fmtDateTime(c.created_at)} · {c.include_documents ? tr(`tóm tắt + ${c.files} tệp`, `summary + ${c.files} files`) : tr("chỉ bản tóm tắt", "summary only")} · {tr("điểm", "score")} {c.score ?? "—"} · {tr("hạn", "expires")} {fmtDate(c.expires_at)}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <LevelBadge level={c.level} />
                {state === "active" ? <Badge tone="ok" icon="check">{tr("Đang hiệu lực", "Active")}</Badge> : <Badge tone="neutral">{state === "revoked" ? tr("Đã thu hồi", "Revoked") : tr("Hết hạn", "Expired")}</Badge>}
                <Button variant="secondary" className="!min-h-9" onClick={async () => setLogs({ code: c, ...(await api(`/codes/${c.id}/logs`)) })}>{tr("Lịch sử tra cứu", "Lookup history")}</Button>
                {!c.revoked_at && !c.legacy && (
                  <select aria-label={tr("Đổi hạn", "Change expiry")} defaultValue="" onChange={(e) => e.target.value && setExpiry(c.id, e.target.value)} className={inputCls + " !min-h-9 max-w-40 text-[13px]"}>
                    <option value="">{tr("Đổi hạn…", "Change expiry…")}</option><option value="30">+30 {tr("ngày từ nay", "days from now")}</option><option value="90">+90 {tr("ngày từ nay", "days from now")}</option><option value="180">+180 {tr("ngày từ nay", "days from now")}</option>
                  </select>
                )}
                {!c.revoked_at && <Button variant="danger" className="!min-h-9" onClick={() => revoke(c.id)}>{tr("Thu hồi", "Revoke")}</Button>}
              </div>
            </div>
          );
        })}
        <p className="m-0 text-[13px] text-muted">{tr("Nền tảng chỉ lưu dạng băm của mã nên không hiện lại được mã đầy đủ. Mất mã thì thu hồi và phát hành mã mới. Sửa hồ sơ sau khi phát hành thì mã cũ vẫn trỏ bản cũ.", "Only a hash of each code is stored, so full codes can't be shown again. If lost, revoke and issue a new one. Edits after issuing don't change what an old code shows.")}</p>
      </Card>

      <Modal open={!!issued} onClose={() => setIssued(null)} title={tr("Mã hồ sơ đã phát hành", "Dossier code issued")}>
        {issued && (
          <div className="flex flex-col items-center gap-4 text-center">
            <Notice tone="warn">{tr("Hãy sao chép và lưu mã ngay. Vì lý do bảo mật, mã đầy đủ chỉ hiện một lần.", "Copy and store the code now. For security, the full code is shown only once.")}</Notice>
            <div dangerouslySetInnerHTML={{ __html: issued.qr_svg }} aria-label="QR" />
            <code className="break-all rounded-[10px] bg-page px-4 py-3 text-[18px] font-bold">{issued.code}</code>
            <div className="flex flex-wrap justify-center gap-3">
              <Button onClick={() => { navigator.clipboard.writeText(issued.code); setCopied(true); }}>{copied ? tr("Đã sao chép", "Copied") : tr("Sao chép mã", "Copy code")}</Button>
              <Button variant="secondary" onClick={() => navigator.clipboard.writeText(issued.url)}>{tr("Sao chép đường dẫn", "Copy link")}</Button>
              <a href={issued.url} target="_blank" rel="noreferrer" className="self-center text-[14px] font-semibold">{tr("Mở trang tra cứu", "Open lookup page")}</a>
            </div>
            <p className="m-0 text-[13px] text-muted">{tr(`Tự gửi mã này cho ${issued.recipient_email}. Khi mở, người nhận phải nhập mã xác thực gửi tới đúng email đó; bạn nhận thông báo mỗi khi mã được mở.`, `Send this code to ${issued.recipient_email} yourself. To open it they must enter a verification code sent to that email; you are notified each time it is opened.`)}</p>
          </div>
        )}
      </Modal>
      <Modal open={!!logs} onClose={() => setLogs(null)} title={tr("Lịch sử tra cứu và tải về", "Lookup and download history")}>
        {logs && (
          <div className="flex flex-col gap-3 text-[14px]">
            {logs.integrity.ok ? <Notice tone="ok">{tr("Bản chụp nguyên vẹn: mọi tệp khớp bảng kê mã băm.", "Snapshot intact: every file matches the hash manifest.")}</Notice> : <Notice tone="bad">{tr("Phát hiện tệp bị sửa:", "Modified files detected:")} {logs.integrity.tampered_files.join(", ")}</Notice>}
            {logs.logs.length === 0 ? <p className="m-0 text-muted">{tr("Chưa có ai tra cứu.", "No lookups yet.")}</p> : (
              <ul className="m-0 flex max-h-80 list-none flex-col gap-1 overflow-auto p-0">
                {logs.logs.map((l: any, i: number) => <li key={i} className="border-t border-line py-1.5">{fmtDateTime(l.at)} · {{ view: tr("Xem", "Viewed"), download: tr("Tải cả bộ", "Downloaded all"), file: tr("Mở tệp", "Opened a file"), otp_sent: tr("Gửi mã xác thực", "Verification code sent"), verified: tr("Xác thực thành công", "Verified"), fail: tr("Nhập sai", "Failed attempt") }[l.action as string] ?? l.action}{l.email ? ` · ${l.email}` : ""} · IP {l.ip || "—"}</li>)}
              </ul>
            )}
          </div>
        )}
      </Modal>
    </>
  );
}
