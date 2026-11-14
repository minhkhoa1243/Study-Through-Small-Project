"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useGuest } from "@/lib/guest";
import { useI18n } from "@/lib/i18n";
import { ChatWidget } from "./Chat";
import { cx, LangSwitch, Logo } from "./ui";

const NAV = [
  { href: "/", vi: "Chấm điểm hồ sơ", en: "Score a dossier" },
  { href: "/legal", vi: "Tra cứu pháp lý", en: "Legal library" },
  { href: "/assistant", vi: "Trợ lý ESG", en: "ESG assistant" },
];

/** Khung trang của chế độ gọn: thanh điều hướng ba mục và nút trợ lý nổi. Không đăng nhập. */
export function SimpleShell({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  const { tr } = useI18n();
  const { guest } = useGuest();
  const path = usePathname();
  const norm = (p: string) => (p.length > 1 ? p.replace(/\/$/, "") : p);
  return (
    <div className="flex min-h-screen flex-col">
      <header className="no-print sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
        <div className={cx("mx-auto flex w-full flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 md:px-8", wide ? "max-w-[1400px]" : "max-w-[1120px]")}>
          <Link href="/" className="flex items-center gap-2.5 text-ink no-underline">
            <Logo />
            <span className="text-[17px] font-bold">{tr("Chấm điểm ESG", "ESG Scoring")}</span>
          </Link>
          <nav aria-label={tr("Điều hướng chính", "Main navigation")} className="order-3 flex w-full gap-1 overflow-x-auto md:order-none md:w-auto">
            {NAV.map((n) => {
              const active = norm(path) === norm(n.href);
              return (
                <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
                  className={cx("flex min-h-10 shrink-0 items-center rounded-lg px-3 text-[15px] no-underline", active ? "bg-brand-soft font-semibold text-brand" : "text-ink hover:bg-page")}>
                  {tr(n.vi, n.en)}
                </Link>
              );
            })}
          </nav>
          <LangSwitch className="ml-auto" />
        </div>
      </header>
      <main className={cx("mx-auto flex w-full flex-1 flex-col gap-6 px-4 pb-32 pt-6 md:px-8", wide ? "max-w-[1400px]" : "max-w-[1120px]")}>{children}</main>
      <footer className="no-print border-t border-line bg-white px-4 py-5 text-center text-[13px] text-muted">
        {tr("Bản dùng thử. Điểm là đánh giá tự động về mức sẵn sàng của hồ sơ ESG, không thay quyết định cho vay của ngân hàng và không phải tư vấn pháp lý.",
          "Trial version. The score is an automated readiness assessment, not a lending decision or legal advice.")}
      </footer>
      {norm(path) !== "/assistant" && <ChatWidget assessmentId={guest?.assessment_id ?? null} path={path} />}
    </div>
  );
}
