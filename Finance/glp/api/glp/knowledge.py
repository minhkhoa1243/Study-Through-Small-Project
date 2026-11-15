"""Kho tri thức công khai cho trợ lý (mục 3.10) và trang tra cứu pháp lý.

Chỉ gồm hướng dẫn GLP, data dictionary, cách đọc báo cáo và văn bản pháp luật công khai, lấy từ đặc tả v1.1.
KHÔNG nạp dữ liệu doanh nghiệp, GPS hay tài xế vào kho này (GLP-015). Trợ lý tìm đoạn liên quan (BM25) và trích lại
kèm nguồn; chưa dùng mô hình tạo sinh."""
import math
import re
import unicodedata
from collections import Counter

from .dqi import DQI_METHODS
from .ingestion import TEMPLATES

SPEC = "Đặc tả GLP v1.1"

# (nhóm, mã, tên, tóm tắt theo đặc tả, gate, trạng thái xác minh, url)
LEGAL = [
    ("Phương pháp và tiêu chuẩn", "GLEC v3.3", "GLEC Framework v3.3 — Smart Freight Centre",
     "Phương pháp tính phát thải logistics mà LogisTrust tham chiếu. Tải từ Smart Freight Centre và đọc điều khoản xem có được nhúng giá trị mặc định vào phần mềm và chatbot không (G8). Cân nhắc lộ trình SFC Certification cho bộ máy tính.",
     "L2", "Điều khoản license với phần mềm thương mại và chatbot: chưa xác minh", "https://smartfreightcentre.org/news/13311209"),
    ("Phương pháp và tiêu chuẩn", "ISO 14083:2023", "ISO 14083:2023 — định lượng phát thải khí nhà kính từ chuỗi vận tải",
     "Tiêu chuẩn tham chiếu cùng GLEC. Phải mua bản quyền; không nạp toàn văn vào kho tri thức của trợ lý.", "L2", "", ""),
    ("Phương pháp và tiêu chuẩn", "TCVN ISO 14083:2025", "TCVN ISO 14083:2025",
     "Bản TCVN của ISO 14083. Việc “tương đương hoàn toàn (IDT)” với ISO 14083:2023 chưa được xác minh cho tới khi có số quyết định công bố của Bộ KH&CN (G10).",
     "L2", "Chưa xác minh tương đương IDT", "https://tieuchuan.vsqi.gov.vn/tieuchuan/view?sohieu=TCVN+ISO+14083%3A2025"),
    ("Phương pháp và tiêu chuẩn", "QĐ 2626/QĐ-BTNMT", "Quyết định 2626/QĐ-BTNMT ngày 10/10/2022",
     "Nguồn hệ số ứng viên chính thức: phụ lục năng lượng có dầu DO. Hệ số đốt nhiên liệu kiểu IPCC gắn boundary TTW, không phải WTW. Phải qua phê duyệt maker-checker trước khi dùng (G1).",
     "L2", "Cần thêm link Công báo", ""),
    ("Phương pháp và tiêu chuẩn", "Hệ số lưới điện", "Hệ số phát thải lưới điện Việt Nam — Cục Biến đổi khí hậu",
     "Công bố hằng năm; bản 2022 là 0,6766 tCO2/MWh. Xe điện không mặc định bằng 0; hệ số điện có địa lý, kỳ, phiên bản (G1).",
     "L2", "Hệ số chính thức năm 2023, 2024: chưa xác minh", ""),
    ("Kiểm kê khí nhà kính", "NĐ 06/2022/NĐ-CP", "Nghị định 06/2022/NĐ-CP (sửa bởi NĐ 119/2025) và QĐ 42/2026/QĐ-TTg",
     "Giảm nhẹ phát thải khí nhà kính. QĐ 42/2026 là danh mục cơ sở phải kiểm kê, có 53 cơ sở giao thông vận tải. Văn bản tham chiếu nghiệp vụ, không phải nghĩa vụ của app.",
     "", "Mức áp dụng QĐ 42/2026 cho từng nhà xe: chưa xác minh", "https://vanban.chinhphu.vn/?classid=1&docid=213875&pageid=27160"),
    ("Kiểm kê khí nhà kính", "QĐ 876/QĐ-TTg", "Quyết định 876/QĐ-TTg", "Văn bản tham chiếu nghiệp vụ về chuyển đổi năng lượng xanh trong giao thông vận tải.",
     "", "", "https://vanban.chinhphu.vn/?docid=206188&pageid=27160"),
    ("Tài trợ đội xe xanh", "QĐ 46/2026/QĐ-TTg", "Quyết định 46/2026/QĐ-TTg, Phụ lục I Mục B",
     "Loại hình dự án xanh: phương tiện phát thải thấp/không phát thải, hạ tầng năng lượng, dịch vụ sạc. Readiness Pack có phần đối chiếu; LogisTrust chỉ chuẩn bị dữ liệu (G2).",
     "", "Cần thêm link Công báo", ""),
    ("Tài trợ đội xe xanh", "QĐ 21/2025/QĐ-TTg", "Quyết định 21/2025/QĐ-TTg",
     "Xác nhận dự án xanh do tổ chức độc lập thực hiện; LogisTrust không xác nhận.", "", "Cần thêm link Công báo", ""),
    ("Tài trợ đội xe xanh", "TT 17/2022/TT-NHNN", "Thông tư 17/2022/TT-NHNN (sửa bởi TT 35/2026/TT-NHNN)",
     "Quản lý rủi ro môi trường trong cấp tín dụng; Readiness Pack chuẩn bị thông tin rủi ro môi trường theo văn bản này.", "", "TT 35/2026: cần thêm link Công báo", ""),
    ("Dữ liệu cá nhân, an ninh mạng, lưu trữ", "Luật 91/2025/QH15", "Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 và NĐ 356/2025/NĐ-CP",
     "GPS gắn tài xế là dữ liệu cá nhân nhạy cảm: lưu tách, mã hóa mạnh, quyền hẹp, audit. Gọi mô hình AI ở nước ngoài chỉ với nội dung không chứa dữ liệu cá nhân; nếu có phải lập hồ sơ chuyển dữ liệu xuyên biên giới.",
     "L1", "Số điều cụ thể của NĐ 356/2025: chưa xác minh", "https://vanban.chinhphu.vn/?classid=1&docid=214590&pageid=27160"),
    ("Dữ liệu cá nhân, an ninh mạng, lưu trữ", "Luật 116/2025/QH15", "Luật An ninh mạng 116/2025/QH15 và NĐ 333/2026/NĐ-CP",
     "Nhật ký hệ thống truy xuất được tối thiểu 12 tháng; dữ liệu thuộc diện lưu tại Việt Nam giữ tối thiểu 24 tháng (G7). Mặc định MVP: toàn bộ dữ liệu, backup, log trên hạ tầng đặt tại Việt Nam.",
     "L1", "NĐ 333/2026 là Điều 19 hay Điều 20: chưa xác minh", "https://vanban.chinhphu.vn/?docid=216499&pageid=27160"),
    ("Trí tuệ nhân tạo", "Luật 134/2025/QH15", "Luật Trí tuệ nhân tạo 134/2025/QH15 (hiệu lực 01/03/2026), NĐ 142/2026/NĐ-CP, QĐ 33/2026/QĐ-TTg",
     "Hiển thị người dùng đang tương tác với AI, gắn nhãn nội dung do AI tạo; OCR và gợi ý mapping cũng gắn nhãn. QĐ 33/2026 là danh mục rủi ro cao (hiệu lực 15/08/2026). Cảnh báo lái xe chỉ là tín hiệu nội bộ (G3).",
     "L7", "Nội dung từng mục QĐ 33/2026: chưa xác minh", ""),
    ("Thương mại, thanh toán, thuế", "Luật 122/2025/QH15", "Luật Thương mại điện tử 122/2025/QH15, NĐ 248/2026/NĐ-CP, NĐ 52/2024/NĐ-CP",
     "LogisTrust tự bán SaaS; không marketplace, không giữ tiền, không thu hộ/chi hộ.", "L0", "", "https://vanban.chinhphu.vn/?classid=1&docid=216503&pageid=27160&typegroupid=3"),
    ("Thương mại, thanh toán, thuế", "Luật 108/2025/QH15", "Luật Quản lý thuế 108/2025/QH15, NĐ 254/2026/NĐ-CP, TT 91/2026/TT-BTC",
     "Hóa đơn điện tử cho gói SaaS; biên nhận cổng thanh toán không phải hóa đơn.", "L4", "Thời điểm lập hóa đơn cho subscription SaaS: chưa xác minh",
     "https://vanban.chinhphu.vn/?docid=218689&pageid=27160&typegroupid=4"),
    ("Vận tải đường bộ (tham chiếu nghiệp vụ)", "Luật 35/2024/QH15", "Luật Đường bộ 35/2024", "Văn bản tham chiếu nghiệp vụ, không phải nghĩa vụ của app.", "", "", ""),
    ("Vận tải đường bộ (tham chiếu nghiệp vụ)", "Luật 36/2024/QH15", "Luật Trật tự, an toàn giao thông đường bộ 36/2024 (sửa bởi Luật 118/2025)",
     "Lái xe liên tục tối đa 4 giờ; không hard-code 10 giờ/48 giờ.", "", "", ""),
    ("Vận tải đường bộ (tham chiếu nghiệp vụ)", "NĐ 158/2024/NĐ-CP", "Nghị định 158/2024/NĐ-CP (sửa bởi NĐ 218/2026/NĐ-CP)", "Kinh doanh vận tải đường bộ.",
     "", "", "https://vanban.chinhphu.vn/?classid=1&docid=218537&pageid=27160"),
    ("Vận tải đường bộ (tham chiếu nghiệp vụ)", "NĐ 319/2026/NĐ-CP", "Nghị định 319/2026/NĐ-CP", "Thiết bị giám sát hành trình, hiệu lực 01/07/2027.",
     "L3", "", "https://vanban.chinhphu.vn/?classid=1&docid=219202&orggroupid=2&pageid=27160"),
    ("Vận tải đường bộ (tham chiếu nghiệp vụ)", "NĐ 34/2024/NĐ-CP", "Nghị định 34/2024/NĐ-CP", "Vận chuyển hàng nguy hiểm: ngoài phạm vi MVP, cần legal review.", "", "", ""),
]


def _guide() -> list[tuple[str, str, str]]:
    m = DQI_METHODS["dqi_v1"]
    out = [
        ("LogisTrust là gì", "Ba đầu ra", "LogisTrust nhận dữ liệu đội xe, nhiên liệu, điện sạc và vận đơn; chuẩn hóa; tính phát thải theo GLEC Framework v3.3 và ISO 14083:2023. Ba đầu ra luôn tách riêng: A. Logistics Carbon Report (tổng kgCO2e, cường độ gCO2e/tkm theo kỳ, xe, chuyến, khách hàng) không phải chứng nhận GLEC/ISO hay kết luận tín dụng; B. Data Quality Index (DQI) 0–100 là chỉ số nội bộ, không phải điểm GLEC, điểm ESG hay xếp hạng tín dụng; C. Green Fleet Financing Readiness Pack không phải phê duyệt vay hay xác nhận dự án xanh."),
        ("Phương pháp tính", "Công thức", "Phát thải E (kgCO2e) = dữ liệu hoạt động × hệ số phát thải EF. Hoạt động vận tải tkm = khối lượng hàng (tấn) × quãng đường thực (km), cộng theo từng leg. Cường độ I (gCO2e/tkm) = E × 1000 / tkm. Khi tkm = 0 thì cường độ là N/A, không chia cho 0 và không hiển thị 0. Boundary MVP là vận tải hàng hóa đường bộ nội địa, ghi WTW; không cộng WTW với WTT hay TTW."),
        ("Phương pháp tính", "Cấp phương pháp Tier", "Tier A: nhiên liệu hoặc điện tiêu thụ đo thực × hệ số (log cấp phát, kWh đo theo xe, hoặc đối soát tồn: tồn đầu + mua − tồn cuối). Tier B: km thực × suất tiêu hao đã xác thực theo xe × hệ số. Tier C (tkm × intensity) để sau MVP. Ước tính thủ công mang nhãn ESTIMATED, có lý do, người nhập, bằng chứng. Hóa đơn mua nhiên liệu không phải lượng tiêu thụ; không chia đều cho các xe khi thiếu log cấp phát."),
        ("Phương pháp tính", "Phân bổ và leg rỗng", "Leg rỗng vẫn ghi phát thải; phát thải của xe chia cho các leg theo vehicle-km, phát thải chuyến chia cho vận đơn theo tỷ lệ tkm (share of tkm), tổng phần chia luôn bằng tổng chuyến. Nhiều điểm giao: tkm từng leg tính với khối lượng hàng còn lại sau mỗi điểm. Không lấy tải trọng thiết kế làm khối lượng hàng thực. Không dùng đường chim bay làm quãng đường thực; quãng đường theo bản đồ là ROUTE_ESTIMATE."),
        ("Phương pháp tính", "Kiểm tra mức tiêu hao L/100 km", "Mỗi loại xe có dải L/100 km (hoặc kWh/100 km) do Data Lead cấu hình. Ngoài dải thì bản ghi bị đánh dấu SUSPECT, vào hàng đợi ngoại lệ, chờ người duyệt, và thành phần Hợp lý của DQI giảm. Ví dụ 400 L cho 250 km là 160 L/100 km, ngoài dải của xe tải."),
        ("Phương pháp tính", "Bộ ví dụ chuẩn", "Với hệ số minh họa diesel 3,00 kgCO2e/L và điện 0,65 kgCO2e/kWh: một chuyến 80 L, 20 t, 250 km cho tkm 5.000, E 240 kgCO2e, I 48 gCO2e/tkm. Ba vận đơn 6.000/5.000/4.000 tkm chia leg 900 kgCO2e thành 360/300/240. Xe điện 240 kWh, 6.000 tkm cho E 156 kgCO2e, I 26. Đối soát tồn 80 + 500 − 130 = 450 L cho E 1.350 kgCO2e."),
        ("Data Quality Index", "Công thức DQI", f"DQI tính thế nào: DQI = 0,25 Đầy đủ + 0,20 Hợp lý + 0,20 Truy xuất + 0,10 Kịp thời + 0,25 Đối soát, thang 0–100, có trọng số theo phần kgCO2e mỗi bản ghi đóng góp nên lỗi ở xe phát thải lớn kéo DQI xuống mạnh hơn. Đối soát chấm theo cấp phương pháp: Tier A 100, Tier B 60, Tier C 30, ước tính 0. Kịp thời: bản ghi nạp trong {m['timeliness_days']} ngày sau khi hết kỳ. Ngưỡng: từ 80 phát hành bình thường; 60–79 phát hành kèm cảnh báo; dưới 60 chỉ phát hành khi Owner ghi lý do và báo cáo mang nhãn DQI thấp."),
        ("Nhập dữ liệu", "Quy trình nhập", "Năm template: vehicles, trips, shipments, fuel, electricity (CSV hoặc XLSX, tối đa 5 MB). Nhập vehicles trước, rồi trips, shipments, fuel, electricity. Tệp được kiểm định dạng, quét mã độc, lưu bản raw bất biến theo SHA-256; mỗi dòng lỗi được báo theo số dòng và tải được về. Nhập lại đúng tệp đó không tạo bản ghi trùng. Biển số trùng bị chặn, không ghi đè im lặng. Hóa đơn mua nhập hai lần chỉ giữ một bản."),
        ("Chất lượng dữ liệu", "Xử lý tình huống", "Thiếu khối lượng hàng: NEEDS_DATA, bổ sung vận đơn hoặc xác nhận leg chạy rỗng, không lấy tải trọng thiết kế thay thế. Hóa đơn nhiên liệu không gắn xe: giữ ở cấp depot, không chia đều. Hệ số thiếu hoặc hết hạn: chặn tính toán. Dữ liệu ước tính: nhãn ESTIMATED, DQI giảm. Ngoại lệ nghiêm trọng (HIGH) chặn tính toán cho tới khi được xử lý kèm lý do; mọi chỉnh sửa có audit."),
        ("Báo cáo", "Phiên bản và phát hành", "Mỗi lần tính là một Calculation Run trên snapshot input đóng băng, ghi method version, factor set, dqi_version và mã băm; chạy lại cùng snapshot ra đúng kết quả. Báo cáo tạo từ run, có phiên bản; bản PUBLISHED bất biến; đính chính tạo run mới và phiên bản mới, bản cũ SUPERSEDED. Hệ số TEST / ILLUSTRATIVE ONLY tính được nhưng bị chặn phát hành. Dashboard luôn hiện kỳ, run id, method, factor set, boundary, DQI và tỷ lệ ước tính; không có trung bình ngành."),
        ("Readiness Pack", "Tám phần của gói", "Green Fleet Financing Readiness Pack gồm: hồ sơ doanh nghiệp; baseline đội xe; baseline phát thải kèm DQI; kế hoạch đầu tư (xe, trạm sạc, hạ tầng điện, báo giá); kết quả kịch bản; chứng từ nguồn; đối chiếu loại hình dự án xanh (QĐ 46/2026 Phụ lục I Mục B, QĐ 21/2025, TT 17/2022 sửa bởi TT 35/2026); manifest có mã băm từng tệp. Không dùng cụm “đủ điều kiện vay”; ngân hàng và cơ quan có thẩm quyền tự xác nhận dự án xanh."),
        ("Kịch bản đội xe", "Thay xe diesel bằng xe điện", "ΔE = E_baseline − E_scenario; Δ% = ΔE / E_baseline × 100. Kịch bản chỉ chạy khi đủ input: số xe, km/năm, L/100 km diesel, kWh/100 km xe điện, hệ số diesel và lưới điện, CAPEX. Suất tiêu hao của nhà sản xuất là ước tính; kết quả chỉ gồm phát thải vận hành, không gồm vòng đời sản xuất xe; luôn có khoảng và nhãn kịch bản."),
        ("Dữ liệu cá nhân", "GPS và tài xế", "Vị trí và lịch sử GPS gắn với tài xế xác định được là dữ liệu cá nhân nhạy cảm: lưu tách, mã hóa mạnh, quyền hẹp, audit; không đưa vào kho tri thức chung của trợ lý. Tọa độ lưu đủ độ chính xác trong kho thô hạn chế quyền, chỉ làm tròn khi hiển thị, xuất file, chia sẻ. Bản demo chưa nhận dữ liệu GPS."),
    ]
    for name, t in TEMPLATES.items():
        out.append(("Data dictionary", f"Template {name}.csv", f"{t['title']} ({name}.csv). Cột bắt buộc: {', '.join(t['required'])}. Cột tùy chọn: {', '.join(t['optional'])}. {t['notes']}"))
    for grp, code, title, summary, gate, unverified, _ in LEGAL:
        text = f"{title}. {summary}" + (f" Gate {gate}." if gate else "") + (f" Lưu ý: {unverified}." if unverified else "")
        out.append(("Văn bản pháp lý", code, text))
    return out


def norm(s: str) -> str:
    s = unicodedata.normalize("NFD", s.lower().replace("đ", "d"))
    return "".join(c for c in s if unicodedata.category(c) != "Mn")


STOP = set("la va cua cho cac nhung mot co khong duoc trong khi thi de voi tu den nay do the nao gi bao nhieu toi ban can phai hay "
           "the a an and are for how what is of to in on do does i my me it be or with can".split())


def tokens(t: str) -> list[str]:
    return [w for w in re.findall(r"[a-z0-9]+", norm(t)) if len(w) > 1 and w not in STOP]


_DOCS = None


def docs() -> list[dict]:
    global _DOCS
    if _DOCS is None:
        _DOCS = [{"source": f"{SPEC} · {g}" if g != "Văn bản pháp lý" else "Tra cứu pháp lý", "ref": r, "text": t, "toks": tokens(f"{r} {t}")} for g, r, t in _guide()]
    return _DOCS


def ask(question: str) -> dict:
    q = tokens(question)
    ds = docs()
    if not q:
        return {"answer": "Hãy đặt câu hỏi cụ thể hơn.", "sources": [], "grounded": False}
    n, avg = len(ds), sum(len(d["toks"]) for d in ds) / len(ds)
    df = Counter(t for d in ds for t in set(d["toks"]))
    idf = {t: math.log(1 + (n - df.get(t, 0) + 0.5) / (df.get(t, 0) + 0.5)) for t in set(q)}
    total_idf = sum(idf.values()) or 1
    scored = []
    for d in ds:
        tf = Counter(d["toks"])
        s = sum(idf[t] * tf[t] * 2.2 / (tf[t] + 1.2 * (0.25 + 0.75 * len(d["toks"]) / avg)) for t in q if t in tf)
        joined = " ".join(d["toks"])
        bigrams = sum(1 for i in range(len(q) - 1) if f"{q[i]} {q[i + 1]}" in joined)
        cover = sum(idf[t] for t in set(q) if t in tf) / total_idf
        if bigrams or cover >= 0.5:
            scored.append((s + 0.8 * bigrams, d))
    scored.sort(key=lambda x: -x[0])
    hits = [d for s, d in scored[:3] if s >= 2.0]
    if not hits:
        return {"answer": "Chưa có nguồn xác minh cho câu hỏi này trong kho tài liệu của LogisTrust, nên tôi không trả lời để tránh suy đoán. "
                          "Câu hỏi pháp lý cụ thể cần chuyển người phụ trách.", "sources": [], "grounded": False}
    top = [d for s, d in scored[:2] if s >= 0.6 * scored[0][0]]
    return {"answer": "\n\n".join(d["text"] for d in top), "sources": [{"label": f"{d['source']} — {d['ref']}"} for d in top], "grounded": True}
