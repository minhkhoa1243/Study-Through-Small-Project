"""Mô hình dữ liệu (mục 6). Mọi bảng nghiệp vụ có org_id (tenant). Số thập phân lưu dạng chuỗi để không qua float."""
from datetime import date, datetime, timezone

from sqlalchemy import JSON, Boolean, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def pk():
    return mapped_column(Integer, primary_key=True, autoincrement=True)


def org_fk():
    return mapped_column(ForeignKey("organizations.id"), index=True)


class Organization(Base):
    __tablename__ = "organizations"
    id: Mapped[int] = pk()
    legal_name: Mapped[str] = mapped_column(String(255), default="")
    tax_id: Mapped[str] = mapped_column(String(20), default="")
    transport_type: Mapped[str] = mapped_column(String(60), default="Vận tải hàng hóa đường bộ nội địa")
    status: Mapped[str] = mapped_column(String(24), default="DRAFT")
    scenario_input: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class GuestSession(Base):
    """Bản demo không có đăng nhập: mỗi trình duyệt là một tổ chức (tenant) riêng qua cookie HttpOnly."""
    __tablename__ = "guest_sessions"
    id: Mapped[int] = pk()
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    org_id: Mapped[int] = org_fk()
    last_seen: Mapped[datetime] = mapped_column(DateTime, default=now)
    # Vai trò trong tổ chức: OWNER (mặc định của khách) | ANALYST | VIEWER | ADMIN (quản trị hệ số, chỉ qua đăng nhập tester có mã)
    role: Mapped[str] = mapped_column(String(12), default="OWNER")
    tester: Mapped[bool] = mapped_column(Boolean, default=False)


class AuditEvent(Base):
    """Chỉ ghi thêm, chuỗi hash: mỗi bản ghi giữ hash của bản trước để phát hiện sửa xóa."""
    __tablename__ = "audit_events"
    id: Mapped[int] = pk()
    org_id: Mapped[int | None] = mapped_column(Integer, index=True)
    actor: Mapped[str] = mapped_column(String(80), default="")
    action: Mapped[str] = mapped_column(String(60))
    target: Mapped[str] = mapped_column(String(120), default="")
    reason: Mapped[str] = mapped_column(Text, default="")
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    ts: Mapped[datetime] = mapped_column(DateTime, default=now)
    prev_hash: Mapped[str] = mapped_column(String(64), default="")
    hash: Mapped[str] = mapped_column(String(64), default="")


class Vehicle(Base):
    __tablename__ = "vehicles"
    id: Mapped[int] = pk()
    org_id: Mapped[int] = org_fk()
    plate: Mapped[str] = mapped_column(String(20))
    vehicle_type: Mapped[str] = mapped_column(String(20))
    payload_t: Mapped[str] = mapped_column(String(20))
    fuel_type: Mapped[str] = mapped_column(String(20))
    year: Mapped[int | None] = mapped_column(Integer)
    ownership: Mapped[str] = mapped_column(String(20), default="OWNED")
    rate_per_100km: Mapped[str | None] = mapped_column(String(20))  # suất tiêu hao đã xác thực (Tier B), L hoặc kWh / 100 km
    status: Mapped[str] = mapped_column(String(16), default="ACTIVE")
    history: Mapped[list] = mapped_column(JSON, default=list)
    raw_hash: Mapped[str] = mapped_column(String(64), default="")
    import_job_id: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    __table_args__ = (UniqueConstraint("org_id", "plate"),)


class ImportJob(Base):
    __tablename__ = "import_jobs"
    id: Mapped[int] = pk()
    org_id: Mapped[int] = org_fk()
    template: Mapped[str] = mapped_column(String(30))
    filename: Mapped[str] = mapped_column(String(255))
    file_hash: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(30), default="QUEUED")
    counts: Mapped[dict] = mapped_column(JSON, default=dict)
    errors: Mapped[list] = mapped_column(JSON, default=list)  # [{row, field, code, message}]
    events: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class TripLeg(Base):
    __tablename__ = "trip_legs"
    id: Mapped[int] = pk()
    org_id: Mapped[int] = org_fk()
    trip_ref: Mapped[str] = mapped_column(String(60), index=True)
    leg_no: Mapped[int] = mapped_column(Integer, default=1)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id"))
    start_time: Mapped[datetime] = mapped_column(DateTime)
    end_time: Mapped[datetime] = mapped_column(DateTime)
    period: Mapped[str] = mapped_column(String(7), index=True)
    distance_km: Mapped[str] = mapped_column(String(20))
    distance_source: Mapped[str] = mapped_column(String(10))
    is_empty: Mapped[bool] = mapped_column(Boolean, default=False)
    origin: Mapped[str] = mapped_column(String(120), default="")
    destination: Mapped[str] = mapped_column(String(120), default="")
    raw_hash: Mapped[str] = mapped_column(String(64))
    import_job_id: Mapped[int | None] = mapped_column(Integer)
    imported_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    __table_args__ = (UniqueConstraint("org_id", "trip_ref", "leg_no"),)


class Shipment(Base):
    __tablename__ = "shipments"
    id: Mapped[int] = pk()
    org_id: Mapped[int] = org_fk()
    waybill_ref: Mapped[str] = mapped_column(String(60))
    trip_ref: Mapped[str] = mapped_column(String(60), index=True)
    drop_leg: Mapped[int | None] = mapped_column(Integer)
    cargo_mass_t: Mapped[str] = mapped_column(String(20))
    mass_original: Mapped[str] = mapped_column(String(20))
    unit_original: Mapped[str] = mapped_column(String(10))
    customer: Mapped[str] = mapped_column(String(120), default="")
    cargo_type: Mapped[str] = mapped_column(String(60), default="")
    raw_hash: Mapped[str] = mapped_column(String(64))
    import_job_id: Mapped[int | None] = mapped_column(Integer)
    imported_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    __table_args__ = (UniqueConstraint("org_id", "waybill_ref"),)


class EnergyTx(Base):
    """Sổ nhiên liệu/điện: mua (PURCHASE), tiêu thụ (CONSUMPTION) và tồn (STOCK_OPEN/STOCK_CLOSE) là loại khác nhau."""
    __tablename__ = "energy_transactions"
    id: Mapped[int] = pk()
    org_id: Mapped[int] = org_fk()
    vehicle_id: Mapped[int | None] = mapped_column(ForeignKey("vehicles.id"))
    depot_ref: Mapped[str] = mapped_column(String(60), default="")
    energy: Mapped[str] = mapped_column(String(20))  # DIESEL | ELECTRICITY
    kind: Mapped[str] = mapped_column(String(16))
    tx_date: Mapped[date] = mapped_column(Date)
    period: Mapped[str] = mapped_column(String(7), index=True)
    quantity: Mapped[str] = mapped_column(String(20))
    unit: Mapped[str] = mapped_column(String(10))
    reference: Mapped[str] = mapped_column(String(80), default="")
    meter_id: Mapped[str] = mapped_column(String(60), default="")
    raw_hash: Mapped[str] = mapped_column(String(64))
    import_job_id: Mapped[int | None] = mapped_column(Integer)
    imported_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class QualityException(Base):
    __tablename__ = "quality_exceptions"
    id: Mapped[int] = pk()
    org_id: Mapped[int] = org_fk()
    period: Mapped[str] = mapped_column(String(7), index=True)
    rule_code: Mapped[str] = mapped_column(String(40))
    severity: Mapped[str] = mapped_column(String(10))  # HIGH chặn tính toán | MEDIUM | INFO
    target: Mapped[str] = mapped_column(String(120))
    message: Mapped[str] = mapped_column(Text)
    actions: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(12), default="OPEN")
    resolution: Mapped[str | None] = mapped_column(String(20))
    reason: Mapped[str] = mapped_column(Text, default="")
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime)
    fingerprint: Mapped[str] = mapped_column(String(200))
    __table_args__ = (UniqueConstraint("org_id", "fingerprint"),)


class EmissionFactor(Base):
    """Factor Registry (dùng chung nền tảng). Hệ số TEST chạy được nhưng bị chặn khỏi báo cáo phát hành."""
    __tablename__ = "emission_factors"
    id: Mapped[int] = pk()
    code: Mapped[str] = mapped_column(String(40))
    version: Mapped[int] = mapped_column(Integer, default=1)
    energy: Mapped[str] = mapped_column(String(20))
    value: Mapped[str] = mapped_column(String(20))
    unit: Mapped[str] = mapped_column(String(20))
    boundary: Mapped[str] = mapped_column(String(20))
    gas_coverage: Mapped[str] = mapped_column(String(60), default="CO2e (GWP AR5)")
    geography: Mapped[str] = mapped_column(String(20), default="VN")
    valid_from: Mapped[date] = mapped_column(Date)
    valid_to: Mapped[date | None] = mapped_column(Date)
    source: Mapped[str] = mapped_column(Text)
    license: Mapped[str] = mapped_column(Text, default="")
    is_test: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(16), default="DRAFT")  # DRAFT | APPROVED | RETIRED
    created_by: Mapped[str] = mapped_column(String(80), default="")
    approved_by: Mapped[str] = mapped_column(String(80), default="")
    __table_args__ = (UniqueConstraint("code", "version"),)


class CalculationRun(Base):
    __tablename__ = "calculation_runs"
    id: Mapped[int] = pk()
    org_id: Mapped[int] = org_fk()
    period: Mapped[str] = mapped_column(String(7), index=True)
    status: Mapped[str] = mapped_column(String(16), default="CREATED")
    method_version: Mapped[str] = mapped_column(String(30))
    factor_set_version: Mapped[str] = mapped_column(String(120))
    dqi_version: Mapped[str] = mapped_column(String(20))
    snapshot: Mapped[dict] = mapped_column(JSON)
    snapshot_hash: Mapped[str] = mapped_column(String(64))
    results: Mapped[dict | None] = mapped_column(JSON)
    result_hash: Mapped[str] = mapped_column(String(64), default="")
    dqi: Mapped[dict | None] = mapped_column(JSON)
    uses_test_factors: Mapped[bool] = mapped_column(Boolean, default=False)
    error: Mapped[str] = mapped_column(Text, default="")
    events: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class Report(Base):
    __tablename__ = "reports"
    id: Mapped[int] = pk()
    org_id: Mapped[int] = org_fk()
    run_id: Mapped[int] = mapped_column(ForeignKey("calculation_runs.id"))
    period: Mapped[str] = mapped_column(String(7), index=True)
    version: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), default="DRAFT")
    supersedes_id: Mapped[int | None] = mapped_column(Integer)
    note: Mapped[str] = mapped_column(Text, default="")
    events: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    published_at: Mapped[datetime | None] = mapped_column(DateTime)
    __table_args__ = (UniqueConstraint("org_id", "period", "version"),)


class GpsPoint(Base):
    """Điểm GPS nhập từ tệp (adapter FILE_IMPORT, mục 3.5). Tọa độ chỉ dùng để tính km đối soát; giao diện không hiển thị tọa độ thô."""
    __tablename__ = "gps_points"
    id: Mapped[int] = pk()
    org_id: Mapped[int] = org_fk()
    device_id: Mapped[str] = mapped_column(String(60), index=True)
    vehicle_id: Mapped[int | None] = mapped_column(ForeignKey("vehicles.id"))
    ts: Mapped[datetime] = mapped_column(DateTime)  # UTC
    period: Mapped[str] = mapped_column(String(7), index=True)
    lat: Mapped[str] = mapped_column(String(20))
    lon: Mapped[str] = mapped_column(String(20))
    speed_kmh: Mapped[str | None] = mapped_column(String(20))
    odometer_km: Mapped[str | None] = mapped_column(String(20))
    raw_hash: Mapped[str] = mapped_column(String(64))
    import_job_id: Mapped[int | None] = mapped_column(Integer)
    __table_args__ = (UniqueConstraint("org_id", "device_id", "ts"),)


class Subcontract(Base):
    """Vận chuyển thuê ngoài: báo cáo tách riêng, không cộng vào phát thải đội xe tự vận hành."""
    __tablename__ = "subcontracted_transport"
    id: Mapped[int] = pk()
    org_id: Mapped[int] = org_fk()
    carrier_id: Mapped[str] = mapped_column(String(60))
    carrier_name: Mapped[str] = mapped_column(String(160), default="")
    trip_ref: Mapped[str] = mapped_column(String(60))
    period: Mapped[str] = mapped_column(String(7), index=True)
    km: Mapped[str] = mapped_column(String(20))
    cargo_mass_t: Mapped[str] = mapped_column(String(20))
    intensity_g_tkm: Mapped[str | None] = mapped_column(String(20))  # cường độ do nhà thầu cung cấp, gCO2e/tkm
    data_source: Mapped[str] = mapped_column(String(20), default="CARRIER")  # CARRIER | DEFAULT | NONE
    raw_hash: Mapped[str] = mapped_column(String(64))
    import_job_id: Mapped[int | None] = mapped_column(Integer)
    __table_args__ = (UniqueConstraint("org_id", "carrier_id", "trip_ref"),)
