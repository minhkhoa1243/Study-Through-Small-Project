"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge, Button, Card, GROUP, inputCls, LangSwitch, LevelBadge, Logo, Notice, Progress, StatusBadge } from "@/components/ui";
import { apiBlob, openBlob, saveBlob } from "@/lib/api";
import { api } from "@/lib/api";
import { errorText, fmtDate, fmtDateTime, fmtSize, useI18n } from "@/lib/i18n";

export default function Lookup() {
  const { tr } = useI18n();
  const sp = useSearchParams();
  const [code, setCode] = useState(sp.get("code") ?? "");
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  async function open(c = code) {
    if (!c.trim()) return;
    setBusy("open");
    setErr("");
    setData(null);
    try {
      setData(await api("/public/lookup", { json: { code: c.trim() } }));
    } catch (e) {
      setErr(errorText(e, tr));
    } finally {
      setBusy("");
    }
  }
  useEffect(() => {
    const c = sp.get("code");
    if (c) open(c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function file(name: string) {
    try {
      openBlob(await apiBlob(`/public/lookup/file?name=${encodeURIComponent(name)}`, { json: { code } }));
    } catch (e) {
      setErr(errorText(e, tr));
    }
  }
  async function zip() {
    setBusy("zip");
    try {
      saveBlob(await apiBlob("/public/lookup/zip", { json: { code } }), `ho-so-esg-${code.slice(-5)}.zip`);
    } catch (e) {
      setErr(errorText(e, tr));
    } finally {
      setBusy("");
    }
  }

  const s = data?.snapshot;
  const sum = s?.summary;
  return (
    <div className="mx-auto flex max-w-[1080px] flex-col gap-6 px-5 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5"><Logo /><span className="text-[17px] font-bold">{tr("Thẩm định ESG · Tra cứu hồ sơ", "ESG Readiness · Dossier lookup")}</span></div>
        <LangSwitch />
      </header>
      <Card className="flex flex-col gap-4">
        <h1 className="m-0 text-[24px] font-bold">{tr("Tra cứu mã hồ sơ", "Look up a dossier code")}</h1>
        <p className="m-0 text-[15px] text-muted">{tr("Dành cho ngân hàng nhận mã từ doanh nghiệp. Không cần tài khoản. Hồ sơ ở chế độ chỉ đọc.", "For banks that received a code from a company. No account needed. Read-only.")}</p>
        <form className="flex flex-wrap gap-3" onSubmit={(e) => (e.preventDefault(), open())}>
          <label htmlFor="code" className="sr-only">{tr("Mã hồ sơ", "Dossier code")}</label>
          <input id="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ESG-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX" className={inputCls + " flex-[1_1_360px] font-mono"} autoComplete="off" spellCheck={false} />
          <Button type="submit" busy={busy === "open"}>{tr("Xem hồ sơ", "Open dossier")}</Button>
        </form>
        {err && <Notice tone="bad">{err}</Notice>}
      </Card>

      {s && (
        <>
          <section className="flex flex-col gap-4 rounded-[14px] border border-line bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="m-0 text-[22px] font-bold">{s.company.name}</h2>
                <p className="m-0 text-[14px] text-muted">{tr("MST", "Tax code")} {s.company.tax_code} · {s.period} · {tr("Phát hành", "Issued")} {fmtDateTime(data.created_at)} · {tr("hạn", "expires")} {data.expires_at ? fmtDate(data.expires_at) : tr("không đặt", "none")}</p>
              </div>
              <LevelBadge level={data.level} />
            </div>
            {data.level !== "verified" && <Notice tone="warn">{data.level === "auto" ? tr("Mức xác thực: Đã đối chiếu tự động. Hồ sơ chưa được chuyên viên thẩm tra xác nhận.", "Level: automatically cross-checked. Not yet confirmed by a verifier.") : tr("Mức xác thực: Tự khai. Hồ sơ chưa được đối chiếu tự động hoặc chưa được chuyên viên xác nhận.", "Level: self-declared. Not cross-checked or verifier-confirmed.")}</Notice>}
            {data.newer_version && <Notice>{tr("Doanh nghiệp đã có phiên bản hồ sơ mới hơn. Mã này vẫn hiển thị đúng bản tại thời điểm phát hành; hãy hỏi doanh nghiệp mã mới nếu cần.", "The company has a newer version. This code still shows the snapshot at issue time; ask for a new code if needed.")}</Notice>}
            {data.integrity && (data.integrity.ok
              ? <Notice tone="ok">✓ {tr("Bản chụp nguyên vẹn: mọi tệp khớp bảng kê mã băm SHA-256 lập khi phát hành.", "Snapshot intact: every file matches the SHA-256 manifest made at issue time.")}</Notice>
              : <Notice tone="bad">{tr("Cảnh báo: phát hiện tệp không khớp mã băm:", "Warning: files don't match their hashes:")} {data.integrity.tampered_files.join(", ")}</Notice>)}
            {sum ? (
              <div className="flex flex-wrap items-center gap-6">
                <div className="flex flex-col"><span className="text-[13px] text-muted">{tr("Điểm sẵn sàng", "Readiness score")}</span><span className="text-[36px] font-bold leading-none">{sum.score}<span className="text-[15px] text-muted"> / 100</span></span></div>
                <Badge tone={sum.eligible ? "ok" : "bad"} icon={sum.eligible ? "check" : "x"} className="!text-[15px]">{sum.eligible ? tr("Đủ điều kiện theo khung ESG", "Eligible under the ESG framework") : tr("Chưa đủ điều kiện theo khung ESG", "Not eligible under the ESG framework")}</Badge>
                <span className="text-[14px]">{tr("Bắt buộc", "Mandatory")} {sum.mandatory.pass}/{sum.mandatory.total} · {tr("Tự nguyện", "Voluntary")} {sum.voluntary.pass}/{sum.voluntary.threshold}</span>
                <div className="grid flex-[1_1_300px] grid-cols-3 gap-3">
                  {(["E", "S", "G"] as const).map((g) => <div key={g}><span className="text-[13px] text-muted">{tr(...GROUP[g])} {sum.groups[g].score}</span><Progress value={sum.groups[g].score} /></div>)}
                </div>
              </div>
            ) : <p className="m-0 text-[15px]">{tr("Hồ sơ chỉ mới qua kiểm tra cơ bản (có hay chưa có tài liệu), chưa có điểm.", "Only the basic check (documents present or not) was run; no score.")}</p>}
            {s.verification && <p className="m-0 text-[14px]">{tr("Chuyên viên thẩm tra", "Verifier")}: <b>{s.verification.verifier}</b> · {tr("ký", "signed")} {fmtDateTime(s.verification.signed_at)} · {s.verification.scope === "all" ? tr("toàn bộ hồ sơ", "whole dossier") : tr("các mục tự khai", "self-declared items")} · {s.verification.mode === "onsite" ? tr("tại cơ sở", "on-site") : tr("trên hồ sơ", "desk review")}</p>}
            <p className="m-0 text-[12px] text-muted">{tr("Điểm và kết luận là đánh giá tự động của nền tảng, không thay quyết định cho vay của ngân hàng và không phải chứng nhận ESG có giá trị pháp lý.", "Scores are the platform's automated assessment; they do not replace the bank's lending decision and are not a legal ESG certification.")}</p>
            <div className="flex flex-wrap gap-3">
              <Button busy={busy === "zip"} onClick={zip}>{tr("Tải cả bộ hồ sơ (.zip)", "Download full dossier (.zip)")}</Button>
              <Button variant="secondary" onClick={async () => openBlob(await apiBlob("/public/lookup/summary.pdf", { json: { code } }))}>{tr("Xem bản tóm tắt PDF", "View summary PDF")}</Button>
            </div>
          </section>
          <Card className="flex flex-col">
            <h2 className="m-0 mb-2 text-[18px] font-semibold">{tr("Kết quả từng tiêu chí", "Per-criterion results")}</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-[14px]">
                <thead><tr className="text-[13px] text-muted"><th className="py-2 font-semibold">{tr("Tiêu chí", "Criterion")}</th><th className="font-semibold">{tr("Loại", "Type")}</th><th className="font-semibold">{tr("Kết quả", "Result")}</th><th className="font-semibold">{tr("Mức xác thực", "Level")}</th><th className="font-semibold">{tr("Lý do", "Reason")}</th></tr></thead>
                <tbody>
                  {s.criteria.map((c: any) => (
                    <tr key={c.code} className="border-t border-line align-top">
                      <td className="py-2.5 pr-2 font-semibold">{tr(c.title, c.title_en || c.title)}</td>
                      <td className="pr-2 text-muted">{c.grp} · {c.kind === "mandatory" ? tr("Bắt buộc", "Mandatory") : tr("Tự nguyện", "Voluntary")}</td>
                      <td className="pr-2"><StatusBadge status={c.status} /></td>
                      <td className="pr-2"><LevelBadge level={c.level} /></td>
                      <td className="text-muted">{tr(c.reason, c.reason_en || c.reason) || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card className="flex flex-col gap-2">
            <h2 className="m-0 mb-1 text-[18px] font-semibold">{tr("Tài liệu gốc", "Original documents")} ({data.manifest.length})</h2>
            {data.manifest.map((m: any) => (
              <div key={m.name} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-[14px]">
                <button onClick={() => file(m.name)} className="text-left font-semibold text-brand underline">{m.name}</button>
                <span className="flex items-center gap-2 text-muted">
                  {m.kind === "loan_contract" && <Badge tone="info">{tr("Hợp đồng vay", "Loan contract")}</Badge>}
                  {m.kind === "report" && <Badge tone="ok">{tr("Biên bản thẩm tra", "Verification report")}</Badge>}
                  {fmtSize(m.size)} · <span className="font-mono text-[12px]" title="SHA-256">{m.sha256.slice(0, 16)}…</span>
                </span>
              </div>
            ))}
          </Card>
        </>
      )}
      <p className="m-0 text-center text-[12px] text-muted">{tr("Mỗi lần tra cứu và tải về đều được ghi nhật ký và doanh nghiệp xem được. Nhập sai nhiều lần sẽ bị khoá tạm 15 phút.", "Every lookup and download is logged and visible to the company. Repeated wrong codes lock lookups for 15 minutes.")}</p>
    </div>
  );
}
