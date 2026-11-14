"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useI18n } from "@/lib/i18n";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; busy?: boolean };
export function Button({ variant = "primary", busy, className, children, disabled, ...rest }: BtnProps) {
  const styles = {
    primary: "bg-brand text-white hover:bg-brand-dark border border-brand",
    secondary: "bg-surface text-ink border border-line hover:border-brand",
    ghost: "bg-transparent text-brand border border-transparent hover:bg-brand-soft",
    danger: "bg-surface text-bad border border-bad-line hover:bg-bad-soft",
  }[variant];
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      className={cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-[15px] font-semibold transition-colors", styles, className)}
    >
      {busy && <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export function LinkButton({ href, variant = "primary", className, children }: { href: string; variant?: "primary" | "secondary"; className?: string; children: React.ReactNode }) {
  const styles = variant === "primary" ? "bg-brand !text-white hover:bg-brand-dark" : "bg-surface !text-ink border border-line hover:border-brand";
  return (
    <Link href={href} className={cx("inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-[15px] font-semibold no-underline", styles, className)}>
      {children}
    </Link>
  );
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLElement> & { as?: string }) {
  return (
    <section {...rest} className={cx("min-w-0 rounded-[14px] border border-line bg-surface p-6", className)}>
      {children}
    </section>
  );
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-1.5">
        <h1 className="m-0 text-[26px] font-bold leading-tight">{title}</h1>
        {sub && <p className="m-0 text-[15px] text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </header>
  );
}

const ICONS: Record<string, React.ReactNode> = {
  check: <path d="M4 10.5l4 4 8-9" />,
  x: <path d="M5 5l10 10M15 5L5 15" />,
  alert: (
    <>
      <path d="M10 4v8" />
      <path d="M10 16v.2" />
    </>
  ),
  eye: (
    <>
      <circle cx="10" cy="10" r="3" />
      <path d="M2 10c2-4 5-6 8-6s6 2 8 6c-2 4-5 6-8 6s-6-2-8-6z" />
    </>
  ),
  dash: <path d="M5 10h10" />,
  clock: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 6v4l3 2" />
    </>
  ),
  shield: <path d="M10 2.5l6 2.5v4.5c0 4-2.6 6.7-6 8-3.4-1.3-6-4-6-8V5z" />,
  lock: (
    <>
      <rect x="4" y="9" width="12" height="8" rx="2" />
      <path d="M7 9V6.5a3 3 0 016 0V9" />
    </>
  ),
  upload: (
    <>
      <path d="M10 13V3.5M6 7l4-4 4 4" />
      <path d="M3.5 13v2.5a1 1 0 001 1h11a1 1 0 001-1V13" />
    </>
  ),
  search: (
    <>
      <circle cx="9" cy="9" r="5.5" />
      <path d="M13 13l4 4" />
    </>
  ),
};

export function Icon({ name, size = 14, className }: { name: keyof typeof ICONS | string; size?: number; className?: string }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      {ICONS[name]}
    </svg>
  );
}

export type Tone = "ok" | "warn" | "bad" | "neutral" | "info";
const TONES: Record<Tone, string> = {
  ok: "bg-brand-soft text-brand-dark",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  neutral: "bg-page text-ink",
  info: "bg-teal-soft text-teal-dark",
};

export function Badge({ tone = "neutral", icon, children, className }: { tone?: Tone; icon?: string; children: React.ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-semibold", TONES[tone], className)}>
      {icon && <Icon name={icon} />}
      {children}
    </span>
  );
}

/** Năm trạng thái của tiêu chí: luôn có biểu tượng và chữ, không chỉ dựa vào màu. */
export function StatusBadge({ status }: { status: string }) {
  const { tr } = useI18n();
  const m: Record<string, [Tone, string, string, string]> = {
    pass: ["ok", "check", "Đạt", "Met"],
    fail: ["bad", "x", "Chưa đạt", "Not met"],
    missing: ["warn", "alert", "Thiếu bằng chứng", "Missing evidence"],
    na: ["neutral", "dash", "Không áp dụng", "Not applicable"],
    review: ["neutral", "eye", "Cần người xem", "Needs review"],
    enough: ["ok", "check", "Đủ", "Enough"],
  };
  const [tone, icon, vi, en] = m[status] ?? ["neutral", "dash", status, status];
  return (
    <Badge tone={tone} icon={icon}>
      {tr(vi, en)}
    </Badge>
  );
}

export function LevelBadge({ level }: { level: string }) {
  const { tr } = useI18n();
  const m: Record<string, [Tone, string, string]> = {
    self: ["warn", "Tự khai", "Self-declared"],
    auto: ["info", "Đã đối chiếu tự động", "Automatically cross-checked"],
    verified: ["ok", "Đã được chuyên viên xác nhận", "Verifier-confirmed"],
  };
  const [tone, vi, en] = m[level] ?? m.self;
  return (
    <Badge tone={tone} icon="shield">
      {tr(vi, en)}
    </Badge>
  );
}

export function Progress({ value, className, label }: { value: number; className?: string; label?: string }) {
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)} aria-label={label} className={cx("h-2 rounded-full bg-brand-soft", className)}>
      <div className="h-full rounded-full bg-leaf transition-[width]" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Field({ label, hint, children, error }: { label: string; hint?: React.ReactNode; children: React.ReactNode; error?: string }) {
  return (
    <label className="flex flex-col gap-1.5 text-[14px]">
      <span className="font-semibold">{label}</span>
      {children}
      {hint && <span className="text-[13px] text-muted">{hint}</span>}
      {error && <span className="text-[13px] font-semibold text-bad">{error}</span>}
    </label>
  );
}

export const inputCls = "min-h-11 w-full rounded-[10px] border border-line bg-surface px-3 text-[15px] text-ink focus:border-brand focus:outline-none";

export function Notice({ tone = "info", children, title }: { tone?: "info" | "warn" | "bad" | "ok"; children: React.ReactNode; title?: string }) {
  const s = {
    info: "bg-surface border-line",
    warn: "bg-warn-soft border-warn-line text-ink",
    bad: "bg-bad-soft border-bad-line text-ink",
    ok: "bg-brand-soft border-ok-line text-ink",
  }[tone];
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={cx("rounded-[12px] border px-4 py-3 text-[14px] leading-relaxed", s)}>
      {title && <p className="m-0 mb-1 font-semibold">{title}</p>}
      {children}
    </div>
  );
}

export function ErrorNote({ error }: { error: any }) {
  const { tr } = useI18n();
  if (!error) return null;
  return <Notice tone="bad">{typeof error === "string" ? error : tr("Có lỗi xảy ra.", "Something went wrong.")}</Notice>;
}

export function Loading() {
  const { tr } = useI18n();
  return (
    <div className="flex items-center gap-3 py-10 text-muted" role="status">
      <span className="size-5 animate-spin rounded-full border-2 border-brand border-t-transparent" aria-hidden />
      {tr("Đang tải…", "Loading…")}
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "bad" | "warn" | "ok" }) {
  const toneCls = tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : tone === "ok" ? "text-brand" : "text-muted";
  return (
    <div className="flex flex-col gap-1 rounded-[10px] bg-page p-4">
      <span className="text-[13px] text-muted">{label}</span>
      <span className="text-[28px] font-bold leading-tight">{value}</span>
      {sub && <span className={cx("text-[13px] font-semibold", toneCls)}>{sub}</span>}
    </div>
  );
}

export function Abbr({ t, title }: { t: string; title: string }) {
  return <abbr title={title}>{t}</abbr>;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal aria-label={title} className={cx("max-h-[90vh] w-full overflow-auto rounded-[16px] bg-surface p-6 shadow-xl", wide ? "max-w-3xl" : "max-w-lg")}
        onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="m-0 text-[20px] font-bold">{title}</h2>
          <button aria-label="Close" onClick={onClose} className="rounded-md p-1 text-muted hover:text-ink">
            <Icon name="x" size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const GROUP: Record<string, [string, string]> = { E: ["Môi trường", "Environmental"], S: ["Xã hội", "Social"], G: ["Quản trị", "Governance"] };
export const SIZE: Record<string, [string, string]> = {
  household: ["Hộ kinh doanh", "Household business"],
  micro: ["Doanh nghiệp siêu nhỏ", "Micro enterprise"],
  small: ["Doanh nghiệp nhỏ", "Small enterprise"],
  medium: ["Doanh nghiệp vừa", "Medium enterprise"],
  large: ["Doanh nghiệp lớn", "Large enterprise"],
};
export const INDUSTRY: Record<string, [string, string]> = {
  manufacturing: ["Sản xuất, chế biến", "Manufacturing"],
  agriculture: ["Nông, lâm, thuỷ sản", "Agriculture, forestry, fishery"],
  construction: ["Xây dựng", "Construction"],
  energy: ["Năng lượng", "Energy"],
  trade: ["Thương mại", "Trade"],
  services: ["Dịch vụ", "Services"],
  logistics: ["Vận tải, kho bãi", "Transport, warehousing"],
  hospitality: ["Lưu trú, ăn uống", "Hospitality"],
  it: ["Công nghệ thông tin", "Information technology"],
};
export const ASSESSMENT_STATUS: Record<string, [string, string, Tone]> = {
  draft: ["Nháp", "Draft", "neutral"],
  basic: ["Có kết quả cơ bản", "Basic result", "info"],
  awaiting_payment: ["Chờ thanh toán", "Awaiting payment", "warn"],
  deep_running: ["Đang kiểm tra chuyên sâu", "Deep check running", "info"],
  deep_done: ["Có kết quả chuyên sâu", "Deep result", "ok"],
  booked: ["Đã đặt lịch thẩm tra", "Verification booked", "info"],
  verifying: ["Đang thẩm tra", "Under verification", "info"],
  needs_supplement: ["Cần bổ sung", "Needs supplements", "warn"],
  verified: ["Đã xác nhận", "Verified", "ok"],
  issued: ["Đã phát hành mã", "Code issued", "ok"],
};

export function AssessmentStatus({ status }: { status: string }) {
  const { tr } = useI18n();
  const [vi, en, tone] = ASSESSMENT_STATUS[status] ?? [status, status, "neutral"];
  return <Badge tone={tone}>{tr(vi, en)}</Badge>;
}

export function Logo({ size = 32, inverted }: { size?: number; inverted?: boolean }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 36 36" fill="none">
      <rect width="36" height="36" rx="10" fill={inverted ? "#FFFFFF" : "#1F6B45"} />
      <path d="M10 24c0-8 5-13 16-13 0 9-4 15-12 15-1 0-3-.5-4-2z" fill={inverted ? "#1F6B45" : "#FFFFFF"} />
      <path d="M11 27c2-6 6-9 11-11" stroke={inverted ? "#FFFFFF" : "#1F6B45"} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function LangSwitch({ className }: { className?: string }) {
  const { lang, setLang } = useI18n();
  return (
    <div role="group" aria-label="Ngôn ngữ / Language" className={cx("inline-flex rounded-full border border-line bg-surface p-0.5 text-[13px] font-semibold", className)}>
      {(["vi", "en"] as const).map((l) => (
        <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)} className={cx("rounded-full px-3 py-1.5", lang === l ? "bg-brand text-white" : "text-ink")}>
          {l === "vi" ? "Tiếng Việt" : "English"}
        </button>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="m-0 rounded-[12px] border border-dashed border-line bg-surface px-4 py-8 text-center text-[15px] text-muted">{children}</p>;
}

export function GainChip({ gain }: { gain: number }) {
  const { tr } = useI18n();
  if (!gain) return null;
  return <span className="whitespace-nowrap rounded-md bg-brand-soft px-2 py-0.5 text-[13px] font-semibold text-brand">+{String(gain).replace(".", ",")} {tr("điểm", "pts")}</span>;
}

export type Any = any;
