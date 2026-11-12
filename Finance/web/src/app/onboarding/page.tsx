"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CompanyForm } from "@/components/CompanyForm";
import { Button, cx, Field, inputCls, LangSwitch, Loading, Logo, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { errorText, useI18n } from "@/lib/i18n";
import { homeFor, useSession } from "@/lib/session";

export default function Onboarding() {
  const { tr } = useI18n();
  const { me, loading, reload, logout } = useSession();
  const router = useRouter();
  const [terms, setTerms] = useState(false);
  const [role, setRole] = useState<"business" | "verifier">("business");
  const [expertise, setExpertise] = useState("");
  const [cert, setCert] = useState("");
  const [contractor, setContractor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (loading) return;
    if (!me) router.replace("/login");
    else if (me.user.role && (me.user.role !== "business" || me.company)) router.replace(homeFor(me));
  }, [loading, me, router]);

  if (loading || !me) return <div className="mx-auto max-w-3xl px-6"><Loading /></div>;
  const needsRole = !me.user.role;

  async function submitRole(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api("/me/onboarding", { json: { accept_terms: terms, role, expertise: expertise.split(",").map((s) => s.trim()).filter(Boolean), certificate: cert, accept_contractor: contractor } });
      const m = await reload();
      if (role === "verifier") router.replace(homeFor(m));
    } catch (e2) {
      setErr(errorText(e2, tr));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-[880px] flex-col gap-6 px-6 py-10">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5"><Logo /><span className="text-[17px] font-bold">{tr("Thẩm định ESG", "ESG Readiness")}</span></div>
        <div className="flex items-center gap-3"><LangSwitch /><button onClick={logout} className="text-[13px] font-semibold text-brand underline">{tr("Đăng xuất", "Sign out")}</button></div>
      </div>
      <ol className="m-0 flex list-none flex-wrap gap-2 p-0 text-[14px]">
        {[tr("Điều khoản và vai trò", "Terms and role"), tr("Hồ sơ doanh nghiệp", "Company profile")].map((s, i) => (
          <li key={s} aria-current={(needsRole ? 0 : 1) === i ? "step" : undefined} className={cx("rounded-full border px-3.5 py-2", (needsRole ? 0 : 1) === i ? "border-brand bg-brand font-semibold text-white" : "border-line bg-white text-muted")}>
            <b>{i + 1}</b> {s}
          </li>
        ))}
      </ol>
      {needsRole ? (
        <form onSubmit={submitRole} className="flex flex-col gap-6">
          <h1 className="m-0 text-[26px] font-bold">{tr(`Chào ${me.user.name}, thiết lập tài khoản`, `Welcome ${me.user.name}, set up your account`)}</h1>
          <section className="flex flex-col gap-3 rounded-[14px] border border-line bg-white p-6">
            <h2 className="m-0 text-[18px] font-semibold">{tr("Điều khoản sử dụng và đồng ý xử lý dữ liệu", "Terms of use and data processing consent")}</h2>
            <div className="max-h-56 overflow-auto rounded-[10px] bg-page p-4 text-[14px] leading-relaxed text-ink">
              <p className="m-0 mb-2">{tr("1. Điểm và kết luận trên nền tảng là đánh giá tự động về mức sẵn sàng của hồ sơ ESG, không phải chứng nhận có giá trị pháp lý và không thay quyết định cho vay của ngân hàng.", "1. Scores and conclusions are automated readiness assessments, not legally binding certifications, and do not replace a bank's lending decision.")}</p>
              <p className="m-0 mb-2">{tr("2. Dữ liệu và tài liệu được lưu tại Việt Nam, mã hoá khi truyền và khi lưu. Chỉ bạn, thành viên bạn mời, và chuyên viên được giao (khi bạn đặt lịch) xem được hồ sơ.", "2. Data is stored in Vietnam and encrypted in transit and at rest. Only you, invited members and the assigned verifier (when you book) can see your dossier.")}</p>
              <p className="m-0 mb-2">{tr("3. Hồ sơ có thể chứa thông tin cá nhân của người lao động. Bạn xác nhận có cơ sở hợp pháp để cung cấp các thông tin đó và cho phép nền tảng xử lý để thẩm định.", "3. Dossiers may contain employees' personal data. You confirm a lawful basis to provide it and allow processing for the assessment.")}</p>
              <p className="m-0">{tr("4. Hồ sơ không được dùng để huấn luyện mô hình nếu chưa có đồng ý riêng. Khi phát hành mã hồ sơ, bạn chỉ định đúng một người nhận; người đó phải xác thực qua email mới xem được, và mặc định chỉ thấy bản tóm tắt.", "4. Dossiers are never used to train models without separate consent. When you issue a dossier code you name one recipient, who must verify by email to view it, and by default sees only the summary.")}</p>
            </div>
            <p className="m-0 text-[12px] text-muted">{tr("Bản tóm tắt để chạy thử; nội dung chính thức cần luật sư soát.", "Summary for testing; the official text needs legal review.")}</p>
            <label className="flex items-start gap-2 text-[15px] font-semibold">
              <input type="checkbox" className="mt-1" checked={terms} onChange={(e) => setTerms(e.target.checked)} required />
              {tr("Tôi đã đọc và đồng ý với điều khoản sử dụng và việc xử lý dữ liệu", "I have read and agree to the terms and data processing")}
            </label>
          </section>
          <section className="flex flex-col gap-4 rounded-[14px] border border-line bg-white p-6">
            <h2 className="m-0 text-[18px] font-semibold">{tr("Bạn dùng nền tảng với vai trò nào?", "Which role are you?")}</h2>
            <div className="grid gap-3 md:grid-cols-2">
              {([
                ["business", tr("Doanh nghiệp", "Company"), tr("Chuẩn bị hồ sơ ESG, xem điểm và gợi ý, đặt lịch thẩm tra, gửi mã hồ sơ cho ngân hàng.", "Prepare the ESG dossier, see scores and suggestions, book verification, send the code to banks.")],
                ["verifier", tr("Chuyên viên thẩm tra", "Verifier"), tr("Kiểm tra hồ sơ được giao và ký biên bản. Cần quản trị duyệt trước khi nhận hồ sơ.", "Review assigned dossiers and sign reports. Requires admin approval first.")],
              ] as const).map(([k, title, desc]) => (
                <label key={k} className={cx("flex cursor-pointer flex-col gap-1 rounded-[12px] border-2 p-4", role === k ? "border-brand bg-brand-soft" : "border-line")}>
                  <span className="flex items-center gap-2 font-semibold"><input type="radio" name="role" checked={role === k} onChange={() => setRole(k)} />{title}</span>
                  <span className="text-[14px] text-muted">{desc}</span>
                </label>
              ))}
            </div>
            {role === "verifier" && (
              <div className="grid gap-4 md:grid-cols-2">
                <Field label={tr("Chuyên môn (cách nhau bằng dấu phẩy)", "Expertise (comma separated)")}><input required value={expertise} onChange={(e) => setExpertise(e.target.value)} className={inputCls} placeholder={tr("Kế toán – tài chính, Môi trường, Lao động", "Accounting and finance, Environment, Labour")} /></Field>
                <Field label={tr("Chứng chỉ, kinh nghiệm", "Certificates, experience")}><input required value={cert} onChange={(e) => setCert(e.target.value)} className={inputCls} placeholder="CPA, ISO 14001 Lead Auditor…" /></Field>
                <div className="flex flex-col gap-2 rounded-[12px] bg-page p-4 text-[14px] leading-relaxed md:col-span-2">
                  <p className="m-0 font-semibold">{tr("Hợp đồng cộng tác viên thẩm tra (tóm tắt)", "Verifier contractor agreement (summary)")}</p>
                  <ul className="m-0 flex flex-col gap-1 pl-5">
                    <li>{tr("Bạn thực hiện thẩm tra với tư cách cộng tác viên của nền tảng. Nền tảng là bên bán dịch vụ thẩm tra, nhận tiền của doanh nghiệp và xuất hoá đơn.", "You verify as the platform's contractor. The platform sells the verification service, collects payment and issues the invoice.")}</li>
                    <li>{tr("Thù lao do nền tảng trả theo hợp đồng này. Bạn không nhận tiền trực tiếp từ doanh nghiệp được thẩm tra.", "You are paid by the platform under this agreement, never directly by the company being verified.")}</li>
                    <li>{tr("Biên bản ghi bạn là \"chuyên viên thẩm tra\". Không dùng danh xưng kiểm toán viên hay ghi biên bản là báo cáo kiểm toán hoặc chứng nhận.", "Reports call you a \"verifier\". Do not use the title auditor or present a report as an audit report or a certification.")}</li>
                    <li>{tr("Bạn khai báo xung đột lợi ích trước mỗi hồ sơ và chịu trách nhiệm về kết luận đã ký.", "You declare conflicts of interest before each dossier and are responsible for the conclusions you sign.")}</li>
                  </ul>
                  <label className="flex items-start gap-2 font-semibold"><input id="accept-contractor" type="checkbox" className="mt-1" checked={contractor} onChange={(e) => setContractor(e.target.checked)} required />{tr("Tôi đồng ý hợp đồng cộng tác viên thẩm tra", "I accept the verifier contractor agreement")}</label>
                  <p className="m-0 text-[12px] text-muted">{tr("Bản tóm tắt để chạy thử; hợp đồng chính thức cần luật sư soát.", "Summary for testing; the official contract needs legal review.")}</p>
                </div>
              </div>
            )}
          </section>
          {err && <Notice tone="bad">{err}</Notice>}
          <div className="flex justify-end"><Button type="submit" busy={busy} disabled={!terms || (role === "verifier" && !contractor)}>{tr("Tiếp tục", "Continue")}</Button></div>
        </form>
      ) : (
        <>
          <h1 className="m-0 text-[26px] font-bold">{tr("Khai hồ sơ doanh nghiệp", "Company profile")}</h1>
          <CompanyForm submitLabel={tr("Lưu và tạo đợt đánh giá", "Save and create an assessment")}
            onSaved={async () => {
              const a = await api("/assessments", { json: { period: `${tr("Năm", "Year")} ${new Date().getFullYear()}` } }).catch(() => null);
              await reload();
              router.replace(a ? `/assessments/${a.id}/criteria` : "/dashboard");
            }} />
        </>
      )}
    </div>
  );
}
