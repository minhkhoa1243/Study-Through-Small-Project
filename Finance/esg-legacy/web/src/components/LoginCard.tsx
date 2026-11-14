"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { errorText, useI18n } from "@/lib/i18n";
import { homeFor, useSession } from "@/lib/session";
import { QuickEnter } from "./DevSwitch";
import { Button, Field, inputCls, LangSwitch, Logo, Notice } from "./ui";

const GoogleG = () => (
  <svg aria-hidden width="20" height="20" viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z" /><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" /></svg>
);

export function LoginCard({ admin }: { admin?: boolean }) {
  const { tr } = useI18n();
  const { me, loading, reload } = useSession();
  const router = useRouter();
  const sp = useSearchParams();
  const [cfg, setCfg] = useState<any>(null);
  const [email, setEmail] = useState(admin ? "admin@example.com" : "");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(sp.get("error") ? tr("Đăng nhập không thành công. Hãy thử lại.", "Sign-in failed. Please try again.") : "");

  useEffect(() => {
    api("/auth/config").then(setCfg).catch(() => setCfg({ google: false, dev_login: false }));
  }, []);
  useEffect(() => {
    if (!loading && me) router.replace(sp.get("next") || homeFor(me));
  }, [loading, me, router, sp]);

  async function devLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api("/auth/dev-login", { json: { email, name, admin: !!admin } });
      const m = await reload();
      router.replace(sp.get("next") || homeFor(m));
    } catch (e2) {
      setErr(errorText(e2, tr));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex w-full max-w-[440px] flex-col gap-6 rounded-[18px] border border-line bg-white p-8 shadow-sm">
      <div className="flex flex-col gap-2">
        <h2 className="m-0 text-[26px] font-bold">{admin ? tr("Đăng nhập quản trị", "Administrator sign-in") : tr("Đăng nhập", "Sign in")}</h2>
        <p className="m-0 text-[15px] leading-relaxed text-muted">
          {admin ? tr("Chỉ dành cho tài khoản quản trị được cấp thủ công.", "Only for manually provisioned administrator accounts.") : tr("Dùng tài khoản Google của bạn, kể cả email doanh nghiệp trên Google Workspace. Không cần tạo mật khẩu riêng.", "Use your Google account, including a Google Workspace business email. No separate password.")}
        </p>
      </div>
      {err && <Notice tone="bad">{err}</Notice>}
      <QuickEnter />
      {cfg?.google && (
        <a href={`/api/auth/google/login${admin ? "?admin=1" : ""}`} className="flex min-h-12 items-center justify-center gap-3 rounded-[12px] border border-line bg-white text-[16px] font-semibold !text-ink no-underline hover:border-brand">
          <GoogleG /> {tr("Đăng nhập bằng Google", "Sign in with Google")}
        </a>
      )}
      {cfg && !cfg.google && cfg.dev_login && (
        <details className="rounded-[12px] border border-dashed border-[#ecd9a8] bg-warn-soft/50 p-4">
        <summary className="cursor-pointer text-[14px] font-semibold text-warn">{tr("Hoặc đăng nhập thử bằng một email bất kỳ", "Or sign in with any test email")}</summary>
        <form onSubmit={devLogin} className="mt-3 flex flex-col gap-4">
          <p className="m-0 text-[13px] leading-relaxed text-warn">
            {tr("Dùng để thử luồng người dùng mới (chọn vai trò, khai hồ sơ từ đầu). Khi đặt GOOGLE_CLIENT_ID, phần này tự ẩn và chỉ còn nút Google.", "Use this to try the new-user flow (choose a role, fill the profile from scratch). Once GOOGLE_CLIENT_ID is set, this disappears.")}
          </p>
          <Field label="Email">
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} placeholder="ban@congty.vn" autoComplete="email" />
          </Field>
          {!admin && (
            <Field label={tr("Tên hiển thị", "Display name")}>
              <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="Nguyễn Văn A" />
            </Field>
          )}
          <Button type="submit" busy={busy} className="min-h-12">
            <GoogleG /> {tr("Đăng nhập thử", "Sign in (test)")}
          </Button>
        </form>
        </details>
      )}
      <hr className="m-0 border-0 border-t border-line" />
      <p className="m-0 text-[13px] leading-relaxed text-muted">
        {tr("Khi đăng nhập, bạn đồng ý với Điều khoản sử dụng và Chính sách dữ liệu. Kết quả trên nền tảng là đánh giá tự động, không thay quyết định cho vay của ngân hàng.", "By signing in you accept the Terms of Use and Data Policy. Results are automated assessments and do not replace a bank's lending decision.")}
      </p>
      {!admin && (
        <p className="m-0 text-[13px] text-muted">
          {tr("Bạn là ngân hàng nhận mã hồ sơ?", "Are you a bank with a dossier code?")} <a href="/lookup" className="font-semibold">{tr("Tra cứu mã tại đây, không cần đăng nhập", "Look it up here, no sign-in needed")}</a>
        </p>
      )}
    </div>
  );
}

export function LoginLayout({ children }: { children: React.ReactNode }) {
  const { tr } = useI18n();
  return (
    <div className="flex min-h-screen flex-wrap bg-page">
      <section className="flex flex-[1_1_420px] flex-col justify-between gap-10 bg-brand p-10 text-white md:p-14">
        <div className="flex items-center gap-3">
          <Logo size={36} inverted />
          <span className="text-[20px] font-bold">{tr("Thẩm định ESG", "ESG Readiness")}</span>
        </div>
        <div className="flex max-w-[480px] flex-col gap-5">
          <h1 className="m-0 text-[36px] font-bold leading-tight">{tr("Biết hồ sơ ESG của bạn còn thiếu gì trước khi đến ngân hàng", "Know what your ESG dossier is missing before you go to the bank")}</h1>
          <p className="m-0 text-[17px] leading-relaxed text-[#D9EBDF]">{tr("Tải bộ hồ sơ lên, hệ thống đối chiếu với khung ESG của Việt Nam, cho điểm, chỉ ra chỗ còn thiếu và gợi ý hướng đi.", "Upload your dossier; the system checks it against Vietnam's ESG framework, scores it, shows the gaps and suggests next steps.")}</p>
        </div>
        <ul className="m-0 flex list-none flex-col gap-3.5 p-0 text-[15px]">
          {[
            tr("Đối chiếu từng tiêu chí, có trích dẫn bằng chứng", "Criterion-by-criterion check with cited evidence"),
            tr("Chuyên viên thẩm tra xác nhận khi bạn cần độ tin cậy cao", "Verifier confirmation when you need high assurance"),
            tr("Gửi ngân hàng một mã hồ sơ, không cần tài khoản", "Send banks a single dossier code, no account needed"),
          ].map((t) => (
            <li key={t} className="flex gap-3"><span aria-hidden>✓</span>{t}</li>
          ))}
        </ul>
      </section>
      <section className="flex flex-[1_1_420px] flex-col items-center justify-center gap-6 p-8 md:p-14">
        <LangSwitch />
        {children}
      </section>
    </div>
  );
}
