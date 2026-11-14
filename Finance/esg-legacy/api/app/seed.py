"""Dữ liệu khởi đầu. MỌI THỨ Ở ĐÂY LÀ DỮ LIỆU MẪU để hệ thống chạy được:
- Bộ tiêu chí: dựng từ các ví dụ nêu trong Đặc tả, CHƯA phải danh mục chính thức của Phụ lục VI Quyết định 46/2026/QĐ-TTg.
  Quản trị nhập bản chính thức từ Công báo (tạo phiên bản mới, nhập CSV, công bố).
- Danh bạ ngân hàng: tên và gói hư cấu, để minh hoạ bố cục.
- Kho tri thức: tóm tắt lấy từ chính Đặc tả, chưa đối chiếu văn bản gốc."""
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from .core import L
from .models import Bank, CriteriaVersion, Criterion, KChunk, KDoc, Slot, User, now

HEAVY = ["manufacturing", "construction", "energy", "agriculture", "logistics"]

# (mã, nhóm, loại, tên vi, tên en, bằng chứng chấp nhận, căn cứ, từ khoá nhận loại tài liệu, đối tượng áp dụng)
CRITERIA = [
    ("M-E1", "E", "mandatory", "Đánh giá tác động môi trường (ĐTM)", "Environmental impact assessment", "Quyết định phê duyệt kết quả thẩm định báo cáo ĐTM", "Luật Bảo vệ môi trường 2020", ["đánh giá tác động môi trường", "ĐTM"], {"industries": HEAVY}),
    ("M-E2", "E", "mandatory", "Giấy phép môi trường hoặc đăng ký môi trường", "Environmental permit or registration", "Giấy phép môi trường còn hiệu lực, hoặc văn bản tiếp nhận đăng ký môi trường", "Luật Bảo vệ môi trường 2020", ["giấy phép môi trường", "đăng ký môi trường"], None),
    ("M-E3", "E", "mandatory", "Quản lý chất thải", "Waste management", "Hợp đồng thu gom, vận chuyển, xử lý chất thải với đơn vị có chức năng", "Luật Bảo vệ môi trường 2020", ["thu gom chất thải", "xử lý chất thải", "chất thải nguy hại"], None),
    ("M-S1", "S", "mandatory", "Hợp đồng lao động", "Employment contracts", "Mẫu hợp đồng lao động đang áp dụng và danh sách lao động đã ký hợp đồng", "Bộ luật Lao động 2019", ["hợp đồng lao động"], None),
    ("M-S2", "S", "mandatory", "Bảo hiểm xã hội", "Social insurance", "Thông báo kết quả đóng bảo hiểm xã hội của kỳ gần nhất", "Luật Bảo hiểm xã hội", ["bảo hiểm xã hội", "BHXH"], None),
    ("M-S3", "S", "mandatory", "An toàn, vệ sinh lao động", "Occupational safety and health", "Kế hoạch an toàn vệ sinh lao động và hồ sơ huấn luyện", "Luật An toàn, vệ sinh lao động 2015", ["an toàn vệ sinh lao động", "an toàn lao động", "huấn luyện an toàn"], None),
    ("M-S4", "S", "mandatory", "Phòng cháy chữa cháy", "Fire prevention and fighting", "Biên bản kiểm tra an toàn phòng cháy chữa cháy còn hiệu lực", "Luật Phòng cháy và chữa cháy", ["phòng cháy chữa cháy", "PCCC", "phòng cháy"], None),
    ("M-G1", "G", "mandatory", "Minh bạch thông tin", "Information transparency", "Báo cáo tài chính năm gần nhất đã nộp cơ quan thuế hoặc đã công bố", "Luật Kế toán; Luật Doanh nghiệp 2020", ["báo cáo tài chính", "công bố thông tin"], None),
    ("M-G2", "G", "mandatory", "Kiểm soát nội bộ", "Internal control", "Quy chế quản trị, quy chế kiểm soát nội bộ đã ban hành", "Luật Doanh nghiệp 2020", ["kiểm soát nội bộ", "quy chế quản trị", "quy chế nội bộ"], {"exclude_legal_types": ["household"]}),
    ("M-G3", "G", "mandatory", "Nghĩa vụ thuế", "Tax obligations", "Văn bản xác nhận hoàn thành nghĩa vụ thuế của cơ quan thuế", "Luật Quản lý thuế 2019", ["nghĩa vụ thuế", "không nợ thuế", "xác nhận thuế"], None),
    ("M-G4", "G", "mandatory", "Đăng ký kinh doanh hợp lệ", "Valid business registration", "Giấy chứng nhận đăng ký doanh nghiệp hoặc đăng ký hộ kinh doanh", "Luật Doanh nghiệp 2020", ["đăng ký doanh nghiệp", "đăng ký kinh doanh", "đăng ký hộ kinh doanh"], None),

    ("V-E1", "E", "voluntary", "Kiểm kê khí nhà kính", "Greenhouse gas inventory", "Báo cáo kiểm kê khí nhà kính của năm gần nhất", "", ["kiểm kê khí nhà kính", "khí nhà kính"], None),
    ("V-E2", "E", "voluntary", "Sử dụng năng lượng tiết kiệm và hiệu quả", "Energy efficiency", "Báo cáo kiểm toán năng lượng hoặc kế hoạch tiết kiệm năng lượng", "", ["kiểm toán năng lượng", "tiết kiệm năng lượng"], None),
    ("V-E3", "E", "voluntary", "Sử dụng năng lượng tái tạo", "Renewable energy use", "Hợp đồng, biên bản nghiệm thu hệ thống điện mặt trời hoặc chứng chỉ năng lượng tái tạo", "", ["điện mặt trời", "năng lượng tái tạo"], None),
    ("V-E4", "E", "voluntary", "Tiết kiệm và tái sử dụng nước", "Water saving and reuse", "Kế hoạch và số liệu theo dõi tiết kiệm, tái sử dụng nước", "", ["tái sử dụng nước", "tiết kiệm nước"], None),
    ("V-E5", "E", "voluntary", "Giảm thiểu và tái chế chất thải", "Waste reduction and recycling", "Quy trình phân loại, số liệu tái chế chất thải", "", ["tái chế", "phân loại chất thải", "giảm chất thải"], None),
    ("V-E6", "E", "voluntary", "Hệ thống quản lý môi trường", "Environmental management system", "Chứng nhận ISO 14001 còn hiệu lực", "", ["ISO 14001", "hệ thống quản lý môi trường"], None),
    ("V-E7", "E", "voluntary", "Nguyên liệu bền vững", "Sustainable materials", "Chính sách mua hàng, chứng nhận nguồn gốc nguyên liệu", "", ["nguyên liệu bền vững", "truy xuất nguồn gốc"], None),
    ("V-E8", "E", "voluntary", "Mục tiêu giảm phát thải", "Emission reduction targets", "Văn bản ban hành mục tiêu và lộ trình giảm phát thải", "", ["giảm phát thải", "lộ trình giảm phát thải"], None),

    ("V-S1", "S", "voluntary", "Đào tạo người lao động", "Employee training", "Kế hoạch đào tạo năm và danh sách tham dự", "", ["kế hoạch đào tạo", "đào tạo nhân viên", "đào tạo người lao động"], None),
    ("V-S2", "S", "voluntary", "Chăm sóc sức khoẻ người lao động", "Employee health care", "Hợp đồng và kết quả khám sức khoẻ định kỳ", "", ["khám sức khỏe", "khám sức khoẻ"], None),
    ("V-S3", "S", "voluntary", "Bình đẳng và không phân biệt đối xử", "Equality and non-discrimination", "Chính sách bình đẳng giới, không phân biệt đối xử đã ban hành", "", ["bình đẳng giới", "không phân biệt đối xử"], None),
    ("V-S4", "S", "voluntary", "Thoả ước lao động tập thể", "Collective labour agreement", "Thoả ước lao động tập thể đã gửi cơ quan quản lý lao động", "", ["thỏa ước lao động tập thể", "thoả ước lao động tập thể"], None),
    ("V-S5", "S", "voluntary", "Cơ chế tiếp nhận khiếu nại", "Grievance mechanism", "Quy trình tiếp nhận và giải quyết khiếu nại, biên bản đối thoại", "", ["khiếu nại", "đối thoại tại nơi làm việc"], None),
    ("V-S6", "S", "voluntary", "Hoạt động vì cộng đồng", "Community engagement", "Kế hoạch và chứng từ hoạt động cộng đồng", "", ["hoạt động cộng đồng", "thiện nguyện", "tài trợ cộng đồng"], None),
    ("V-S7", "S", "voluntary", "Hệ thống quản lý an toàn sức khoẻ nghề nghiệp", "Occupational health and safety system", "Chứng nhận ISO 45001 còn hiệu lực", "", ["ISO 45001"], None),
    ("V-S8", "S", "voluntary", "Trách nhiệm với khách hàng", "Customer responsibility", "Chính sách chất lượng, bảo hành; chứng nhận ISO 9001", "", ["ISO 9001", "chính sách bảo hành", "chính sách chất lượng"], None),

    ("V-G1", "G", "voluntary", "Bộ quy tắc ứng xử trong kinh doanh", "Code of business conduct", "Bộ quy tắc ứng xử đã ban hành và phổ biến", "", ["quy tắc ứng xử", "quy tắc đạo đức"], None),
    ("V-G2", "G", "voluntary", "Phòng, chống tham nhũng và hối lộ", "Anti-corruption and bribery", "Chính sách phòng chống tham nhũng, hối lộ", "", ["phòng chống tham nhũng", "chống hối lộ"], None),
    ("V-G3", "G", "voluntary", "Báo cáo bền vững", "Sustainability reporting", "Báo cáo phát triển bền vững hoặc báo cáo ESG đã công bố", "", ["báo cáo bền vững", "báo cáo phát triển bền vững", "báo cáo ESG"], None),
    ("V-G4", "G", "voluntary", "Quản lý rủi ro", "Risk management", "Quy trình và sổ đăng ký rủi ro", "", ["quản lý rủi ro", "quản trị rủi ro"], None),
    ("V-G5", "G", "voluntary", "Bảo vệ dữ liệu cá nhân", "Personal data protection", "Chính sách bảo vệ dữ liệu cá nhân đã ban hành", "", ["bảo vệ dữ liệu cá nhân", "chính sách bảo mật"], None),
    ("V-G6", "G", "voluntary", "Kiểm toán độc lập", "Independent audit", "Báo cáo kiểm toán độc lập năm gần nhất", "", ["báo cáo kiểm toán", "kiểm toán độc lập"], None),
    ("V-G7", "G", "voluntary", "Đánh giá nhà cung cấp", "Supplier assessment", "Bộ tiêu chí và kết quả đánh giá nhà cung cấp", "", ["đánh giá nhà cung cấp", "quy tắc nhà cung cấp"], None),
    ("V-G8", "G", "voluntary", "Phân công trách nhiệm về ESG", "ESG responsibilities", "Quyết định phân công người hoặc bộ phận phụ trách ESG", "", ["phụ trách ESG", "phát triển bền vững", "phân công trách nhiệm"], None),
]

NOTE_VI = "Tóm tắt theo Đặc tả của nền tảng, chưa đối chiếu với văn bản gốc trên Công báo."
NOTE_EN = "Summary taken from the platform specification; not yet checked against the official text."

LEGAL_NOTE = "Tóm tắt do nền tảng biên soạn để tra cứu nhanh, chưa phải văn bản gốc; cần đối chiếu Công báo hoặc Cơ sở dữ liệu quốc gia về văn bản pháp luật trước khi dùng làm căn cứ."

# Văn bản pháp luật là căn cứ của các tiêu chí bắt buộc và tự nguyện. Trang "Tra cứu pháp lý" và trợ lý dùng chung kho này.
LEGAL = [
    ("Luật Bảo vệ môi trường số 72/2020/QH14 (tóm tắt)", "Quốc hội", "domestic", "vi", date(2022, 1, 1), [
        ("Phạm vi", "Luật Bảo vệ môi trường số 72/2020/QH14 có hiệu lực từ 01/01/2022, quy định hoạt động bảo vệ môi trường và quyền, nghĩa vụ của tổ chức, cá nhân. Văn bản hướng dẫn chính: Nghị định 08/2022/NĐ-CP và Thông tư 02/2022/TT-BTNMT. Liên quan tiêu chí M-E1, M-E2, M-E3. " + LEGAL_NOTE),
        ("Đánh giá tác động môi trường (ĐTM)", "Dự án đầu tư nhóm I và một số dự án nhóm II có nguy cơ tác động xấu đến môi trường phải thực hiện đánh giá tác động môi trường. Chủ dự án lập báo cáo ĐTM; cơ quan có thẩm quyền thẩm định và ra quyết định phê duyệt kết quả thẩm định. Bằng chứng thường dùng: quyết định phê duyệt kết quả thẩm định báo cáo ĐTM. Liên quan tiêu chí M-E1. " + LEGAL_NOTE),
        ("Giấy phép môi trường", "Dự án, cơ sở có phát sinh nước thải, bụi, khí thải phải xử lý hoặc phát sinh chất thải nguy hại phải quản lý theo quy định thì phải có giấy phép môi trường. Giấy phép có thời hạn (7 năm hoặc 10 năm tuỳ nhóm dự án, cơ sở); khi hết hạn phải xin cấp lại. Giấy phép đã hết hạn thì không còn là bằng chứng hợp lệ. Liên quan tiêu chí M-E2. " + LEGAL_NOTE),
        ("Đăng ký môi trường", "Dự án, cơ sở có phát sinh chất thải nhưng không thuộc diện phải có giấy phép môi trường thì thực hiện đăng ký môi trường với Uỷ ban nhân dân cấp xã. Văn bản tiếp nhận đăng ký môi trường là bằng chứng thay cho giấy phép môi trường. Liên quan tiêu chí M-E2. " + LEGAL_NOTE),
        ("Quản lý chất thải", "Chủ nguồn thải phải phân loại, lưu giữ chất thải rắn công nghiệp và chất thải nguy hại, rồi chuyển giao cho đơn vị có chức năng thu gom, vận chuyển, xử lý phù hợp. Bằng chứng thường dùng: hợp đồng thu gom, vận chuyển, xử lý chất thải; chứng từ chuyển giao chất thải nguy hại. Liên quan tiêu chí M-E3 và V-E5. " + LEGAL_NOTE),
    ]),
    ("Nghị định 06/2022/NĐ-CP — giảm nhẹ phát thải khí nhà kính (tóm tắt)", "Chính phủ", "domestic", "vi", date(2022, 1, 7), [
        ("Kiểm kê khí nhà kính", "Nghị định 06/2022/NĐ-CP quy định giảm nhẹ phát thải khí nhà kính và bảo vệ tầng ô-dôn. Cơ sở thuộc danh mục phải kiểm kê khí nhà kính (do Thủ tướng ban hành và cập nhật định kỳ) phải kiểm kê hằng năm và gửi báo cáo theo quy định. Doanh nghiệp ngoài danh mục có thể tự nguyện kiểm kê theo ISO 14064 hoặc GHG Protocol. Liên quan tiêu chí V-E1 và V-E8. " + LEGAL_NOTE),
    ]),
    ("Luật Sử dụng năng lượng tiết kiệm và hiệu quả số 50/2010/QH12 (tóm tắt)", "Quốc hội", "domestic", "vi", date(2011, 1, 1), [
        ("Tiết kiệm năng lượng", "Luật số 50/2010/QH12 có hiệu lực từ 01/01/2011 và đã được sửa đổi, bổ sung; cần đối chiếu bản hợp nhất mới nhất. Cơ sở sử dụng năng lượng trọng điểm phải xây dựng kế hoạch sử dụng năng lượng tiết kiệm và hiệu quả hằng năm và thực hiện kiểm toán năng lượng định kỳ. Doanh nghiệp khác có thể tự nguyện lập kế hoạch hoặc kiểm toán năng lượng. Liên quan tiêu chí V-E2. " + LEGAL_NOTE),
    ]),
    ("Bộ luật Lao động số 45/2019/QH14 (tóm tắt)", "Quốc hội", "domestic", "vi", date(2021, 1, 1), [
        ("Hợp đồng lao động", "Bộ luật Lao động số 45/2019/QH14 có hiệu lực từ 01/01/2021. Hợp đồng lao động phải được giao kết bằng văn bản (trừ một số trường hợp hợp đồng dưới 1 tháng). Có hai loại: hợp đồng không xác định thời hạn và hợp đồng xác định thời hạn tối đa 36 tháng. Bằng chứng thường dùng: mẫu hợp đồng đang áp dụng và danh sách lao động đã ký. Liên quan tiêu chí M-S1. " + LEGAL_NOTE),
        ("Thoả ước lao động tập thể", "Thoả ước lao động tập thể là thoả thuận bằng văn bản đạt được qua thương lượng tập thể giữa người sử dụng lao động và tổ chức đại diện người lao động. Sau khi ký, người sử dụng lao động gửi thoả ước tới cơ quan quản lý nhà nước về lao động theo quy định. Liên quan tiêu chí V-S4. " + LEGAL_NOTE),
        ("Đối thoại tại nơi làm việc và không phân biệt đối xử", "Người sử dụng lao động phải tổ chức đối thoại tại nơi làm việc định kỳ ít nhất mỗi năm một lần, và đối thoại khi có yêu cầu. Bộ luật cấm phân biệt đối xử trong lao động và quy định bảo đảm bình đẳng giới. Bằng chứng thường dùng: quy chế dân chủ cơ sở, biên bản đối thoại, chính sách bình đẳng. Liên quan tiêu chí V-S3 và V-S5. " + LEGAL_NOTE),
    ]),
    ("Luật An toàn, vệ sinh lao động số 84/2015/QH13 (tóm tắt)", "Quốc hội", "domestic", "vi", date(2016, 7, 1), [
        ("An toàn, vệ sinh lao động", "Luật số 84/2015/QH13 có hiệu lực từ 01/7/2016. Người sử dụng lao động phải xây dựng kế hoạch an toàn, vệ sinh lao động hằng năm, tổ chức huấn luyện an toàn, trang bị phương tiện bảo vệ cá nhân và quan trắc môi trường lao động. Liên quan tiêu chí M-S3. " + LEGAL_NOTE),
        ("Khám sức khoẻ định kỳ", "Người lao động được khám sức khoẻ định kỳ ít nhất mỗi năm một lần; người làm nghề, công việc nặng nhọc, độc hại, nguy hiểm được khám ít nhất 6 tháng một lần. Bằng chứng thường dùng: hợp đồng khám và kết quả khám sức khoẻ định kỳ. Liên quan tiêu chí V-S2. " + LEGAL_NOTE),
    ]),
    ("Luật Bảo hiểm xã hội số 41/2024/QH15 (tóm tắt)", "Quốc hội", "domestic", "vi", date(2025, 7, 1), [
        ("Bảo hiểm xã hội bắt buộc", "Luật Bảo hiểm xã hội số 41/2024/QH15 có hiệu lực từ 01/7/2025, thay Luật số 58/2014/QH13. Người lao động làm việc theo hợp đồng lao động từ đủ 1 tháng trở lên thuộc diện đóng bảo hiểm xã hội bắt buộc; người sử dụng lao động phải đóng đủ, đúng hạn. Bằng chứng thường dùng: thông báo kết quả đóng bảo hiểm xã hội của kỳ gần nhất, xác nhận không nợ. Liên quan tiêu chí M-S2. " + LEGAL_NOTE),
    ]),
    ("Luật Phòng cháy, chữa cháy và cứu nạn, cứu hộ số 55/2024/QH15 (tóm tắt)", "Quốc hội", "domestic", "vi", date(2025, 7, 1), [
        ("Phòng cháy chữa cháy tại cơ sở", "Luật số 55/2024/QH15 có hiệu lực từ 01/7/2025, thay Luật Phòng cháy và chữa cháy năm 2001 (sửa đổi 2013). Cơ sở phải bảo đảm điều kiện an toàn phòng cháy, chữa cháy, có hồ sơ quản lý và theo dõi, trang bị phương tiện, tổ chức huấn luyện và chịu kiểm tra theo quy định. Bằng chứng thường dùng: biên bản kiểm tra an toàn PCCC còn hiệu lực. Liên quan tiêu chí M-S4. " + LEGAL_NOTE),
    ]),
    ("Luật Doanh nghiệp số 59/2020/QH14 (tóm tắt)", "Quốc hội", "domestic", "vi", date(2021, 1, 1), [
        ("Đăng ký doanh nghiệp", "Luật Doanh nghiệp số 59/2020/QH14 có hiệu lực từ 01/01/2021. Doanh nghiệp được cấp Giấy chứng nhận đăng ký doanh nghiệp; mã số doanh nghiệp đồng thời là mã số thuế. Hộ kinh doanh đăng ký theo quy định riêng. Liên quan tiêu chí M-G4. " + LEGAL_NOTE),
        ("Quản trị nội bộ", "Doanh nghiệp tổ chức quản trị theo điều lệ và các quy chế nội bộ (quy chế quản trị, quy chế kiểm soát nội bộ, quản lý rủi ro). Bằng chứng thường dùng: quy chế đã ban hành kèm quyết định ban hành. Liên quan tiêu chí M-G2 và V-G4. " + LEGAL_NOTE),
    ]),
    ("Luật Quản lý thuế số 38/2019/QH14 (tóm tắt)", "Quốc hội", "domestic", "vi", date(2020, 7, 1), [
        ("Nghĩa vụ thuế", "Luật Quản lý thuế số 38/2019/QH14 có hiệu lực từ 01/7/2020. Người nộp thuế phải khai, nộp thuế đủ và đúng hạn; có thể đề nghị cơ quan thuế xác nhận việc thực hiện nghĩa vụ thuế. Bằng chứng thường dùng: văn bản xác nhận hoàn thành nghĩa vụ thuế, không nợ thuế. Liên quan tiêu chí M-G3. " + LEGAL_NOTE),
    ]),
    ("Luật Kế toán số 88/2015/QH13 và Luật Kiểm toán độc lập số 67/2011/QH12 (tóm tắt)", "Quốc hội", "domestic", "vi", date(2017, 1, 1), [
        ("Báo cáo tài chính", "Luật Kế toán số 88/2015/QH13 có hiệu lực từ 01/01/2017. Doanh nghiệp lập báo cáo tài chính năm, nộp cho cơ quan nhà nước có thẩm quyền và công khai theo quy định. Bằng chứng thường dùng: báo cáo tài chính năm gần nhất đã nộp. Liên quan tiêu chí M-G1. " + LEGAL_NOTE),
        ("Kiểm toán độc lập", "Luật Kiểm toán độc lập số 67/2011/QH12 quy định các đơn vị bắt buộc kiểm toán báo cáo tài chính hằng năm; doanh nghiệp khác có thể tự nguyện kiểm toán. Bằng chứng thường dùng: báo cáo kiểm toán độc lập năm gần nhất. Liên quan tiêu chí V-G6. " + LEGAL_NOTE),
    ]),
    ("Nghị định 13/2023/NĐ-CP — bảo vệ dữ liệu cá nhân (tóm tắt)", "Chính phủ", "domestic", "vi", date(2023, 7, 1), [
        ("Bảo vệ dữ liệu cá nhân", "Nghị định 13/2023/NĐ-CP có hiệu lực từ 01/7/2023; Luật Bảo vệ dữ liệu cá nhân năm 2025 có hiệu lực từ 01/01/2026. Doanh nghiệp xử lý dữ liệu cá nhân của người lao động, khách hàng phải có sự đồng ý phù hợp, biện pháp bảo vệ và quy định nội bộ về bảo vệ dữ liệu. Bằng chứng thường dùng: chính sách bảo vệ dữ liệu cá nhân đã ban hành. Liên quan tiêu chí V-G5. " + LEGAL_NOTE),
    ]),
    ("Nghị định 80/2021/NĐ-CP — tiêu chí doanh nghiệp nhỏ và vừa (tóm tắt)", "Chính phủ", "domestic", "vi", None, [
        ("Phân loại quy mô", "Nghị định 80/2021/NĐ-CP hướng dẫn Luật Hỗ trợ doanh nghiệp nhỏ và vừa. Lĩnh vực nông, lâm, thuỷ sản và công nghiệp, xây dựng: siêu nhỏ có tối đa 10 lao động tham gia bảo hiểm xã hội và doanh thu không quá 3 tỷ đồng hoặc nguồn vốn không quá 3 tỷ đồng; nhỏ tối đa 100 lao động và doanh thu không quá 50 tỷ hoặc nguồn vốn không quá 20 tỷ; vừa tối đa 200 lao động và doanh thu không quá 200 tỷ hoặc nguồn vốn không quá 100 tỷ. Lĩnh vực thương mại, dịch vụ: siêu nhỏ tối đa 10 lao động và doanh thu không quá 10 tỷ hoặc nguồn vốn không quá 3 tỷ; nhỏ tối đa 50 lao động và doanh thu không quá 100 tỷ hoặc nguồn vốn không quá 50 tỷ; vừa tối đa 100 lao động và doanh thu không quá 300 tỷ hoặc nguồn vốn không quá 100 tỷ. Nền tảng dùng cách phân loại này để đề xuất quy mô, từ đó ra ngưỡng tiêu chí tự nguyện. " + LEGAL_NOTE),
    ]),
]

# Hướng dẫn nền tảng có hai bản: bản gọn (đang dùng) và bản đầy đủ (khi SIMPLE_MODE=0, còn thẩm tra, thanh toán, mã hồ sơ).
PLATFORM_SIMPLE = [
    ("Hướng dẫn sử dụng nền tảng", "Nền tảng", "platform", "vi", None, [
        ("Cách dùng", "Nhập tên và mã số thuế doanh nghiệp, chọn ngành và quy mô, tải tài liệu ESG lên rồi bấm Chấm điểm. Hệ thống đọc từng tài liệu, tự gắn tài liệu với tiêu chí phù hợp, đối chiếu tên và mã số thuế, kiểm tra hạn hiệu lực, rồi cho điểm, kết luận và lý do từng tiêu chí. Muốn thử nhanh thì bấm Dùng bộ hồ sơ mẫu. Không cần đăng nhập; dữ liệu gắn với trình duyệt đang dùng."),
        ("Điểm số", "Điểm số được tính thế nào: điểm chạy từ 0 đến 100 và đo mức sẵn sàng của hồ sơ. Điểm tổng = 60 × (số tiêu chí bắt buộc đạt / số tiêu chí bắt buộc áp dụng) + 40 × (số tiêu chí tự nguyện đạt / ngưỡng theo quy mô, tối đa bằng 1). Điểm từng nhóm E, S, G là tỷ lệ tiêu chí đạt trong nhóm. Điểm cao không bù được tiêu chí bắt buộc: còn một tiêu chí bắt buộc chưa đạt thì hồ sơ vẫn Chưa đủ điều kiện."),
        ("Trạng thái tiêu chí", "Mỗi tiêu chí có một trong năm trạng thái: Đạt (có bằng chứng hợp lệ, còn hiệu lực, khớp doanh nghiệp); Chưa đạt (có tài liệu nhưng nội dung không đáp ứng, ví dụ đã hết hạn hoặc sai mã số thuế); Thiếu bằng chứng (chưa có tài liệu); Không áp dụng; Cần người xem (hệ thống không đủ chắc chắn để kết luận, ví dụ bản quét không có lớp chữ)."),
        ("Tải tài liệu", "Định dạng nhận: PDF, JPG, PNG, DOCX, XLSX, ZIP; tối đa 20 MB mỗi tệp và 100 MB mỗi hồ sơ. Nên dùng PDF có lớp chữ; ảnh và bản quét chưa có lớp chữ sẽ được ghi Cần người xem. Tải bản mới trùng tên sẽ thay bản cũ. Tài liệu phải ghi rõ tên hoặc mã số thuế doanh nghiệp thì tiêu chí bắt buộc mới được Đạt."),
    ]),
    ("Platform guide and ESG framework summary", "Platform", "platform", "en", None, [
        ("How to use", "Enter the company name and tax code, pick the industry and size, upload ESG documents and press Score. The system reads each document, links it to matching criteria, checks the company name and tax code and expiry dates, then returns a score, a conclusion and a reason per criterion. Use the sample dossier for a quick try. No sign-in is needed; data stays with this browser."),
        ("Eligibility rule", "A dossier is Eligible under the Vietnamese ESG framework (Decision 46/2026/QD-TTg, Appendix VI) when all three hold: every applicable mandatory criterion is met; the number of voluntary criteria met is at least the threshold for the company size; and the voluntary criteria cover all three groups E, S and G. " + NOTE_EN),
        ("Voluntary thresholds", "Minimum voluntary criteria by size: household businesses 3; micro and small enterprises 6; medium enterprises 12; others including large enterprises 18. Companies already applying an international ESG standard are exempt from the minimum and must provide proof. " + NOTE_EN),
        ("Score", "How the score is calculated: the score runs from 0 to 100 and measures readiness. Total score = 60 × (mandatory met / mandatory applicable) + 40 × (voluntary met / size threshold, capped at 1). A high score never offsets a failed mandatory criterion."),
    ]),
]

PLATFORM_FULL = [
    ("Hướng dẫn sử dụng nền tảng", "Nền tảng", "platform", "vi", None, [
        ("Điểm số", "Điểm chạy từ 0 đến 100 và đo mức sẵn sàng của hồ sơ. Điểm tổng = 60 × (số tiêu chí bắt buộc đạt / số tiêu chí bắt buộc áp dụng) + 40 × (số tiêu chí tự nguyện đạt / ngưỡng theo quy mô, tối đa bằng 1). Điểm từng nhóm E, S, G là tỷ lệ tiêu chí đạt trong nhóm. Điểm cao không bù được tiêu chí bắt buộc: còn một tiêu chí bắt buộc chưa đạt thì hồ sơ vẫn Chưa đủ điều kiện. Điểm số chỉ có sau kiểm tra chuyên sâu."),
        ("Mức xác thực", "Mức xác thực cho biết thông tin đáng tin đến đâu, tách riêng với điểm số. Tự khai: doanh nghiệp nhập, chưa có chứng từ. Đã đối chiếu tự động: có tài liệu, hệ thống đã đọc và thấy khớp. Đã được chuyên viên xác nhận: chuyên viên đã kiểm tra và ký biên bản. Mức của cả hồ sơ lấy theo mức thấp nhất trong các tiêu chí bắt buộc."),
        ("Kiểm tra cơ bản và chuyên sâu", "Kiểm tra cơ bản miễn phí, chạy lại không giới hạn: chỉ báo từng tiêu chí Đủ hoặc Thiếu tài liệu. Kiểm tra chuyên sâu trả phí theo từng lần chạy: hệ thống đọc tài liệu, đối chiếu từng tiêu chí, cho điểm, kết luận, lý do và gợi ý hướng đi. Nên bổ sung hết tài liệu rồi mới chạy lại kiểm tra chuyên sâu."),
        ("Trạng thái tiêu chí", "Mỗi tiêu chí có một trong năm trạng thái: Đạt (có bằng chứng hợp lệ, còn hiệu lực, khớp doanh nghiệp); Chưa đạt (có tài liệu nhưng nội dung không đáp ứng); Thiếu bằng chứng (chưa có tài liệu); Không áp dụng; Cần người xem (hệ thống không đủ chắc chắn để kết luận)."),
        ("Tải tài liệu", "Định dạng nhận: PDF, JPG, PNG, DOCX, XLSX, ZIP; tối đa 50 MB mỗi tệp và 500 MB mỗi đợt. Nên dùng PDF có lớp chữ; ảnh và bản quét chưa có lớp chữ sẽ được ghi Cần người xem. Tải bản mới trùng tên sẽ thay bản cũ, bản cũ vẫn được giữ. Số liệu định lượng không có chứng từ mang nhãn Tự khai."),
        ("Thẩm tra bởi chuyên viên", "Doanh nghiệp đặt lịch, chọn phạm vi (toàn bộ hồ sơ hoặc chỉ các mục Tự khai) và hình thức (trên hồ sơ hoặc tại cơ sở). Lịch chỉ được giữ sau khi thanh toán. Phần hồ sơ đã gửi thẩm tra bị khoá sửa. Chuyên viên cho mỗi mục một kết quả: Xác nhận, Yêu cầu bổ sung hoặc Không xác nhận, rồi xác nhận bản cam kết và ký biên bản."),
        ("Hoàn phí khi huỷ lịch", "Huỷ lịch thẩm tra trong 2 ngày trước ngày hẹn thì không hoàn phí; huỷ trước ngày hẹn từ trên 2 đến 7 ngày hoàn 50%; huỷ sớm hơn 7 ngày hoàn mức cao hơn 50% theo cấu hình hiện hành. Nếu chuyên viên huỷ hoặc trễ hẹn, doanh nghiệp được hoàn đủ hoặc xếp lịch mới."),
        ("Mã hồ sơ", "Mã hồ sơ trỏ tới một bản chụp không sửa được của hồ sơ và dành cho đúng một người nhận do doanh nghiệp chỉ định. Người nhận nhập mã cùng email của mình, rồi nhập mã xác thực gửi tới email đó mới xem được; mặc định chỉ thấy bản tóm tắt, tài liệu gốc chỉ có khi doanh nghiệp chọn kèm. Mã phát hành khi chưa thẩm tra vẫn dùng được nhưng ghi rõ mức xác thực. Hạn tối đa 180 ngày; doanh nghiệp thu hồi mã và xem lịch sử tra cứu bất cứ lúc nào. Sửa hồ sơ sau khi phát hành thì mã cũ vẫn trỏ bản cũ; cần phát hành mã mới."),
    ]),
    ("Platform guide and ESG framework summary", "Platform", "platform", "en", None, [
        ("Eligibility rule", "A dossier is Eligible under the Vietnamese ESG framework (Decision 46/2026/QD-TTg, Appendix VI) when all three hold: every applicable mandatory criterion is met; the number of voluntary criteria met is at least the threshold for the company size; and the selected voluntary criteria cover all three groups E, S and G. " + NOTE_EN),
        ("Voluntary thresholds", "Minimum voluntary criteria by size: household businesses 3; micro and small enterprises 6; medium enterprises 12; others including large enterprises 18. Companies already applying an international ESG standard are exempt from the minimum and must provide proof. " + NOTE_EN),
        ("Score", "How the score is calculated: the score runs from 0 to 100 and measures readiness. Total score = 60 × (mandatory met / mandatory applicable) + 40 × (voluntary met / size threshold, capped at 1). A high score never offsets a failed mandatory criterion. Scores exist only after the paid deep check."),
        ("Verification levels", "Verification level is separate from the score. Self-declared: entered by the company without documents. Automatically cross-checked: documents were read by the system and matched. Verifier-confirmed: a verifier checked and signed the report. The dossier level is the lowest level among mandatory criteria."),
        ("Basic and deep check", "The basic check is free and unlimited: it only says whether each criterion has documents. The deep check is paid per run: the system reads documents, matches every criterion, and returns a score, conclusion, reasons and next steps."),
        ("Dossier code", "A dossier code points to a frozen, read-only snapshot and is issued to one recipient named by the company. The recipient enters the code and their email, then a verification code sent to that email; by default they see only the summary, and original documents only if the company chose to include them. Codes last at most 180 days; the company can revoke a code and see its lookup history at any time."),
        ("Cancellation refunds", "Cancelling a verification within 2 days of the appointment is not refunded; more than 2 and up to 7 days before, 50% is refunded; earlier than 7 days, a higher rate applies as configured."),
    ]),
]

KNOWLEDGE = [
    ("Quyết định 46/2026/QĐ-TTg — khung ESG doanh nghiệp (tóm tắt)", "Thủ tướng Chính phủ", "domestic", "vi", date(2026, 11, 1), [
        ("Phạm vi", "Quyết định 46/2026/QĐ-TTg ký ngày 17/9/2026, có hiệu lực từ 01/11/2026. Phụ lục VI là khung tiêu chuẩn ESG gồm tiêu chí bắt buộc theo pháp luật và tiêu chí tự nguyện; Phụ lục VII là mẫu báo cáo ESG; Phụ lục I gồm 45 loại hình dự án xanh thuộc 7 lĩnh vực; Phụ lục II gồm 4 nhóm dự án tuần hoàn. " + NOTE_VI),
        ("Quy tắc kết luận", "Hồ sơ được kết luận Đủ điều kiện theo khung ESG khi thoả cả ba điều kiện: (1) mọi tiêu chí bắt buộc áp dụng cho doanh nghiệp đều đạt; (2) số tiêu chí tự nguyện đạt không thấp hơn ngưỡng theo quy mô; (3) các tiêu chí tự nguyện đã chọn bao quát đủ ba nhóm Môi trường, Xã hội, Quản trị. " + NOTE_VI),
        ("Ngưỡng theo quy mô", "Số tiêu chí tự nguyện tối thiểu theo quy mô: hộ kinh doanh, cá nhân kinh doanh cần 3; doanh nghiệp nhỏ và siêu nhỏ cần 6; doanh nghiệp vừa cần 12; đối tượng khác, gồm doanh nghiệp lớn, cần 18. Doanh nghiệp đã áp dụng một chuẩn ESG quốc tế được miễn ngưỡng tối thiểu này và phải có tài liệu chứng minh. " + NOTE_VI),
        ("Tiêu chí bắt buộc", "Các ví dụ về tiêu chí bắt buộc: đánh giá tác động môi trường, giấy phép môi trường, hợp đồng lao động, bảo hiểm xã hội, an toàn vệ sinh lao động, phòng cháy chữa cháy, minh bạch thông tin, kiểm soát nội bộ, nghĩa vụ thuế. Danh mục chi tiết lấy theo Phụ lục VI bản Công báo. " + NOTE_VI),
        ("Điều hệ thống không tự kết luận", "Việc xác định dự án xanh, dự án tuần hoàn do tổ chức đánh giá độc lập thực hiện, không phải doanh nghiệp tự xác định. Quyết định 46 chỉ coi báo cáo ESG và văn bản xác định là cơ sở để xem xét hỗ trợ lãi suất; mức hỗ trợ và điều kiện cụ thể nằm ở văn bản khác. " + NOTE_VI),
    ]),
    ("Thông tư 17/2022/TT-NHNN — quản lý rủi ro môi trường trong cấp tín dụng (tóm tắt)", "Ngân hàng Nhà nước Việt Nam", "domestic", "vi", date(2023, 6, 1), [
        ("Phạm vi", "Thông tư 17/2022/TT-NHNN hướng dẫn quản lý rủi ro về môi trường trong hoạt động cấp tín dụng, hiệu lực từ 01/6/2023, áp dụng cho dự án thuộc Phụ lục III, IV, V Nghị định 08/2022/NĐ-CP. Điều 5 liệt kê thông tin ngân hàng cần thu thập từ khách hàng. Nền tảng chỉ dùng văn bản này làm tri thức tham khảo, không đánh giá rủi ro môi trường theo Thông tư 17. " + NOTE_VI),
    ]),
    ("Quyết định 21/2025/QĐ-TTg — danh mục phân loại xanh (tóm tắt)", "Thủ tướng Chính phủ", "domestic", "vi", date(2025, 8, 22), [
        ("Phạm vi", "Quyết định 21/2025/QĐ-TTg quy định tiêu chí môi trường và việc xác nhận dự án đầu tư thuộc danh mục phân loại xanh, hiệu lực từ 22/8/2025, phục vụ tín dụng xanh và trái phiếu xanh. " + NOTE_VI),
    ]),
    ("Khung mở rộng: CBAM, GLEC, kiểm kê khí nhà kính, chuẩn báo cáo quốc tế", "Nền tảng tổng hợp", "international", "vi", None, [
        ("CBAM", "CBAM là cơ chế điều chỉnh biên giới carbon của EU: một quy định pháp lý của EU áp cho hàng nhập khẩu vào EU thuộc diện áp dụng, cần số liệu phát thải theo sản phẩm. Nền tảng gợi ý CBAM khi doanh nghiệp xuất khẩu sang EU mặt hàng thuộc diện áp dụng. Phạm vi và hiệu lực hiện hành cần đối chiếu văn bản gốc của EU."),
        ("GLEC", "GLEC là khung tính phát thải logistics: một phương pháp tính phát thải vận chuyển và kho bãi, không phải luật. Nền tảng gợi ý GLEC khi doanh nghiệp có vận tải, kho bãi hoặc khách hàng đòi số liệu phát thải vận chuyển. CBAM và GLEC khác loại: CBAM là nghĩa vụ pháp lý với hàng vào EU, GLEC là cách tính."),
        ("Kiểm kê khí nhà kính", "Kiểm kê khí nhà kính theo ISO 14064 hoặc GHG Protocol là phương pháp tính phát thải, dùng chung dữ liệu với CBAM và GLEC. Nên làm trước vì các khung khác dùng lại số liệu này."),
        ("Chuẩn báo cáo", "GRI, IFRS S1 và S2 là chuẩn công bố thông tin bền vững, thường do đối tác hoặc nhà đầu tư nước ngoài yêu cầu. Khung mở rộng có điểm riêng, không cộng vào điểm ESG Việt Nam, và chỉ được tính khi doanh nghiệp bật."),
    ]),
    *LEGAL,
]

BANKS = [
    ("Ngân hàng Mẫu A", "Vay vốn lưu động xanh cho doanh nghiệp nhỏ và vừa", "loan", "Doanh nghiệp nhỏ và vừa có báo cáo ESG", "Dữ liệu minh hoạ: có kết quả đánh giá ESG đủ điều kiện; hồ sơ pháp lý môi trường còn hiệu lực.", [], ["micro", "small", "medium"], 20),
    ("Ngân hàng Mẫu B", "Tín dụng đầu tư tiết kiệm năng lượng", "investment", "Doanh nghiệp sản xuất, năng lượng", "Dữ liệu minh hoạ: dự án có báo cáo kiểm toán năng lượng; tài sản bảo đảm theo quy định của ngân hàng.", ["manufacturing", "energy"], [], 45),
    ("Ngân hàng Mẫu C", "Tài trợ xuất khẩu cho doanh nghiệp có kiểm kê khí nhà kính", "trade_finance", "Doanh nghiệp xuất khẩu", "Dữ liệu minh hoạ: có báo cáo kiểm kê khí nhà kính của năm gần nhất.", ["manufacturing", "agriculture", "logistics"], ["medium", "large"], 130),
    ("Ngân hàng Mẫu D", "Vay ưu đãi cho hộ kinh doanh chuyển đổi xanh", "loan", "Hộ kinh doanh, doanh nghiệp siêu nhỏ", "Dữ liệu minh hoạ: đáp ứng tiêu chí bắt buộc theo khung ESG.", [], ["household", "micro"], 10),
]


def knowledge(simple: bool) -> list:
    return KNOWLEDGE + (PLATFORM_SIMPLE if simple else PLATFORM_FULL)


def _sync_knowledge(db: Session, simple: bool) -> None:
    """Nạp văn bản còn thiếu (theo tiêu đề) và cập nhật hướng dẫn nền tảng theo chế độ đang chạy.
    Văn bản pháp luật đã có thì để nguyên, vì quản trị có thể đã sửa trong kho."""
    have = {d.title: d for d in db.scalars(select(KDoc))}
    for title, issuer, grp, lang, eff, chunks in knowledge(simple):
        doc = have.get(title)
        if not doc:
            db.add(KDoc(title=title, issuer=issuer, grp=grp, lang=lang, effective=eff, chunks=[KChunk(ref=r, text=t) for r, t in chunks]))
        elif grp == "platform" and [(c.ref, c.text) for c in doc.chunks] != list(chunks):
            doc.chunks = [KChunk(ref=r, text=t) for r, t in chunks]


def seed(db: Session, demo: bool = True) -> None:
    from .config import settings

    if not db.scalar(select(CriteriaVersion.id).limit(1)):
        v = CriteriaVersion(label="Bộ tiêu chí mẫu v1 (chưa phải Phụ lục VI chính thức)", status="published", published_at=now(),
                            note="Dữ liệu mẫu dựng từ ví dụ trong Đặc tả. Thay bằng danh mục chính thức của Phụ lục VI Quyết định 46/2026/QĐ-TTg trước khi dùng thật.")
        for i, (code, grp, kind, vi, en, ev, basis, kws, applies) in enumerate(CRITERIA):
            v.criteria.append(Criterion(code=code, grp=grp, kind=kind, title=L(vi, en), description=L("", ""), evidence=L(ev, ""),
                                        legal_basis=basis, keywords=kws, applies=applies, position=i))
        db.add(v)
    _sync_knowledge(db, settings.simple_mode)
    if not db.scalar(select(Bank.id).limit(1)):
        for bank, product, ptype, target, cond, inds, sizes, age in BANKS:
            db.add(Bank(bank=bank, product=product, product_type=ptype, target=target, conditions=cond, industries=inds, sizes=sizes,
                        source="Dữ liệu mẫu của nền tảng", reviewed_at=date.today() - timedelta(days=age), sample=True))
    if demo and not db.scalar(select(User.id).where(User.role == "verifier").limit(1)):
        u = User(email="chuyenvien@example.com", name="Trần Thị Bình (mẫu)", role="verifier", verifier_status="approved",
                 expertise=["Kế toán – tài chính", "Môi trường"], certificate="Tài khoản mẫu để chạy thử luồng thẩm tra.", terms_at=now(),
                 contractor_agreed_at=now())
        db.add(u)
        db.flush()
        d, added = date.today(), 0
        while added < 40:
            d += timedelta(days=1)
            if d.weekday() < 5:
                db.add(Slot(verifier_id=u.id, day=d))
                added += 1
    db.commit()


# ---------- Tài khoản và hồ sơ demo cho chế độ chạy thử ----------

DEMO = {
    "admin": ("admin@example.com", "Quản trị viên (demo)"),
    "business": ("doanhnghiep@example.com", "Nguyễn Văn A (demo)"),
    "verifier": ("chuyenvien@example.com", "Trần Thị Bình (mẫu)"),
}


def demo_user(db: Session, role: str) -> User:
    """Lấy hoặc tạo tài khoản demo của một vai trò. Doanh nghiệp demo có sẵn hồ sơ và bộ tài liệu mẫu đã tải lên."""
    email, name = DEMO[role]
    u = db.scalar(select(User).where(User.email == email))
    if not u:
        u = User(email=email, name=name)
        db.add(u)
    u.role, u.terms_at = role, u.terms_at or now()
    if role == "verifier":
        u.verifier_status = "approved"
        u.expertise = [x for x in (u.expertise or []) if x != "Kiểm toán"] or ["Kế toán – tài chính", "Môi trường"]
        u.contractor_agreed_at = u.contractor_agreed_at or now()
        u.certificate = u.certificate or "Tài khoản mẫu để chạy thử luồng thẩm tra."
    db.flush()
    if role == "business":
        _demo_company(db, u)
    db.commit()
    return u


def _demo_company(db: Session, u: User) -> None:
    import shutil

    from . import samples, scoring
    from .codes import sha256_file
    from .config import settings
    from .models import Assessment, Company, Document

    if db.scalar(select(Company).where(Company.owner_id == u.id)):
        return
    c = Company(owner_id=u.id, **samples.COMPANY)
    c.size_group = scoring.suggest_size(c.legal_type, c.industry, c.employees, c.revenue, c.capital)
    db.add(c)
    db.flush()
    v = db.scalar(select(CriteriaVersion).where(CriteriaVersion.status == "published").order_by(CriteriaVersion.published_at.desc()))
    by_code = {cr.code: cr.id for cr in v.criteria}
    a = Assessment(company_id=c.id, period=f"Năm {date.today().year}", version_id=v.id,
                   selected=[by_code[k] for k in samples.SELECTED if k in by_code], frameworks=["ghg"])
    db.add(a)
    db.flush()
    src = settings.data_dir / "demo-samples"
    if not (src / "ho-so-mau").exists():
        samples.generate(src)
    dest = settings.data_dir / "files" / str(a.id)
    dest.mkdir(parents=True, exist_ok=True)
    for p in sorted((src / "ho-so-mau").glob("*.pdf")):
        digest = sha256_file(p)
        target = dest / f"{digest[:20]}.pdf"
        shutil.copyfile(p, target)
        db.add(Document(assessment_id=a.id, filename=p.name, ext=".pdf", size=p.stat().st_size, sha256=digest,
                        path=str(target.relative_to(settings.data_dir))))
