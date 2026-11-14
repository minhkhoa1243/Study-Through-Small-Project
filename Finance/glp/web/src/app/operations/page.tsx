"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Table, TierBadge } from "@/components/bits";
import { Shell } from "@/components/Shell";
import { Badge, Card, Loading, Notice } from "@/components/ui";
import { errorText } from "@/lib/api";
import { useApp } from "@/lib/app";
import { srcText, vn } from "@/lib/fmt";
import { useApi } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";

const KIND: Record<string, [string, string]> = {
  PURCHASE: ["Mua", "Purchase"], CONSUMPTION: ["Tiêu thụ/cấp phát", "Consumption/issue"], STOCK_OPEN: ["Tồn đầu kỳ", "Opening stock"], STOCK_CLOSE: ["Tồn cuối kỳ", "Closing stock"],
};

export default function OperationsPage() {
  const { tr } = useI18n();
  return (
    <Shell eyebrow={tr("Vận hành", "Operations")} needsPeriod title={tr("Chuyến & nhiên liệu", "Trips & fuel")}
      sub={tr("Chuyến tách thành leg; khối lượng trên mỗi leg là hàng còn lại sau từng điểm giao; leg rỗng vẫn ghi km. Sổ nhiên liệu tách mua, tiêu thụ và tồn; hóa đơn mua không phải lượng tiêu thụ.",
        "Trips are split into legs; each leg carries the cargo remaining after each drop; empty legs still count km. The fuel ledger separates purchases, consumption and stock; a purchase invoice is not consumption.")}>
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { period, tick } = useApp();
  const { tr } = useI18n();
  const { data: o, error } = useApi<any>(period ? `/periods/${period}/operations` : null, [tick, period]);
  if (error) return <Notice tone="bad">{errorText(error)}</Notice>;
  if (!o) return <Loading />;
  return (
    <>
      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[17px] font-bold">{tr("Lượng nhiên liệu/điện dùng để tính, theo xe", "Fuel/electricity used in the calculation, by vehicle")}</h2>
        <Table head={[tr("Xe", "Vehicle"), tr("Cấp", "Tier"), tr("Cách xác định", "Method"), tr("Lượng", "Quantity"), "km", tr("km GPS", "GPS km"), tr("Mức tiêu hao", "Rate")]}>
          {o.activities.map((a: any) => <tr key={a.plate}><td className="whitespace-nowrap font-semibold">{a.plate}</td><td><TierBadge tier={a.tier} /></td><td className="min-w-[220px] text-[13px]">{srcText(a.source)}</td><td className="whitespace-nowrap">{vn(a.quantity)} {a.unit}</td><td>{vn(a.km, 0)}</td><td className="whitespace-nowrap">{a.gps_km ? vn(a.gps_km, 0) : "—"}</td><td className="whitespace-nowrap">{a.rate ? `${vn(a.rate)} ${a.unit}/100 km` : "—"}</td></tr>)}
        </Table>
        <p className="m-0 text-[12.5px] text-muted">{tr("Xe chưa có trong bảng nghĩa là chưa xác định được lượng tiêu thụ: xem ngoại lệ ở Chất lượng dữ liệu.", "A vehicle missing here has no determinable consumption yet: see exceptions in Data quality.")}</p>
      </Card>
      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[17px] font-bold">{tr(`Chuyến, leg và vận đơn (${o.trips.length} chuyến)`, `Trips, legs and waybills (${o.trips.length} trips)`)}</h2>
        <div className="flex flex-col gap-2">
          {o.trips.map((t: any) => (
            <details key={t.trip_ref} className="rounded-[10px] border border-line bg-surface">
              <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-[14px]">
                <b>{t.trip_ref}</b><span>{t.plate}</span><span className="text-muted">{t.legs.length} leg · {vn(t.legs.reduce((s: number, l: any) => s + Number(l.km), 0), 0)} km · {vn(t.tkm, 0)} tkm</span>
                {t.legs.some((l: any) => l.is_empty) && <Badge tone="neutral">{tr("có leg rỗng", "empty leg")}</Badge>}
                {t.legs.some((l: any) => l.source === "MAP" || l.source === "MANUAL") && <Badge tone="warn">{tr("quãng đường ước tính", "estimated distance")}</Badge>}
                {t.shipments.length === 0 && <Badge tone="bad">{tr("thiếu vận đơn", "missing waybill")}</Badge>}
              </summary>
              <div className="grid gap-3 border-t border-line p-3 lg:grid-cols-2">
                <Table head={["Leg", "km", tr("Nguồn km", "km source"), tr("Hàng trên xe", "Cargo on board"), "tkm"]}>
                  {t.legs.map((l: any) => <tr key={l.leg_no}><td>{l.leg_no}{l.is_empty ? tr(" (rỗng)", " (empty)") : ""}</td><td>{vn(l.km)}</td><td>{l.source}</td><td>{vn(l.mass_t, 3)} t</td><td>{vn(l.tkm, 0)}</td></tr>)}
                </Table>
                <Table head={[tr("Vận đơn", "Waybill"), tr("Khách hàng", "Customer"), tr("Tấn", "Tonnes"), tr("Giá trị gốc", "Original value"), tr("Giao tại leg", "Drop leg"), "tkm"]}>
                  {t.shipments.map((s: any) => <tr key={s.waybill}><td>{s.waybill}{s.cargo_type ? <span className="block text-[12px] text-bad">{s.cargo_type}</span> : null}</td><td>{s.customer}</td><td>{vn(s.mass_t, 3)}</td><td>{s.original}</td><td>{s.drop_leg ?? tr("cuối", "last")}</td><td>{vn(s.tkm, 0)}</td></tr>)}
                </Table>
              </div>
            </details>
          ))}
        </div>
      </Card>
      {o.gps.length > 0 && (
        <Card className="flex flex-col gap-3 !p-5">
          <h2 className="m-0 text-[17px] font-bold">{tr("Đối soát km với GPS", "GPS distance reconciliation")}</h2>
          <Table head={[tr("Xe", "Vehicle"), tr("km khai báo", "Declared km"), tr("km GPS", "GPS km"), tr("Lệch", "Gap"), tr("Điểm GPS", "GPS points"), tr("Đoạn bị loại", "Dropped segments")]}>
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
          <p className="m-0 text-[12.5px] text-muted">{tr("GPS chỉ dùng để đối soát, không thay km khai báo trong phép tính. Lệch trên 15% tạo ngoại lệ ở Chất lượng dữ liệu. Tọa độ không hiển thị.", "GPS is used only for reconciliation and never replaces declared km in the calculation. A gap above 15% raises an exception in Data quality. Coordinates are not shown.")}</p>
        </Card>
      )}
      {o.subcontracts.length > 0 && (
        <Card className="flex flex-col gap-3 !p-5">
          <h2 className="m-0 text-[17px] font-bold">{tr(`Vận chuyển thuê ngoài (${o.subcontracts.length} chuyến)`, `Subcontracted transport (${o.subcontracts.length} trips)`)}</h2>
          <Table head={[tr("Nhà thầu", "Carrier"), tr("Chuyến", "Trip"), "km", tr("Tấn", "Tonnes"), "tkm", "gCO2e/tkm", tr("Nguồn số liệu", "Data source")]}>
            {o.subcontracts.map((x: any) => (
              <tr key={x.carrier_id + x.trip_ref}>
                <td>{x.carrier_name || x.carrier_id}<span className="block text-[12px] text-muted">{x.carrier_id}</span></td><td>{x.trip_ref}</td><td>{vn(x.km, 0)}</td><td>{vn(x.mass_t)}</td>
                <td>{vn(x.tkm, 0)}</td><td>{x.intensity ? vn(x.intensity, 1) : <span className="text-warn">{tr("chưa có", "none")}</span>}</td><td>{x.data_source}</td>
              </tr>
            ))}
          </Table>
          <p className="m-0 text-[12.5px] text-muted">{tr("Báo cáo tách riêng, không cộng vào phát thải đội xe tự vận hành.", "Reported separately, never added to your own fleet's emissions.")}</p>
        </Card>
      )}
      <Card className="flex flex-col gap-3 !p-5">
        <h2 className="m-0 text-[17px] font-bold">{tr("Sổ nhiên liệu và điện", "Fuel and electricity ledger")}</h2>
        <Table head={[tr("Ngày", "Date"), tr("Xe / depot", "Vehicle / depot"), tr("Năng lượng", "Energy"), tr("Loại", "Kind"), tr("Lượng", "Quantity"), tr("Chứng từ", "Document")]}>
          {o.ledger.map((e: any, i: number) => <tr key={i}><td className="whitespace-nowrap">{e.date}</td><td>{e.plate ?? <span className="text-warn">Depot {e.depot} · {tr("chưa gắn xe", "no vehicle")}</span>}</td><td>{e.energy}</td><td>{KIND[e.kind] ? tr(...KIND[e.kind]) : e.kind}</td><td className="whitespace-nowrap">{vn(e.quantity)} {e.unit}</td><td>{e.reference}</td></tr>)}
        </Table>
      </Card>
    </>
  );
}
