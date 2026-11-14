"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Table } from "@/components/bits";
import { Shell } from "@/components/Shell";
import { Badge, Card, Loading } from "@/components/ui";
import { useApi } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";

/** Tên 6 ví dụ chuẩn bằng tiếng Anh (máy chủ trả tiếng Việt). */
const CASE_EN: [string, string][] = [
  ["One diesel trip", "80 L; 20 t; 250 km"], ["Three shipments on one leg", "Leg 900 kgCO2e; 6000 / 5000 / 4000 tkm"],
  ["With an empty leg", "90 L; empty 80 km; loaded 10 t × 200 km"], ["Electric vehicle", "240 kWh; 6000 tkm"],
  ["Tank stock reconciliation", "Opening 80 L; purchased 500 L; closing 130 L; 20000 tkm"], ["tkm = 0", "Empty legs only (30 L, 100 km)"],
];

export default function MethodsPage() {
  const { tr } = useI18n();
  return (
    <Shell eyebrow={tr("Tham chiếu", "Reference")} title={tr("Phương pháp & hệ số", "Methods & factors")}
      sub={tr("Công thức, bộ ví dụ chuẩn chạy trực tiếp trên bộ máy tính đang phục vụ, Factor Registry và công thức DQI có phiên bản.", "Formulas, golden examples run live on the production engine, the Factor Registry and the versioned DQI formula.")}>
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { tr, lang } = useI18n();
  const { data: golden } = useApi<any[]>("/golden");
  const { data: factors } = useApi<any[]>("/factors");
  const { data: meta } = useApi<any>("/meta");
  if (!golden || !factors || !meta) return <Loading />;
  const allOk = golden.every((g) => g.ok);
  return (
    <>
      <Card className="flex flex-col gap-2 !p-5 text-[14.5px] leading-relaxed">
        <h2 className="m-0 text-[17px] font-bold">{tr("Công thức", "Formulas")} ({meta.method_version}, boundary {meta.boundary})</h2>
        <p className="m-0 font-mono text-[14px]">E [kgCO2e] = ActivityData × EF &nbsp;·&nbsp; tkm = Σ<sub>leg</sub> m<sub>t</sub> × d<sub>km</sub> &nbsp;·&nbsp; I [gCO2e/tkm] = E × 1000 / tkm</p>
        <ul className="m-0 pl-5 text-[14px]">
          <li>{tr("Thứ tự ưu tiên: Tier A (nhiên liệu/điện đo thực, hoặc tồn đầu + mua − tồn cuối) → Tier B (km thực × suất tiêu hao đã xác thực) → ước tính có nhãn ESTIMATED.", "Priority: Tier A (measured fuel/electricity, or opening + purchases − closing stock) → Tier B (actual km × verified rate) → estimate labelled ESTIMATED.")}</li>
          <li>{tr("tkm = 0 thì cường độ là N/A. Leg rỗng vẫn có phát thải; chuyến chia cho vận đơn theo share of tkm, tổng luôn bằng tổng chuyến.", "If tkm = 0, intensity is N/A. Empty legs still emit; trips are allocated to waybills by share of tkm, and the parts always sum to the trip total.")}</li>
          <li>{tr("Xe điện không mặc định bằng 0. Không cộng WTW với WTT/TTW. Mọi phép tính dùng Decimal, không dùng float.", "EVs are never assumed zero. WTW is never added to WTT/TTW. All arithmetic uses Decimal, never float.")}</li>
        </ul>
      </Card>
      <Card className="flex flex-col gap-3 !p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="m-0 text-[17px] font-bold">{tr("Bộ ví dụ chuẩn (đặc tả mục 3.2)", "Golden examples (spec section 3.2)")}</h2>
          <Badge tone={allOk ? "ok" : "bad"} icon={allOk ? "check" : "x"}>{allOk ? tr("6/6 khớp tới từng chữ số", "6/6 match to the digit") : tr("Có ví dụ không khớp", "Some examples do not match")}</Badge>
        </div>
        <Table head={["#", tr("Tình huống", "Case"), "Input", tr("Mong đợi", "Expected"), tr("Bộ máy tính trả về", "Engine output"), ""]}>
          {golden.map((g) => <tr key={g.n}><td>{g.n}</td><td className="font-semibold">{lang === "en" ? CASE_EN[g.n - 1]?.[0] ?? g.case : g.case}</td><td>{lang === "en" ? CASE_EN[g.n - 1]?.[1] ?? g.input : g.input}</td><td>{g.expected}</td><td className="font-mono text-[13px]">{g.actual}</td><td>{g.ok ? "✓" : "✗"}</td></tr>)}
        </Table>
        <p className="m-0 text-[12.5px] text-muted">{tr("Hệ số minh họa: diesel 3,00 kgCO2e/L; điện 0,65 kgCO2e/kWh. Kết quả tính lại mỗi lần mở trang.", "Illustrative factors: diesel 3.00 kgCO2e/L; electricity 0.65 kgCO2e/kWh. Recalculated every time the page opens.")}</p>
      </Card>
      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[17px] font-bold">Factor Registry</h2>
        <Table head={[tr("Mã", "Code"), tr("Năng lượng", "Energy"), tr("Giá trị", "Value"), "Boundary", tr("Hiệu lực", "Validity"), tr("Trạng thái", "Status"), tr("Người tạo / duyệt", "Created / approved by"), tr("Nguồn", "Source")]}>
          {factors.map((f) => (
            <tr key={f.code + f.version}>
              <td className="font-semibold">{f.code} v{f.version}{f.is_test && <span className="block text-[12px] font-bold text-bad">TEST / ILLUSTRATIVE ONLY</span>}</td>
              <td>{f.energy}</td><td className="whitespace-nowrap">{f.value} {f.unit}</td><td>{f.boundary}</td><td className="whitespace-nowrap">{f.valid_from} → {f.valid_to ?? tr("nay", "now")}</td>
              <td><Badge tone={f.status === "APPROVED" ? "ok" : "warn"}>{f.status}</Badge></td><td className="text-[13px]">{f.created_by} / {f.approved_by || tr("chưa duyệt", "not approved")}</td><td className="text-[13px] text-muted">{f.source}</td>
            </tr>
          ))}
        </Table>
        <p className="m-0 text-[12.5px] text-muted">{tr("Hệ số TEST tính được nhưng chặn phát hành. Hệ số thật (QĐ 2626/QĐ-BTNMT, hệ số lưới điện của Cục Biến đổi khí hậu) phải qua maker-checker: người tạo khác người duyệt (gate L2).", "TEST factors calculate but block publishing. Real factors (Decision 2626/QĐ-BTNMT, the grid factor from the Department of Climate Change) must pass maker-checker: creator and approver must differ (gate L2).")}</p>
      </Card>
      <Card className="flex flex-col gap-2 !p-5 text-[14px]">
        <h2 className="m-0 text-[17px] font-bold">Data Quality Index ({meta.dqi.version})</h2>
        <p className="m-0">{lang === "en"
          ? `Weights: Completeness 25 · Plausibility 20 · Traceability 20 · Timeliness 10 · Reconciliation 25. Reconciliation score by tier: Tier A 100, Tier B 60, Tier C 30, estimate 0. Timeliness: loaded within ${meta.dqi.timeliness_days} days after the period.`
          : `Trọng số: ${Object.entries(meta.dqi.weights).map(([k, w]) => `${meta.dqi.labels[k]} ${w}`).join(" · ")}. Điểm đối soát theo cấp: Tier A 100, Tier B 60, Tier C 30, ước tính 0. Kịp thời: nạp trong ${meta.dqi.timeliness_days} ngày sau kỳ.`}</p>
        <p className="m-0 text-muted">{tr(meta.dqi.status, "Proposal, pending Product Owner approval")}.</p>
      </Card>
    </>
  );
}
