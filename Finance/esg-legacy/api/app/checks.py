"""Kiểm tra cơ bản (miễn phí) và kiểm tra chuyên sâu (trả phí).

Nguyên tắc: phần đọc tài liệu chỉ đưa ra tín hiệu; trạng thái, điểm và kết luận do mã quyết định.
Không đủ chắc chắn thì ghi "Cần người xem" chứ không tự kết luận."""
from datetime import date, timedelta
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import scoring
from .config import settings
from .core import L, get_setting, notify
from .extract import classify, extract_fields, extract_text, find_excerpt, keyword_hits, norm, virus_scan
from .models import Assessment, Company, Criterion, Document, Result, User, now

LATER_STATUSES = {"deep_done", "booked", "verifying", "needs_supplement", "verified", "issued", "deep_running"}


def applies(c: Criterion, company: Company) -> bool:
    rule = c.applies or {}
    if rule.get("industries") and company.industry not in rule["industries"]:
        return False
    if rule.get("exclude_legal_types") and company.legal_type in rule["exclude_legal_types"]:
        return False
    return True


def scope(db: Session, a: Assessment) -> tuple[list[Criterion], list[Criterion]]:
    """(tiêu chí bắt buộc, tiêu chí tự nguyện đã chọn) của đợt đánh giá."""
    crits = a.version.criteria
    selected = set(a.selected or [])
    return [c for c in crits if c.kind == "mandatory"], [c for c in crits if c.kind == "voluntary" and c.id in selected]


def live_docs(db: Session, a: Assessment) -> list[Document]:
    return list(
        db.scalars(
            select(Document).where(
                Document.assessment_id == a.id, Document.superseded.is_(False), Document.kind == "evidence"
            )
        )
    )


def _progress(db: Session, a: Assessment, kind: str, step: int, total: int, label: dict) -> None:
    a.progress = {"kind": kind, "step": step, "total": total, "label": label, "at": now().isoformat()}
    db.commit()


def _path(d: Document) -> Path:
    return settings.data_dir / d.path


def run_basic(db: Session, a: Assessment) -> dict:
    """Quét mã độc, nhận loại tài liệu, so với danh mục cần nộp. Chỉ trả 'đủ' hay 'thiếu' tài liệu."""
    docs = live_docs(db, a)
    _progress(db, a, "basic", 1, 3, L("Quét mã độc", "Scanning for malware"))
    pending = [d for d in docs if d.scan == "pending"]
    scans = virus_scan([_path(d) for d in pending])
    for d in pending:
        d.scan = scans.get(str(_path(d)), "skipped")

    _progress(db, a, "basic", 2, 3, L("Nhận loại tài liệu", "Identifying document types"))
    mand, vol = scope(db, a)
    in_scope = mand + vol
    for d in docs:
        if d.scan == "infected" or d.criteria:
            continue
        info = extract_text(_path(d), d.ext)
        d.flags = sorted(set((d.flags or []) + info["flags"]))
        first = info["pages"][0] if info["pages"] else ""
        hits = classify(d.filename, first, in_scope)
        if hits:
            d.criteria, d.auto_linked = hits, True

    _progress(db, a, "basic", 3, 3, L("So với danh mục cần nộp", "Comparing with the required list"))
    usable = [d for d in docs if d.scan != "infected"]
    items = {}
    for c in in_scope:
        if c.kind == "mandatory" and not applies(c, a.company):
            items[str(c.id)] = "na"
        else:
            items[str(c.id)] = "enough" if any(c.id in (d.criteria or []) for d in usable) else "missing"
    a.basic = {
        "at": now().isoformat(),
        "items": items,
        "enough": sum(v == "enough" for v in items.values()),
        "missing": sum(v == "missing" for v in items.values()),
        "infected": [d.filename for d in docs if d.scan == "infected"],
    }
    if a.status in ("draft", "basic"):
        a.status = "basic"
    a.progress = None
    db.commit()
    return a.basic


def judge(c: Criterion, docs: list[tuple[Document, dict]], company: Company, today: date, threshold: float) -> dict:
    """Chặng 4–5: kiểm tra chéo bằng mã rồi gán một trong năm trạng thái cho một tiêu chí."""
    if not docs:
        return {
            "status": "missing",
            "confidence": 1.0,
            "reason": L(
                "Chưa có tài liệu nào gắn với tiêu chí này.", "No document is attached to this criterion yet."
            ),
            "evidence": [],
            "fields": {},
        }
    best = None
    for d, info in docs:
        pages, flags = info["pages"], info["flags"]
        ev_base = {"doc_id": d.id, "filename": d.filename}
        if "password" in flags or "corrupt" in flags:
            r = {
                "status": "review", "confidence": 0.2, "rank": 1, "fields": {},
                "reason": L(f"Không mở được tệp {d.filename} (tệp hỏng hoặc có mật khẩu). Hãy tải bản khác.",
                            f"Could not open {d.filename} (damaged or password-protected). Please upload another copy."),
                "evidence": [ev_base],
            }
        elif not pages or "no_text" in flags or "image" in flags or "archive" in flags:
            r = {
                "status": "review", "confidence": 0.3, "rank": 2, "fields": {},
                "reason": L(f"Tệp {d.filename} là ảnh hoặc bản quét chưa có lớp chữ nên hệ thống chưa đọc chắc được nội dung. Cần chuyên viên xem, hoặc tải bản PDF có lớp chữ.",
                            f"{d.filename} is an image or a scan without a text layer, so the content could not be read reliably. A verifier needs to look, or upload a text PDF."),
                "evidence": [ev_base],
            }
        else:
            text = norm("\n".join(pages))
            fields = extract_fields(pages)
            hits = keyword_hits(text, c.keywords or [])
            excerpt = find_excerpt(pages, hits or (c.keywords or []))
            ev = [{**ev_base, **(excerpt or {"page": 1, "excerpt": ""})}]
            tax_ok = bool(company.tax_code) and company.tax_code in fields["tax_codes"]
            tax_other = bool(fields["tax_codes"]) and bool(company.tax_code) and not tax_ok
            name_ok = bool(company.name) and norm(company.name) in text
            expiry = date.fromisoformat(fields["expiry_date"]) if fields["expiry_date"] else None
            if tax_other and not name_ok:
                r = {
                    "status": "fail", "confidence": 0.85, "rank": 4,
                    "reason": L(f"Mã số thuế trong {d.filename} ({', '.join(fields['tax_codes'][:2])}) không khớp mã số thuế {company.tax_code} của doanh nghiệp.",
                                f"The tax code in {d.filename} ({', '.join(fields['tax_codes'][:2])}) does not match the company's tax code {company.tax_code}."),
                }
            elif expiry and expiry < today:
                r = {
                    "status": "fail", "confidence": 0.9, "rank": 4,
                    "reason": L(f"Tài liệu {d.filename} (trang {ev[0]['page']}) đã hết thời hạn từ {expiry.strftime('%d/%m/%Y')}. Cần bản gia hạn hoặc bản mới còn hiệu lực.",
                                f"{d.filename} (page {ev[0]['page']}) expired on {expiry.strftime('%d/%m/%Y')}. A renewal or a new valid document is needed."),
                }
            elif not hits:
                r = {
                    "status": "review", "confidence": 0.35, "rank": 3,
                    "reason": L(f"Không tìm thấy nội dung liên quan tới tiêu chí trong {d.filename}. Có thể tệp được gắn nhầm tiêu chí.",
                                f"No content related to this criterion was found in {d.filename}. The file may be attached to the wrong criterion."),
                }
            else:
                conf = 0.45 + 0.2 * (tax_ok or name_ok) + 0.1 * bool(fields["doc_number"]) + 0.1 * bool(fields["issue_date"]) + min(0.15, 0.05 * len(hits))
                conf = round(min(conf, 0.97), 2)
                # Tiêu chí bắt buộc chỉ được 'Đạt' khi tài liệu chỉ rõ đúng doanh nghiệp.
                identified = tax_ok or name_ok
                if conf >= threshold and (identified or c.kind == "voluntary"):
                    soon = expiry and expiry <= today + timedelta(days=90)
                    r = {
                        "status": "pass", "confidence": conf, "rank": 5,
                        "reason": L(
                            f"Tài liệu {d.filename} có nội dung đáp ứng tiêu chí"
                            + (", khớp doanh nghiệp" if identified else "")
                            + (f", số {fields['doc_number']}" if fields["doc_number"] else "")
                            + (f", còn hiệu lực đến {expiry.strftime('%d/%m/%Y')}" if expiry else "")
                            + ("." if not soon else ". Lưu ý: tài liệu sẽ hết hạn trong 90 ngày tới."),
                            f"{d.filename} satisfies this criterion"
                            + (", matches the company" if identified else "")
                            + (f", no. {fields['doc_number']}" if fields["doc_number"] else "")
                            + (f", valid until {expiry.strftime('%d/%m/%Y')}" if expiry else "")
                            + ("." if not soon else ". Note: this document expires within 90 days."),
                        ),
                    }
                    if soon:
                        fields["expiring_soon"] = True
                else:
                    r = {
                        "status": "review", "confidence": conf, "rank": 3,
                        "reason": L(f"Tài liệu {d.filename} có vẻ liên quan nhưng hệ thống chưa thấy tên hoặc mã số thuế của doanh nghiệp trong đó, nên chưa đủ chắc chắn để kết luận.",
                                    f"{d.filename} looks relevant, but the company's name or tax code was not found in it, so the system is not confident enough to conclude."),
                    }
            r["evidence"], r["fields"] = ev, fields
        if best is None or r["rank"] > best["rank"]:
            best = r
    best.pop("rank", None)
    return best


def summarize(db: Session, a: Assessment) -> dict | None:
    """Chặng 6: tính điểm bằng công thức ở mục 3 của Đặc tả, từ các kết quả đang lưu."""
    results = {r.criterion_id: r for r in db.scalars(select(Result).where(Result.assessment_id == a.id))}
    if not results:
        return None
    mand, vol = scope(db, a)
    items = []
    for c in mand + vol:
        r = results.get(c.id)
        if c.kind == "mandatory" and not applies(c, a.company):
            items.append(scoring.Item(c.id, c.grp, c.kind, "na"))
        else:
            items.append(scoring.Item(c.id, c.grp, c.kind, r.status if r else "missing", r.level if r else "self"))
    w = get_setting(db, "weights")
    return scoring.evaluate(
        items, scoring.threshold_for(a.company.size_group), a.company.intl_standard, w["mandatory"], w["voluntary"]
    )


def run_deep(db: Session, a: Assessment) -> dict:
    """Dây chuyền sáu chặng. Lưu đầu vào và đầu ra từng tiêu chí để kiểm tra lại khi có khiếu nại."""
    steps = [
        L("Lấy chữ từ tài liệu", "Extracting text"),
        L("Phân loại tài liệu", "Classifying documents"),
        L("Trích xuất số văn bản, ngày, mã số thuế", "Extracting numbers, dates and tax codes"),
        L("Kiểm tra chéo", "Cross-checking"),
        L("Đối chiếu từng tiêu chí", "Matching each criterion"),
        L("Tính điểm và gợi ý", "Scoring and suggestions"),
    ]
    _progress(db, a, "deep", 1, 6, steps[0])
    docs = [d for d in live_docs(db, a) if d.scan != "infected"]
    infos = {}
    for d in docs:
        infos[d.id] = extract_text(_path(d), d.ext)
        d.flags = sorted(set(infos[d.id]["flags"]))

    _progress(db, a, "deep", 2, 6, steps[1])
    mand, vol = scope(db, a)
    if settings.simple_mode:
        # Chế độ gọn không bắt chọn trước: nhận loại tài liệu theo mọi tiêu chí tự nguyện,
        # rồi chỉ tính những tiêu chí tự nguyện có tài liệu nộp kèm.
        vol = [c for c in a.version.criteria if c.kind == "voluntary"]
    in_scope = mand + vol
    for d in docs:
        if not d.criteria:
            pages = infos[d.id]["pages"]
            hits = classify(d.filename, pages[0] if pages else "", in_scope)
            if hits:
                d.criteria, d.auto_linked = hits, True
    if settings.simple_mode:
        linked = {cid for d in docs for cid in (d.criteria or [])}
        a.selected = [c.id for c in vol if c.id in linked]
        mand, vol = scope(db, a)
        in_scope = mand + vol

    _progress(db, a, "deep", 3, 6, steps[2])
    for d in docs:
        if infos[d.id]["pages"]:
            d.extracted = extract_fields(infos[d.id]["pages"])

    _progress(db, a, "deep", 4, 6, steps[3])
    threshold = get_setting(db, "confidence")["threshold"]
    today = date.today()
    existing = {r.criterion_id: r for r in db.scalars(select(Result).where(Result.assessment_id == a.id))}

    _progress(db, a, "deep", 5, 6, steps[4])
    for c in in_scope:
        prev = existing.get(c.id)
        if prev and prev.level == "verified":
            continue  # mục chuyên viên đã xác nhận thì giữ nguyên, không chấm lại
        if c.kind == "mandatory" and not applies(c, a.company):
            j = {"status": "na", "confidence": 1.0, "evidence": [], "fields": {},
                 "reason": L("Tiêu chí không áp dụng cho ngành hoặc loại hình của doanh nghiệp.",
                             "This criterion does not apply to the company's industry or legal type.")}
        else:
            attached = [(d, infos[d.id]) for d in docs if c.id in (d.criteria or [])]
            j = judge(c, attached, a.company, today, threshold)
        level = "auto" if j["status"] == "pass" else "self"
        if prev:
            prev.status, prev.reason, prev.evidence, prev.fields = j["status"], j["reason"], j["evidence"], j["fields"]
            prev.confidence, prev.source, prev.level = j["confidence"], "ai", level
        else:
            db.add(Result(assessment_id=a.id, criterion_id=c.id, status=j["status"], reason=j["reason"],
                          evidence=j["evidence"], fields=j["fields"], confidence=j["confidence"], source="ai", level=level))
    # Tiêu chí đã bỏ chọn thì bỏ kết quả cũ để không tính nhầm.
    keep = {c.id for c in in_scope}
    for cid, r in existing.items():
        if cid not in keep:
            db.delete(r)
    db.flush()

    _progress(db, a, "deep", 6, 6, steps[5])
    summary = summarize(db, a) or {}
    runs = (a.deep or {}).get("runs", 0) + 1
    a.deep = {"at": now().isoformat(), "runs": runs, "summary": summary}
    if a.status in ("draft", "basic", "awaiting_payment", "deep_running", "deep_done"):
        a.status = "deep_done"
    a.progress = None
    owner = db.get(User, a.company.owner_id)
    if owner:
        verdict = L("Đủ điều kiện", "Eligible") if summary.get("eligible") else L("Chưa đủ điều kiện", "Not yet eligible")
        notify(db, owner, "processing_done",
               L(f"Kiểm tra chuyên sâu đã xong: {summary.get('score', 0)} điểm", f"Deep check finished: score {summary.get('score', 0)}"),
               L(f"Đợt {a.period}: {verdict['vi']}. Đây là đánh giá tự động, không thay quyết định cho vay của ngân hàng.",
                 f"Assessment {a.period}: {verdict['en']}. This is an automated assessment and does not replace the bank's lending decision."),
               f"/assessments/{a.id}/results")
    db.commit()
    return a.deep
