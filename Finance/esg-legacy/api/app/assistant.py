"""Trợ lý ESG: truy xuất tài liệu (RAG). Tìm đoạn liên quan trong kho tri thức và trong hồ sơ mà người hỏi
có quyền xem, rồi trả lời kèm nguồn. Không đủ căn cứ thì nói rõ là không biết."""
import math
import re
from collections import Counter

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import checks, llm
from .config import settings
from .extract import norm
from .models import Assessment, KChunk, KDoc, Result

STOP = set("la va cua cho cac nhung mot co khong duoc trong khi thi de voi tu den nay do the nao gi bao nhieu toi ban can phai hay "
           "the a an and are for how what is of to in on do does i my me it be or with can much many".split())
STATUS_VI = {"pass": "Đạt", "fail": "Chưa đạt", "missing": "Thiếu bằng chứng", "na": "Không áp dụng", "review": "Cần người xem"}
STATUS_EN = {"pass": "Met", "fail": "Not met", "missing": "Missing evidence", "na": "Not applicable", "review": "Needs human review"}
MIN_SCORE = 2.2


def _crit_url(a: Assessment, c) -> str:
    # Chế độ gọn chỉ có một trang chấm điểm; mỗi tiêu chí là một mục neo trong bảng kết quả.
    return f"/#c-{c.code}" if settings.simple_mode else f"/assessments/{a.id}/criteria/{c.id}"


def _results_url(a: Assessment) -> str:
    return "/#ket-qua" if settings.simple_mode else f"/assessments/{a.id}/results"


def tokens(text: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", norm(text)) if len(t) > 1 and t not in STOP]


def detect_lang(q: str) -> str:
    if re.search(r"[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]", q.lower()):
        return "vi"
    vi_words = {"toi", "can", "bo", "sung", "gi", "bao", "nhieu", "tieu", "chi", "ho", "so", "vi", "sao", "khong", "doanh", "nghiep", "la", "nhu", "nao"}
    words = set(re.findall(r"[a-z]+", q.lower()))
    return "vi" if len(words & vi_words) >= 2 else "en"


def _passages(db: Session, a: Assessment | None, lang: str) -> list[dict]:
    out = []
    for ch, doc in db.execute(select(KChunk, KDoc).join(KDoc).where(KDoc.status == "active")):
        out.append({"text": ch.text, "label": f"{doc.title}" + (f", {ch.ref}" if ch.ref else ""), "kind": "knowledge", "url": doc.url,
                    "lang": doc.lang, "boost": 1.0 if doc.lang == lang else 0.55})
    if a:
        results = {r.criterion_id: r for r in db.scalars(select(Result).where(Result.assessment_id == a.id))}
        mand, vol = checks.scope(db, a)
        st = STATUS_VI if lang == "vi" else STATUS_EN
        for c in a.version.criteria:
            title = c.title.get(lang) or c.title["vi"]
            ev = (c.evidence or {}).get(lang) or (c.evidence or {}).get("vi", "")
            desc = (c.description or {}).get(lang) or (c.description or {}).get("vi", "")
            kind = {"vi": {"mandatory": "bắt buộc", "voluntary": "tự nguyện"}, "en": {"mandatory": "mandatory", "voluntary": "voluntary"}}[lang][c.kind]
            text = (f"Tiêu chí {c.code} — {title} (nhóm {c.grp}, {kind}). {desc} Tài liệu chấp nhận: {ev}" if lang == "vi"
                    else f"Criterion {c.code} — {title} (group {c.grp}, {kind}). {desc} Accepted evidence: {ev}")
            if c.legal_basis:
                text += (f" Căn cứ: {c.legal_basis}." if lang == "vi" else f" Legal basis: {c.legal_basis}.")
            r = results.get(c.id)
            if r and c in mand + vol:
                text += (f" Trong hồ sơ của bạn: {st[r.status]}. {r.reason.get('vi', '')}" if lang == "vi"
                         else f" In your dossier: {st[r.status]}. {r.reason.get('en', '')}")
            out.append({"text": text, "label": ("Tiêu chí " if lang == "vi" else "Criterion ") + f"{c.code}: {title}", "kind": "criterion",
                        "url": _crit_url(a, c), "lang": lang, "boost": 1.1})
    return out


def retrieve(db: Session, question: str, a: Assessment | None, lang: str, k: int = 4) -> list[dict]:
    """BM25 trên chữ đã bỏ dấu. Kho nhỏ nên tính trực tiếp; khi kho lớn thì đổi sang pgvector + tìm toàn văn."""
    docs = _passages(db, a, lang)
    q = tokens(question)
    if not q or not docs:
        return []
    toks = [tokens(d["text"] + " " + d["label"]) for d in docs]
    n, avg = len(docs), sum(map(len, toks)) / len(docs)
    df = Counter(t for ts in toks for t in set(ts))
    idf = {t: math.log(1 + (n - df.get(t, 0) + 0.5) / (df.get(t, 0) + 0.5)) for t in set(q)}
    total_idf = sum(idf.values()) or 1.0
    scored = []
    for d, ts in zip(docs, toks):
        tf, s = Counter(ts), 0.0
        for t in q:
            if t in tf:
                s += idf[t] * tf[t] * 2.2 / (tf[t] + 1.2 * (0.25 + 0.75 * len(ts) / avg))
        joined = " ".join(ts)
        bigrams = sum(1 for i in range(len(q) - 1) if f"{q[i]} {q[i + 1]}" in joined)
        coverage = sum(idf[t] for t in set(q) if t in tf) / total_idf
        # Tiếng Việt bỏ dấu dễ trùng âm tiết ("giá" trong "giá vàng" và "đánh giá"), nên chỉ nhận đoạn
        # khớp ít nhất một cụm hai từ liền nhau, hoặc phủ được phần lớn các từ hiếm của câu hỏi.
        if not bigrams and coverage < 0.5:
            continue
        scored.append(((s + 0.8 * bigrams) * d["boost"], d))
    scored.sort(key=lambda x: -x[0])
    return [{**d, "score": round(s, 2)} for s, d in scored[:k] if s >= MIN_SCORE]


def _dossier_answer(db: Session, a: Assessment, lang: str) -> tuple[str, list[dict]] | None:
    """Câu hỏi về thiếu sót của chính hồ sơ đang mở: trả lời thẳng từ kết quả đã lưu, không qua suy đoán."""
    if not a.deep:
        if not a.basic:
            return None
        crits = {str(c.id): c for c in a.version.criteria}
        missing = [crits[k] for k, v in a.basic["items"].items() if v == "missing" and k in crits]
        names = "; ".join(c.title.get(lang) or c.title["vi"] for c in missing[:8])
        text = (f"Kiểm tra cơ bản cho thấy còn {len(missing)} tiêu chí thiếu tài liệu: {names}. Kiểm tra cơ bản chỉ biết có tài liệu hay chưa; muốn biết tài liệu có đáp ứng không, cùng điểm số và lý do từng mục, cần chạy kiểm tra chuyên sâu."
                if lang == "vi" else
                f"The basic check found {len(missing)} criteria without documents: {names}. The basic check only knows whether a document exists; run the deep check for scores and reasons.")
        return text, [{"label": "Hồ sơ của bạn: kết quả cơ bản" if lang == "vi" else "Your dossier: basic result", "url": _results_url(a), "kind": "dossier"}]
    summary = a.deep["summary"]
    crits = {c.id: c for c in a.version.criteria}
    results = {r.criterion_id: r for r in db.scalars(select(Result).where(Result.assessment_id == a.id))}
    gaps = sorted(summary["gains"].items(), key=lambda kv: (crits[int(kv[0])].kind != "mandatory", -kv[1]))
    lines, sources = [], []
    pts = "điểm" if lang == "vi" else "pts"
    fmt = lambda g: ("+" if g >= 0 else "") + (f"{g:g}".replace(".", ",") if lang == "vi" else f"{g:g}")  # noqa: E731
    for cid, gain in gaps[:5]:
        c, r = crits[int(cid)], results.get(int(cid))
        title = c.title.get(lang) or c.title["vi"]
        why = (r.reason.get(lang) or r.reason.get("vi", "")) if r else ""
        lines.append(f"• {title} ({fmt(gain)} {pts}): {why}")
        sources.append({"label": ("Tiêu chí " if lang == "vi" else "Criterion ") + f"{c.code}: {title}", "url": _crit_url(a, c), "kind": "dossier"})
    v = summary["voluntary"]
    # Thiếu số lượng tiêu chí tự nguyện hoặc thiếu nhóm không hiện trong danh sách thiếu sót (vì chưa được chọn),
    # nên phải nói riêng; nếu không người dùng tưởng khắc phục các mục trên là đủ điều kiện.
    need = 0 if v["exempt"] else max(0, v["threshold"] - v["pass"])
    if need and settings.simple_mode:
        lines.append(f"• Cần thêm {need} tiêu chí tự nguyện đạt để đủ ngưỡng {v['threshold']}. Tải thêm tài liệu cho các tiêu chí tự nguyện chưa có bằng chứng (danh sách ở cuối bảng kết quả) rồi chấm lại."
                     if lang == "vi" else
                     f"• {need} more voluntary criteria must be met to reach the threshold of {v['threshold']}. Upload documents for voluntary criteria that have no evidence yet (listed under the results), then score again.")
    elif need:
        lines.append(f"• Cần thêm {need} tiêu chí tự nguyện đạt để đủ ngưỡng {v['threshold']}. Chọn thêm ở trang “Chọn bộ tiêu chí” rồi tải tài liệu."
                     if lang == "vi" else
                     f"• {need} more voluntary criteria must be met to reach the threshold of {v['threshold']}. Add them on the Criteria page, then upload documents.")
        if not settings.simple_mode:
            sources.append({"label": "Chọn bộ tiêu chí" if lang == "vi" else "Choose criteria", "url": f"/assessments/{a.id}/criteria", "kind": "dossier"})
    if summary.get("missing_groups"):
        groups = ", ".join(summary["missing_groups"])
        lines.append(f"• Chưa có tiêu chí tự nguyện nào ở nhóm {groups}; phải bao quát đủ ba nhóm E, S, G." if lang == "vi"
                     else f"• No voluntary criterion selected in group {groups}; all three groups E, S, G must be covered.")
    if not lines:
        text = ("Hồ sơ không còn thiếu sót nào trong phạm vi đã chọn." if lang == "vi" else "There are no remaining gaps within the selected scope.")
    else:
        head = (f"Hồ sơ đang được {summary['score']} điểm, {'đủ' if summary['eligible'] else 'chưa đủ'} điều kiện. Bắt buộc đạt {summary['mandatory']['pass']}/{summary['mandatory']['total']}, tự nguyện đạt {v['pass']}/{v['threshold']}. Nên khắc phục theo thứ tự:"
                if lang == "vi" else
                f"Your dossier scores {summary['score']} and is {'eligible' if summary['eligible'] else 'not yet eligible'}. Mandatory {summary['mandatory']['pass']}/{summary['mandatory']['total']}, voluntary {v['pass']}/{v['threshold']}. Fix in this order:")
        text = head + "\n" + "\n".join(lines)
    return text, sources[:4]


_GAP_INTENT = re.compile(r"(bo sung|con thieu|thieu gi|chua dat|chua du|khac phuc|vi sao|tai sao|what.*(missing|need)|why.*(not|fail)|how.*(improve|fix)|to pass)")
_PERSONAL = re.compile(r"\b(toi|minh|chung toi|cua toi|ho so cua toi|doanh nghiep toi|my|i|we|our)\b")
_GUARANTEE = re.compile(r"(chac chan duoc vay|co duoc vay khong|duoc vay khong|will i get the loan|guarantee.*loan|be approved)")


def answer(db: Session, question: str, a: Assessment | None) -> dict:
    lang = detect_lang(question)
    qn = norm(question)
    if _GUARANTEE.search(qn):
        text = ("Tôi không thể nói doanh nghiệp có được vay hay không. Điểm và kết luận trên nền tảng là đánh giá tự động về mức sẵn sàng của hồ sơ ESG; quyết định cho vay thuộc về ngân hàng."
                if lang == "vi" else
                "I can't tell whether you will get the loan. Scores here are an automated assessment of ESG readiness; the lending decision belongs to the bank.")
        return {"content": text, "sources": [], "grounded": True, "lang": lang}
    if a and settings.simple_mode and not a.deep and _GAP_INTENT.search(qn) and _PERSONAL.search(qn):
        text = ("Hồ sơ của bạn chưa được chấm điểm nên tôi chưa biết còn thiếu gì. Hãy tải tài liệu ở trang Chấm điểm rồi bấm “Chấm điểm”, sau đó hỏi lại. "
                "Nói chung, hồ sơ đủ điều kiện khi đạt mọi tiêu chí bắt buộc, đủ số tiêu chí tự nguyện theo quy mô và các tiêu chí tự nguyện bao quát cả ba nhóm E, S, G."
                if lang == "vi" else
                "Your dossier has not been scored yet, so I can't tell what is missing. Upload documents on the Score page and press “Score”, then ask again. "
                "In general, a dossier is eligible when every mandatory criterion is met, enough voluntary criteria for its size are met, and they cover all three groups E, S and G.")
        return {"content": text, "sources": [{"label": "Trang chấm điểm" if lang == "vi" else "Score page", "url": "/", "kind": "dossier"}], "grounded": True, "lang": lang}
    if a and _GAP_INTENT.search(qn):
        hits = retrieve(db, question, a, lang, k=1)
        specific = hits and hits[0]["kind"] == "criterion" and hits[0]["score"] >= 2 * MIN_SCORE
        if not specific:
            got = _dossier_answer(db, a, lang)
            if got:
                return {"content": got[0], "sources": got[1], "grounded": True, "lang": lang}
    if not a and _GAP_INTENT.search(qn) and _PERSONAL.search(qn):
        # Hỏi về hồ sơ của chính mình nhưng chưa chọn hồ sơ: không đoán, chỉ cách chọn và nêu quy tắc chung.
        rule = retrieve(db, "Quy tắc kết luận đủ điều kiện tiêu chí bắt buộc ngưỡng ba nhóm" if lang == "vi"
                        else "Eligibility rule mandatory voluntary threshold groups", None, lang, k=1)
        text = ("Câu hỏi này cần biết hồ sơ của bạn. Hãy chọn đợt đánh giá ở mục “Đang hỏi về”, hoặc hỏi ngay trong trang Kết quả của đợt đó. "
                "Nói chung, hồ sơ đủ điều kiện khi đạt mọi tiêu chí bắt buộc, đủ số tiêu chí tự nguyện theo quy mô và các tiêu chí tự nguyện bao quát cả ba nhóm E, S, G."
                if lang == "vi" else
                "This needs your dossier. Pick an assessment under “Asking about”, or ask from that assessment's Results page. "
                "In general, a dossier is eligible when every mandatory criterion is met, enough voluntary criteria for its size are met, and they cover all three groups E, S and G.")
        return {"content": text, "sources": [{"label": h["label"], "url": h["url"], "kind": h["kind"]} for h in rule], "grounded": True, "lang": lang}
    hits = retrieve(db, question, a, lang)
    if not hits:
        if settings.simple_mode:
            text = ("Tôi không tìm thấy căn cứ cho câu hỏi này trong kho tri thức của nền tảng nên không trả lời để tránh suy đoán. Bạn có thể hỏi cách khác, hoặc tự tra ở trang Tra cứu pháp lý."
                    if lang == "vi" else
                    "I couldn't find a basis for this question in the platform's knowledge base, so I won't guess. Try rephrasing, or browse the Legal library page.")
            return {"content": text, "sources": [{"label": "Tra cứu pháp lý" if lang == "vi" else "Legal library", "url": "/legal", "kind": "knowledge"}], "grounded": False, "lang": lang}
        text = ("Tôi không tìm thấy căn cứ cho câu hỏi này trong kho tri thức của nền tảng nên không trả lời để tránh suy đoán. Bạn có thể hỏi cách khác, hoặc đặt lịch với chuyên viên thẩm tra để được giải đáp."
                if lang == "vi" else
                "I couldn't find a basis for this question in the platform's knowledge base, so I won't guess. Try rephrasing, or book a session with a verifier.")
        return {"content": text, "sources": [], "grounded": False, "lang": lang}
    sources = [{"label": h["label"], "url": h["url"], "kind": h["kind"]} for h in hits]
    generated = llm.grounded_answer(question, hits, lang)
    if generated:
        return {"content": generated, "sources": sources, "grounded": True, "lang": lang, "model": True}
    top = [h for h in hits if h["score"] >= 0.6 * hits[0]["score"]][:2]
    text = "\n\n".join(h["text"] for h in top)
    return {"content": text, "sources": sources[:len(top)], "grounded": True, "lang": lang}


def chunk_text(text: str) -> list[tuple[str, str]]:
    """Cắt văn bản pháp luật theo Điều và khoản, không cắt theo số ký tự. Trả [(tham chiếu, nội dung)]."""
    text = text.replace("\r", "")
    parts = re.split(r"(?m)^(?=\s*(?:Điều|Article)\s+\d+[.:])", text)
    out = []
    for part in parts:
        part = part.strip()
        if not part:
            continue
        m = re.match(r"\s*((?:Điều|Article)\s+\d+)[.:]?\s*(.*)", part)
        ref = m.group(1) if m else ""
        if len(part) <= 1200:
            out.append((ref, part))
            continue
        clauses = re.split(r"(?m)^(?=\s*\d+\.\s)", part) if ref else re.split(r"\n\s*\n", part)
        buf = ""
        for cl in clauses:
            cl = cl.strip()
            if not cl:
                continue
            m2 = re.match(r"(\d+)\.\s", cl)
            if ref and m2:
                out.append((f"{ref} khoản {m2.group(1)}", cl[:2000]))
            elif len(buf) + len(cl) > 1000 and buf:
                out.append((ref, buf.strip()))
                buf = cl
            else:
                buf += "\n" + cl
        if buf.strip():
            out.append((ref, buf.strip()[:2000]))
    return out
