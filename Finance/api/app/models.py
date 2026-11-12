"""Các đối tượng dữ liệu theo mục 8 của Đặc tả."""
from datetime import date, datetime, timezone

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def pk():
    return mapped_column(Integer, primary_key=True, autoincrement=True)


def fk(target: str, **kw):
    return mapped_column(ForeignKey(target), index=True, **kw)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = pk()
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(255), default="")
    picture: Mapped[str] = mapped_column(String(500), default="")
    role: Mapped[str | None] = mapped_column(String(20))  # business | verifier | admin
    verifier_status: Mapped[str | None] = mapped_column(String(20))  # pending | approved | rejected
    expertise: Mapped[list] = mapped_column(JSON, default=list)
    certificate: Mapped[str] = mapped_column(Text, default="")
    phone: Mapped[str] = mapped_column(String(40), default="")
    locale: Mapped[str] = mapped_column(String(5), default="vi")
    terms_at: Mapped[datetime | None] = mapped_column(DateTime)
    contractor_agreed_at: Mapped[datetime | None] = mapped_column(DateTime)  # chuyên viên đồng ý hợp đồng cộng tác với nền tảng
    email_prefs: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class AuthSession(Base):
    __tablename__ = "auth_sessions"
    id: Mapped[int] = pk()
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    user_id: Mapped[int] = fk("users.id")
    user_agent: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    last_seen: Mapped[datetime] = mapped_column(DateTime, default=now)
    user: Mapped[User] = relationship()


class Company(Base):
    __tablename__ = "companies"
    id: Mapped[int] = pk()
    owner_id: Mapped[int] = fk("users.id")
    name: Mapped[str] = mapped_column(String(255))
    tax_code: Mapped[str] = mapped_column(String(20), default="")
    legal_type: Mapped[str] = mapped_column(String(40), default="company")  # household | company
    industry: Mapped[str] = mapped_column(String(40), default="manufacturing")
    address: Mapped[str] = mapped_column(String(500), default="")
    representative: Mapped[str] = mapped_column(String(255), default="")
    employees: Mapped[int] = mapped_column(Integer, default=0)
    revenue: Mapped[float] = mapped_column(Float, default=0)  # tỷ đồng / năm
    capital: Mapped[float] = mapped_column(Float, default=0)  # tỷ đồng
    size_group: Mapped[str] = mapped_column(String(20), default="small")
    intl_standard: Mapped[bool] = mapped_column(Boolean, default=False)
    exports: Mapped[bool] = mapped_column(Boolean, default=False)
    export_markets: Mapped[list] = mapped_column(JSON, default=list)
    products: Mapped[str] = mapped_column(String(500), default="")
    cbam_goods: Mapped[bool] = mapped_column(Boolean, default=False)
    logistics: Mapped[bool] = mapped_column(Boolean, default=False)
    members: Mapped[list] = mapped_column(JSON, default=list)
    size_history: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class CriteriaVersion(Base):
    __tablename__ = "criteria_versions"
    id: Mapped[int] = pk()
    label: Mapped[str] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(20), default="draft")  # draft | published | retired
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    published_at: Mapped[datetime | None] = mapped_column(DateTime)
    criteria: Mapped[list["Criterion"]] = relationship(back_populates="version", order_by="Criterion.position", cascade="all, delete-orphan")


class Criterion(Base):
    __tablename__ = "criteria"
    id: Mapped[int] = pk()
    version_id: Mapped[int] = fk("criteria_versions.id")
    code: Mapped[str] = mapped_column(String(20))
    grp: Mapped[str] = mapped_column(String(1))  # E | S | G
    kind: Mapped[str] = mapped_column(String(12))  # mandatory | voluntary
    title: Mapped[dict] = mapped_column(JSON)  # {vi, en}
    description: Mapped[dict] = mapped_column(JSON, default=dict)
    evidence: Mapped[dict] = mapped_column(JSON, default=dict)
    legal_basis: Mapped[str] = mapped_column(String(500), default="")
    keywords: Mapped[list] = mapped_column(JSON, default=list)
    applies: Mapped[dict | None] = mapped_column(JSON)  # {"industries": [...]} — None = mọi đối tượng
    position: Mapped[int] = mapped_column(Integer, default=0)
    version: Mapped[CriteriaVersion] = relationship(back_populates="criteria")


class Assessment(Base):
    __tablename__ = "assessments"
    id: Mapped[int] = pk()
    company_id: Mapped[int] = fk("companies.id")
    period: Mapped[str] = mapped_column(String(60))
    version_id: Mapped[int] = fk("criteria_versions.id")
    status: Mapped[str] = mapped_column(String(30), default="draft")
    selected: Mapped[list] = mapped_column(JSON, default=list)  # id tiêu chí tự nguyện đã chọn
    frameworks: Mapped[list] = mapped_column(JSON, default=list)  # khung mở rộng đã bật
    basic: Mapped[dict | None] = mapped_column(JSON)
    deep: Mapped[dict | None] = mapped_column(JSON)
    progress: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now, onupdate=now)
    company: Mapped[Company] = relationship()
    version: Mapped[CriteriaVersion] = relationship()


class Document(Base):
    __tablename__ = "documents"
    id: Mapped[int] = pk()
    assessment_id: Mapped[int] = fk("assessments.id")
    kind: Mapped[str] = mapped_column(String(20), default="evidence")  # evidence | metric | loan_contract
    filename: Mapped[str] = mapped_column(String(300))
    ext: Mapped[str] = mapped_column(String(10))
    size: Mapped[int] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(String(64), index=True)
    path: Mapped[str] = mapped_column(String(500))
    criteria: Mapped[list] = mapped_column(JSON, default=list)  # id các tiêu chí được gắn
    auto_linked: Mapped[bool] = mapped_column(Boolean, default=False)
    version: Mapped[int] = mapped_column(Integer, default=1)
    superseded: Mapped[bool] = mapped_column(Boolean, default=False)
    flags: Mapped[list] = mapped_column(JSON, default=list)
    scan: Mapped[str] = mapped_column(String(20), default="pending")  # clean | infected | skipped
    extracted: Mapped[dict | None] = mapped_column(JSON)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class Metric(Base):
    __tablename__ = "metrics"
    id: Mapped[int] = pk()
    assessment_id: Mapped[int] = fk("assessments.id")
    key: Mapped[str] = mapped_column(String(30))  # electricity | water | fuel | waste
    value: Mapped[float] = mapped_column(Float)
    unit: Mapped[str] = mapped_column(String(20))
    document_id: Mapped[int | None] = mapped_column(Integer)
    __table_args__ = (UniqueConstraint("assessment_id", "key"),)


class Result(Base):
    __tablename__ = "results"
    id: Mapped[int] = pk()
    assessment_id: Mapped[int] = fk("assessments.id")
    criterion_id: Mapped[int] = fk("criteria.id")
    status: Mapped[str] = mapped_column(String(12))  # pass | fail | missing | na | review
    reason: Mapped[dict] = mapped_column(JSON, default=dict)
    evidence: Mapped[list] = mapped_column(JSON, default=list)  # [{doc_id, filename, page, excerpt}]
    fields: Mapped[dict] = mapped_column(JSON, default=dict)
    confidence: Mapped[float] = mapped_column(Float, default=0)
    source: Mapped[str] = mapped_column(String(10), default="ai")  # ai | human
    level: Mapped[str] = mapped_column(String(10), default="self")  # self | auto | verified
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=now, onupdate=now)
    __table_args__ = (UniqueConstraint("assessment_id", "criterion_id"),)


class Order(Base):
    __tablename__ = "orders"
    id: Mapped[int] = pk()
    code: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    user_id: Mapped[int] = fk("users.id")
    company_id: Mapped[int] = fk("companies.id")
    assessment_id: Mapped[int] = fk("assessments.id")
    booking_id: Mapped[int | None] = mapped_column(Integer)
    service: Mapped[str] = mapped_column(String(20))  # deep_check | verification
    amount: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default="pending")  # pending | paid | refunded | cancelled
    txn_id: Mapped[str | None] = mapped_column(String(80))
    refund_amount: Mapped[int] = mapped_column(Integer, default=0)
    refund_note: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime)
    refunded_at: Mapped[datetime | None] = mapped_column(DateTime)


class PaymentEvent(Base):
    __tablename__ = "payment_events"
    id: Mapped[int] = pk()
    txn_id: Mapped[str] = mapped_column(String(80), unique=True)
    order_code: Mapped[str] = mapped_column(String(20), default="")
    amount: Mapped[int] = mapped_column(Integer, default=0)
    outcome: Mapped[str] = mapped_column(String(40))
    at: Mapped[datetime] = mapped_column(DateTime, default=now)


class Booking(Base):
    __tablename__ = "bookings"
    id: Mapped[int] = pk()
    assessment_id: Mapped[int] = fk("assessments.id")
    company_id: Mapped[int] = fk("companies.id")
    verifier_id: Mapped[int] = fk("users.id")
    scope: Mapped[str] = mapped_column(String(20))  # all | self_declared
    mode: Mapped[str] = mapped_column(String(20))  # desk | onsite
    items: Mapped[list] = mapped_column(JSON, default=list)  # id tiêu chí trong phạm vi
    appointment: Mapped[date] = mapped_column(Date)
    result_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(24), default="pending_payment")
    conflict_declared_at: Mapped[datetime | None] = mapped_column(DateTime)
    commitment_at: Mapped[datetime | None] = mapped_column(DateTime)
    signed_at: Mapped[datetime | None] = mapped_column(DateTime)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    assessment: Mapped[Assessment] = relationship()
    verifier: Mapped[User] = relationship()


class Review(Base):
    __tablename__ = "reviews"
    id: Mapped[int] = pk()
    booking_id: Mapped[int] = fk("bookings.id")
    criterion_id: Mapped[int] = fk("criteria.id")
    verdict: Mapped[str] = mapped_column(String(12))  # confirm | supplement | reject
    reason: Mapped[str] = mapped_column(Text, default="")
    at: Mapped[datetime] = mapped_column(DateTime, default=now)
    __table_args__ = (UniqueConstraint("booking_id", "criterion_id"),)


class Slot(Base):
    __tablename__ = "slots"
    id: Mapped[int] = pk()
    verifier_id: Mapped[int] = fk("users.id")
    day: Mapped[date] = mapped_column(Date)
    booking_id: Mapped[int | None] = mapped_column(Integer)
    __table_args__ = (UniqueConstraint("verifier_id", "day"),)


class DossierCode(Base):
    __tablename__ = "dossier_codes"
    id: Mapped[int] = pk()
    assessment_id: Mapped[int] = fk("assessments.id")
    code_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    hint: Mapped[str] = mapped_column(String(8))
    snapshot: Mapped[dict] = mapped_column(JSON)
    manifest: Mapped[list] = mapped_column(JSON)  # [{name, sha256, size, kind}]
    snapshot_hash: Mapped[str] = mapped_column(String(64))
    level: Mapped[str] = mapped_column(String(10))
    folder: Mapped[str] = mapped_column(String(500))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    # Người nhận được định danh: chỉ email này mới mở được mã (sau khi nhập mã xác thực gửi qua email).
    recipient_email: Mapped[str | None] = mapped_column(String(255))
    recipient_org: Mapped[str | None] = mapped_column(String(255), default="")
    purpose: Mapped[str | None] = mapped_column(String(300), default="")
    include_documents: Mapped[bool | None] = mapped_column(Boolean, default=False)


class LookupChallenge(Base):
    """Một lần xác thực người nhận: mã OTP gửi tới email người nhận, đổi được lấy phiên xem có hạn."""
    __tablename__ = "lookup_challenges"
    id: Mapped[int] = pk()
    code_id: Mapped[int] = fk("dossier_codes.id")
    email: Mapped[str] = mapped_column(String(255))
    otp_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    verified_at: Mapped[datetime | None] = mapped_column(DateTime)
    token_hash: Mapped[str | None] = mapped_column(String(64), unique=True, index=True)
    token_expires_at: Mapped[datetime | None] = mapped_column(DateTime)
    ip: Mapped[str] = mapped_column(String(60), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class LookupLog(Base):
    __tablename__ = "lookup_logs"
    id: Mapped[int] = pk()
    code_id: Mapped[int | None] = mapped_column(Integer, index=True)
    action: Mapped[str] = mapped_column(String(20))  # otp_sent | verified | view | download | file | fail
    ip: Mapped[str] = mapped_column(String(60), default="")
    email: Mapped[str | None] = mapped_column(String(255), default="")
    at: Mapped[datetime] = mapped_column(DateTime, default=now)


class Bank(Base):
    __tablename__ = "banks"
    id: Mapped[int] = pk()
    bank: Mapped[str] = mapped_column(String(200))
    product: Mapped[str] = mapped_column(String(300))
    product_type: Mapped[str] = mapped_column(String(40), default="loan")
    target: Mapped[str] = mapped_column(Text, default="")
    conditions: Mapped[str] = mapped_column(Text, default="")
    url: Mapped[str] = mapped_column(String(500), default="")
    source: Mapped[str] = mapped_column(String(500), default="")
    industries: Mapped[list] = mapped_column(JSON, default=list)  # rỗng = mọi ngành
    sizes: Mapped[list] = mapped_column(JSON, default=list)  # rỗng = mọi quy mô
    reviewed_at: Mapped[date] = mapped_column(Date, default=date.today)
    sample: Mapped[bool] = mapped_column(Boolean, default=False)


class KDoc(Base):
    __tablename__ = "kdocs"
    id: Mapped[int] = pk()
    title: Mapped[str] = mapped_column(String(300))
    issuer: Mapped[str] = mapped_column(String(200), default="")
    grp: Mapped[str] = mapped_column(String(30), default="domestic")  # domestic | international | dossier | trends | platform
    lang: Mapped[str] = mapped_column(String(5), default="vi")
    url: Mapped[str] = mapped_column(String(500), default="")
    effective: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(12), default="active")  # active | expired
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    chunks: Mapped[list["KChunk"]] = relationship(cascade="all, delete-orphan", back_populates="doc")


class KChunk(Base):
    __tablename__ = "kchunks"
    id: Mapped[int] = pk()
    doc_id: Mapped[int] = fk("kdocs.id")
    ref: Mapped[str] = mapped_column(String(200), default="")
    text: Mapped[str] = mapped_column(Text)
    doc: Mapped[KDoc] = relationship(back_populates="chunks")


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    id: Mapped[int] = pk()
    user_id: Mapped[int] = fk("users.id")
    assessment_id: Mapped[int | None] = mapped_column(Integer, index=True)
    role: Mapped[str] = mapped_column(String(10))  # user | assistant
    content: Mapped[str] = mapped_column(Text)
    sources: Mapped[list] = mapped_column(JSON, default=list)
    rating: Mapped[str | None] = mapped_column(String(10))  # up | down
    reviewed: Mapped[bool] = mapped_column(Boolean, default=False)
    at: Mapped[datetime] = mapped_column(DateTime, default=now)


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[int] = pk()
    user_id: Mapped[int] = fk("users.id")
    kind: Mapped[str] = mapped_column(String(30))
    title: Mapped[dict] = mapped_column(JSON)
    body: Mapped[dict] = mapped_column(JSON, default=dict)
    link: Mapped[str] = mapped_column(String(300), default="")
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    at: Mapped[datetime] = mapped_column(DateTime, default=now)


class Audit(Base):
    """Nhật ký chỉ ghi thêm: không có đường nào trong mã sửa hoặc xoá bảng này."""
    __tablename__ = "audit"
    id: Mapped[int] = pk()
    user_id: Mapped[int | None] = mapped_column(Integer, index=True)
    email: Mapped[str] = mapped_column(String(255), default="")
    action: Mapped[str] = mapped_column(String(60), index=True)
    target: Mapped[str] = mapped_column(String(120), default="")
    detail: Mapped[dict] = mapped_column(JSON, default=dict)
    ip: Mapped[str] = mapped_column(String(60), default="")
    at: Mapped[datetime] = mapped_column(DateTime, default=now)


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[dict] = mapped_column(JSON)


class Job(Base):
    __tablename__ = "jobs"
    id: Mapped[int] = pk()
    kind: Mapped[str] = mapped_column(String(40))
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(12), default="queued", index=True)  # queued | running | done | failed
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime)
