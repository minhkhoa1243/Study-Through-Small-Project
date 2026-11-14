"""Sinh bộ hồ sơ mẫu (PDF có lớp chữ) cho một doanh nghiệp hư cấu, để chạy thử và kiểm thử dây chuyền chấm.
Kết quả mong đợi khi chọn 9 tiêu chí tự nguyện trong SELECTED: bắt buộc 9/11, tự nguyện 7/12, 72 điểm, chưa đủ điều kiện.
Chạy: python -m app.samples <thư mục đích>"""
import sys
from datetime import date, timedelta
from pathlib import Path

import pymupdf

COMPANY = {"name": "Công ty TNHH Ví Dụ", "tax_code": "0312345678", "legal_type": "company", "industry": "manufacturing",
           "address": "Lô A1, Khu công nghiệp Mẫu, tỉnh Bình Dương", "representative": "Nguyễn Văn A", "employees": 150,
           "revenue": 120.0, "capital": 60.0, "exports": True, "export_markets": ["EU", "Nhật Bản"], "products": "Thép cán, linh kiện cơ khí",
           "cbam_goods": True, "logistics": True, "intl_standard": False, "members": []}
SELECTED = ["V-E1", "V-E2", "V-E5", "V-S1", "V-S2", "V-S4", "V-G1", "V-G4", "V-G6"]

HEAD = "<p><b>{name}</b><br>Mã số thuế: {tax_code}<br>Địa chỉ: {address}</p>"


def _vn(d: date) -> str:
    return f"ngày {d.day:02d} tháng {d.month:02d} năm {d.year}"


def documents(today: date | None = None) -> dict[str, dict[str, tuple[str, str, str, str]]]:
    """{nhóm: {tên tệp: (cơ quan, số văn bản, tiêu đề, nội dung)}}"""
    t = today or date.today()
    expired, issued = t - timedelta(days=133), t - timedelta(days=400)
    c = COMPANY["name"]
    main = {
        "qd-phe-duyet-dtm.pdf": ("ỦY BAN NHÂN DÂN TỈNH BÌNH DƯƠNG", "1234/QĐ-UBND", "QUYẾT ĐỊNH phê duyệt kết quả thẩm định báo cáo đánh giá tác động môi trường",
                                 f"Phê duyệt kết quả thẩm định báo cáo đánh giá tác động môi trường (ĐTM) của dự án Nhà máy cơ khí do {c} làm chủ đầu tư."),
        "giay-phep-moi-truong.pdf": ("ỦY BAN NHÂN DÂN TỈNH BÌNH DƯƠNG", "56/GPMT-UBND", "GIẤY PHÉP MÔI TRƯỜNG",
                                     f"Cấp phép cho {c} được xả nước thải, khí thải theo nội dung kèm theo. Giấy phép môi trường này có hiệu lực đến {_vn(expired)}."),
        "hop-dong-thu-gom-chat-thai.pdf": ("CÔNG TY CỔ PHẦN MÔI TRƯỜNG MẪU", "88/HĐ-CTNH", "HỢP ĐỒNG thu gom, vận chuyển và xử lý chất thải",
                                            f"Bên A: {c}. Bên B nhận thu gom chất thải công nghiệp và chất thải nguy hại phát sinh tại nhà máy của Bên A, vận chuyển và xử lý chất thải theo quy định."),
        "hop-dong-lao-dong-mau.pdf": (c.upper(), "01/HĐLĐ-VD", "HỢP ĐỒNG LAO ĐỘNG (mẫu đang áp dụng)",
                                      f"Người sử dụng lao động: {c}. Hợp đồng lao động không xác định thời hạn, áp dụng cho 150 người lao động theo danh sách kèm theo."),
        "thong-bao-dong-bhxh-quy-3.pdf": ("BẢO HIỂM XÃ HỘI TỈNH BÌNH DƯƠNG", "4521/TB-BHXH", "THÔNG BÁO kết quả đóng bảo hiểm xã hội",
                                           f"Đơn vị {c} đã đóng đủ bảo hiểm xã hội, bảo hiểm y tế, bảo hiểm thất nghiệp quý 3 cho 150 lao động, không nợ."),
        "ke-hoach-an-toan-ve-sinh-lao-dong.pdf": (c.upper(), "12/KH-ATVSLĐ", "KẾ HOẠCH an toàn vệ sinh lao động",
                                                  "Kế hoạch an toàn, vệ sinh lao động năm gồm đo kiểm môi trường lao động, huấn luyện an toàn cho toàn bộ công nhân, cấp phát phương tiện bảo vệ cá nhân."),
        "bao-cao-tai-chinh-2025.pdf": (c.upper(), "03/BCTC-VD", "BÁO CÁO TÀI CHÍNH năm 2025",
                                       f"Báo cáo tài chính của {c} cho năm tài chính kết thúc ngày 31/12/2025, đã nộp cơ quan thuế. Doanh thu thuần 120 tỷ đồng."),
        "quy-che-kiem-soat-noi-bo.pdf": (c.upper(), "05/QC-HĐTV", "QUY CHẾ kiểm soát nội bộ",
                                         "Quy chế kiểm soát nội bộ quy định phân quyền phê duyệt, kiểm soát chi tiêu, kiểm kê tài sản và báo cáo định kỳ cho Hội đồng thành viên."),
        "xac-nhan-nghia-vu-thue.pdf": ("CỤC THUẾ TỈNH BÌNH DƯƠNG", "7788/XN-CT", "XÁC NHẬN việc thực hiện nghĩa vụ thuế",
                                       f"Cục Thuế xác nhận {c} đã hoàn thành nghĩa vụ thuế, không nợ thuế tính đến ngày xác nhận."),
        "giay-chung-nhan-dang-ky-doanh-nghiep.pdf": ("SỞ KẾ HOẠCH VÀ ĐẦU TƯ TỈNH BÌNH DƯƠNG", "0312345678/GCN", "GIẤY CHỨNG NHẬN đăng ký doanh nghiệp",
                                                     f"Tên doanh nghiệp: {c}. Loại hình: công ty trách nhiệm hữu hạn hai thành viên trở lên. Đăng ký doanh nghiệp lần đầu năm 2015."),
        "ke-hoach-tiet-kiem-nang-luong.pdf": (c.upper(), "21/KH-NL", "KẾ HOẠCH tiết kiệm năng lượng",
                                              "Kế hoạch sử dụng năng lượng tiết kiệm và hiệu quả: thay động cơ hiệu suất cao, lắp biến tần, mục tiêu tiết kiệm năng lượng 5% mỗi năm."),
        "quy-trinh-phan-loai-va-tai-che-chat-thai.pdf": (c.upper(), "22/QT-MT", "QUY TRÌNH phân loại và tái chế chất thải",
                                                         "Quy trình phân loại chất thải tại nguồn và tái chế phế liệu kim loại; tỷ lệ tái chế năm trước đạt 62%."),
        "ke-hoach-dao-tao-2026.pdf": (c.upper(), "09/KH-NS", "KẾ HOẠCH đào tạo năm 2026",
                                      "Kế hoạch đào tạo người lao động gồm đào tạo tay nghề, đào tạo nhân viên mới và kỹ năng quản lý, tổng 40 giờ mỗi người."),
        "ket-qua-kham-suc-khoe-dinh-ky.pdf": ("BỆNH VIỆN ĐA KHOA MẪU", "310/KSK", "KẾT QUẢ khám sức khỏe định kỳ",
                                              f"Kết quả khám sức khỏe định kỳ cho 150 người lao động của {c}; không phát hiện bệnh nghề nghiệp."),
        "thoa-uoc-lao-dong-tap-the.pdf": (c.upper(), "02/TƯLĐTT", "THỎA ƯỚC LAO ĐỘNG TẬP THỂ",
                                          "Thỏa ước lao động tập thể giữa người sử dụng lao động và ban chấp hành công đoàn cơ sở, đã gửi Sở Lao động."),
        "quy-trinh-quan-ly-rui-ro.pdf": (c.upper(), "14/QT-QLRR", "QUY TRÌNH quản lý rủi ro",
                                         "Quy trình quản lý rủi ro gồm nhận diện, đánh giá, sổ đăng ký rủi ro và rà soát hằng quý."),
        "bao-cao-kiem-toan-doc-lap-2025.pdf": ("CÔNG TY TNHH KIỂM TOÁN MẪU", "115/BCKT", "BÁO CÁO KIỂM TOÁN độc lập",
                                               f"Báo cáo kiểm toán độc lập về báo cáo tài chính năm 2025 của {c}: ý kiến chấp nhận toàn phần."),
    }
    extra = {
        "giay-phep-moi-truong-gia-han.pdf": ("ỦY BAN NHÂN DÂN TỈNH BÌNH DƯƠNG", "91/GPMT-UBND", "GIẤY PHÉP MÔI TRƯỜNG (cấp lại)",
                                             f"Cấp lại giấy phép môi trường cho {c}. Giấy phép môi trường này có hiệu lực đến {_vn(t + timedelta(days=1500))}."),
        "bien-ban-kiem-tra-pccc.pdf": ("CÔNG AN TỈNH BÌNH DƯƠNG - PHÒNG CẢNH SÁT PHÒNG CHÁY CHỮA CHÁY", "402/BB-PCCC", "BIÊN BẢN kiểm tra an toàn phòng cháy chữa cháy",
                                       f"Kiểm tra an toàn phòng cháy chữa cháy tại nhà máy của {c}: hệ thống báo cháy, chữa cháy hoạt động tốt, đủ điều kiện an toàn PCCC."),
        "bo-quy-tac-ung-xu.pdf": (c.upper(), "30/QĐ-GĐ", "BỘ QUY TẮC ỨNG XỬ trong kinh doanh",
                                  "Bộ quy tắc ứng xử áp dụng cho toàn bộ nhân viên và nhà cung cấp, đã phổ biến và ký cam kết."),
    }
    # Bộ "đầy đủ": thêm tiêu chí tự nguyện để hồ sơ vượt ngưỡng 12 của doanh nghiệp vừa, và bản kiểm kê khí nhà kính có lớp chữ.
    full = {
        "bao-cao-kiem-ke-khi-nha-kinh-2025.pdf": (c.upper(), "17/BC-KNK", "BÁO CÁO kiểm kê khí nhà kính năm 2025",
                                                  f"Báo cáo kiểm kê khí nhà kính của {c} theo ISO 14064-1. Tổng phát thải phạm vi 1 và 2 năm 2025: 4.210 tấn CO2 tương đương."),
        "hop-dong-dien-mat-troi.pdf": ("CÔNG TY CỔ PHẦN NĂNG LƯỢNG MẪU", "45/HĐ-ĐMT", "HỢP ĐỒNG lắp đặt hệ thống điện mặt trời áp mái",
                                       f"Bên B lắp đặt hệ thống điện mặt trời áp mái công suất 1 MWp cho nhà máy của {c}; năng lượng tái tạo đáp ứng 18% nhu cầu điện."),
        "chinh-sach-binh-dang-gioi.pdf": (c.upper(), "31/QĐ-GĐ", "CHÍNH SÁCH bình đẳng giới và không phân biệt đối xử",
                                          "Chính sách bình đẳng giới, không phân biệt đối xử trong tuyển dụng, trả lương, đào tạo và thăng tiến; áp dụng cho toàn bộ người lao động."),
        "chinh-sach-phong-chong-tham-nhung.pdf": (c.upper(), "32/QĐ-GĐ", "CHÍNH SÁCH phòng chống tham nhũng và hối lộ",
                                                  "Chính sách phòng chống tham nhũng, chống hối lộ áp dụng với nhân viên, đại lý và nhà cung cấp; có kênh tố giác ẩn danh."),
        "chinh-sach-bao-ve-du-lieu-ca-nhan.pdf": (c.upper(), "33/QĐ-GĐ", "CHÍNH SÁCH bảo vệ dữ liệu cá nhân",
                                                  "Chính sách bảo vệ dữ liệu cá nhân của người lao động và khách hàng theo Nghị định 13/2023/NĐ-CP: mục đích xử lý, sự đồng ý, biện pháp bảo vệ."),
        "quyet-dinh-phan-cong-phu-trach-esg.pdf": (c.upper(), "34/QĐ-GĐ", "QUYẾT ĐỊNH phân công phụ trách ESG",
                                                   "Phân công Phó Giám đốc kỹ thuật phụ trách ESG và phát triển bền vững; ban ESG báo cáo Hội đồng thành viên hằng quý."),
    }
    scan = {"bao-cao-kiem-ke-khi-nha-kinh-ban-quet.pdf": (c.upper(), "17/BC-KNK", "BÁO CÁO kiểm kê khí nhà kính",
                                                          "Tổng phát thải phạm vi 1 và 2 năm 2025: 4.210 tấn CO2 tương đương.")}
    return {"main": main, "extra": extra, "full": full, "scan": scan, "_issued": issued}  # type: ignore[dict-item]


def _pdf(issuer: str, number: str, title: str, body: str, issued: date) -> bytes:
    from weasyprint import HTML

    head = HEAD.format(**COMPANY)
    html = (f"<html><body style=\"font-family:'Noto Sans','DejaVu Sans',sans-serif;font-size:12pt;line-height:1.6\">"
            f"<p style='text-align:center'><b>{issuer}</b></p><p>Số: {number}</p><p style='text-align:right'>Bình Dương, {_vn(issued)}</p>"
            f"<h2 style='text-align:center'>{title}</h2>{head}<p>{body}</p><p style='text-align:right'><br>(Đã ký và đóng dấu)</p>"
            f"<p style='color:#888;font-size:9pt'>Tài liệu mẫu do nền tảng sinh ra để chạy thử, không có giá trị pháp lý.</p></body></html>")
    return HTML(string=html).write_pdf()


def _as_scan(data: bytes) -> bytes:
    """Chuyển PDF thành PDF chỉ có ảnh (giả lập bản quét không có lớp chữ)."""
    src, out = pymupdf.open(stream=data, filetype="pdf"), pymupdf.open()
    for page in src:
        pix = page.get_pixmap(dpi=110)
        p = out.new_page(width=page.rect.width, height=page.rect.height)
        p.insert_image(page.rect, pixmap=pix)
    return out.tobytes()


def generate(dest: Path, today: date | None = None) -> dict[str, list[Path]]:
    docs = documents(today)
    issued = docs.pop("_issued")
    out: dict[str, list[Path]] = {}
    for group, folder in (("main", "ho-so-mau"), ("scan", "ho-so-mau"), ("extra", "bo-sung"), ("full", "day-du")):
        d = dest / folder
        d.mkdir(parents=True, exist_ok=True)
        for name, (issuer, number, title, body) in docs[group].items():
            data = _pdf(issuer, number, title, body, issued)
            if group == "scan":
                data = _as_scan(data)
            (d / name).write_bytes(data)
            out.setdefault(group, []).append(d / name)
    return out


if __name__ == "__main__":
    target = Path(sys.argv[1] if len(sys.argv) > 1 else "samples")
    made = generate(target)
    print(f"Đã tạo {sum(map(len, made.values()))} tệp trong {target.resolve()}")
