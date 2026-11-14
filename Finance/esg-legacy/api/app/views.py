"""Chuyển đối tượng dữ liệu thành JSON cho giao diện; gợi ý khung mở rộng và hướng đi."""
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import checks, payments, scoring
from .config import settings
from .core import L, get_setting
from .models import Assessment, Bank, Booking, Company, Criterion, Document, DossierCode, Metric, Order, Result, Review, User

EU = {"EU", "Đức", "Pháp", "Hà Lan", "Ý", "Tây Ban Nha", "Bỉ", "Ba Lan", "Germany", "France", "Netherlands", "Italy", "Spain", "Belgium", "Poland"}

FRAMEWORKS = {
    "cbam": {
        "name": L("CBAM — cơ chế điều chỉnh biên giới carbon của EU", "CBAM — EU Carbon Border Adjustment Mechanism"),
        "nature": L("Quy định pháp lý của EU", "EU legal requirement"),
        "data": L("Số liệu phát thải theo từng sản phẩm xuất khẩu; lượng điện, nhiên liệu và nguyên liệu đầu vào theo lô hàng.",
                  "Embedded emissions per exported product; electricity, fuel and input materials per shipment."),
        "time": L("Khoảng 4–8 tuần cho lần kê khai đầu", "About 4–8 weeks for the first report"),
    },
    "glec": {
        "name": L("GLEC — khung tính phát thải logistics", "GLEC — logistics emissions framework"),
        "nature": L("Phương pháp tính, không phải luật", "Calculation method, not a law"),
        "data": L("Quãng đường, tải trọng, loại phương tiện, nhiên liệu tiêu thụ theo tuyến; điện năng của kho bãi.",
                  "Distance, load, vehicle type and fuel use per route; warehouse electricity."),
        "time": L("Khoảng 2–4 tuần", "About 2–4 weeks"),
    },
    "ghg": {
        "name": L("Kiểm kê khí nhà kính (ISO 14064, GHG Protocol)", "Greenhouse gas inventory (ISO 14064, GHG Protocol)"),
        "nature": L("Phương pháp tính, dùng chung dữ liệu với CBAM và GLEC", "Calculation method; shares data with CBAM and GLEC"),
        "data": L("Điện, nhiên liệu, môi chất lạnh, chất thải theo năm, kèm hoá đơn chứng từ.",
                  "Annual electricity, fuel, refrigerants and waste, with invoices."),
        "time": L("Khoảng 3–6 tuần", "About 3–6 weeks"),
    },
    "reporting": {
        "name": L("Chuẩn báo cáo quốc tế (GRI, IFRS S1 và S2)", "International reporting standards (GRI, IFRS S1 and S2)"),
        "nature": L("Chuẩn công bố thông tin", "Disclosure standards"),
        "data": L("Chính sách, chỉ số bền vững, quản trị rủi ro khí hậu, số liệu tài chính liên quan.",
                  "Policies, sustainability metrics, climate risk governance and related financial data."),
        "time": L("Khoảng 2–3 tháng cho báo cáo đầu tiên", "About 2–3 months for a first report"),
    },
}


def framework_suggestions(c: Company) -> list[dict]:
    to_eu = c.exports and any(m in EU for m in (c.export_markets or []))
    why = {}
    if to_eu and c.cbam_goods:
        why["cbam"] = L("Bạn khai có xuất khẩu sang EU mặt hàng thuộc diện CBAM.", "You export CBAM-covered goods to the EU.")
    if c.logistics:
        why["glec"] = L("Bạn khai có hoạt động vận tải, kho bãi.", "You declared transport or warehousing operations.")
    if "cbam" in why or "glec" in why or c.industry in ("manufacturing", "energy"):
        why["ghg"] = L("Số liệu phát thải là đầu vào chung cho CBAM, GLEC và nhiều yêu cầu của khách hàng.",
                       "Emissions data is the shared input for CBAM, GLEC and many customer requests.")
    if c.exports:
        why["reporting"] = L("Bạn có xuất khẩu; đối tác nước ngoài thường yêu cầu báo cáo bền vững.",
                             "You export; foreign partners often ask for sustainability reports.")
    return [{"id": k, **FRAMEWORKS[k], "why": why.get(k), "suggested": k in why} for k in FRAMEWORKS]


def user_out(u: User) -> dict:
    return {"id": u.id, "email": u.email, "name": u.name, "picture": u.picture, "role": u.role,
            "verifier_status": u.verifier_status, "expertise": u.expertise, "certificate": u.certificate,
            "phone": u.phone, "locale": u.locale, "terms_accepted": bool(u.terms_at), "email_prefs": u.email_prefs or {},
            "contractor_agreed_at": u.contractor_agreed_at.isoformat() if u.contractor_agreed_at else None}


def company_out(c: Company) -> dict:
    d = {k: getattr(c, k) for k in ("id", "name", "tax_code", "legal_type", "industry", "address", "representative", "employees",
                                    "revenue", "capital", "size_group", "intl_standard", "exports", "export_markets", "products",
                                    "cbam_goods", "logistics", "members", "size_history")}
    d["threshold"] = scoring.threshold_for(c.size_group)
    d["suggested_size"] = scoring.suggest_size(c.legal_type, c.industry, c.employees, c.revenue, c.capital)
    return d


def criterion_out(c: Criterion) -> dict:
    return {"id": c.id, "code": c.code, "grp": c.grp, "kind": c.kind, "title": c.title, "description": c.description,
            "evidence": c.evidence, "legal_basis": c.legal_basis, "keywords": c.keywords, "applies": c.applies, "position": c.position}


def doc_out(d: Document) -> dict:
    return {"id": d.id, "filename": d.filename, "size": d.size, "ext": d.ext, "kind": d.kind, "criteria": d.criteria or [],
            "auto_linked": d.auto_linked, "version": d.version, "superseded": d.superseded, "flags": d.flags or [], "scan": d.scan,
            "extracted": d.extracted, "uploaded_at": d.uploaded_at.isoformat()}


def order_out(o: Order) -> dict:
    return {"code": o.code, "service": o.service, "amount": o.amount, "status": o.status, "assessment_id": o.assessment_id,
            "booking_id": o.booking_id, "txn_id": o.txn_id, "refund_amount": o.refund_amount, "refund_note": o.refund_note,
            "created_at": o.created_at.isoformat(), "paid_at": o.paid_at.isoformat() if o.paid_at else None,
            "refunded_at": o.refunded_at.isoformat() if o.refunded_at else None,
            "seller": {"name": settings.platform_legal_name, "tax_code": settings.platform_tax_code}}


def booking_out(db: Session, b: Booking) -> dict:
    order = db.scalar(select(Order).where(Order.booking_id == b.id).order_by(Order.id.desc()))
    days = (b.appointment - date.today()).days
    return {"id": b.id, "assessment_id": b.assessment_id, "scope": b.scope, "mode": b.mode, "items": b.items,
            "appointment": b.appointment.isoformat(), "result_date": b.result_date.isoformat(), "status": b.status,
            "verifier": {"name": b.verifier.name, "expertise": b.verifier.expertise},
            "order": order_out(order) if order else None, "days_before": days,
            "refund_rate_now": scoring.refund_rate(days, get_setting(db, "refund_early_rate")["value"]),
            "signed_at": b.signed_at.isoformat() if b.signed_at else None,
            "conflict_declared": bool(b.conflict_declared_at)}


def result_out(r: Result) -> dict:
    return {"criterion_id": r.criterion_id, "status": r.status, "reason": r.reason, "evidence": r.evidence, "fields": r.fields,
            "confidence": r.confidence, "source": r.source, "level": r.level, "updated_at": r.updated_at.isoformat()}


def matching_banks(db: Session, c: Company) -> list[Bank]:
    return [b for b in db.scalars(select(Bank)) if (not b.industries or c.industry in b.industries) and (not b.sizes or c.size_group in b.sizes)]


def suggestions(db: Session, a: Assessment, summary: dict, results: dict[int, Result]) -> dict:
    """Ba loại gợi ý: việc nên làm trước, tiêu chí tự nguyện dễ đạt thêm, khung mở rộng và gói tín dụng xanh phù hợp."""
    crits = {c.id: c for c in a.version.criteria}
    gaps = sorted(summary["gains"].items(), key=lambda kv: (crits[kv[0]].kind != "mandatory", -kv[1]))
    first = [{"criterion_id": cid, "gain": gain, "status": results[cid].status if cid in results else "missing"} for cid, gain in gaps[:5]]
    selected = set(a.selected or [])
    weak = sorted("ESG", key=lambda g: summary["groups"][g]["total"])
    docs = checks.live_docs(db, a)
    linked = {cid for d in docs for cid in (d.criteria or [])}
    extra = [c for c in a.version.criteria if c.kind == "voluntary" and c.id not in selected]
    extra.sort(key=lambda c: (c.id not in linked, weak.index(c.grp), c.position))
    need = max(0, summary["voluntary"]["threshold"] - summary["voluntary"]["pass"]) if not summary["voluntary"]["exempt"] else 0
    return {
        "first": first,
        "voluntary_needed": need,
        "easy_voluntary": [c.id for c in extra[:4]] if need or summary["missing_groups"] else [],
        "frameworks": [f["id"] for f in framework_suggestions(a.company) if f["suggested"] and f["id"] not in (a.frameworks or [])],
        "banks": len(matching_banks(db, a.company)),
    }


def assessment_brief(a: Assessment) -> dict:
    s = (a.deep or {}).get("summary")
    return {"id": a.id, "period": a.period, "status": a.status, "version": a.version.label, "updated_at": a.updated_at.isoformat(),
            "basic": {k: a.basic[k] for k in ("enough", "missing", "at")} if a.basic else None,
            "score": s["score"] if s else None, "eligible": s["eligible"] if s else None, "level": s["level"] if s else "self",
            "progress": a.progress}


def assessment_detail(db: Session, a: Assessment) -> dict:
    c = a.company
    mand, vol = checks.scope(db, a)
    results = {r.criterion_id: r for r in db.scalars(select(Result).where(Result.assessment_id == a.id))}
    summary = checks.summarize(db, a) if a.deep else None
    docs = list(db.scalars(select(Document).where(Document.assessment_id == a.id).order_by(Document.id)))
    soon = date.today() + timedelta(days=90)
    expiring = [d.id for d in docs if not d.superseded and (d.extracted or {}).get("expiry_date") and date.fromisoformat(d.extracted["expiry_date"]) <= soon]
    booking = payments.active_booking(db, a) or db.scalar(
        select(Booking).where(Booking.assessment_id == a.id, Booking.status == "completed").order_by(Booking.id.desc()))
    reviews = {}
    if booking:
        reviews = {r.criterion_id: {"verdict": r.verdict, "reason": r.reason} for r in db.scalars(select(Review).where(Review.booking_id == booking.id))}
    pending = db.scalar(select(Order).where(Order.assessment_id == a.id, Order.status == "pending", Order.service == "deep_check").order_by(Order.id.desc()))
    codes = list(db.scalars(select(DossierCode).where(DossierCode.assessment_id == a.id).order_by(DossierCode.id.desc())))
    return {
        **assessment_brief(a),
        "company": company_out(c),
        "threshold": scoring.threshold_for(c.size_group),
        "selected": a.selected or [],
        "frameworks": a.frameworks or [],
        "framework_options": framework_suggestions(c),
        "criteria": [{**criterion_out(x), "applicable": x.kind != "mandatory" or checks.applies(x, c)} for x in a.version.criteria],
        "in_scope": [x.id for x in mand + vol],
        "documents": [doc_out(d) for d in docs],
        "expiring_documents": expiring,
        "metrics": [{"key": m.key, "value": m.value, "unit": m.unit, "document_id": m.document_id} for m in db.scalars(select(Metric).where(Metric.assessment_id == a.id))],
        "basic_result": a.basic,
        "deep": {"at": a.deep["at"], "runs": a.deep["runs"]} if a.deep else None,
        "summary": summary,
        "results": {str(k): result_out(r) for k, r in results.items()} if a.deep else {},
        "suggestions": suggestions(db, a, summary, results) if summary else None,
        "locked": sorted(payments.locked_criteria(db, a)),
        "booking": booking_out(db, booking) if booking else None,
        "reviews": {str(k): v for k, v in reviews.items()},
        "pending_deep_order": order_out(pending) if pending else None,
        "fees": get_setting(db, "fees"),
        "codes": [code_out(x) for x in codes],
    }


def code_out(x: DossierCode) -> dict:
    return {"id": x.id, "hint": x.hint, "level": x.level, "created_at": x.created_at.isoformat(),
            "expires_at": x.expires_at.isoformat() if x.expires_at else None,
            "revoked_at": x.revoked_at.isoformat() if x.revoked_at else None,
            "files": len(x.manifest), "score": (x.snapshot.get("summary") or {}).get("score"),
            "recipient_email": x.recipient_email, "recipient_org": x.recipient_org or "", "purpose": x.purpose or "",
            "include_documents": bool(x.include_documents), "legacy": not x.recipient_email}


COMMITMENT = ("Tôi cam kết đã trực tiếp kiểm tra các mục nêu trong biên bản này theo đúng phạm vi đã ghi, kết luận của tôi là trung thực, "
              "và tôi chịu trách nhiệm về các kết luận đó nếu kết luận sai. Tôi không có quan hệ lợi ích với doanh nghiệp được thẩm tra.")


def verification_report(db: Session, b: Booking) -> dict:
    a = b.assessment
    crits = {c.id: c for c in a.version.criteria}
    items = [{"code": crits[r.criterion_id].code, "title": crits[r.criterion_id].title["vi"], "verdict": r.verdict, "reason": r.reason}
             for r in db.scalars(select(Review).where(Review.booking_id == b.id).order_by(Review.criterion_id)) if r.criterion_id in crits]
    return {"company": a.company.name, "tax_code": a.company.tax_code, "period": a.period, "verifier": b.verifier.name,
            "verifier_email": b.verifier.email, "scope": b.scope, "mode": b.mode, "appointment": b.appointment.strftime("%d/%m/%Y"),
            "signed_at": (b.signed_at.isoformat() if b.signed_at else ""), "commitment_at": (b.commitment_at.isoformat() if b.commitment_at else ""),
            "conflict_at": (b.conflict_declared_at.isoformat() if b.conflict_declared_at else ""), "items": items, "commitment": COMMITMENT,
            "platform": settings.platform_legal_name}
