"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge, Button, Card, GROUP, inputCls, LangSwitch, LevelBadge, Logo, Notice, Progress, StatusBadge } from "@/components/ui";
import { api, apiBlob, openBlob, saveBlob } from "@/lib/api";
import { errorText, fmtDate, fmtDateTime, fmtSize, useI18n } from "@/lib/i18n";

type Step = "code" | "otp" | "view";
const KEY = "lookupSession";

export default function Lookup() {
  const { tr } = useI18n();
  const sp = useSearchParams();
  const [code, setCode] = useState(sp.get("code") ?? "");
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<Step>("code");
  const [challenge, setChallenge] = useState<any>(null);
  const [otp, setOtp] = useState("");
  const [token, setToken] = useState("");
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  async function load(c: string, t: string) {
    const d = await api("/public/lookup", { json: { code: c, token: t } });
    setData(d);
    setStep("view");
  }

  // Giữ phiên xem trong tab này khi tải lại trang (hết hạn phía máy chủ sau 2 giờ).
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
      if (saved?.code && saved?.token && (!sp.get("code") || sp.get("code") === saved.code)) {
        setCode(saved.code);
        setToken(saved.token);
        load(saved.code, saved.token).catch(() => sessionStorage.removeItem(KEY));
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function start(e?: React.FormEvent) {
    e?.preventDefault();
    if (!code.trim() || !email.trim()) return;
    setBusy("start");
    setErr("");
    try {
      setChallenge(await api("/public/lookup/start", { json: { code: code.trim(), email: email.trim() } }));
      setOtp("");
      setStep("otp");
    } catch (e2) {
      setErr(errorText(e2, tr));
    } finally {
      setBusy("");
    }
  }

  async function verify(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy("verify");
    setErr("");
    try {
      const r = await api("/public/lookup/verify", { json: { code: code.trim(), challenge_id: challenge.challenge_id, otp: otp.trim() } });
      setToken(r.token);
      try {
        sessionStorage.setItem(KEY, JSON.stringify({ code: code.trim(), token: r.token }));
      } catch {}
      await load(code.trim(), r.token);
    } catch (e2) {
      setErr(errorText(e2, tr));
    } finally {
      setBusy("");
    }
  }

  function handleSessionError(e2: any) {
    setErr(errorText(e2, tr));
    if (e2?.status === 401 || e2?.status === 410) {
      try {
        sessionStorage.removeItem(KEY);
      } catch {}
      setData(null);
      setToken("");
      setStep("code");
    }
  }

  function leave() {
    try {
      sessionStorage.removeItem(KEY);
    } catch {}
    setData(null);
    setToken("");
    setStep("code");
  }

  async function file(name: string) {
    try {
      openBlob(await apiBlob(`/public/lookup/file?name=${encodeURIComponent(name)}`, { json: { code, token } }));
    } catch (e2) {
      handleSessionError(e2);
    }
  }
  async function zip() {
    setBusy("zip");
    try {
      saveBlob(await apiBlob("/public/lookup/zip", { json: { code, token } }), `ho-so-esg-${code.slice(-5)}.zip`);
    } catch (e2) {
      handleSessionError(e2);
    } finally {
      setBusy("");
    }
  }
  async function summary() {
    try {
      openBlob(await apiBlob("/public/lookup/summary.pdf", { json: { code, token } }));
    } catch (e2) {
      handleSessionError(e2);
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
      {step !== "view" && (
        <Card className="flex flex-col gap-4">
          <h1 className="m-0 text-[24px] font-bold">{tr("Tra cứu mã hồ sơ", "Look up a dossier code")}</h1>
          <p className="m-0 text-[15px] text-muted">{tr("Dành cho người nhận mà doanh nghiệp đã chỉ định. Không cần tài khoản: nhập mã và email của bạn, rồi nhập mã xác thực gửi tới email đó.", "For the recipient the company named. No account needed: enter the code and your email, then the verification code sent to that email.")}</p>
          <ol className="m-0 flex list-none flex-wrap gap-2 p-0 text-[13px]">
            {[tr("Mã và email", "Code and email"), tr("Mã xác thực", "Verification code"), tr("Xem hồ sơ", "View dossier")].map((t, i) => (
              <li key={t} aria-current={(step === "code" ? 0 : 1) === i ? "step" : undefined} className={(step === "code" ? 0 : 1) === i ? "rounded-full bg-brand px-3 py-1 font-semibold text-white" : "rounded-full border border-line px-3 py-1 text-muted"}>{i + 1}. {t}</li>
            ))}
          </ol>
          {step === "code" ? (
            <form className="grid gap-3 md:grid-cols-[1.4fr_1fr_auto] md:items-end" onSubmit={start}>
              <label className="flex flex-col gap-1.5 text-[14px] font-semibold">{tr("Mã hồ sơ", "Dossier code")}
                <input id="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ESG-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX" className={inputCls + " font-mono font-normal"} autoComplete="off" spellCheck={false} required />
              </label>
              <label className="flex flex-col gap-1.5 text-[14px] font-semibold">{tr("Email người nhận", "Recipient email")}
                <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tindung@nganhang.vn" className={inputCls + " font-normal"} autoComplete="email" required />
              </label>
              <Button type="submit" busy={busy === "start"}>{tr("Gửi mã xác thực", "Send verification code")}</Button>
            </form>
          ) : (
            <form className="flex flex-col gap-3" onSubmit={verify}>
              <p className="m-0 text-[14px]">{tr(`Đã gửi mã xác thực 6 số tới ${challenge?.sent_to}. Mã có hiệu lực ${challenge?.expires_in_min} phút.`, `A 6-digit code was sent to ${challenge?.sent_to}. It is valid for ${challenge?.expires_in_min} minutes.`)}</p>
              {challenge?.dev_otp && <Notice tone="warn">{tr("Chế độ chạy thử, chưa có máy chủ gửi thư: mã xác thực là", "Test mode, no mail server yet: the verification code is")} <b className="font-mono">{challenge.dev_otp}</b></Notice>}
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1.5 text-[14px] font-semibold">{tr("Mã xác thực", "Verification code")}
                  <input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} className={inputCls + " w-40 font-mono text-[18px] font-normal tracking-[.3em]"} required />
                </label>
                <Button type="submit" busy={busy === "verify"} disabled={otp.length !== 6}>{tr("Xác thực và xem", "Verify and view")}</Button>
                <Button variant="secondary" onClick={() => start()} busy={busy === "start"}>{tr("Gửi lại mã", "Resend code")}</Button>
                <button type="button" className="text-[14px] font-semibold text-brand underline" onClick={() => setStep("code")}>{tr("Đổi mã hoặc email", "Change code or email")}</button>
              </div>
            </form>
          )}
          {err && <Notice tone="bad">{err}</Notice>}
        </Card>
      )}
      {step === "view" && err && <Notice tone="bad">{err}</Notice>}

      {s && (
        <>
          <section className="flex flex-col gap-4 rounded-[14px] border border-line bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="m-0 text-[22px] font-bold">{s.company.name}</h2>
                <p className="m-0 text-[14px] text-muted">{tr("MST", "Tax code")} {s.company.tax_code} · {s.period} · {tr("Phát hành", "Issued")} {fmtDateTime(data.created_at)} · {tr("hạn", "expires")} {data.expires_at ? fmtDate(data.expires_at) : tr("không đặt", "none")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3"><LevelBadge level={data.level} /><button className="text-[13px] font-semibold text-brand underline" onClick={leave}>{tr("Thoát phiên xem", "End session")}</button></div>
            </div>
            <p className="m-0 text-[14px]">{tr("Đang xem với tư cách", "Viewing as")} <b>{data.recipient.email}</b>{data.recipient.org ? ` · ${data.recipient.org}` : ""}{data.recipient.purpose ? ` · ${tr("mục đích", "purpose")}: ${data.recipient.purpose}` : ""}. {tr("Phiên xem hết hạn lúc", "Session ends at")} {fmtDateTime(data.session_expires_at)}.</p>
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
              <Button busy={busy === "zip"} onClick={zip}>{data.include_documents ? tr("Tải cả bộ hồ sơ (.zip)", "Download full dossier (.zip)") : tr("Tải bản tóm tắt và bảng kê (.zip)", "Download summary and manifest (.zip)")}</Button>
              <Button variant="secondary" onClick={summary}>{tr("Xem bản tóm tắt PDF", "View summary PDF")}</Button>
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
            <h2 className="m-0 mb-1 text-[18px] font-semibold">{data.include_documents ? tr("Tài liệu gốc", "Original documents") : tr("Tài liệu kèm theo", "Attached files")} ({data.manifest.length})</h2>
            {!data.include_documents && <p className="m-0 text-[14px] text-muted">{tr("Doanh nghiệp chỉ chia sẻ bản tóm tắt cho bạn, không kèm tài liệu gốc. Nếu cần tài liệu cụ thể, hãy đề nghị doanh nghiệp phát hành mã có kèm tài liệu.", "The company shared only the summary with you, without original documents. If you need specific documents, ask the company for a code that includes them.")}</p>}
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
      <p className="m-0 text-center text-[12px] text-muted">{tr("Mỗi lần xác thực, xem và tải về đều được ghi nhật ký kèm email người nhận, và doanh nghiệp xem được. Nhập sai nhiều lần sẽ bị khoá tạm 15 phút.", "Every verification, view and download is logged with the recipient's email and visible to the company. Repeated wrong attempts lock lookups for 15 minutes.")}</p>
    </div>
  );
}
