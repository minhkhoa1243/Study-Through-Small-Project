"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Table } from "@/components/bits";
import { Shell } from "@/components/Shell";
import { Badge, Card, Loading } from "@/components/ui";
import { useApi } from "@/lib/hooks";

export default function MethodsPage() {
  return (
    <Shell eyebrow="Tham chiếu" title="Phương pháp & hệ số" sub="Công thức, bộ ví dụ chuẩn chạy trực tiếp trên bộ máy tính đang phục vụ, Factor Registry và công thức DQI có phiên bản.">
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { data: golden } = useApi<any[]>("/golden");
  const { data: factors } = useApi<any[]>("/factors");
  const { data: meta } = useApi<any>("/meta");
  if (!golden || !factors || !meta) return <Loading />;
  const allOk = golden.every((g) => g.ok);
  return (
    <>
      <Card className="flex flex-col gap-2 !p-5 text-[14.5px] leading-relaxed">
        <h2 className="m-0 text-[17px] font-bold">Công thức ({meta.method_version}, boundary {meta.boundary})</h2>
        <p className="m-0 font-mono text-[14px]">E [kgCO2e] = ActivityData × EF &nbsp;·&nbsp; tkm = Σ<sub>leg</sub> m<sub>t</sub> × d<sub>km</sub> &nbsp;·&nbsp; I [gCO2e/tkm] = E × 1000 / tkm</p>
        <ul className="m-0 pl-5 text-[14px]">
          <li>Thứ tự ưu tiên: Tier A (nhiên liệu/điện đo thực, hoặc tồn đầu + mua − tồn cuối) → Tier B (km thực × suất tiêu hao đã xác thực) → ước tính có nhãn ESTIMATED.</li>
          <li>tkm = 0 thì cường độ là N/A. Leg rỗng vẫn có phát thải; chuyến chia cho vận đơn theo share of tkm, tổng luôn bằng tổng chuyến.</li>
          <li>Xe điện không mặc định bằng 0. Không cộng WTW với WTT/TTW. Mọi phép tính dùng Decimal, không dùng float.</li>
        </ul>
      </Card>
      <Card className="flex flex-col gap-3 !p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="m-0 text-[17px] font-bold">Bộ ví dụ chuẩn (đặc tả mục 3.2)</h2>
          <Badge tone={allOk ? "ok" : "bad"} icon={allOk ? "check" : "x"}>{allOk ? "6/6 khớp tới từng chữ số" : "Có ví dụ không khớp"}</Badge>
        </div>
        <Table head={["#", "Tình huống", "Input", "Mong đợi", "Bộ máy tính trả về", ""]}>
          {golden.map((g) => <tr key={g.n}><td>{g.n}</td><td className="font-semibold">{g.case}</td><td>{g.input}</td><td>{g.expected}</td><td className="font-mono text-[13px]">{g.actual}</td><td>{g.ok ? "✓" : "✗"}</td></tr>)}
        </Table>
        <p className="m-0 text-[12.5px] text-muted">Hệ số minh họa: diesel 3,00 kgCO2e/L; điện 0,65 kgCO2e/kWh. Kết quả tính lại mỗi lần mở trang.</p>
      </Card>
      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[17px] font-bold">Factor Registry</h2>
        <Table head={["Mã", "Năng lượng", "Giá trị", "Boundary", "Hiệu lực", "Trạng thái", "Người tạo / duyệt", "Nguồn"]}>
          {factors.map((f) => (
            <tr key={f.code + f.version}>
              <td className="font-semibold">{f.code} v{f.version}{f.is_test && <span className="block text-[12px] font-bold text-bad">TEST / ILLUSTRATIVE ONLY</span>}</td>
              <td>{f.energy}</td><td className="whitespace-nowrap">{f.value} {f.unit}</td><td>{f.boundary}</td><td className="whitespace-nowrap">{f.valid_from} → {f.valid_to ?? "nay"}</td>
              <td><Badge tone={f.status === "APPROVED" ? "ok" : "warn"}>{f.status}</Badge></td><td className="text-[13px]">{f.created_by} / {f.approved_by || "chưa duyệt"}</td><td className="text-[13px] text-muted">{f.source}</td>
            </tr>
          ))}
        </Table>
        <p className="m-0 text-[12.5px] text-muted">Hệ số TEST tính được nhưng chặn phát hành. Hệ số thật (QĐ 2626/QĐ-BTNMT, hệ số lưới điện của Cục Biến đổi khí hậu) phải qua maker-checker: người tạo khác người duyệt (gate L2).</p>
      </Card>
      <Card className="flex flex-col gap-2 !p-5 text-[14px]">
        <h2 className="m-0 text-[17px] font-bold">Data Quality Index ({meta.dqi.version})</h2>
        <p className="m-0">Trọng số: {Object.entries(meta.dqi.weights).map(([k, w]) => `${meta.dqi.labels[k]} ${w}`).join(" · ")}. Điểm đối soát theo cấp: Tier A 100, Tier B 60, Tier C 30, ước tính 0. Kịp thời: nạp trong {meta.dqi.timeliness_days} ngày sau kỳ.</p>
        <p className="m-0 text-muted">{meta.dqi.status}.</p>
      </Card>
    </>
  );
}
