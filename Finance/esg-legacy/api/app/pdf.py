"""Tạo PDF bằng WeasyPrint từ HTML: báo cáo kết quả, biên bản thẩm tra, bản tóm tắt hồ sơ có QR, biên nhận."""
from html import escape as e

import segno

from .config import settings

CSS = """
@page { size: A4; margin: 18mm 16mm; @bottom-right { content: counter(page) " / " counter(pages); font-size: 9pt; color: #55645B } }
body { font-family: 'Be Vietnam Pro', 'Noto Sans', 'DejaVu Sans', sans-serif; font-size: 10.5pt; color: #16241C; line-height: 1.5 }
h1 { font-size: 18pt; margin: 0 0 2pt } h2 { font-size: 12.5pt; margin: 16pt 0 6pt; color: #1F6B45 }
.sub { color: #55645B; margin: 0 0 10pt } .note { color: #55645B; font-size: 9pt }
table { width: 100%; border-collapse: collapse; margin: 4pt 0 } th, td { text-align: left; padding: 5pt 6pt; border-bottom: 0.6pt solid #D6DFD8; vertical-align: top }
th { font-size: 9pt; color: #55645B } .box { border: 0.8pt solid #D6DFD8; border-radius: 6pt; padding: 10pt; margin: 8pt 0 }
.big { font-size: 26pt; font-weight: 700 } .ok { color: #1F6B45; font-weight: 700 } .bad { color: #9C3325; font-weight: 700 } .warn { color: #7A4F00; font-weight: 700 }
.row { display: flex; gap: 14pt; align-items: center } .mono { font-family: 'DejaVu Sans Mono', monospace; font-size: 9pt; word-break: break-all }
"""

STATUS = {"pass": ("Đạt", "ok"), "fail": ("Chưa đạt", "bad"), "missing": ("Thiếu bằng chứng", "warn"),
          "na": ("Không áp dụng", ""), "review": ("Cần người xem", "warn"), "enough": ("Đủ tài liệu", "ok")}
LEVEL = {"self": "Tự khai", "auto": "Đã đối chiếu tự động", "verified": "Đã được chuyên viên xác nhận"}
KIND = {"mandatory": "Bắt buộc", "voluntary": "Tự nguyện"}
DISCLAIMER = "Điểm và kết luận là đánh giá tự động của nền tảng, không thay quyết định cho vay của ngân hàng và không phải chứng nhận ESG có giá trị pháp lý."


def render(title: str, body: str) -> bytes:
    from weasyprint import HTML

    html = f"<!doctype html><html lang='vi'><head><meta charset='utf-8'><title>{e(title)}</title><style>{CSS}</style></head><body>{body}</body></html>"
    return HTML(string=html).write_pdf()


def _criteria_table(rows: list[dict]) -> str:
    out = ["<table><tr><th>Mã</th><th>Tiêu chí</th><th>Loại</th><th>Trạng thái</th><th>Mức xác thực</th><th>Lý do</th></tr>"]
    for r in rows:
        label, cls = STATUS.get(r["status"], (r["status"], ""))
        out.append(
            f"<tr><td>{e(r['code'])}</td><td>{e(r['title'])}</td><td>{r['grp']} · {KIND.get(r['kind'], '')}</td>"
            f"<td class='{cls}'>{label}</td><td>{LEVEL.get(r.get('level', 'self'), '')}</td><td>{e(r.get('reason', ''))}</td></tr>"
        )
    return "".join(out) + "</table>"


def _summary_box(s: dict | None, level: str) -> str:
    if not s:
        return f"<div class='box'><b>Chưa chạy kiểm tra chuyên sâu</b> nên chưa có điểm số. Mức xác thực: <b>{LEVEL[level]}</b>.</div>"
    verdict = "<span class='ok'>Đủ điều kiện</span>" if s["eligible"] else "<span class='bad'>Chưa đủ điều kiện</span>"
    g = s["groups"]
    return (
        f"<div class='box'><div class='row'><div class='big'>{s['score']}<span style='font-size:11pt'> / 100</span></div>"
        f"<div><div style='font-size:13pt'>{verdict} theo khung ESG</div><div>Mức xác thực của hồ sơ: <b>{LEVEL[level]}</b></div></div></div>"
        f"<p>Bắt buộc {s['mandatory']['pass']}/{s['mandatory']['total']} · Tự nguyện {s['voluntary']['pass']}/{s['voluntary']['threshold']}"
        f"{' (được miễn ngưỡng do đã áp dụng chuẩn quốc tế)' if s['voluntary']['exempt'] else ''} · "
        f"E {g['E']['score']} · S {g['S']['score']} · G {g['G']['score']}</p></div>"
    )


def snapshot_pdf(snap: dict, manifest: list[dict] | None = None, code: str | None = None, title: str = "Bản tóm tắt hồ sơ ESG") -> bytes:
    c = snap["company"]
    body = [f"<h1>{e(title)}</h1><p class='sub'>{e(c['name'])} · MST {e(c['tax_code'])} · Đợt {e(snap['period'])} · Bộ tiêu chí: {e(snap['version'])}</p>"]
    if code:
        url = f"{settings.web_url}/lookup?code={code}"
        qr = segno.make(url, error="m").svg_inline(scale=3, dark="#16241C", border=1)
        body.append(f"<div class='box row'><div>{qr}</div><div><b>Mã hồ sơ</b><div class='mono'>{e(code)}</div>"
                    f"<div class='note'>Tra cứu tại {e(settings.web_url)}/lookup · Phát hành {e(snap['issued_at'][:16].replace('T', ' '))} UTC</div></div></div>")
    share = snap.get("share")
    if share:
        body.append(f"<p class='note'>Chia sẻ cho: {e(share['recipient_email'])}{(' (' + e(share['recipient_org']) + ')') if share.get('recipient_org') else ''}"
                    f"{(' · Mục đích: ' + e(share['purpose'])) if share.get('purpose') else ''}. "
                    f"{'Có kèm tài liệu gốc.' if share.get('include_documents') else 'Doanh nghiệp chỉ chia sẻ bản tóm tắt, không kèm tài liệu gốc.'}</p>")
    body.append(_summary_box(snap.get("summary"), snap.get("level", "self")))
    body.append(f"<p class='note'>{DISCLAIMER}</p>")
    body.append("<h2>Kết quả từng tiêu chí</h2>" + _criteria_table(snap["criteria"]))
    v = snap.get("verification")
    if v:
        body.append(f"<h2>Biên bản thẩm tra</h2><p>Chuyên viên: <b>{e(v['verifier'])}</b> · Ký lúc {e(v['signed_at'][:16].replace('T', ' '))} UTC · "
                    f"Phạm vi: {'toàn bộ hồ sơ' if v['scope'] == 'all' else 'các mục tự khai'} · Hình thức: {'tại cơ sở' if v['mode'] == 'onsite' else 'trên hồ sơ'}</p>"
                    f"<p>Đã xác nhận {v['confirmed']} mục, không xác nhận {v['rejected']} mục. Chuyên viên đã xác nhận bản cam kết chịu trách nhiệm về kết luận.</p>")
    if manifest:
        rows = "".join(f"<tr><td>{e(m['name'])}</td><td>{m['size']:,} B</td><td class='mono'>{m['sha256']}</td></tr>" for m in manifest)
        body.append(f"<h2>Bảng kê tài liệu và mã băm SHA-256</h2><table><tr><th>Tệp</th><th>Dung lượng</th><th>Mã băm</th></tr>{rows}</table>")
    return render(title, "".join(body))


def verification_pdf(report: dict) -> bytes:
    body = [
        "<h1>Biên bản thẩm tra</h1>",
        f"<p class='sub'>{e(report['company'])} · MST {e(report['tax_code'])} · Đợt {e(report['period'])}</p>",
        f"<div class='box'><p>Chuyên viên thẩm tra: <b>{e(report['verifier'])}</b> ({e(report['verifier_email'])})</p>"
        f"<p>Phạm vi: {'toàn bộ hồ sơ' if report['scope'] == 'all' else 'các mục còn nhãn Tự khai'} · Hình thức: {'khảo sát tại cơ sở' if report['mode'] == 'onsite' else 'thẩm tra trên hồ sơ'}</p>"
        f"<p>Ngày hẹn: {e(report['appointment'])} · Ký lúc: {e(report['signed_at'][:16].replace('T', ' '))} UTC</p></div>",
        "<h2>Kết quả từng mục</h2><table><tr><th>Mã</th><th>Tiêu chí</th><th>Kết quả</th><th>Lý do</th></tr>",
    ]
    names = {"confirm": ("Xác nhận", "ok"), "supplement": ("Yêu cầu bổ sung", "warn"), "reject": ("Không xác nhận", "bad")}
    for it in report["items"]:
        label, cls = names[it["verdict"]]
        body.append(f"<tr><td>{e(it['code'])}</td><td>{e(it['title'])}</td><td class='{cls}'>{label}</td><td>{e(it['reason'])}</td></tr>")
    body.append("</table><h2>Cam kết của chuyên viên</h2>")
    body.append(f"<p>{e(report['commitment'])}</p><p>Xác nhận cam kết lúc {e(report['commitment_at'][:16].replace('T', ' '))} UTC. "
                f"Đã khai báo không có xung đột lợi ích lúc {e(report['conflict_at'][:16].replace('T', ' '))} UTC.</p>")
    body.append(f"<p class='note'>Thẩm tra do {e(report.get('platform', ''))} cung cấp; chuyên viên thẩm tra là cộng tác viên của nền tảng. "
                "Biên bản này không phải báo cáo kiểm toán theo Luật Kiểm toán độc lập và không phải chứng nhận ESG có giá trị pháp lý.</p>")
    return render("Biên bản thẩm tra", "".join(body))


def receipt_pdf(o: dict) -> bytes:
    service = {"deep_check": "Kiểm tra chuyên sâu (một lần chạy)", "verification": "Thẩm tra bởi chuyên viên"}[o["service"]]
    body = (
        f"<h1>Biên nhận thanh toán</h1><p class='sub'>Mã đơn {e(o['code'])}</p><table>"
        f"<tr><th>Bên cung cấp dịch vụ</th><td>{e(o['seller']['name'])}{(' · MST ' + e(o['seller']['tax_code'])) if o['seller'].get('tax_code') else ''}</td></tr>"
        f"<tr><th>Dịch vụ</th><td>{service}</td></tr><tr><th>Doanh nghiệp</th><td>{e(o['company'])}</td></tr>"
        f"<tr><th>Số tiền</th><td>{o['amount']:,} đ</td></tr><tr><th>Trạng thái</th><td>{e(o['status'])}</td></tr>"
        f"<tr><th>Thanh toán lúc</th><td>{e((o.get('paid_at') or '')[:16].replace('T', ' '))} UTC</td></tr>"
        f"<tr><th>Mã giao dịch</th><td>{e(o.get('txn_id') or '')}</td></tr>"
        + (f"<tr><th>Đã hoàn</th><td>{o['refund_amount']:,} đ — {e(o.get('refund_note', ''))}</td></tr>" if o.get("refund_amount") else "")
        + "</table><p class='note'>Biên nhận này xác nhận bên cung cấp dịch vụ đã nhận tiền vào tài khoản của mình; đây chưa phải hoá đơn giá trị gia tăng. "
          "Với dịch vụ thẩm tra, bên cung cấp dịch vụ là nền tảng; chuyên viên thẩm tra là cộng tác viên của nền tảng, không nhận tiền trực tiếp từ doanh nghiệp.</p>"
    )
    return render("Biên nhận", body)
