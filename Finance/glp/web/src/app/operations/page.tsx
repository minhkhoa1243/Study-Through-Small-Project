"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Table, TierBadge } from "@/components/bits";
import { Shell } from "@/components/Shell";
import { Badge, Card, Loading, Notice } from "@/components/ui";
import { errorText } from "@/lib/api";
import { useApp } from "@/lib/app";
import { vn } from "@/lib/fmt";
import { useApi } from "@/lib/hooks";

const KIND: Record<string, string> = { PURCHASE: "Mua", CONSUMPTION: "Tiêu thụ/cấp phát", STOCK_OPEN: "Tồn đầu kỳ", STOCK_CLOSE: "Tồn cuối kỳ" };

export default function OperationsPage() {
  return (
    <Shell eyebrow="Vận hành" needsPeriod title="Chuyến & nhiên liệu" sub="Chuyến tách thành leg; khối lượng trên mỗi leg là hàng còn lại sau từng điểm giao; leg rỗng vẫn ghi km. Sổ nhiên liệu tách mua, tiêu thụ và tồn; hóa đơn mua không phải lượng tiêu thụ.">
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { period, tick } = useApp();
  const { data: o, error } = useApi<any>(period ? `/periods/${period}/operations` : null, [tick, period]);
  if (error) return <Notice tone="bad">{errorText(error)}</Notice>;
  if (!o) return <Loading />;
  return (
    <>
      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[17px] font-bold">Lượng nhiên liệu/điện dùng để tính, theo xe</h2>
        <Table head={["Xe", "Cấp", "Cách xác định", "Lượng", "km", "km GPS", "Mức tiêu hao"]}>
          {o.activities.map((a: any) => <tr key={a.plate}><td className="whitespace-nowrap font-semibold">{a.plate}</td><td><TierBadge tier={a.tier} /></td><td className="min-w-[220px] text-[13px]">{a.source}</td><td className="whitespace-nowrap">{vn(a.quantity)} {a.unit}</td><td>{vn(a.km, 0)}</td><td className="whitespace-nowrap">{a.gps_km ? vn(a.gps_km, 0) : "—"}</td><td className="whitespace-nowrap">{a.rate ? `${vn(a.rate)} ${a.unit}/100 km` : "—"}</td></tr>)}
        </Table>
        <p className="m-0 text-[12.5px] text-muted">Xe chưa có trong bảng nghĩa là chưa xác định được lượng tiêu thụ: xem ngoại lệ ở Chất lượng dữ liệu.</p>
      </Card>
      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[17px] font-bold">Chuyến, leg và vận đơn ({o.trips.length} chuyến)</h2>
        <div className="flex flex-col gap-2">
          {o.trips.map((t: any) => (
            <details key={t.trip_ref} className="rounded-[10px] border border-line bg-white">
              <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[14px]">
                <b>{t.trip_ref}</b><span>{t.plate}</span><span className="text-muted">{t.legs.length} leg · {vn(t.legs.reduce((s: number, l: any) => s + Number(l.km), 0), 0)} km · {vn(t.tkm, 0)} tkm</span>
                {t.legs.some((l: any) => l.is_empty) && <Badge tone="neutral">có leg rỗng</Badge>}
                {t.legs.some((l: any) => l.source === "MAP" || l.source === "MANUAL") && <Badge tone="warn">quãng đường ước tính</Badge>}
                {t.shipments.length === 0 && <Badge tone="bad">thiếu vận đơn</Badge>}
              </summary>
              <div className="grid gap-3 border-t border-line p-3 lg:grid-cols-2">
                <Table head={["Leg", "km", "Nguồn km", "Hàng trên xe", "tkm"]}>
                  {t.legs.map((l: any) => <tr key={l.leg_no}><td>{l.leg_no}{l.is_empty ? " (rỗng)" : ""}</td><td>{vn(l.km)}</td><td>{l.source}</td><td>{vn(l.mass_t, 3)} t</td><td>{vn(l.tkm, 0)}</td></tr>)}
                </Table>
                <Table head={["Vận đơn", "Khách hàng", "Tấn", "Giá trị gốc", "Giao tại leg", "tkm"]}>
                  {t.shipments.map((s: any) => <tr key={s.waybill}><td>{s.waybill}{s.cargo_type ? <span className="block text-[12px] text-bad">{s.cargo_type}</span> : null}</td><td>{s.customer}</td><td>{vn(s.mass_t, 3)}</td><td>{s.original}</td><td>{s.drop_leg ?? "cuối"}</td><td>{vn(s.tkm, 0)}</td></tr>)}
                </Table>
              </div>
            </details>
          ))}
        </div>
      </Card>
      {o.gps.length > 0 && (
        <Card className="flex flex-col gap-3 !p-5">
          <h2 className="m-0 text-[17px] font-bold">Đối soát km với GPS</h2>
          <Table head={["Xe", "km khai báo", "km GPS", "Lệch", "Điểm GPS", "Đoạn bị loại"]}>
            {o.gps.map((g: any) => {
              const gap = Number(g.declared_km) ? ((Number(g.gps_km) - Number(g.declared_km)) * 100) / Number(g.declared_km) : null;
              return (
                <tr key={g.plate}>
                  <td className="whitespace-nowrap font-semibold">{g.plate}</td><td>{vn(g.declared_km, 0)}</td><td>{vn(g.gps_km, 1)}</td>
                  <td className={gap !== null && Math.abs(gap) > 15 ? "whitespace-nowrap font-semibold text-bad" : "whitespace-nowrap"}>{gap === null ? "—" : `${gap > 0 ? "+" : ""}${vn(gap, 1)}%`}</td>
                  <td>{g.points}</td><td>{g.suspect || "—"}</td>
                </tr>
              );
            })}
          </Table>
          <p className="m-0 text-[12.5px] text-muted">GPS chỉ dùng để đối soát, không thay km khai báo trong phép tính. Lệch trên 15% tạo ngoại lệ ở Chất lượng dữ liệu. Tọa độ không hiển thị.</p>
        </Card>
      )}
      {o.subcontracts.length > 0 && (
        <Card className="flex flex-col gap-3 !p-5">
          <h2 className="m-0 text-[17px] font-bold">Vận chuyển thuê ngoài ({o.subcontracts.length} chuyến)</h2>
          <Table head={["Nhà thầu", "Chuyến", "km", "Tấn", "tkm", "gCO2e/tkm", "Nguồn số liệu"]}>
            {o.subcontracts.map((x: any) => (
              <tr key={x.carrier_id + x.trip_ref}>
                <td>{x.carrier_name || x.carrier_id}<span className="block text-[12px] text-muted">{x.carrier_id}</span></td><td>{x.trip_ref}</td><td>{vn(x.km, 0)}</td><td>{vn(x.mass_t)}</td>
                <td>{vn(x.tkm, 0)}</td><td>{x.intensity ? vn(x.intensity, 1) : <span className="text-warn">chưa có</span>}</td><td>{x.data_source}</td>
              </tr>
            ))}
          </Table>
          <p className="m-0 text-[12.5px] text-muted">Báo cáo tách riêng, không cộng vào phát thải đội xe tự vận hành.</p>
        </Card>
      )}
      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[17px] font-bold">Sổ nhiên liệu và điện</h2>
        <Table head={["Ngày", "Xe / depot", "Năng lượng", "Loại", "Lượng", "Chứng từ"]}>
          {o.ledger.map((e: any, i: number) => <tr key={i}><td className="whitespace-nowrap">{e.date}</td><td>{e.plate ?? <span className="text-warn">Depot {e.depot} · chưa gắn xe</span>}</td><td>{e.energy}</td><td>{KIND[e.kind] ?? e.kind}</td><td className="whitespace-nowrap">{vn(e.quantity)} {e.unit}</td><td>{e.reference}</td></tr>)}
        </Table>
      </Card>
    </>
  );
}
