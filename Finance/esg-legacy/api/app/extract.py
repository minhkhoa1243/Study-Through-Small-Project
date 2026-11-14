"""Chặng 1–3 của dây chuyền: lấy chữ, phân loại, trích xuất trường. Chạy hoàn toàn trong hạ tầng của mình."""
import re
import shutil
import subprocess
import unicodedata
import zipfile
from datetime import date
from pathlib import Path

import pymupdf

MAX_PAGES = 60


def norm(s: str) -> str:
    """Chữ thường, bỏ dấu tiếng Việt — để so khớp từ khoá không phụ thuộc cách gõ dấu."""
    s = unicodedata.normalize("NFD", s.lower().replace("đ", "d").replace("Đ", "d"))
    return "".join(ch for ch in s if unicodedata.category(ch) != "Mn")


def extract_text(path: Path, ext: str) -> dict:
    """Trả {"pages": [chữ từng trang], "flags": [...]}.
    flags: password | corrupt | no_text (bản quét chưa có lớp chữ) | image | archive | low_resolution"""
    pages: list[str] = []
    flags: list[str] = []
    try:
        if ext == ".pdf":
            with pymupdf.open(path) as doc:
                if doc.needs_pass:
                    return {"pages": [], "flags": ["password"]}
                for i, page in enumerate(doc):
                    if i >= MAX_PAGES:
                        break
                    pages.append(page.get_text())
            if sum(len(p.strip()) for p in pages) < 40:
                flags.append("no_text")
        elif ext == ".docx":
            import docx

            d = docx.Document(str(path))
            parts = [p.text for p in d.paragraphs]
            for t in d.tables:
                for row in t.rows:
                    parts.append(" | ".join(c.text for c in row.cells))
            pages = ["\n".join(parts)]
        elif ext == ".xlsx":
            import openpyxl

            wb = openpyxl.load_workbook(str(path), read_only=True, data_only=True)
            for ws in wb.worksheets[:10]:
                rows = []
                for r, row in enumerate(ws.iter_rows(values_only=True)):
                    if r > 500:
                        break
                    cells = [str(c) for c in row if c is not None]
                    if cells:
                        rows.append(" | ".join(cells))
                pages.append(f"[{ws.title}]\n" + "\n".join(rows))
        elif ext in (".jpg", ".jpeg", ".png"):
            pix = pymupdf.Pixmap(str(path))
            flags.append("image")
            if min(pix.width, pix.height) < 600:
                flags.append("low_resolution")
        elif ext == ".zip":
            with zipfile.ZipFile(path) as z:
                if z.testzip() is not None:
                    flags.append("corrupt")
                pages = ["\n".join(z.namelist()[:300])]
            flags.append("archive")
    except Exception:
        return {"pages": [], "flags": ["corrupt"]}
    return {"pages": pages, "flags": flags}


_DATE_WORDS = re.compile(r"ngay\s+(\d{1,2})\s+thang\s+(\d{1,2})\s+nam\s+(\d{4})")
_DATE_NUM = re.compile(r"\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b")
_EXPIRY_HINT = re.compile(
    r"(co hieu luc den|hieu luc den|thoi han den|het han|den het ngay|co gia tri den|gia tri den|valid until|expiry date|expires on|valid to)"
)
_DURATION = re.compile(r"thoi han[^.\n]{0,40}?(\d{1,2})\s*\(?[a-z ]*\)?\s*nam")
_DOC_NO = re.compile(r"\bso\s*[:.]?\s*(\d+[\w/.\-]*[a-z][\w/.\-]*)")
_TAX_LABELLED = re.compile(r"(?:ma so thue|mst|ma so doanh nghiep|tax code|tax id)[^\d\n]{0,25}(\d{10}(?:-\d{3})?)")
_TAX_ANY = re.compile(r"(?<![\d-])(\d{10})(?![\d])")
_ISSUER = re.compile(
    r"(uy ban nhan dan|so tai nguyen|bo tai nguyen|so nong nghiep va moi truong|bo nong nghiep va moi truong|cuc thue|chi cuc thue|"
    r"bao hiem xa hoi|canh sat phong chay|cong an|so lao dong|so ke hoach|so tai chinh|thanh tra)"
)


def _mk(d: str, m: str, y: str) -> date | None:
    try:
        return date(int(y), int(m), int(d))
    except ValueError:
        return None


def _dates(text: str) -> list[tuple[int, date]]:
    out = []
    for rx in (_DATE_WORDS, _DATE_NUM):
        for m in rx.finditer(text):
            d = _mk(*m.groups())
            if d and 1990 <= d.year <= 2100:
                out.append((m.start(), d))
    return sorted(out)


def extract_fields(pages: list[str]) -> dict:
    """Trích số văn bản, ngày cấp, thời hạn, mã số thuế, cơ quan cấp. Mỗi trường là None khi không chắc."""
    raw = "\n".join(pages)
    text = norm(raw)
    found = _dates(text)
    issue = found[0][1] if found else None

    expiry = None
    for m in _EXPIRY_HINT.finditer(text):
        near = [d for pos, d in found if m.end() <= pos <= m.end() + 60]
        if near:
            expiry = near[0]
            break
    if not expiry and issue:
        m = _DURATION.search(text)
        if m:
            try:
                expiry = issue.replace(year=issue.year + int(m.group(1)))
            except ValueError:
                expiry = None

    doc_no = None
    m = _DOC_NO.search(text)
    if m:
        doc_no = m.group(1).upper().rstrip(".-/")

    taxes = [m.group(1) for m in _TAX_LABELLED.finditer(text)]
    if not taxes:
        taxes = [m.group(1) for m in _TAX_ANY.finditer(text)]

    issuer = None
    for line in raw.splitlines()[:40]:
        if _ISSUER.search(norm(line)) and len(line.strip()) < 120:
            issuer = line.strip()
            break

    return {
        "doc_number": doc_no,
        "issue_date": issue.isoformat() if issue else None,
        "expiry_date": expiry.isoformat() if expiry else None,
        "tax_codes": sorted(set(taxes))[:5],
        "issuer": issuer,
        "has_seal_mark": bool(re.search(r"(da ky|ky ten|dong dau|\(ky|signature|signed)", text)),
    }


def keyword_hits(text_norm: str, keywords: list[str]) -> list[str]:
    return [k for k in keywords if norm(k) in text_norm]


def find_excerpt(pages: list[str], keywords: list[str], width: int = 110) -> dict | None:
    """Trích đoạn bằng chứng có số trang: đoạn quanh từ khoá đầu tiên tìm thấy."""
    for n, page in enumerate(pages, start=1):
        flat = " ".join(page.split())
        low = norm(flat)
        for k in keywords:
            i = low.find(norm(k))
            if i >= 0 and len(low) == len(flat):
                a, b = max(0, i - width), min(len(flat), i + len(k) + width)
                return {"page": n, "excerpt": ("…" if a else "") + flat[a:b] + ("…" if b < len(flat) else "")}
            if i >= 0:
                return {"page": n, "excerpt": flat[:2 * width] + "…"}
    return None


def classify(filename: str, first_text: str, criteria: list) -> list[int]:
    """Nhận loại tài liệu bằng quy tắc từ khoá trên tên tệp và trang đầu. Trả id các tiêu chí khớp nhất."""
    name = norm(re.sub(r"[_\-.]+", " ", filename))
    name_words = set(name.split())
    body = norm(first_text[:4000])
    scored = []
    for c in criteria:
        score = 0
        for k in c.keywords or []:
            kn = norm(k)
            if kn in name:
                score += 3
            elif all(w in name_words for w in kn.split()):
                score += 2
            if kn in body:
                score += 1
        if score >= 2:
            scored.append((score, c.id))
    if not scored:
        return []
    best = max(s for s, _ in scored)
    return [cid for s, cid in scored if s == best][:2]


def virus_scan(paths: list[Path]) -> dict[str, str]:
    """Quét mã độc bằng ClamAV nếu máy có cài. Trả {đường dẫn: clean | infected | skipped}."""
    import os

    exe = shutil.which("clamdscan") if os.getenv("VIRUS_SCAN", "1") == "clamd" else shutil.which("clamscan")
    if os.getenv("VIRUS_SCAN", "1") == "0" or not exe or not paths:
        return {str(p): "skipped" for p in paths}
    try:
        r = subprocess.run([exe, "--no-summary", *map(str, paths)], capture_output=True, text=True, timeout=180)
    except Exception:
        return {str(p): "skipped" for p in paths}
    if r.returncode not in (0, 1):
        return {str(p): "skipped" for p in paths}
    out = {str(p): "clean" for p in paths}
    for line in r.stdout.splitlines():
        if line.rstrip().endswith("FOUND"):
            out[line.split(":", 1)[0]] = "infected"
    return out
