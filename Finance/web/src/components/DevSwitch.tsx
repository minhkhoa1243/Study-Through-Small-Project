"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { errorText, useI18n } from "@/lib/i18n";
import { homeFor, useSession } from "@/lib/session";
import { cx } from "./ui";

export const ROLES: { role: "admin" | "business" | "verifier"; vi: string; en: string; dvi: string; den: string }[] = [
  { role: "admin", vi: "Quản trị", en: "Administrator", dvi: "Dashboard, bộ tiêu chí, kho tri thức, duyệt chuyên viên, hoàn tiền, nhật ký", den: "Dashboard, criteria, knowledge, verifiers, refunds, audit log" },
  { role: "business", vi: "Doanh nghiệp mẫu", en: "Sample company", dvi: "Có sẵn hồ sơ và 18 tài liệu mẫu, bấm kiểm tra được ngay", den: "Pre-filled profile and 18 sample documents, ready to check" },
  { role: "verifier", vi: "Chuyên viên mẫu", en: "Sample verifier", dvi: "Đã được duyệt, nhận hồ sơ khi doanh nghiệp đặt lịch", den: "Approved; receives dossiers when a company books" },
];

let cfgCache: Promise<any> | null = null;
export function useDevSwitch() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    cfgCache ??= api("/auth/config").catch(() => ({}));
    cfgCache.then((c) => setOn(!!c.dev_switch));
  }, []);
  return on;
}

export function useSwitchRole() {
  const { reload } = useSession();
  const router = useRouter();
  const { tr } = useI18n();
  const [busy, setBusy] = useState<string>("");
  const [err, setErr] = useState("");
  async function go(role: string) {
    setBusy(role);
    setErr("");
    try {
      await api("/auth/dev-switch", { json: { role } });
      const me = await reload();
      router.replace(homeFor(me));
    } catch (e) {
      setErr(errorText(e, tr));
    } finally {
      setBusy("");
    }
  }
  return { go, busy, err };
}

/** Nút trên thanh đầu trang: đổi vai trò bằng một cú bấm khi chạy thử. */
export function DevSwitchBar() {
  const on = useDevSwitch();
  const { tr } = useI18n();
  const { me } = useSession();
  const { go, busy } = useSwitchRole();
  const [open, setOpen] = useState(false);
  if (!on) return null;
  const role = me?.user?.role;
  const cur = ROLES.find((r) => r.role === role);
  return (
    <div className="no-print relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-h-11 items-center gap-2 rounded-full border border-[#ecd9a8] bg-warn-soft px-4 text-[13px] font-semibold text-warn">
        ⇄ <span className="hidden sm:inline">{tr("Đổi vai trò", "Switch role")}{cur ? ` · ${tr(cur.vi, cur.en)}` : ""}</span>
      </button>
      {open && (
        <div className="absolute left-0 z-30 mt-2 flex w-[min(300px,calc(100vw-32px))] flex-col gap-2 rounded-[14px] border border-[#ecd9a8] bg-white p-3 shadow-xl">
          <p className="m-0 text-[12px] leading-snug text-warn"><b>{tr("Chế độ chạy thử.", "Test mode.")}</b> {tr("Chuyển vai trò không cần đăng nhập. Tự tắt khi cấu hình Google thật.", "Switch roles without signing in. Turns off once real Google sign-in is configured.")}</p>
          {ROLES.map((r) => (
            <button key={r.role} disabled={!!busy} onClick={() => go(r.role).then(() => setOpen(false))}
              className={cx("flex flex-col rounded-[10px] border px-3 py-2 text-left", role === r.role ? "border-brand bg-brand-soft" : "border-line hover:border-brand")}>
              <span className="text-[14px] font-semibold">{busy === r.role ? "…" : tr(r.vi, r.en)}{role === r.role ? tr(" · đang dùng", " · current") : ""}</span>
              <span className="text-[12px] text-muted">{tr(r.dvi, r.den)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Khối vào nhanh trên trang đăng nhập. */
export function QuickEnter() {
  const on = useDevSwitch();
  const { tr } = useI18n();
  const { go, busy, err } = useSwitchRole();
  if (!on) return null;
  return (
    <div className="flex flex-col gap-3 rounded-[12px] border-2 border-brand bg-brand-soft p-4">
      <p className="m-0 text-[15px] font-bold text-brand">{tr("Vào nhanh để chạy thử", "Quick entry for testing")}</p>
      <p className="m-0 text-[13px] text-ink">{tr("Một cú bấm, không cần email. Đổi vai trò bất cứ lúc nào bằng nút ⇄ trên đầu trang.", "One click, no email. Switch any time with the ⇄ button at the top.")}</p>
      {ROLES.map((r) => (
        <button key={r.role} disabled={!!busy} onClick={() => go(r.role)}
          className={cx("flex flex-col rounded-[10px] border bg-white px-4 py-3 text-left hover:border-brand", r.role === "admin" ? "border-brand" : "border-line")}>
          <span className="text-[15px] font-semibold">{busy === r.role ? tr("Đang vào…", "Entering…") : tr(`Vào với vai trò ${r.vi}`, `Enter as ${r.en}`)}</span>
          <span className="text-[13px] text-muted">{tr(r.dvi, r.den)}</span>
        </button>
      ))}
      {err && <p className="m-0 text-[13px] font-semibold text-bad">{err}</p>}
    </div>
  );
}
