"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { fmtDateTime, useI18n } from "@/lib/i18n";
import { homeFor, useSession } from "@/lib/session";
import { ChatWidget } from "./Chat";
import { DevSwitchBar } from "./DevSwitch";
import { cx, LangSwitch, Loading, Logo } from "./ui";

type NavItem = { href: string; vi: string; en: string; match?: (p: string) => boolean };

function useCurrentAssessment(enabled: boolean): number | null {
  const params = useParams<{ id?: string }>();
  const [latest, setLatest] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let saved: number | null = null;
    try {
      saved = Number(localStorage.getItem("currentAssessment")) || null;
    } catch {}
    api("/assessments")
      .then((list: any[]) => setLatest(list.find((a) => a.id === saved)?.id ?? list[0]?.id ?? null))
      .catch(() => {});
  }, [enabled]);
  const fromUrl = params?.id ? Number(params.id) : null;
  useEffect(() => {
    if (fromUrl) {
      try {
        localStorage.setItem("currentAssessment", String(fromUrl));
      } catch {}
    }
  }, [fromUrl]);
  return fromUrl ?? latest;
}

function Bell() {
  const { tr, pick } = useI18n();
  const { me, reload } = useSession();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<any[]>([]);
  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      setItems(await api("/notifications"));
      if (me?.unread) {
        await api("/notifications/read", { method: "POST" });
        reload();
      }
    }
  }
  return (
    <div className="relative">
      <button onClick={toggle} aria-expanded={open} aria-label={tr("Thông báo", "Notifications")} className="relative flex size-11 items-center justify-center rounded-full border border-line bg-white hover:border-brand">
        <svg aria-hidden width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M5 8a5 5 0 0110 0c0 4 2 5 2 5H3s2-1 2-5" /><path d="M8.5 16a1.6 1.6 0 003 0" /></svg>
        {!!me?.unread && <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-bad px-1 text-center text-[11px] font-bold leading-5 text-white">{me.unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 max-h-[420px] w-[min(380px,calc(100vw-32px))] overflow-auto rounded-[14px] border border-line bg-white p-2 shadow-xl">
          {items.length === 0 && <p className="m-0 p-4 text-[14px] text-muted">{tr("Chưa có thông báo.", "No notifications yet.")}</p>}
          {items.map((n) => (
            <Link key={n.id} href={n.link || "#"} onClick={() => setOpen(false)} className="block rounded-[10px] p-3 text-ink no-underline hover:bg-page">
              <span className="block text-[14px] font-semibold">{pick(n.title)}</span>
              {pick(n.body) && <span className="block text-[13px] leading-snug text-muted">{pick(n.body)}</span>}
              <span className="block text-[12px] text-muted">{fmtDateTime(n.at)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function AppShell({ children, roles, wide }: { children: React.ReactNode; roles: string[]; wide?: boolean }) {
  const { me, loading, logout } = useSession();
  const { tr } = useI18n();
  const router = useRouter();
  const path = usePathname();
  const role = me?.user?.role as string | undefined;
  const allowed = !!me && !!role && roles.includes(role) && (role !== "business" || !!me.company);
  const aid = useCurrentAssessment(allowed && role === "business");

  useEffect(() => {
    if (loading) return;
    if (!me) router.replace(`/login?next=${encodeURIComponent(path)}`);
    else if (!allowed) router.replace(homeFor(me));
  }, [loading, me, allowed, router, path]);

  if (loading || !allowed) return <div className="mx-auto max-w-5xl px-6"><Loading /></div>;

  const nav: NavItem[] =
    role === "business"
      ? [
          { href: "/dashboard", vi: "Tổng quan", en: "Overview" },
          { href: "/company", vi: "Hồ sơ doanh nghiệp", en: "Company profile" },
          ...(aid
            ? [
                { href: `/assessments/${aid}/criteria`, vi: "Chọn bộ tiêu chí", en: "Criteria", match: (p: string) => /\/criteria$/.test(p) },
                { href: `/assessments/${aid}/upload`, vi: "Tải tài liệu", en: "Documents" },
                { href: `/assessments/${aid}/results`, vi: "Kết quả", en: "Results", match: (p: string) => p.includes("/results") || p.includes("/processing") || /\/criteria\/\d+/.test(p) },
                { href: `/assessments/${aid}/booking`, vi: "Thẩm tra", en: "Verification" },
                { href: `/assessments/${aid}/codes`, vi: "Mã hồ sơ", en: "Dossier codes" },
              ]
            : []),
          { href: "/banks", vi: "Danh bạ ngân hàng", en: "Bank directory" },
          { href: "/assistant", vi: "Trợ lý ESG", en: "ESG assistant" },
          { href: "/payments", vi: "Thanh toán", en: "Payments", match: (p: string) => p.startsWith("/payments") },
          { href: "/settings", vi: "Cài đặt", en: "Settings" },
        ]
      : role === "verifier"
        ? [
            { href: "/verifier", vi: "Hồ sơ được giao", en: "Assigned dossiers", match: (p: string) => p.startsWith("/verifier") },
            { href: "/assistant", vi: "Trợ lý ESG", en: "ESG assistant" },
            { href: "/settings", vi: "Cài đặt", en: "Settings" },
          ]
        : [
            { href: "/admin", vi: "Quản trị", en: "Administration", match: (p: string) => p.startsWith("/admin") },
            { href: "/settings", vi: "Cài đặt", en: "Settings" },
          ];

  const initials = (me!.user.name || me!.user.email).split(/\s+/).map((w: string) => w[0]).slice(-2).join("").toUpperCase();

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <nav aria-label={tr("Điều hướng chính", "Main navigation")} className="no-print flex shrink-0 flex-col gap-6 border-b border-line bg-white px-4 py-5 md:sticky md:top-0 md:h-screen md:w-[236px] md:border-b-0 md:border-r">
        <Link href={homeFor(me)} className="flex items-center gap-2.5 px-2 text-ink no-underline">
          <Logo />
          <span className="text-[17px] font-bold">{tr("Thẩm định ESG", "ESG Readiness")}</span>
        </Link>
        <div className="flex gap-1 overflow-x-auto md:flex-col">
          {nav.map((n) => {
            const active = n.match ? n.match(path) : path === n.href || path.startsWith(n.href + "/");
            return (
              <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined}
                className={cx("flex min-h-11 shrink-0 items-center rounded-lg px-3 text-[15px] no-underline", active ? "bg-brand-soft font-semibold text-brand" : "text-ink hover:bg-page")}>
                {tr(n.vi, n.en)}
              </Link>
            );
          })}
        </div>
        <div className="mt-auto hidden flex-col gap-3 border-t border-line pt-4 md:flex">
          <div className="flex items-center gap-2.5 px-1">
            <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[13px] font-bold text-brand">{initials}</span>
            <div className="flex min-w-0 flex-col text-[13px]">
              <span className="truncate font-semibold">{me!.user.name}</span>
              <span className="truncate text-muted">{me!.user.email}</span>
            </div>
          </div>
          <button onClick={logout} className="self-start px-1 text-[13px] font-semibold text-brand underline">{tr("Đăng xuất", "Sign out")}</button>
        </div>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="no-print flex flex-wrap items-center justify-end gap-3 px-6 pt-4 md:px-10">
          <DevSwitchBar />
          <LangSwitch />
          <Bell />
          <button onClick={logout} className="text-[13px] font-semibold text-brand underline md:hidden">{tr("Đăng xuất", "Sign out")}</button>
        </div>
        <main className={cx("flex w-full flex-col gap-6 px-6 pb-32 pt-4 md:px-10", wide ? "max-w-[1400px]" : "max-w-[1120px]")}>{children}</main>
      </div>
      {path !== "/assistant" && <ChatWidget assessmentId={role === "business" ? aid : null} path={path} />}
    </div>
  );
}
