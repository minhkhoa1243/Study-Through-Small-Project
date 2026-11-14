/** Số kiểu Việt trong giao diện (12.345,6); trong code và API là 12345.6 (G11). */
export function vn(x: string | number | null | undefined, digits = 1): string {
  if (x === null || x === undefined || x === "") return "N/A";
  const n = typeof x === "number" ? x : Number(x);
  if (!Number.isFinite(n)) return String(x);
  return n.toLocaleString("vi-VN", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}
export const kg = (x: string | null | undefined) => (x == null ? "N/A" : Number(x) >= 10000 ? `${vn(Number(x) / 1000, 2)} tCO2e` : `${vn(x, 1)} kgCO2e`);
const asDate = (iso: string) => new Date(iso.length > 10 && !/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso + "Z" : iso);
export const dt = (iso?: string | null) =>
  iso ? asDate(iso).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
export const monthLabel = (p: string) => {
  const [y, m] = p.split("-");
  return `Tháng ${Number(m)}/${y}`;
};
export const short = (h?: string | null, n = 12) => (h ? h.slice(0, n) : "—");
