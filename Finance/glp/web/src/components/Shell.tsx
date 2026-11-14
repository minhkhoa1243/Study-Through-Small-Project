"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, download, errorText } from "@/lib/api";
import { useApp } from "@/lib/app";
import { monthLabel } from "@/lib/fmt";
import { ChatWidget } from "./Chat";
import { Ico } from "./icons";
import { Button, cx, inputCls, Loading, Notice } from "./ui";

const NAV: { group: string; items: [string, string, string][] }[] = [
  { group: "Không gian làm việc", items: [
    ["/", "Tổng quan", "dashboard"], ["/import", "Nhập dữ liệu", "upload"], ["/fleet", "Đội xe", "truck"], ["/operations", "Chuyến & nhiên liệu", "route"],
    ["/quality", "Chất lượng dữ liệu", "shield"], ["/reports", "Báo cáo", "report"], ["/readiness", "Tài trợ xanh", "bank"], ["/settings", "Cài đặt", "settings"],
  ] },
  { group: "Tham chiếu", items: [["/methods", "Phương pháp & hệ số", "method"], ["/admin", "Quản trị hệ số", "key"], ["/legal", "Tra cứu pháp lý", "scale"], ["/assistant", "Trợ lý", "chat"]] },
];

type ShellProps = {
  title: string; eyebrow?: string; sub?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode;
  needsPeriod?: boolean; meta?: React.ReactNode; crumb?: string;
};

const SIDEBAR_KEY = "glp-sidebar";
const norm = (p: string) => (p.length > 1 ? p.replace(/\/$/, "") : p);

export function Shell({ title, eyebrow, sub, actions, children, needsPeriod, meta, crumb }: ShellProps) {
  const { org, me, failed, period, periods } = useApp();
  const path = usePathname();
  const here = NAV.flatMap((g) => g.items).find(([h]) => h === norm(path));
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(SIDEBAR_KEY) === "1");
    } catch {}
  }, []);
  useEffect(() => setDrawer(false), [path]);
  useEffect(() => {
    if (!drawer) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    document.addEventListener("keydown", esc);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = "";
    };
  }, [drawer]);
  function toggle() {
    setCollapsed((c) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, c ? "0" : "1");
      } catch {}
      return !c;
    });
  }
  return (
    <div className="flex min-h-screen">
      <aside aria-label="Thanh bên" className={cx("no-print sticky top-0 hidden h-screen shrink-0 flex-col overflow-hidden bg-navy text-white transition-[width] duration-200 lg:flex",
        collapsed ? "w-[76px]" : "w-[248px]")}>
        <SideContent compact={collapsed} path={path} orgName={org?.legal_name} />
      </aside>
      {drawer && (
        <div className="no-print fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu điều hướng">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[min(288px,86vw)] flex-col overflow-y-auto bg-navy text-white shadow-2xl">
            <button onClick={() => setDrawer(false)} aria-label="Đóng menu" className="absolute right-3 top-4 rounded-lg p-2 text-white/80 hover:bg-navy-2 hover:text-white">
              <Ico name="close" size={20} />
            </button>
            <SideContent compact={false} path={path} orgName={org?.legal_name} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {me?.tester && <TesterBanner />}
        <header className="no-print sticky top-0 z-30 flex items-center gap-2 border-b border-line bg-white/95 px-3 py-2.5 backdrop-blur sm:gap-3 sm:px-5 md:px-8">
          <button onClick={() => setDrawer(true)} aria-label="Mở menu" aria-expanded={drawer} className="rounded-lg p-2 text-ink hover:bg-page lg:hidden">
            <Ico name="menu" size={22} />
          </button>
          <button onClick={toggle} aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"} aria-pressed={collapsed} title={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
            className="hidden rounded-lg p-2 text-muted hover:bg-page hover:text-ink lg:inline-flex">
            <Ico name="panel" size={20} />
          </button>
          <nav aria-label="Vị trí" className="flex min-w-0 flex-1 items-center text-[13.5px] text-muted">
            <span className="hidden shrink-0 md:inline">Không gian làm việc</span><span className="mx-2.5 hidden text-line md:inline">/</span>
            <span className="truncate font-medium text-ink">{crumb ?? here?.[1] ?? title}</span>
          </nav>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <SampleMenu />
            <span className="hidden h-7 w-px bg-line sm:block" />
            <UserMenu />
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-5 px-4 pb-24 pt-6 sm:px-5 md:px-8">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div className="flex min-w-0 max-w-3xl flex-[1_1_420px] flex-col gap-1">
              {eyebrow && <span className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-brand">{eyebrow}</span>}
              <h1 className="m-0 break-words text-[24px] font-bold leading-tight tracking-tight sm:text-[28px]">{title}</h1>
              {sub && <p className="m-0 text-[14.5px] leading-relaxed text-muted">{sub}</p>}
            </div>
            {(periods.length > 0 || actions) && (
              <div className="flex flex-wrap items-center gap-2.5">
                {periods.length > 0 && <PeriodPicker />}
                {actions}
              </div>
            )}
          </div>
          {me?.role === "VIEWER" && <Notice tone="info">Bạn đang ở vai trò <b>Chỉ xem</b>: xem được mọi trang nhưng không thay đổi được dữ liệu.</Notice>}
          {failed ? <Notice tone="bad">Không kết nối được máy chủ. Hãy tải lại trang.</Notice>
            : !org ? <Loading />
              : needsPeriod && !period ? <EmptyData />
                : children}
          {meta && <div className="mt-auto flex flex-wrap justify-between gap-2 border-t border-line pt-3 text-[12.5px] text-muted">{meta}</div>}
        </main>
      </div>
      {norm(path) !== "/assistant" && <ChatWidget />}
    </div>
  );
}

function SideContent({ compact, path, orgName }: { compact: boolean; path: string; orgName?: string }) {
  return (
    <>
      <Link href="/" title="GLP · LogisTrust" className={cx("block shrink-0 pb-4 pt-5 text-white no-underline hover:text-white", compact ? "px-0" : "px-5")}>
        <span className={cx("flex items-center gap-2.5", compact && "justify-center")}>
          <span aria-hidden className="flex flex-col gap-[3px]"><i className="block h-[6px] w-5 rounded-[2px] bg-lime" /><i className="block h-[6px] w-5 rounded-[2px] bg-leaf" /><i className="block h-[6px] w-5 rounded-[2px] bg-teal" /></span>
          {compact ? <span className="sr-only">GLP</span> : <span className="flex items-baseline gap-1.5 whitespace-nowrap"><b className="text-[24px] tracking-tight">GLP</b><span className="text-[14px] text-white/80">/ LogisTrust</span></span>}
        </span>
        {!compact && <span className="mt-1 block whitespace-nowrap text-[10.5px] font-semibold uppercase tracking-[0.08em] text-white/60">Green Logistics Platform</span>}
      </Link>
      <div aria-hidden className={cx("h-[3px] shrink-0 rounded-full bg-gradient-to-r from-lime via-leaf to-teal", compact ? "mx-4" : "mx-5")} />
      <nav aria-label="Điều hướng" className="flex flex-1 flex-col overflow-y-auto overflow-x-hidden px-3 pt-4">
        {NAV.map((g) => (
          <div key={g.group} className="mb-3 flex flex-col gap-1">
            {compact ? <span aria-hidden className="mx-2 mb-1 h-px bg-navy-line" /> : <span className="whitespace-nowrap px-3 pb-1.5 pt-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-white/50">{g.group}</span>}
            {g.items.map(([href, label, icon]) => {
              const active = norm(path) === href;
              return (
                <Link key={href} href={href} aria-current={active ? "page" : undefined} title={compact ? label : undefined}
                  className={cx("flex min-h-10 items-center gap-3 rounded-lg py-2 text-[14px] no-underline", compact ? "justify-center px-0" : "px-3",
                    active ? "bg-navy-2 font-semibold text-white shadow-[inset_3px_0_0_var(--color-lime)]" : "text-white/80 hover:bg-navy-2/60 hover:text-white")}>
                  <span className={cx("shrink-0", active ? "text-lime" : "text-white/70")}><Ico name={icon} /></span>
                  {compact ? <span className="sr-only">{label}</span> : <span className="truncate">{label}</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      {!compact && (
        <div className="shrink-0 px-3 pb-3">
          <div className="rounded-[10px] bg-navy-2 px-4 py-3.5">
            <b className="block text-[13.5px]">Minh bạch từng con số.</b>
            <span className="mt-1 block text-[12.5px] text-white/70">GLEC v3.3 / ISO 14083</span>
            <Link href="/methods" className="mt-2.5 flex items-center gap-1 text-[12.5px] font-semibold text-lime no-underline hover:text-white">
              Xem phương pháp <Ico name="external" size={13} />
            </Link>
          </div>
        </div>
      )}
      <div title={compact ? orgName || "Tổ chức chưa đặt tên" : undefined} className={cx("flex shrink-0 items-center gap-3 border-t border-navy-line py-4", compact ? "justify-center px-0" : "px-5")}>
        <span className="shrink-0 text-white/80"><Ico name="building" size={20} /></span>
        {!compact && (
          <span className="min-w-0">
            <b className="block truncate text-[13.5px]">{orgName || "Tổ chức chưa đặt tên"}</b>
            <span className="block text-[12px] text-white/60">Không gian demo</span>
          </span>
        )}
      </div>
    </>
  );
}

function TesterBanner() {
  const { me, signedIn } = useApp();
  if (!me) return null;
  return (
    <div className="no-print flex flex-wrap items-center gap-x-3 gap-y-1 bg-lime-soft px-4 py-1.5 text-[13px] text-ink sm:px-8" role="status">
      <b className="rounded bg-lime px-1.5 py-0.5 text-[11.5px] uppercase tracking-wide">Chế độ tester</b>
      <span className="min-w-0">Vai trò <b>{me.role_label}</b> · <span className="font-mono text-[12px]">{me.actor}</span></span>
      <button className="ml-auto font-semibold text-brand-dark underline" onClick={async () => signedIn(await api("/auth/logout", { method: "POST" }))}>Thoát chế độ tester</button>
    </div>
  );
}

const ROLE_HINT: Record<string, string> = {
  OWNER: "Toàn quyền trong tổ chức, phát hành báo cáo.",
  ANALYST: "Nhập, xử lý ngoại lệ, tính toán; không phát hành.",
  VIEWER: "Chỉ xem, không thay đổi dữ liệu.",
  ADMIN: "Quản trị hệ số (maker-checker). Cần mã Admin.",
};

function UserMenu() {
  const { me, signedIn } = useApp();
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<any>(null);
  const [code, setCode] = useState("");
  const [askCode, setAskCode] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  useEffect(() => {
    if (open) api("/auth/me").then(setInfo).catch(() => {});
    else {
      setAskCode(false);
      setCode("");
      setErr("");
    }
  }, [open]);
  async function login(role: string) {
    if (role === "ADMIN" && !askCode) return setAskCode(true);
    setBusy(role);
    setErr("");
    try {
      signedIn(await api("/auth/tester", { json: { role, code: role === "ADMIN" ? code : "" } }));
      setOpen(false);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy("");
    }
  }
  const label = me ? (me.tester ? me.role_label : "Khách") : "…";
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-page">
        <span className={cx("grid size-8 place-items-center rounded-full", me?.tester ? "bg-lime text-ink" : "bg-page text-ink ring-1 ring-line")}><Ico name="user" size={18} /></span>
        <span className="hidden flex-col text-left leading-tight sm:flex">
          <b className="text-[13.5px]">{label}</b>
          <span className="text-[12px] text-muted">{me?.tester ? "Đăng nhập tester" : "Không cần đăng nhập"}</span>
        </span>
        <span className="hidden text-muted sm:inline"><Ico name="chevron" size={14} /></span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-[min(340px,calc(100vw-24px))] rounded-[12px] border border-line bg-white p-2 shadow-xl">
          <div className="px-2 pb-2 pt-1">
            <b className="block text-[14px]">Đăng nhập nhanh (tester)</b>
            <span className="text-[12.5px] text-muted">Giữ nguyên dữ liệu đang xem, đổi vai trò để thử phân quyền. Mỗi lần đăng nhập là một người dùng mới.</span>
          </div>
          {info && !info.tester_login ? <p className="m-0 px-2 py-2 text-[13px] text-muted">Máy chủ đã tắt đăng nhập tester.</p> : (
            <div className="flex flex-col gap-1">
              {(info?.roles ?? [{ role: "OWNER", label: "Chủ doanh nghiệp" }, { role: "ANALYST", label: "Chuyên viên dữ liệu" }, { role: "VIEWER", label: "Chỉ xem" }, { role: "ADMIN", label: "Quản trị hệ số" }])
                .map((r: any) => (
                  <button key={r.role} role="menuitem" disabled={!!busy || (r.role === "ADMIN" && info && !info.admin_enabled)} onClick={() => login(r.role)}
                    className={cx("flex w-full items-start gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-page disabled:opacity-55", me?.tester && me.role === r.role && "bg-brand-soft")}>
                    <span className="mt-0.5 text-brand">{r.role === "ADMIN" ? <Ico name="key" size={18} /> : <Ico name="user" size={18} />}</span>
                    <span className="min-w-0">
                      <b className="block text-[14px]">{busy === r.role ? "Đang đăng nhập…" : r.label}</b>
                      <span className="block text-[12.5px] text-muted">{r.role === "ADMIN" && info && !info.admin_enabled ? "Máy chủ chưa đặt mã Admin (TESTER_ADMIN_CODE_SHA256)." : ROLE_HINT[r.role]}</span>
                    </span>
                  </button>
                ))}
              {askCode && (
                <form className="flex flex-col gap-2 rounded-lg bg-page p-2.5" onSubmit={(e) => (e.preventDefault(), login("ADMIN"))}>
                  <label className="text-[13px] font-semibold" htmlFor="admin-code">Mã Admin</label>
                  <input id="admin-code" type="password" autoComplete="off" autoFocus value={code} onChange={(e) => setCode(e.target.value)} className={inputCls} placeholder="Mã do người quản trị cấp" />
                  <Button type="submit" busy={busy === "ADMIN"} disabled={!code.trim()}>Vào quyền Admin</Button>
                  <span className="text-[12px] text-muted">Máy chủ chỉ lưu mã băm SHA-256. Sai 5 lần bị khóa 15 phút.</span>
                </form>
              )}
            </div>
          )}
          {err && <p className="m-0 px-2 py-2 text-[13px] font-semibold text-bad">{err}</p>}
          {me?.tester && (
            <>
              <div className="my-1.5 h-px bg-line" />
              <button role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[14px] font-semibold hover:bg-page"
                onClick={async () => (signedIn(await api("/auth/logout", { method: "POST" })), setOpen(false))}>
                <Ico name="logout" size={18} /> Thoát chế độ tester
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function EmptyData() {
  return (
    <div className="flex flex-col items-start gap-3 rounded-[12px] border border-line bg-white p-6">
      <b className="text-[17px]">Chưa có dữ liệu</b>
      <p className="m-0 text-[14px] text-muted">Nhập tệp ở trang Nhập dữ liệu, hoặc mở <b>Dữ liệu mẫu</b> ở góc trên để nạp một nhà xe mẫu 6 tháng.</p>
      <Link href="/import" className="rounded-lg bg-navy px-4 py-2.5 text-[14px] font-semibold !text-white no-underline">Nhập dữ liệu</Link>
    </div>
  );
}

function PeriodPicker() {
  const { periods, period, setPeriod } = useApp();
  return (
    <label className="relative flex min-h-11 items-center gap-2 rounded-[10px] border border-line bg-white pl-3 pr-2 text-[14px] font-medium">
      <span className="text-ink"><Ico name="calendar" /></span>
      <span className="sr-only">Kỳ báo cáo</span>
      <select value={period ?? ""} onChange={(e) => setPeriod(e.target.value)} className="appearance-none bg-transparent pr-6 outline-none">
        {periods.map((p) => <option key={p.period} value={p.period}>{monthLabel(p.period)}</option>)}
      </select>
      <span className="pointer-events-none absolute right-2.5 text-muted"><Ico name="chevron" size={16} /></span>
    </label>
  );
}

function SampleMenu() {
  const { refresh, setPeriod } = useApp();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  async function load(full: boolean) {
    setBusy(full ? "full" : "load");
    setMsg("");
    try {
      const r: any = await api("/samples/load", { json: { full } });
      setPeriod(r.period);
      refresh();
      setOpen(false);
      router.push(full ? "/" : "/import");
    } catch (e) {
      setMsg(errorText(e));
    } finally {
      setBusy("");
    }
  }
  async function reset() {
    if (!window.confirm("Bắt đầu không gian làm việc mới, trống? Trình duyệt này sẽ không còn thấy dữ liệu hiện tại.")) return;
    await api("/session/reset", { method: "POST" });
    window.location.href = "/";
  }
  const item = "flex w-full flex-col items-start rounded-lg px-3 py-2.5 text-left hover:bg-page disabled:opacity-60";
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex items-center gap-1 whitespace-nowrap rounded-full bg-page px-3 py-1.5 text-[13px] font-medium text-ink ring-1 ring-line hover:ring-brand sm:px-3.5">
        <span className="sm:hidden"><Ico name="database" size={16} /></span><span className="sr-only sm:not-sr-only">Dữ liệu mẫu</span> <Ico name="chevron" size={14} />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[min(340px,calc(100vw-32px))] rounded-[12px] border border-line bg-white p-1.5 shadow-xl">
          <button className={item} disabled={!!busy} onClick={() => load(true)}>
            <b className="text-[14px]">{busy === "full" ? "Đang nạp và tính 6 kỳ…" : "Nạp mẫu và chấm luôn"}</b>
            <span className="text-[12.5px] text-muted">Nhà xe mẫu 6 tháng: nhập, xử lý ngoại lệ bằng lý do mẫu, tính và tạo báo cáo.</span>
          </button>
          <button className={item} disabled={!!busy} onClick={() => load(false)}>
            <b className="text-[14px]">{busy === "load" ? "Đang nạp…" : "Chỉ nạp dữ liệu mẫu"}</b>
            <span className="text-[12.5px] text-muted">Tự xem dòng lỗi, xử lý ngoại lệ rồi bấm tính.</span>
          </button>
          <button className={item} disabled={!!busy} onClick={() => download("/samples.zip", "glp-du-lieu-mau.zip")}>
            <b className="text-[14px]">Tải CSV mẫu (.zip)</b>
            <span className="text-[12.5px] text-muted">Để thử tải tệp lên bằng tay.</span>
          </button>
          <div className="my-1 h-px bg-line" />
          <button className={item} onClick={reset}>
            <b className="text-[14px] text-bad">Không gian mới, trống</b>
          </button>
          {msg && <p className="m-0 px-3 py-2 text-[13px] font-semibold text-bad">{msg}</p>}
        </div>
      )}
    </div>
  );
}

export const runMeta = (r: any) => r && (
  <>
    <span>GLEC v3.3 / ISO 14083:2023 · Đường bộ, WTW · Run #{r.id} · Factor set {r.factor_set_version}{r.uses_test_factors ? " (TEST, minh họa)" : ""}</span>
    <span>Đầy đủ {r.dqi?.components?.completeness ? Math.round(Number(r.dqi.components.completeness)) : "—"}% · Ước tính {r.total?.estimated_share_pct ? Number(r.total.estimated_share_pct).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) : 0}%</span>
  </>
);
