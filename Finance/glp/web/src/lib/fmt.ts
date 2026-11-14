/** Định dạng số và ngày theo ngôn ngữ đang chọn: tiếng Việt 12.345,6; tiếng Anh 12,345.6. Trong code và API luôn là 12345.6 (G11). */
let LOC = "vi-VN";
let LANG: "vi" | "en" = "vi";
export function setFmtLang(l: "vi" | "en") {
  LANG = l;
  LOC = l === "en" ? "en-GB" : "vi-VN";
}

export const fmtLang = () => LANG;

export function vn(x: string | number | null | undefined, digits = 1): string {
  if (x === null || x === undefined || x === "") return "N/A";
  const n = typeof x === "number" ? x : Number(x);
  if (!Number.isFinite(n)) return String(x);
  return n.toLocaleString(LOC, { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}
export const kg = (x: string | null | undefined) => (x == null ? "N/A" : Number(x) >= 10000 ? `${vn(Number(x) / 1000, 2)} tCO2e` : `${vn(x, 1)} kgCO2e`);
const asDate = (iso: string) => new Date(iso.length > 10 && !/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso + "Z" : iso);
export const dt = (iso?: string | null) =>
  iso ? asDate(iso).toLocaleString(LOC, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthLabel = (p: string) => {
  const [y, m] = p.split("-");
  return LANG === "en" ? `${MONTHS[Number(m) - 1]} ${y}` : `Tháng ${Number(m)}/${y}`;
};
/** Nhãn tháng ngắn cho trục biểu đồ: Th10 / Oct. */
export const monthShort = (p: string) => (LANG === "en" ? MONTHS[Number(p.split("-")[1]) - 1] : `Th${Number(p.split("-")[1])}`);
export const short = (h?: string | null, n = 12) => (h ? h.slice(0, n) : "—");

/** Mô tả nguồn số liệu do máy chủ ghi (tiếng Việt) → tiếng Anh khi cần. */
const SRC_EN: [RegExp, string][] = [
  [/Tiêu thụ đo được/g, "Measured consumption"], [/kWh sạc đo theo xe/g, "Charged kWh metered per vehicle"], [/Đối soát tồn/g, "Stock reconciliation"],
  [/\(suất tiêu hao đã xác thực\)/g, "(verified rate)"], [/ƯỚC TÍNH/g, "ESTIMATE"], [/giữa dải/g, "band midpoint"],
];
export const srcText = (s: string) => (LANG === "en" ? SRC_EN.reduce((a, [re, en]) => a.replace(re, en), s) : s);
