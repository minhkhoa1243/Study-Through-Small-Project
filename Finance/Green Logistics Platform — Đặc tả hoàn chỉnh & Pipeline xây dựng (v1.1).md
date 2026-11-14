# Green Logistics Platform — Đặc tả hoàn chỉnh & Pipeline xây dựng (v1.1)

Nov 12, 2026 · @nguyễn hoàng khôi

## 1. Tổng quan và phạm vi MVP

Green Logistics Platform (GLP) là SaaS B2B cho doanh nghiệp vận tải hàng hóa đường bộ nội địa: nhận dữ liệu đội xe, GPS, nhiên liệu, điện sạc và vận đơn; chuẩn hóa; tính phát thải theo GLEC Framework v3.3 và ISO 14083:2023; xuất báo cáo và bộ hồ sơ sẵn sàng tài trợ đội xe xanh. Bản v1.1 giữ đặc tả v1.0 (GLP-SPEC-001) làm gốc, sửa 16 lỗi G1–G16 theo bản rà soát ngày 12/11/2026, và thêm pipeline build ở mục 7.

GLP không cấp chứng nhận, không quyết định tín dụng, không kinh doanh vận tải, không giữ hay chia tiền cho bên thứ ba.

### 1.1 Ba đầu ra, luôn tách riêng

| Đầu ra | Nội dung | Không được diễn giải thành |
| --- | --- | --- |
| A. Logistics Carbon Report | Tổng kgCO2e, cường độ gCO2e/tkm theo kỳ, xe, chuyến, tuyến, khách hàng; kèm boundary, phương pháp, nguồn hệ số, phiên bản | Chứng nhận GLEC/ISO, xác nhận tuân thủ pháp luật, kết luận tín dụng |
| B. Data Quality Index (DQI) | Chỉ số nội bộ 0–100 về độ đầy đủ, hợp lý, truy xuất, kịp thời, đối soát; có công thức versioned (mục 3.3) | Điểm GLEC, điểm ESG, xếp hạng tín dụng, kết quả kiểm định độc lập |
| C. Green Fleet Financing Readiness Pack | Baseline phát thải, danh mục xe, kế hoạch thay xe và sạc, CAPEX, kịch bản giảm phát thải, đối chiếu loại hình dự án xanh, chứng từ | Phê duyệt vay, cam kết lãi suất, xác nhận dự án xanh, tư vấn đầu tư |

### 1.2 Phạm vi

| Hạng mục | Trong MVP | Sau MVP |
| --- | --- | --- |
| Phân khúc | Nhà xe tải đường bộ nội địa có đội xe sở hữu hoặc thuê dài hạn | 3PL, last-mile, container (P1); kho lạnh (P2); hàng đặc thù: ngoài phạm vi, cần legal review |
| Nguồn dữ liệu | 7 template CSV/XLSX; chứng từ PDF/ảnh | API GPS: chỉ bật khi có tài liệu API ký và POC đạt (gate L3) |
| Phương pháp | Tier A (nhiên liệu/điện đo thực) và Tier B (km thực × suất tiêu hao đã xác thực) | Tier C (tkm × intensity) và ước tính thủ công, sau khi method owner duyệt hệ số |
| Báo cáo | Dashboard nội bộ, báo cáo PDF/CSV có phiên bản | Benchmark ngành: chỉ khi có bộ dữ liệu đại diện (D-09) |
| Chia sẻ | Doanh nghiệp tự tải gói hồ sơ (ZIP + manifest + hash) | Share grant cho người nhận đã định danh (D-08) |
| Thu phí | Gói SaaS qua PayOS, GLP là seller of record | Không ví, không escrow, không thu hộ/chi hộ |
| Trợ lý AI | Hỏi đáp hướng dẫn sử dụng và tài liệu công khai, có trích nguồn | Không nạp dữ liệu doanh nghiệp vào kho tri thức chung |

### 1.3 Vai trò và quyền

| Vai trò | Được làm | Không được |
| --- | --- | --- |
| Owner | Quản lý tổ chức, gói, user, nguồn dữ liệu; phát hành và chia sẻ báo cáo | Truy cập tenant khác |
| Organization Admin | Quản lý xe, kết nối, import, mapping; mời nhân viên | Đổi hợp đồng, ủy quyền cấp tổ chức khi chưa được cấp |
| Fleet Manager | Đội xe, thiết bị GPS, chuyến, nhiên liệu | Xem dữ liệu tài chính không liên quan |
| Data/ESG Analyst | Chuẩn hóa, xử lý ngoại lệ, chạy tính toán, xem DQI | Sửa raw payload; mọi chỉnh sửa phải có audit |
| Finance/Billing | Đơn hàng, subscription, hóa đơn, thanh toán | Mặc định xem tọa độ, vị trí tài xế |
| Read-only/Auditor nội bộ | Xem báo cáo và bằng chứng được cấp | Upload, sửa, chia sẻ, export khi chưa được cấp |
| Bank recipient (sau MVP) | Xem đúng gói được cấp, trong thời hạn | Truy cập bằng mã công khai |
| GLP Support | Xem metadata, trạng thái tác vụ; nội dung chỉ qua break-glass có ticket | Xem hàng loạt GPS, hồ sơ tài chính |
| GLP Security/Admin | Hạ tầng, role, sự cố, vendor | Vừa sửa rule vừa tự duyệt phát hành |

Nguyên tắc: mọi truy vấn nghiệp vụ kiểm tenant\_id và quyền ở server, không chỉ ẩn UI; tọa độ GPS và định danh tài xế có quyền riêng; MFA bắt buộc cho Owner, Admin, Support và người có quyền chia sẻ; thu hồi session, token, connector khi đổi vai trò hoặc nghỉ việc.

### 1.4 Giả thuyết thương mại (bổ sung theo G16)

- Người trả tiền cần kiểm chứng: nhà xe, hoặc chủ hàng và 3PL cần số liệu Scope 3 từ nhà xe.
- Giá gói: chưa chốt (quyết định D-06).
- Chỉ số pilot: thời gian lập một báo cáo kỳ, tỷ lệ dữ liệu phải ước tính, số khách chịu trả phí sau pilot. Ngưỡng đạt: Product Owner chốt trước khi pilot.

## 2. Thay đổi so với v1.0

V1.1 áp dụng toàn bộ 16 lỗi bản rà soát chỉ ra cho bản Green Logistics, đổi thứ tự roadmap để tính phát thải đi trước kết nối GPS, và chốt kiến trúc modular monolith cho MVP. Phần còn lại của v1.0 giữ nguyên.

| Mã | Mục v1.0 | Thay đổi trong v1.1 | Mức độ |
| --- | --- | --- | --- |
| G2 | 9.5, 13.1, 14.2 | Readiness Pack thêm phần “Đối chiếu loại hình dự án xanh”: QĐ 46/2026/QĐ-TTg Phụ lục I Mục B (phương tiện phát thải thấp/không phát thải, hạ tầng năng lượng, dịch vụ sạc); QĐ 21/2025/QĐ-TTg (xác nhận dự án xanh do tổ chức độc lập); TT 17/2022/TT-NHNN sửa bởi TT 35/2026. Ghi rõ GLP chỉ chuẩn bị dữ liệu. | Nghiêm trọng |
| G1 | 5.5, 14.2, 19.1, 20.1 | Bỏ câu “chưa có nguồn hệ số Việt Nam”. Factor Registry có hai nguồn ứng viên chính thức: QĐ 2626/QĐ-BTNMT (10/10/2022, phụ lục năng lượng có dầu DO) và hệ số lưới điện do Cục Biến đổi khí hậu công bố hằng năm (bản 2022: 0,6766 tCO2/MWh). Hệ số đốt nhiên liệu kiểu IPCC gắn boundary TTW, không phải WTW. Vẫn phải qua phê duyệt maker-checker trước khi dùng. | Cần sửa |
| G3 | 14 (mới 14.7), màn hình 20 | Thêm mục Trí tuệ nhân tạo: Luật 134/2025/QH15 (hiệu lực 01/03/2026), NĐ 142/2026/NĐ-CP, QĐ 33/2026/QĐ-TTg (danh mục rủi ro cao, hiệu lực 15/08/2026). Báo người dùng đang hỏi AI, gắn nhãn nội dung AI tạo. Cảnh báo lái xe chỉ là tín hiệu nội bộ, không cung cấp cho cơ quan xử lý vi phạm. Thêm gate L7. | Cần sửa |
| G4 | 6.1 Ví dụ 1 | 400 L/250 km (160 L/100 km) đổi thành 80 L: E = 240 kgCO2e, cường độ 48 gCO2e/tkm. Thêm quy tắc kiểm tra L/100 km theo loại xe; vượt ngưỡng thì SUSPECT, và ca test GLP-027. | Cần sửa |
| G5 | 1.1, 11 màn hình 11, 12.4 | DQI có công thức dqi\_v1: 5 thành phần, trọng số, thang 0–100, ngưỡng, quản lý phiên bản như hệ số (mục 3.3). | Cần sửa |
| G6 | 9.3, 10.3 | Một state machine thanh toán duy nhất (bản đầy đủ ở mục 3.6). Bỏ PUBLISHED khỏi Calculation Run; phát hành thuộc Report. | Cần sửa |
| G7 | 15.3 | Đặt sàn lưu trữ: nhật ký hệ thống truy xuất được tối thiểu 12 tháng; dữ liệu thuộc diện lưu tại Việt Nam giữ tối thiểu 24 tháng theo NĐ 333/2026/NĐ-CP (luật sư đối chiếu số điều). | Cần sửa |
| G8 | 1.3, 13.3, 20.1, D-02 | Tách license: GLEC Framework tải từ Smart Freight Centre, đọc điều khoản xem có được nhúng giá trị mặc định vào phần mềm và chatbot không; ISO 14083 và TCVN phải mua. Thêm lộ trình SFC Certification cho bộ máy tính. | Cần sửa |
| G9 | 8.3 | Lưu tọa độ đủ độ chính xác trong kho thô hạn chế quyền; chỉ làm tròn khi hiển thị, xuất file, chia sẻ. | Nên sửa |
| G10 | 1.3, S03 | “TCVN ISO 14083:2025 tương đương hoàn toàn (IDT)” chuyển thành CHƯA XÁC MINH cho tới khi có số quyết định công bố của Bộ KH&CN. | Nên sửa |
| G11 | 5.1, 5.3, 12.4 | Trong công thức và code viết 1000 không dấu phân cách; phần diễn giải dùng kiểu Việt (12.345,6). | Nên sửa |
| G12–G14 | Trang 2–4 | Sửa chữ “NICHЕ” (ký tự Kirin), xóa “nhiên liệu” lặp ở 2.1, dùng mục lục tự động. Bản Doc này đã xử lý cả ba. | Nên sửa |
| G15 | Trang 1, mục 11 | Thêm bảng truy vết: phần nào của app ESG được giữ, bỏ, thay (mục 5.3). | Nên sửa |
| G16 | 9, 17 | Thêm giả thuyết thương mại và chỉ số pilot (mục 1.4). | Nên sửa |
| Mới | 17 Roadmap | Đổi thứ tự: tính phát thải và báo cáo trước, kết nối GPS là nhánh song song chờ hợp đồng nhà cung cấp. Pilot chạy bằng CSV. | Quyết định |
| Mới | 12.1 Kiến trúc | 10 service logic triển khai thành module trong một backend + worker riêng; chỉ tách service khi đo thấy cần. | Quyết định |

## 3. Yêu cầu chức năng

Lõi sản phẩm là một chuỗi dữ liệu: nhập → chuẩn hóa → đối soát → chấm DQI → tính trên snapshot đóng băng → báo cáo có phiên bản. Mọi con số trên báo cáo phải truy ngược được về input, hệ số và phiên bản công thức.

### 3.1 Phương pháp tính phát thải

- Boundary MVP: vận tải hàng hóa đường bộ nội địa do xe trong fleet hoặc nhà thầu phụ được khai báo. Ghi riêng TTW, WTT, WTW; không cộng WTW với thành phần đã nằm trong nó.
- Đơn vị hoạt động: tkm = khối lượng hàng (tấn) × quãng đường thực (km), cộng theo từng leg.
- Chỉ số chính: tổng kgCO2e và gCO2e/tkm. kgCO2e/vehicle-km chỉ là chỉ số vận hành phụ.
- Cấp phương pháp, ưu tiên từ trên xuống: Tier A (nhiên liệu/điện tiêu thụ đo thực × hệ số) → Tier B (km thực × suất tiêu hao đã xác thực theo xe/nhóm xe × hệ số) → Tier C (tkm × intensity factor, sau MVP) → ước tính thủ công (nhãn ESTIMATED, lý do, người nhập, bằng chứng).

```latex
E_{kgCO2e} = ActivityData \times EF \qquad tkm = \sum_{leg} m_{t,leg} \times d_{km,leg} \qquad I_{gCO2e/tkm} = \frac{E_{kgCO2e} \times 1000}{tkm}
```

Quy tắc bắt buộc trong code:

- tkm = 0 → intensity = null, hiển thị N/A; không chia cho 0, không hiển thị 0.
- Nhiều điểm giao: tính tkm từng leg với khối lượng hàng còn lại sau mỗi điểm.
- Không dùng khoảng cách đường chim bay làm quãng đường thực; route-distance từ bản đồ là ROUTE\_ESTIMATE.
- Odometer đầu–cuối là nguồn đối soát ưu tiên; GPS đã lọc (trùng, nhảy vô lý, drift, timestamp đảo) là nguồn bổ sung.
- Leg rỗng vẫn ghi phát thải; phân bổ theo quy tắc allocation đã version hóa, không tự loại bỏ.
- Hàng ghép: phân bổ theo quy tắc đã duyệt (ví dụ share of tkm); tổng phần phân bổ phải bằng tổng leg.
- Nhà thầu phụ báo cáo tách khỏi đội xe trực tiếp, chống đếm trùng.
- Xe điện không mặc định bằng 0; hệ số điện có địa lý, kỳ, phiên bản. REC/PPA phải có bằng chứng.
- Không lấy tải trọng thiết kế (rated\_payload\_t) làm khối lượng hàng thực.
- Hóa đơn mua nhiên liệu không phải lượng tiêu thụ: tiêu thụ = tồn đầu + mua − tồn cuối; không chia đều cho các xe khi thiếu log cấp phát.
- Kiểm tra mức tiêu hao (G4): mỗi vehicle\_type có dải L/100 km (hoặc kWh/100 km) do Data Lead cấu hình từ thông số nhà sản xuất và lịch sử; ngoài dải → SUSPECT, chờ người duyệt.
- Thập phân dùng kiểu Decimal, không dùng float; đơn vị chuẩn hóa bằng thư viện đơn vị, lưu giá trị gốc và đơn vị gốc.

Factor Registry: mỗi hệ số có factor\_id, version, loại nhiên liệu/năng lượng, unit, boundary, gas coverage/GWP, geography, valid\_from/to, source/license, người tạo – kiểm – duyệt. Nguồn ứng viên: QĐ 2626/QĐ-BTNMT và hệ số lưới điện của Cục Biến đổi khí hậu (G1). Hệ số mẫu mang nhãn TEST / ILLUSTRATIVE ONLY và bị chặn khỏi báo cáo phát hành. Không áp hệ số mới ngược cho kỳ cũ nếu không có policy.

### 3.2 Bộ ví dụ chuẩn (dùng làm test fixture)

Mọi hệ số dưới đây là số minh họa (diesel 3,00 kgCO2e/L; điện 0,65 kgCO2e/kWh), chỉ dùng cho kiểm thử.

| # | Tình huống | Input | Kết quả mong đợi |
| --- | --- | --- | --- |
| 1 | Một chuyến diesel (đã sửa G4) | 80 L; 20 t; 250 km | tkm = 5.000; E = 240 kgCO2e; I = 48 gCO2e/tkm |
| 2 | Ba shipment cùng leg | Leg 900 kgCO2e; 6.000 / 5.000 / 4.000 tkm | Phân bổ 360 / 300 / 240 kgCO2e; tổng = 900 |
| 3 | Có leg rỗng | 90 L; rỗng 80 km; có hàng 10 t × 200 km | tkm = 2.000; E = 270 kgCO2e; I = 135 gCO2e/tkm (allocation minh họa) |
| 4 | Xe điện | 240 kWh; 6.000 tkm | E = 156 kgCO2e; I = 26 gCO2e/tkm |
| 5 | Đối soát tồn bồn | Tồn đầu 80 L; mua 500 L; tồn cuối 130 L; 20.000 tkm | Tiêu thụ 450 L; E = 1.350 kgCO2e; I = 67,5 gCO2e/tkm |
| 6 | tkm = 0 | Chỉ có leg rỗng | E hiển thị; I = N/A |

### 3.3 Data Quality Index – công thức dqi\_v1 (đề xuất, Product Owner duyệt)

DQI tính cho từng Calculation Run, thang 0–100, có trọng số theo phần kgCO2e mà mỗi bản ghi đóng góp: lỗi dữ liệu ở xe phát thải lớn kéo DQI xuống mạnh hơn.

```latex
DQI = 0.25\,S_{day\,du} + 0.20\,S_{hop\,ly} + 0.20\,S_{truy\,xuat} + 0.10\,S_{kip\,thoi} + 0.25\,S_{doi\,soat}
```

| Thành phần | Trọng số | Cách đo (% kgCO2e của run) |
| --- | --- | --- |
| Đầy đủ | 25 | Từ bản ghi có đủ trường bắt buộc: xe, km, distance\_source, khối lượng hàng theo leg, lượng và đơn vị nhiên liệu/điện, kỳ |
| Hợp lý | 20 | Từ bản ghi qua mọi rule hợp lý (dải L/100 km, odometer không giảm, không nhảy GPS) và không còn cờ SUSPECT chưa xử lý |
| Truy xuất | 20 | Từ bản ghi có liên kết tới raw\_record\_hash hoặc evidence document |
| Kịp thời | 10 | Từ bản ghi nạp trong N ngày sau khi kết thúc kỳ (N cấu hình, Product Owner chốt) |
| Đối soát | 25 | Điểm theo cấp phương pháp: Tier A đã khớp xe/chuyến = 100; Tier B = 60; Tier C = 30; ước tính thủ công = 0; lấy trung bình có trọng số kgCO2e |

Ngưỡng đề xuất: từ 80 trở lên phát hành bình thường; 60–79 phát hành kèm cảnh báo; dưới 60 chỉ phát hành khi Owner ghi lý do, báo cáo mang nhãn “DQI thấp”. Trọng số, điểm tier và ngưỡng lưu trong bảng dqi\_methods có version; báo cáo ghi dqi\_version. Đổi công thức = version mới, không sửa báo cáo cũ.

### 3.4 Nhập dữ liệu, chứng từ và đối soát

| Template | Cột bắt buộc | Ghi chú |
| --- | --- | --- |
| vehicles.csv | plate, vehicle\_type, payload\_t, fuel\_type | vehicle\_id do GLP cấp nếu thiếu |
| gps\_points.csv | device\_id, timestamp, latitude, longitude | speed\_kmh, odometer\_km, ignition\_status tùy chọn |
| trips.csv | trip\_id, plate, start\_time, end\_time, distance\_km, distance\_source | distance\_source: GPS / ODO / MAP / MANUAL |
| shipments.csv | waybill\_id, trip\_id, cargo\_mass, cargo\_mass\_unit | Nên có điểm và giờ lấy/giao |
| fuel.csv | transaction\_date, fuel\_type, quantity, unit, invoice\_reference | plate hoặc depot\_id |
| electricity.csv | meter\_id, transaction\_date, kwh, charger\_id | vehicle\_id nếu đo được theo xe |
| subcontracted\_transport.csv | carrier\_id, trip\_ref, service\_period, km, cargo\_mass\_t | Gắn cờ data\_source và allocation method |

- File vào vùng quarantine: kiểm MIME/chữ ký file, đuôi, dung lượng, số trang, macro, archive bomb, quét mã độc trước khi xử lý.
- Bản raw bất biến theo hash; OCR, bản che dữ liệu, bản đã làm sạch là object riêng, không ghi đè.
- Import chạy nền: preview, mapping profile lưu lại được, báo lỗi theo dòng tải về được, phát hiện trùng trước khi ghi.
- Đơn vị kg → tấn chỉ khi có mapping đơn vị tường minh; giữ giá trị gốc.
- Thời gian lưu UTC, giữ múi giờ nguồn, hiển thị Asia/Ho\_Chi\_Minh.
- OCR chỉ gợi ý mapping; không xác nhận hóa đơn thật hay chữ ký.
- Một chứng từ gắn nhiều chuyến phải lưu tỷ lệ phân bổ, tránh nhân bản.

| Tình huống | Hệ thống làm | Không được làm |
| --- | --- | --- |
| Thiếu khối lượng hàng | NEEDS\_DATA; cho bổ sung chứng từ hoặc ước tính có lý do | Lấy rated payload thay thế |
| GPS gap/drift | Đánh dấu segment SUSPECT; dùng odometer hoặc bằng chứng tay | Nội suy không giới hạn rồi gọi là GPS actual |
| Hóa đơn nhiên liệu không gắn xe | Giữ ở cấp depot/tổ chức | Chia đều cho mọi xe |
| Trùng chuyến hoặc hóa đơn | Khóa ghép + heuristic; người dùng xác nhận; giữ raw | Xóa raw hoặc tự gộp không log |
| Hệ số thiếu/hết hạn | Chặn phát hành hoặc chạy chế độ ước tính đã duyệt | Lấy hệ số tùy ý, khác boundary |
| Dữ liệu ước tính | Badge ESTIMATED, nguồn, lý do; DQI giảm | Trộn với dữ liệu thực không phân lớp |

### 3.5 Kết nối GPS / telematics

Tại ngày lập tài liệu chưa có tài liệu API xác minh của BA GPS hay Viettel V-Tracking, nên MVP chỉ xây adapter chung + import file; không code theo endpoint chưa có tài liệu.

- Mỗi vendor một adapter; domain model không phụ thuộc tên field của vendor.
- Mỗi kết nối có ủy quyền của tổ chức, bằng chứng hợp đồng, owner, scope, ngày tạo/xoay/hết hạn credential. Secret chỉ nằm trong vault.
- Ưu tiên webhook nếu vendor hỗ trợ; không thì polling theo cửa sổ thời gian/cursor có rate limit và backoff.
- Idempotency key = provider + device\_id + event timestamp + event id (nếu có) + payload hash; bản trùng được đánh dấu, không mất dấu vết.
- Cursor chỉ tiến sau khi đã ghi bền; lỗi tạm thời retry backoff; message hỏng vào DLQ; cảnh báo khi lỗi lặp hoặc im lặng dữ liệu.
- Canonical GPS event: tenant\_id (server gán), provider\_code, device\_id, vehicle\_id (qua mapping có hiệu lực theo thời gian), captured\_at\_utc, latitude/longitude (đủ độ chính xác, làm tròn khi hiển thị – G9), speed\_kmh, odometer\_km, ignition\_status, fuel\_level\_pct (không phải lượng tiêu thụ), event\_quality (VALID / SUSPECT / DUPLICATE / OUT\_OF\_ORDER / GAP), raw\_record\_hash, ingested\_at\_utc.
- Không thu hình ảnh, âm thanh, video ca-bin trong MVP.

Trước khi bật một vendor, phải có: đặc tả API (OpenAPI/Postman), cơ chế xác thực và xoay token, trường dữ liệu theo model thiết bị, rate limit/SLA, quyền sở hữu dữ liệu và điều khoản sub-processor, sandbox và dữ liệu mẫu.

### 3.6 Luồng nghiệp vụ và state machine (bản duy nhất)

Luồng dữ liệu → báo cáo, mỗi bước có điều kiện vào và cổng ra:

1. Scope: tạo kỳ báo cáo, chọn xe/depot/khách hàng; khóa method version. Cần Org VERIFIED.
2. Fleet: nhập xe và mapping thiết bị. Cần xác nhận quyền sử dụng xe.
3. Connect: CSV import (MVP) hoặc connector vendor (khi qua L3).
4. Intake: nhập GPS, nhiên liệu, điện, chuyến, vận đơn; raw được lưu.
5. Normalize: đơn vị, thời gian, tọa độ, mapping id.
6. Reconcile: ghép chuyến – xe – vận đơn – nhiên liệu; sinh exception.
7. Review: xử lý trùng, thiếu khối lượng, GPS nghi ngờ, nhiên liệu chưa khớp → DATA\_READY hoặc NEEDS\_DATA.
8. Calculate: đóng băng snapshot input, chạy với factor set và method version đã duyệt. Cần không còn blocker nghiêm trọng.
9. Review report: Analyst kiểm tra ngoại lệ, hệ số, boundary, DQI → DRAFT\_REPORT.
10. Publish: Owner phát hành; bản PUBLISHED bất biến.
11. Share/Export: gói tải về (MVP) hoặc grant cho người nhận đã định danh.
12. Correct: bằng chứng mới hoặc lỗi → run mới + report version mới; bản cũ SUPERSEDED.

| Đối tượng | Trạng thái |
| --- | --- |
| Organization | DRAFT → PENDING\_VERIFICATION → VERIFIED / NEEDS\_REVIEW / REJECTED → ACTIVE → SUSPENDED → CLOSED |
| Vehicle | DRAFT → ACTIVE → INACTIVE / SOLD / LEASE\_ENDED |
| GPS Connection | CREATED → AUTH\_PENDING → TESTING → ACTIVE → DEGRADED → ERROR → REVOKED |
| Import Job | QUEUED → SCANNING → VALIDATING → PROCESSING → COMPLETED / COMPLETED\_WITH\_WARNINGS / FAILED / CANCELLED |
| Evidence | QUARANTINED → SCANNED → OCR\_PENDING → READY / OCR\_FAILED / REJECTED / SUPERSEDED / EXPIRED |
| Trip/Waybill | DRAFT → IMPORTED → NORMALIZED → MATCHED → REVIEW\_REQUIRED → APPROVED\_FOR\_CALC → LOCKED |
| Calculation Run | CREATED → QUEUED → RUNNING → COMPLETED / FAILED / CANCELLED → REVIEWED (không còn PUBLISHED – G6) |
| Report | DRAFT → REVIEW → PUBLISHED → SUPERSEDED / CORRECTED / WITHDRAWN |
| Payment Order | DRAFT → QUOTED → ACCEPTED → PAYMENT\_PENDING → PAID / FAILED / EXPIRED / CANCELLED; PAID → REFUND\_REQUESTED → REFUND\_PENDING → PARTIALLY\_REFUNDED / REFUNDED; PAID → DISPUTED / CHARGEBACK (nếu PSP hỗ trợ) |
| Share Grant | CREATED → RECIPIENT\_PENDING → ACTIVE → EXPIRED / REVOKED / SUSPENDED |

Mọi chuyển trạng thái ghi event\_id, actor, timestamp, reason. Chỉ webhook đã xác minh hoặc đối soát trạng thái với PSP mới chuyển được sang PAID. State machine cài bằng bảng chuyển trạng thái khai báo trong code, có test cho mọi cặp không hợp lệ.

### 3.7 Màn hình và chức năng (21)

Cột “Bước” trỏ tới bước build ở mục 7.

| # | Màn hình | Thành phần chính | Tiêu chí nghiệm thu | Bước |
| --- | --- | --- | --- | --- |
| 1 | Landing / Product | Định vị, use-case, gói, phương pháp, FAQ, CTA | Không ghi “chứng nhận GLEC”, “bảo đảm vay”; có link nguồn phương pháp | 13 |
| 2 | Đăng ký / đăng nhập | Email/SSO, MFA, reset, phiên | MFA cho Owner/Admin; rate limit; khóa tài khoản; thu hồi phiên | 2 |
| 3 | Xác minh tổ chức | Tên pháp lý, MST, đại diện, ủy quyền | Lưu nguồn + checked\_at; lệch thì duyệt tay | 2 |
| 4 | Hồ sơ doanh nghiệp | Loại hình vận tải, số xe, tuyến, depot, kỳ báo cáo | Trường có nguồn và ngày xác minh | 3 |
| 5 | Quản lý đội xe | Biển số, loại, tải trọng, năm, nhiên liệu, sở hữu, giấy tờ, mapping thiết bị | Lịch sử thay đổi; không dùng tải trọng làm khối lượng hàng | 3 |
| 6 | Depot / facility | Bãi, kho, trạm sạc, đồng hồ điện | Phát thải kho tắt trong MVP | 3 |
| 7 | GPS integrations | Thẻ vendor, kết nối, test, lịch sync, trạng thái | Chặn khi chưa có tài liệu vendor; ẩn secret; thu hồi | 10 |
| 8 | Data Import Center | Upload, mapping, preview, dòng lỗi, tiến độ | Giới hạn file, quét mã độc, xem trước bản trùng, tải báo lỗi | 4 |
| 9 | Nhiên liệu / điện | Giao dịch, hóa đơn, thẻ, tồn bồn, kWh sạc | Tách mua với tiêu thụ; đối soát tồn đầu–cuối | 5 |
| 10 | Chuyến / vận đơn | Leg, shipment, khách hàng, khối lượng, tkm | Thực vs ước tính; nhiều điểm giao | 5 |
| 11 | Data Quality Center | DQI và 5 thành phần, hàng đợi ngoại lệ | Không tự cho qua bản ghi nghi ngờ; mọi sửa có audit | 6 |
| 12 | Carbon Dashboard | Tổng CO2e, cường độ, xu hướng theo xe/chuyến/khách/nhiên liệu | Luôn hiện kỳ, run id, method, factor set, boundary, DQI, tỷ lệ ước tính | 8 |
| 13 | Calculation Detail | Snapshot input, hệ số, công thức, allocation, lineage | Tái lập được; xuất metadata | 7 |
| 14 | Fleet Scenario Simulator | Thay xe, km, tiêu hao diesel, kWh EV, hệ số lưới, CAPEX | Hiện khoảng và giả định; nhãn “kịch bản” | 11 |
| 15 | Improvement Plan | Giảm chạy rỗng, tận dụng tải, theo dõi nhiên liệu, điện hóa | Mỗi gợi ý gắn tín hiệu dữ liệu; không hứa tiết kiệm | 11 |
| 16 | Reports / Version History | Xuất PDF/CSV, phiên bản, đính chính | Bản đã phát hành bất biến | 8 |
| 17 | Share Workspace | Người nhận, grant, mục đích, TTL, nhật ký, thu hồi | Không có link công khai ẩn danh | 11 |
| 18 | Financing Readiness Pack | Baseline, kế hoạch tài sản, báo giá, kịch bản, đối chiếu QĐ 46 | Không dùng từ “đủ điều kiện vay” | 11 |
| 19 | Billing / Subscription | Gói, đơn, checkout, lịch sử, hóa đơn, hoàn tiền | Webhook là nguồn sự thật; không thu trùng | 9 |
| 20 | Trợ lý AI / Help | Câu hỏi, trả lời có trích nguồn, chuyển support | Nhãn “bạn đang hỏi AI”; cách ly tenant | 12 |
| 21 | Admin / Support / Security | RBAC, tenant, hệ số và method, DQI version, connector, ticket, sự cố, audit | Maker-checker; break-glass có ticket | 2, 7 |

### 3.8 Readiness Pack, kịch bản và chia sẻ

Gói gồm 8 phần: hồ sơ doanh nghiệp; baseline đội xe; baseline phát thải (kèm DQI); kế hoạch đầu tư (xe, trạm sạc, hạ tầng điện, báo giá); kết quả kịch bản; chứng từ; mới – đối chiếu loại hình dự án xanh (QĐ 46/2026 Phụ lục I Mục B, QĐ 21/2025, thông tin rủi ro môi trường theo TT 17/2022 sửa bởi TT 35/2026); manifest nộp ngân hàng (PDF/ZIP, version, hash từng file).

```latex
\Delta E = E_{baseline} - E_{scenario} \qquad \Delta\% = \frac{\Delta E}{E_{baseline}} \times 100
```

Kịch bản chỉ chạy khi đủ input (km năm, tải/tkm, L/100 km, kWh/100 km, hệ số diesel và lưới, boundary, thời điểm thay xe). Suất tiêu hao lấy từ nhà sản xuất phải gắn nhãn ước tính; tách phát thải vận hành khỏi phát thải vòng đời sản xuất xe. Ngân hàng và cơ quan có thẩm quyền tự xác nhận dự án xanh; GLP chỉ chuẩn bị dữ liệu.

Chia sẻ (khi bật D-08): người nhận định danh theo tổ chức + cá nhân; chọn đúng report version và file; mục đích, hạn, watermark; Owner duyệt; ghi log từng lượt xem/tải; thu hồi vô hiệu grant, signed URL, token, phiên. Không có nút “chia sẻ mọi file gốc”.

### 3.9 Thanh toán SaaS qua PayOS

- GLP là seller of record; tiền vào tài khoản merchant của GLP; không ví, escrow, payout cho bên thứ ba.
- Tạo link: POST /v2/payment-requests tại api-merchant.payos.vn, header x-client-id, x-api-key; chữ ký tạo ở server theo tài liệu PayOS; key không xuống frontend.
- Return URL chỉ dẫn trải nghiệm, không phải bằng chứng thanh toán.
- Webhook: xác minh chữ ký; kiểm orderCode, amount, trạng thái, reference; unique theo provider + paymentLinkId + reference; chỉ chuyển PAID một lần.
- Job đối soát định kỳ gọi trạng thái payment request và so với đơn.
- Hóa đơn điện tử theo Luật Quản lý thuế 108/2025/QH15, NĐ 254/2026/NĐ-CP, TT 91/2026/TT-BTC; biên nhận cổng thanh toán không phải hóa đơn.
- Hoàn tiền theo hợp đồng; trạng thái hoàn phải xác nhận từ PSP.

### 3.10 Trợ lý AI (RAG) và minh bạch AI

- Kho tri thức: hướng dẫn sử dụng GLP, data dictionary, template, cách đọc báo cáo, văn bản pháp luật công khai, GLEC chỉ khi điều khoản cho phép (G8). Không nạp toàn văn ISO/TCVN đã mua.
- Mỗi tài liệu có owner, license, version, ngày hiệu lực, URL, ngày kiểm, mục đích được dùng; chunk có metadata điều/mục/trang.
- Trả lời có trích nguồn; thiếu căn cứ thì nói “chưa có nguồn xác minh”; câu hỏi pháp lý cụ thể chuyển người phụ trách.
- Tài liệu truy xuất và file upload là dữ liệu không tin cậy (chống prompt injection); không đưa dữ liệu doanh nghiệp, GPS, tài xế vào index chung.
- Minh bạch theo Luật 134/2025/QH15: hiển thị người dùng đang tương tác với AI, gắn nhãn nội dung do AI tạo; OCR và gợi ý mapping cũng gắn nhãn.
- Gọi mô hình ở nước ngoài chỉ với nội dung không chứa dữ liệu cá nhân; nếu có, phải lập hồ sơ chuyển dữ liệu xuyên biên giới (Luật 91/2025, NĐ 356/2025).

## 4. Yêu cầu phi chức năng, bảo mật và dữ liệu

Dữ liệu thuộc diện luật định lưu trữ tại Việt Nam, GPS gắn tài xế là dữ liệu cá nhân nhạy cảm, và mọi báo cáo phải tái lập được; ba điều này quyết định phần lớn lựa chọn hạ tầng ở mục 5.

### 4.1 Chỉ tiêu phi chức năng

| Nhóm | Yêu cầu MVP | Cách đo |
| --- | --- | --- |
| Hiệu năng | Dashboard/API p95 dưới 3 giây với bộ dữ liệu benchmark đã chốt; import, OCR, tính toán chạy nền | Load test (k6) trên dataset đại diện |
| Sẵn sàng | 99,5%/tháng cho core SaaS, trừ bảo trì đã báo | Uptime monitor, nhật ký sự cố |
| Mở rộng | Worker import/tính toán tách khỏi web; partition gps\_events theo thời gian và tenant | Test thông lượng theo số xe, điểm GPS/ngày |
| Phục hồi | Đề xuất RPO ≤ 24 giờ, RTO ≤ 8 giờ; Product Owner duyệt | Diễn tập khôi phục có biên bản |
| Quan sát | Log có cấu trúc, metrics, trace, correlation id, độ trễ hàng đợi, lỗi connector | Ngưỡng cảnh báo, dashboard trực |
| Tiếp cận | Responsive, điều hướng bàn phím, tương phản WCAG AA | Review accessibility |
| Ngôn ngữ | Tiếng Việt trước, tiếng Anh sau; số kiểu Việt trong UI, 1000 không dấu trong code (G11) | Glossary, test múi giờ và định dạng số |
| Tái lập | Cùng snapshot + method + factor set + dqi\_version cho cùng kết quả tới từng chữ số | Test chạy lại run cũ so hash kết quả |

### 4.2 Phân loại dữ liệu và kiểm soát

| Nhóm | Ví dụ | Kiểm soát |
| --- | --- | --- |
| Công khai | Tài liệu phương pháp có quyền dùng, nội dung marketing đã duyệt | Chỉ công khai sau review license và claim |
| Bí mật kinh doanh | Đội xe, vận đơn, khách hàng, giá, tuyến, nhiên liệu | Cách ly tenant, mã hóa, RBAC |
| Dữ liệu cá nhân | Tên tài xế, tài khoản, biển số gắn với người, IP | Tối thiểu hóa, đúng mục đích, quyền chủ thể |
| Cá nhân nhạy cảm | Vị trí/lịch sử GPS gắn tài xế xác định được | Lưu tách, mã hóa mạnh, MFA, quyền hẹp, audit |
| Secret | API key, OAuth token, webhook secret | Vault, xoay định kỳ, không vào log/source/frontend |

- TLS khi truyền; mã hóa khi lưu bằng KMS/envelope. Không gọi là “mã hóa đầu–cuối” vì server phải giải mã để tính.
- Object storage riêng tư, pre-signed URL ngắn hạn.
- Không ghi tọa độ, địa chỉ chính xác, định danh cá nhân, secret vào log debug.
- Nhật ký audit chỉ ghi thêm và phát hiện được chỉnh sửa (chuỗi hash); có quy trình ẩn danh hóa dữ liệu cá nhân khi hết hạn.
- Admin/support: MFA, break-glass, ticket, quyền có thời hạn.
- Test bắt buộc: cross-tenant, IDOR, lạm dụng export, replay signed URL, replay webhook, lộ token connector.

### 4.3 Lưu trữ và lưu tại Việt Nam

| Dữ liệu | Quy tắc |
| --- | --- |
| Nhật ký hệ thống | Truy xuất được tối thiểu 12 tháng (G7, NĐ 333/2026) |
| Dữ liệu thuộc diện lưu tại Việt Nam | Tối thiểu 24 tháng (G7, NĐ 333/2026); luật sư đối chiếu số điều |
| GPS thô | Cấu hình được, đề xuất 12–24 tháng rồi tổng hợp hoặc xóa; DPO xác nhận và đối chiếu sàn 24 tháng |
| Kết quả phát thải, báo cáo | Theo hợp đồng và nghĩa vụ kế toán/kiểm kê |
| Chứng từ, hóa đơn | Theo nghĩa vụ thuế/kế toán (NĐ 254/2026) |
| Secret connector | Trong thời gian kết nối còn hiệu lực; thu hồi khi chấm dứt |

Mặc định MVP: toàn bộ DB, object storage, backup, log và công cụ quan sát chạy trên hạ tầng đặt tại Việt Nam; không xử lý GPS/dữ liệu tài xế ở nước ngoài. Mọi sub-processor nước ngoài (AI, email, lỗi frontend) phải qua đánh giá pháp lý trước khi dùng.

## 5. Kiến trúc hệ thống và công nghệ

MVP là một modular monolith: một web app Next.js, một API FastAPI chia module theo 10 service logic của v1.0, và các worker chạy việc nặng (import, tính toán, xuất PDF, đồng bộ). Toàn bộ dữ liệu nằm trên hạ tầng đặt tại Việt Nam. Chỉ tách service khi đo thấy nghẽn.

&#91;embedded content: kiến trúc MVP · 10 module, 4 kho dữ liệu, 4 dịch vụ ngoài\]

API giao việc nặng cho worker qua Redis; mọi dữ liệu, secret và log nằm trong khung hạ tầng Việt Nam, chỉ PayOS và hóa đơn điện tử nối ra ngoài ngay từ đầu.

### 5.1 Tech stack

| Lớp | Công nghệ | Lý do chọn |
| --- | --- | --- |
| Frontend | Next.js (App Router) + React + TypeScript | SSR cho landing/SEO, routing theo vai trò, hệ sinh thái lớn |
| UI | Tailwind CSS + shadcn/ui; TanStack Table; React Hook Form + Zod | Bảng dữ liệu lớn (preview import, exception queue), form có validate |
| Biểu đồ, bản đồ | Apache ECharts; MapLibre GL JS với tile tự host hoặc nhà cung cấp trong nước | Không gửi tọa độ tài xế ra dịch vụ bản đồ nước ngoài |
| Gọi API | TanStack Query + client sinh tự động từ OpenAPI (openapi-typescript) | Frontend và backend không lệch hợp đồng |
| Đa ngôn ngữ | next-intl (vi mặc định, en) | Tiếng Việt trước |
| Backend | Python 3.12+, FastAPI, Pydantic v2 | Hệ sinh thái xử lý dữ liệu, Decimal, đơn vị, geospatial; OpenAPI sẵn |
| ORM, migration | SQLAlchemy 2 + Alembic | Migration có version, review được |
| Xử lý dữ liệu | Polars (CSV), openpyxl (XLSX), pint (đơn vị), decimal | Nhanh, kiểm soát đơn vị, không sai số float |
| Hàng đợi | Celery + Redis (Celery beat cho lịch) | Retry, backoff, DLQ, theo dõi job |
| CSDL | PostgreSQL 16+ với PostGIS, pgvector; partition gps\_events theo tháng; Row-Level Security theo tenant\_id | Một CSDL cho nghiệp vụ, không gian và vector; RLS là lớp chặn thứ hai sau kiểm quyền ở API |
| Lưu file | Object storage tương thích S3 đặt tại Việt Nam; MinIO khi dev; object lock cho raw | Raw bất biến theo hash |
| Đăng nhập | Keycloak tự host (OIDC, MFA TOTP, SSO, chống dò mật khẩu) – hoặc tái dùng auth của app ESG (D-11) | MFA và quản lý phiên chuẩn, không tự viết crypto |
| Secret | OpenBao/HashiCorp Vault hoặc KMS của nhà cung cấp cloud | Credential connector, PayOS key, khóa mã hóa |
| An toàn file | ClamAV + python-magic; giới hạn dung lượng/trang | Quarantine trước xử lý |
| OCR (sau) | PaddleOCR hoặc Tesseract (vie) tự host | Không gửi chứng từ ra nước ngoài |
| Báo cáo PDF | Jinja2 HTML → PDF bằng Playwright Chromium (hoặc WeasyPrint); SHA-256 cho từng file | Báo cáo và manifest có hash |
| Trợ lý AI | pgvector + embedding; LLM chọn sau gate L7 (tự host hoặc API không nhận dữ liệu cá nhân) | Luật AI và chuyển dữ liệu xuyên biên giới |
| Thanh toán, hóa đơn | PayOS API + webhook; nhà cung cấp hóa đơn điện tử chọn cùng kế toán | GLP là seller of record |
| Quan sát | OpenTelemetry → Prometheus, Grafana, Loki, Tempo; Sentry tự host; Uptime Kuma | Log/metric/trace trong nước, có correlation id |
| Đóng gói, hạ tầng | Docker; Docker Compose cho dev; staging/prod trên cloud Việt Nam (VM + Compose lúc đầu, Kubernetes khi cần); Terraform/Ansible nếu nhà cung cấp hỗ trợ; Traefik hoặc Nginx | Môi trường giống nhau từ dev tới prod |
| CI/CD | GitHub Actions; registry container; Trivy, Semgrep, Bandit, gitleaks, Renovate | Quét lỗ hổng và secret mọi PR; CI không chạm dữ liệu thật |
| Kiểm thử | pytest + Hypothesis, Schemathesis, Vitest + Testing Library, Playwright, k6, OWASP ZAP | Xem mục 8 |
| Repo | Monorepo: pnpm workspaces + Turborepo (web), uv (Python) | Một PR đổi được cả API và UI |

### 5.2 Cấu trúc repo

```
glp/
  apps/web/                 Next.js: (marketing), (app)/[org]/..., (admin)
  apps/api/                 FastAPI
    glp/modules/identity    org, member, role, verification
    glp/modules/fleet       vehicle, depot, device, mapping
    glp/modules/ingestion   upload, scan, import job, mapping profile
    glp/modules/operations  trip, leg, shipment, fuel & energy ledger
    glp/modules/quality     rules, exceptions, dqi
    glp/modules/emissions   factor registry, method, calculation run
    glp/modules/reporting   report, version, export, share, readiness pack
    glp/modules/billing     plan, order, payos, invoice
    glp/modules/integrations gps adapters, sync
    glp/modules/assistant   rag, sources
    glp/core                auth, tenancy, audit, state machine, errors
  apps/worker/              Celery tasks dùng chung code apps/api
  packages/api-client/      client TypeScript sinh từ OpenAPI
  packages/ui/              component dùng chung
  infra/                    docker-compose, terraform, ansible, grafana
  fixtures/                 bộ ví dụ chuẩn mục 3.2, CSV mẫu
  docs/adr/                 quyết định kiến trúc
```

Quy tắc module: module chỉ gọi nhau qua service interface, không truy vấn thẳng bảng của module khác. Module emissions là thư viện thuần (không I/O) để test tất định và có thể đưa đi SFC Certification.

### 5.3 Tái dùng từ app ESG (truy vết G15)

| Thành phần app ESG | Trong GLP | Ghi chú |
| --- | --- | --- |
| Đăng nhập, vai trò | Giữ | Đổi bộ vai trò theo mục 1.3 |
| Tải và quét tệp, hàng việc nền | Giữ | Thêm template CSV/XLSX và import job |
| Thanh toán có webhook | Giữ | Thống nhất state machine mục 3.6 |
| Trợ lý RAG | Giữ | Đổi kho tri thức sang logistics; thêm nhãn AI |
| Quản trị có phiên bản | Giữ | Dùng cho factor set, method, dqi\_version |
| Chia sẻ bằng mã băm có hạn | Thay | Share grant có định danh người nhận |
| Khung ESG đa ngành, điểm E-S-G | Thay | Carbon metrics + DQI |
| Chuyên viên thẩm tra, thu hộ phí chuyên viên | Bỏ | Không marketplace, không thu hộ/chi hộ |
| Xe, chuyến, vận đơn, factor registry, engine, import CSV, GPS adapter | Mới | Phần lõi phải xây mới |

Nếu code ESG khác stack ở bảng 5.1, quyết định D-11 chọn giữa giữ stack cũ cho phần tái dùng hay chuyển hẳn; module emissions vẫn nên viết Python.

## 6. Mô hình dữ liệu và API

Mọi bảng nghiệp vụ có org\_id (tenant) và RLS; bản ghi đã dùng cho một run đã phát hành không sửa đè mà sinh phiên bản mới.

### 6.1 Quan hệ cốt lõi

```
Organization 1—n Vehicle 1—n Trip 1—n TripLeg 1—n WaybillLeg n—1 Shipment
Organization 1—n GpsConnection 1—n GpsDevice n—1 Vehicle   (vehicle_device_map có effective_from/to)
Trip/Leg n—n EvidenceDocument; FuelEnergyTransaction n—1 Vehicle | Depot
CalculationRun 1—n EmissionResult; Run → input_snapshot + factor_set_version + method_version + dqi_version
Report n—1 CalculationRun; ShareGrant → RecipientOrg + RecipientPerson + ReportVersion + files
```

### 6.2 Bảng

| Bảng | Trường chính | Ràng buộc |
| --- | --- | --- |
| organizations | id, legal\_name, tax\_id, status, verified\_at, source\_ref | tax\_id duy nhất (khi hợp lệ); gốc tenant |
| org\_members | org\_id, user\_id, role, status, invited\_by | Duy nhất user/org; đổi role có audit |
| vehicles | id, org\_id, plate, vehicle\_type, payload\_t, fuel\_type, year, ownership, valid\_from/to | Biển số duy nhất trong phạm vi đăng ký còn hiệu lực; lịch sử theo thời gian |
| depots | id, org\_id, type, name, location (độ chính xác tối thiểu), meter\_ids | Kho không tính phát thải trong MVP |
| gps\_connections | id, org\_id, provider, vault\_secret\_ref, status, cursor | Không lưu secret dạng rõ |
| gps\_devices, vehicle\_device\_map | provider\_device\_id; device\_id, vehicle\_id, effective\_from/to | Không chồng lấn mapping |
| gps\_events | id, org\_id, device\_id, vehicle\_id, ts\_utc, lat, lon, speed, odometer, quality, raw\_hash | Idempotent; partition theo tháng; quyền truy cập hẹp |
| trips, trip\_legs | id, org\_id, vehicle\_id, start/end, distance\_km, distance\_source, is\_empty, status | end > start; khóa khi vào snapshot |
| shipments, waybill\_legs | id, trip\_leg\_id, cargo\_mass\_t, cargo\_mass\_original, unit\_original, customer\_id | Khối lượng không âm; phân bổ nhiều điểm giao |
| fuel\_energy\_transactions | id, org\_id, vehicle\_id/depot\_id, kind (PURCHASE / CONSUMPTION / STOCK), quantity, unit, invoice\_ref, source | Mua và tiêu thụ là loại khác nhau |
| evidence\_documents | id, org\_id, file\_hash, type, issue\_date, period, sensitivity, retention\_class, status | Raw bất biến; bản dẫn xuất là object riêng |
| import\_jobs, mapping\_profiles | id, org\_id, template, status, counts, error\_report\_ref | State machine mục 3.6 |
| quality\_exceptions | id, org\_id, target, rule\_code, severity, status, resolved\_by, reason | Không tự đóng exception nghiêm trọng |
| plausibility\_bands | vehicle\_type, metric, low, high, source, version | Data Lead cấu hình, có version |
| emission\_factors, factor\_sets | id, version, unit, boundary, gas/GWP, geography, valid\_from/to, source, license, approval | Phiên bản đã publish bất biến; cờ TEST chặn phát hành |
| method\_versions, dqi\_methods | id, version, rules/weights (JSON có schema), approved\_by | Bất biến sau publish |
| calculation\_runs | id, org\_id, period, input\_snapshot\_ref, snapshot\_hash, method\_version, factor\_set\_version, dqi\_version, status | Tất định, chạy lại được |
| emission\_results | run\_id, dimension, key, kgco2e, tkm, intensity, tier, estimated\_share | tkm = 0 → intensity null |
| reports | id, run\_id, version, status, published\_at, file\_hash, supersedes\_id | Bản PUBLISHED bất biến |
| readiness\_packs | id, org\_id, report\_id, sections, manifest\_hash | Không chứa kết luận tín dụng |
| share\_grants, share\_access\_logs | recipient\_org/person, purpose, report\_version, file\_ids, expiry, revoked\_at; viewer, action, ts | Không có grant ẩn danh |
| payment\_orders, payment\_events | id, org\_id, items, amount, currency, status, provider\_ref, invoice\_ref; event fingerprint | Unique fingerprint; chuyển trạng thái idempotent |
| audit\_events | actor, role, org\_id, action, target, ts, reason, correlation\_id, prev\_hash | Chỉ ghi thêm; chuỗi hash |

### 6.3 Quy ước API

- REST dưới /v1; OpenAPI là hợp đồng, client frontend sinh từ đó. Đổi phá vỡ → /v2 kèm lịch ngừng hỗ trợ.
- Mọi response có request\_id; lỗi theo dạng chuẩn {code, message, details} với mã lỗi ổn định.
- Thời gian ISO-8601 UTC; múi giờ nguồn lưu riêng.
- Phân trang bằng cursor; import và tính toán là job bất đồng bộ trả job\_id.
- Thao tác ghi cần xác thực, phân quyền, CSRF nếu dùng cookie; Idempotency-Key cho import, tính toán, thanh toán.
- tenant\_id lấy từ phiên đăng nhập, không tin body; rate limit theo tenant và route.

### 6.4 Danh mục endpoint chính

| Module | Endpoint |
| --- | --- |
| Identity | POST /v1/orgs; POST /v1/orgs/{id}/verification; GET/POST /v1/orgs/{id}/members; PATCH /v1/members/{id}/role |
| Fleet | CRUD /v1/vehicles; CRUD /v1/depots; POST /v1/vehicles/{id}/device-mappings |
| Ingestion | POST /v1/uploads (pre-signed); POST /v1/imports {template, file\_id, mapping\_profile\_id}; GET /v1/imports/{job\_id}; GET /v1/imports/{job\_id}/errors |
| Operations | GET /v1/trips; GET /v1/trips/{id}/legs; GET /v1/shipments; GET /v1/fuel-transactions; POST /v1/fuel/reconcile |
| Quality | GET /v1/quality/exceptions; POST /v1/quality/exceptions/{id}/resolve; GET /v1/periods/{id}/dqi |
| Emissions | GET/POST /v1/admin/factor-sets (maker-checker); POST /v1/calculation-runs {period\_id}; GET /v1/calculation-runs/{id}; GET /v1/calculation-runs/{id}/lineage |
| Reporting | POST /v1/reports {run\_id}; POST /v1/reports/{id}/publish; GET /v1/reports/{id}/export (format = pdf hoặc csv); POST /v1/readiness-packs; POST /v1/share-grants; POST /v1/share-grants/{id}/revoke |
| Billing | GET /v1/plans; POST /v1/orders; POST /v1/orders/{id}/checkout; POST /v1/webhooks/payos; GET /v1/invoices |
| Integrations | POST /v1/integrations/gps/connections; POST …/{id}/test; POST …/{id}/sync; POST …/{id}/revoke; GET /v1/integrations/jobs/{job\_id}; GET /v1/fleet/vehicles/{id}/telemetry |
| Assistant | POST /v1/assistant/ask; GET /v1/assistant/sources |

Ví dụ response báo cáo (số minh họa cấu trúc): total\_emissions\_kgco2e 12345.6; transport\_activity\_tkm 456789.0; intensity\_gco2e\_per\_tkm 27.03; data\_quality\_index 82.5 kèm dqi\_version; estimated\_data\_share\_pct 8.2; method GLEC Framework 3.3 / ISO 14083:2023; boundary ROAD\_FREIGHT\_WTW; factor\_set\_version; status PUBLISHED.

## 7. Pipeline hiện thực hóa

Build theo 14 bước, chia 4 mốc: demo nội bộ bằng dữ liệu mẫu sau bước 8, pilot dữ liệu thật bằng CSV khi qua gate L1, L2, L5, thu phí sau bước 9, go-live thương mại sau bước 13. Kết nối GPS (bước 10) là nhánh song song, chỉ mở khi có tài liệu API ký với nhà cung cấp. Mỗi bước chỉ xong khi đạt mục “Xong khi”, kể cả các ca test GLP-xxx tương ứng chạy xanh trong CI.

&#91;embedded content: pipeline build · 14 bước, 8 gate, 4 mốc\]

Bước 0–9 và 11–13 đi tuần tự; bước 10 tách ra từ bước 5 và chỉ nhập lại ở go-live, nên thiếu API vendor không chặn demo, pilot hay thu phí.

Quy tắc chung cho mọi bước: mỗi tính năng đi qua migration → model → service → API (OpenAPI) → client sinh tự động → UI → test → demo trên staging. Mỗi PR có test, không giảm coverage của module emissions và quality, và cập nhật ADR nếu đổi quyết định kiến trúc.

### Bước 0 – Chốt phạm vi và governance (không code)

- Việc: Product Owner ký D-01 đến D-12 (mục 9.2); chỉ định GHG Method Owner, Data Lead, DPO; tải GLEC v3.3 và đọc điều khoản; mua ISO 14083/TCVN; lập crosswalk phương pháp; chọn hệ số ứng viên (QĐ 2626, hệ số lưới điện); duyệt dqi\_v1; lập data map và danh sách vendor; gửi bộ câu hỏi cho BA GPS và V-Tracking; chọn cloud Việt Nam.
- Đầu ra: decision log, PRD v1.1 ký, bảng crosswalk, dqi\_v1 duyệt, legal memo L0.
- Xong khi: Phụ lục A mục 1, 2, 3, 4, 6, 7 có owner và ngày; gate L0 đạt.

### Bước 1 – Nền móng repo và hạ tầng dev

- Việc: tạo monorepo theo mục 5.2; Docker Compose (Postgres + PostGIS + pgvector, Redis, MinIO, Keycloak, ClamAV, Mailpit); khung FastAPI + Celery; khung Next.js + shadcn/ui + next-intl; pipeline sinh client từ OpenAPI; core: tenancy middleware, lỗi chuẩn, correlation id, audit writer, khung state machine; CI GitHub Actions (lint, typecheck, test, Trivy, Semgrep, gitleaks); môi trường staging trên cloud Việt Nam; OpenTelemetry + Grafana cơ bản.
- Công nghệ: uv, pnpm, Turborepo, Alembic, Docker, GitHub Actions.
- Đầu ra: `make dev` dựng đủ môi trường; deploy tự động lên staging khi merge main.
- Xong khi: một endpoint health và một trang UI đi qua đủ chuỗi API → client → UI → staging; CI chặn PR có secret hoặc lỗ hổng mức cao.

### Bước 2 – Identity, tổ chức, phân quyền, audit

- Việc: Keycloak realm, đăng ký/đăng nhập, MFA bắt buộc cho Owner/Admin; onboarding tổ chức theo state machine Organization; mời thành viên; 9 vai trò mục 1.3 dưới dạng permission matrix trong code; RLS Postgres theo org\_id; audit\_events chuỗi hash; màn hình 2, 3 và phần RBAC của 21; chấp nhận điều khoản/DPA có lưu phiên bản.
- Tái dùng: auth và vai trò của app ESG nếu chọn ở D-11.
- Đầu ra: tổ chức đi từ DRAFT tới ACTIVE; mọi thao tác ghi có audit.
- Xong khi: GLP-014 xanh (đoán id tenant khác → 403/404 + security event); test cho mọi cặp vai trò × endpoint; mất vai trò thì phiên bị thu hồi.

### Bước 3 – Đội xe, depot, thiết bị

- Việc: CRUD xe có lịch sử theo thời gian, depot/facility, hồ sơ doanh nghiệp, mapping thiết bị GPS có effective\_from/to và kiểm chồng lấn; danh mục vehicle\_type và fuel\_type có kiểm soát; màn hình 4, 5, 6.
- Đầu ra: vehicle master hợp lệ cho một tổ chức mẫu.
- Xong khi: GLP-001 xanh (biển số trùng bị cảnh báo/chặn, không ghi đè im lặng); mapping chồng lấn bị từ chối.

### Bước 4 – Data Import Center và chứng từ

- Việc: upload qua pre-signed URL vào bucket quarantine; worker quét ClamAV + kiểm MIME/dung lượng/macro/archive bomb; lưu raw theo SHA-256 (object lock); 7 template CSV/XLSX với schema Pydantic; mapping profile; preview; phát hiện trùng; báo lỗi theo dòng tải về; import job theo state machine; vòng đời evidence; chuẩn hóa đơn vị bằng pint, giữ giá trị gốc; màn hình 8.
- Công nghệ: Polars, openpyxl, python-magic, ClamAV, MinIO/S3.
- Đầu ra: bộ file mẫu trong fixtures/ import sạch; file lỗi cho báo cáo lỗi đúng dòng.
- Xong khi: GLP-002, GLP-005, GLP-007 xanh; file nhiễm mã độc mẫu (EICAR) bị chặn trước khi đọc; import lại cùng Idempotency-Key không tạo bản ghi trùng.

### Bước 5 – Chuẩn hóa, chuyến/leg, sổ nhiên liệu, đối soát

- Việc: lọc điểm GPS (trùng, nhảy vô lý, drift, đảo thứ tự) và tính quãng đường bằng PostGIS; chọn nguồn km theo thứ tự ưu tiên D-04; tách trip thành leg, leg rỗng; phân bổ khối lượng còn lại theo từng điểm giao; sổ nhiên liệu/điện tách PURCHASE / CONSUMPTION / STOCK; đối soát tồn đầu + mua − tồn cuối; ghép chuyến – xe – vận đơn – nhiên liệu; kiểm dải L/100 km (G4); màn hình 9, 10 kèm bản đồ hành trình MapLibre (tọa độ làm tròn khi hiển thị – G9).
- Đầu ra: canonical trips, legs, shipments, fuel ledger; exception tự sinh.
- Xong khi: GLP-003, GLP-004, GLP-006, GLP-008, GLP-009, GLP-027 xanh; ví dụ 5 mục 3.2 cho đúng 450 L.

### Bước 6 – Data Quality Center và DQI v1

- Việc: rule engine khai báo (mã rule, mức độ, thông điệp tiếng Việt); hàng đợi exception có giao việc, giải trình, bằng chứng; trạng thái DATA\_READY / NEEDS\_DATA cho kỳ; tính DQI theo dqi\_methods; màn hình 11 hiển thị DQI tổng và 5 thành phần, lọc theo xe/nguồn.
- Đầu ra: DQI tái lập được cho bộ fixtures.
- Xong khi: test thuộc tính (Hypothesis): DQI luôn trong 0–100; thêm lỗi vào bản ghi không bao giờ làm DQI tăng; cùng input + dqi\_version cho cùng kết quả; exception nghiêm trọng không tự đóng.

### Bước 7 – Factor Registry và bộ máy tính phát thải

- Việc: registry hệ số và factor set có maker-checker (người tạo khác người duyệt), cờ TEST chặn phát hành; method\_versions (quy tắc allocation, ưu tiên tier, boundary); đóng băng snapshot input (bảng snapshot + snapshot\_hash); engine thuần Python dùng Decimal tính Tier A, Tier B, allocation share-of-tkm, nhà thầu phụ tách riêng; kiểm boundary/đơn vị chống cộng trùng WTT; lineage từ kết quả về input; màn hình 13 và phần factor/method của 21.
- Đầu ra: Calculation Run COMPLETED → REVIEWED cho bộ fixtures.
- Xong khi: 6 ví dụ mục 3.2 khớp tới từng chữ số; GLP-010, GLP-011, GLP-012, GLP-013 xanh; property test: tổng phân bổ = tổng leg; chạy lại run cũ ra cùng hash; gate L2 đạt trước khi nạp hệ số thật.

### Bước 8 – Carbon Dashboard và báo cáo có phiên bản

- Việc: dashboard theo kỳ/xe/chuyến/tuyến/khách hàng/nhiên liệu bằng ECharts, luôn hiện kỳ, run id, method, factor set, boundary, DQI, tỷ lệ ước tính; tạo report từ run, duyệt, phát hành bất biến; xuất PDF (Jinja2 + Playwright) và CSV kèm hash; đính chính tạo version mới; disclaimer cố định trên mọi báo cáo; ẩn benchmark ngành; màn hình 12, 16.
- Đầu ra: báo cáo PDF mẫu từ fixtures.
- Xong khi: GLP-021, GLP-024, GLP-026 xanh; snapshot test giao diện PDF; các nhãn “chứng nhận”, “đạt chuẩn GLEC” không xuất hiện (test quét chuỗi).
- Mốc M1 – Demo nội bộ: luồng import → DQI → run → báo cáo chạy trọn trên staging bằng dữ liệu mẫu và hệ số TEST.

### Bước 9 – Thanh toán và hóa đơn

- Việc: gói và subscription; đơn hàng theo state machine Payment Order; tạo payment link PayOS ở server; webhook xác minh chữ ký, idempotent theo fingerprint; job đối soát trạng thái; tích hợp nhà cung cấp hóa đơn điện tử; hoàn tiền qua ticket; màn hình 19. Sandbox và production tách secret.
- Tái dùng: luồng webhook của app ESG.
- Xong khi: GLP-018, GLP-019 xanh; test mọi cặp chuyển trạng thái không hợp lệ; kế toán ký xác nhận hóa đơn mẫu; gate L4 đạt.
- Mốc M3 – Được thu phí.

### Bước 10 – Kết nối GPS (nhánh song song, chờ vendor)

- Việc: interface ProviderAdapter + adapter FILE\_IMPORT dùng lại bước 4; khi có tài liệu ký: adapter vendor đầu tiên (D-07), secret trong Vault, polling/webhook, cursor, backoff, DLQ, cảnh báo im lặng dữ liệu; trạng thái GPS Connection; màn hình 7.
- Điều kiện bắt đầu: bước 5 xong và có đặc tả API + sandbox từ vendor. Không có thì MVP vẫn chạy bằng CSV.
- Xong khi: GLP-016, GLP-017 xanh với mock server theo đúng tài liệu vendor; POC trên sandbox đạt tiêu chí đã ký; gate L3 đạt.

### Bước 11 – Readiness Pack, kịch bản đội xe, chia sẻ

- Việc: Fleet Scenario Simulator (input bắt buộc, khoảng giá trị, nhãn kịch bản); Improvement Plan gắn tín hiệu dữ liệu; Readiness Pack 8 phần kèm đối chiếu QĐ 46/2026 Mục B; xuất ZIP + manifest hash; sau đó (D-08) share grant có định danh, OTP/MFA, TTL, watermark, log từng lượt xem, thu hồi; màn hình 14, 15, 17, 18.
- Xong khi: GLP-020, GLP-022 xanh; không có đường truy cập ẩn danh nào (test bảo mật); Legal duyệt câu chữ trên gói.

### Bước 12 – Trợ lý AI và minh bạch AI

- Việc: source registry, ingest tài liệu được phép, chunk có metadata, pgvector; trả lời có trích nguồn; lọc theo tenant/vai trò; chống prompt injection; nhãn AI trên UI; chuyển người phụ trách; màn hình 20.
- Tái dùng: trợ lý RAG của app ESG, thay kho tri thức.
- Xong khi: GLP-015 xanh; bộ câu hỏi đánh giá (golden set) đạt ngưỡng Product Owner đặt về tỷ lệ có trích nguồn đúng; gate L7 đạt.

### Bước 13 – Landing, hardening và go-live

- Việc: landing/product page (màn hình 1) với câu chữ đã duyệt; pen test bên thứ ba; load test k6; OWASP ZAP; diễn tập khôi phục backup; runbook sự cố và quy trình thông báo khách hàng; access review; status page.
- Xong khi: không còn lỗi P0 bảo mật/pháp lý; gate L5, L6 đạt; toàn bộ GLP-001 đến GLP-027 xanh trên staging.
- Mốc M4 – Go-live thương mại.

### Các mốc và điều kiện

| Mốc | Sau bước | Gate phải đạt | Dữ liệu |
| --- | --- | --- | --- |
| M1 Demo nội bộ | 8 | L0 | Mẫu, hệ số TEST |
| M2 Pilot dữ liệu thật | 8 | L0, L1, L2, L5 (phần tenant isolation và backup) | CSV của 1–2 nhà xe có GPS và hóa đơn nhiên liệu; hệ số đã duyệt |
| M3 Thu phí | 9 | thêm L4 | Khách thật |
| M4 Go-live thương mại | 13 | L0–L7 (L3 chỉ khi bật connector) | Khách thật |

Điều kiện mở pilot M2: không còn vấn đề P0 bảo mật/pháp lý; data map và danh sách vendor đã ký; crosswalk GLEC/ISO được Method Owner duyệt; không có hệ số chưa duyệt trong registry production; test import, DQI, tính toán tất định đều xanh; mọi màn hình báo cáo công bố phạm vi, kỳ, phương pháp, hệ số, DQI và giới hạn; hợp đồng pilot và đồng ý chia sẻ dữ liệu đã ký. Đo trong pilot: thời gian lập một báo cáo kỳ, tỷ lệ dữ liệu ước tính, khách có trả phí không.

## 8. Kiểm thử, CI/CD và triển khai

Bộ máy tính và DQI được test dày nhất vì một con số sai trên báo cáo đã phát hành là lỗi đắt nhất; mọi PR phải qua CI trước khi merge, và production chỉ nhận bản đã chạy trên staging.

### 8.1 Các lớp kiểm thử

| Lớp | Công cụ | Phạm vi |
| --- | --- | --- |
| Unit + thuộc tính | pytest, Hypothesis | Engine, allocation, đơn vị, DQI, state machine, rule chất lượng |
| Golden fixtures | pytest | 6 ví dụ mục 3.2 + bộ CSV mẫu; kết quả khớp tới từng chữ số |
| Integration | pytest + Postgres/Redis/MinIO thật (Testcontainers) | Import job, RLS, worker, webhook |
| Hợp đồng API | Schemathesis từ OpenAPI | Mọi endpoint trả đúng schema và mã lỗi |
| Frontend | Vitest + Testing Library | Form, bảng, định dạng số và đơn vị |
| End-to-end | Playwright | Luồng onboarding → import → run → phát hành → xuất; thanh toán sandbox |
| Bảo mật | OWASP ZAP, test cross-tenant/IDOR tự viết, pen test bên thứ ba | Trước M2 và M4 |
| Tải | k6 | p95 dưới 3 giây với dataset benchmark |

### 8.2 Ca kiểm thử nghiệm thu

| ID | Tình huống | Kết quả mong đợi | Bước |
| --- | --- | --- | --- |
| GLP-001 | Biển số trùng trong một tenant | Cảnh báo/chặn; không ghi đè im lặng; audit | 3 |
| GLP-002 | Vĩ độ/kinh độ ngoài miền | Từ chối dòng, báo lỗi theo dòng | 4 |
| GLP-003 | Timestamp GPS đảo thứ tự | Giữ raw; sắp xếp kèm cờ; không mất sự kiện | 5 |
| GLP-004 | Odometer giảm bất thường | Cờ reset/bất thường; không tính km khi chưa có rule duyệt | 5 |
| GLP-005 | Hóa đơn nhiên liệu nhập hai lần | Phát hiện trùng; còn một bản ghi sau xử lý | 4 |
| GLP-006 | Nhiên liệu mua chưa gắn xe | Giữ ở cấp depot/tổ chức; không chia đều | 5 |
| GLP-007 | Vận đơn ghi kg | Đổi tấn chỉ khi có mapping; giữ giá trị gốc | 4 |
| GLP-008 | Nhiều điểm giao | tkm theo leg với khối lượng còn lại | 5 |
| GLP-009 | Leg rỗng chiều về | Ghi leg và phát thải; áp allocation đã duyệt | 5 |
| GLP-010 | Không có hệ số diesel hợp lệ cho kỳ | Chặn tính hoặc chế độ ước tính có nhãn | 7 |
| GLP-011 | Hệ số WTW bị cộng thêm WTT | Validate boundary chặn cộng trùng | 7 |
| GLP-012 | tkm = 0 | Intensity null/N/A; vẫn hiện tổng | 7 |
| GLP-013 | Factor set đổi sau khi phát hành | Báo cáo cũ giữ nguyên; run mới dùng version mới | 7 |
| GLP-014 | Đoán id của tenant khác | 403/404; security event; không lộ dữ liệu | 2 |
| GLP-015 | GPS gắn tài xế xác định được | Phân loại nhạy cảm; quyền hẹp; không vào index RAG chung | 12 |
| GLP-016 | Vendor trả 429/5xx | Backoff; cursor không tiến khi chưa ghi bền; cảnh báo | 10 |
| GLP-017 | Vendor xoay token | Luồng refresh; cập nhật vault; theo dõi trạng thái | 10 |
| GLP-018 | Replay webhook thanh toán | Xác minh chữ ký; idempotent; không thu trùng | 9 |
| GLP-019 | Trình duyệt báo thành công nhưng chưa có webhook | Đơn giữ PAYMENT\_PENDING tới khi PSP xác nhận | 9 |
| GLP-020 | Thu hồi grant khi người nhận đang mở | Yêu cầu mới bị từ chối; phiên bị cắt khi khả thi | 11 |
| GLP-021 | Đính chính sau phát hành | Version mới; bản cũ SUPERSEDED; giữ audit | 8 |
| GLP-022 | Mô phỏng đổi 3 xe diesel sang EV | Chỉ tính từ input đã nhập; hiện giả định | 11 |
| GLP-023 | Khai báo hàng đặc thù | Đánh dấu ngoài phạm vi; không đưa hướng dẫn vận hành | 5 |
| GLP-024 | Không có nguồn benchmark | Ẩn trung bình ngành; chỉ so sánh nội bộ | 8 |
| GLP-025 | Yêu cầu xóa dữ liệu | Ticket; review pháp lý; giữ nếu có nghĩa vụ; xóa/ẩn danh theo policy | 13 |
| GLP-026 | Tỷ lệ ước tính vượt ngưỡng | Báo cáo có cảnh báo; không ghi “chỉ dữ liệu thực” | 8 |
| GLP-027 (mới) | L/100 km ngoài dải của loại xe (ví dụ 400 L/250 km) | SUSPECT; vào exception; DQI thành phần Hợp lý giảm | 5 |

### 8.3 CI/CD

1. Mỗi PR: lint (ruff, eslint), typecheck (mypy/pyright, tsc), unit + golden fixtures, integration, Schemathesis, Vitest; quét Trivy, Semgrep, Bandit, gitleaks; kiểm client OpenAPI không lệch; preview migration.
2. Merge vào main: build image có tag commit, ký image, đẩy registry; chạy migration và deploy tự động lên staging; Playwright e2e trên staging.
3. Release: tag phiên bản, changelog, duyệt thủ công; deploy production cùng image đã test; migration tương thích ngược (expand → migrate → contract); smoke test; rollback bằng image trước.

Môi trường: local (Compose), CI (dữ liệu tổng hợp, không bao giờ có dữ liệu thật), staging (dữ liệu mẫu, PayOS sandbox), production (cloud Việt Nam, secret riêng, backup mã hóa, truy cập qua MFA + bastion). Feature flag cho GPS connector, share grant, simulator, trợ lý AI để bật theo gate.

## 9. Legal gates, quyết định còn mở và rủi ro

Tám gate dưới đây là điều kiện cứng của pipeline: không qua gate thì tính năng tương ứng phải tắt bằng feature flag. Đây là rà soát cấp sản phẩm, không phải ý kiến pháp lý; luật sư cần đối chiếu số điều với văn bản gốc trên Công báo.

### 9.1 Legal gates

| Gate | Điều kiện | Bằng chứng | Chặn bước/mốc |
| --- | --- | --- | --- |
| L0 Mô hình kinh doanh | Pháp nhân và ngành nghề phù hợp; GLP tự bán SaaS; không marketplace, không giữ tiền (Luật TMĐT 122/2025, NĐ 248/2026, NĐ 52/2024) | Legal memo, đăng ký kinh doanh, mẫu hợp đồng | M1 |
| L1 Dữ liệu cá nhân | Data inventory, bản đồ dữ liệu GPS/tài xế, thông báo, căn cứ xử lý, DPA, quy trình quyền chủ thể, đánh giá tác động, lưu trữ trong nước (Luật 91/2025, NĐ 356/2025, Luật An ninh mạng 116/2025, NĐ 333/2026) | Gói privacy đã duyệt, danh sách vendor, kiến trúc lưu trữ, bảng retention | M2 |
| L2 Phương pháp | Quyền dùng GLEC v3.3 (điều khoản SFC), bản ISO/TCVN đã mua, crosswalk, hệ số có nguồn và phê duyệt | Bằng chứng license, crosswalk, biên bản duyệt hệ số | Bước 7 với hệ số thật; M2 |
| L3 Kết nối GPS | Tài liệu kỹ thuật vendor, ủy quyền của khách, POC, review bảo mật, hợp đồng/SLA | Đặc tả API đã ký, biên bản nghiệm thu POC | Bước 10 |
| L4 Thanh toán, thuế | Hợp đồng PSP, merchant onboarding, hóa đơn điện tử (Luật 108/2025, NĐ 254/2026, TT 91/2026), chính sách hoàn tiền | Tài khoản PSP, test webhook, hóa đơn mẫu, kế toán ký | M3 |
| L5 Bảo mật | Pen test, cách ly tenant, phản ứng sự cố, khôi phục backup, access review | Báo cáo test, đóng lỗi, biên bản diễn tập | M2 (một phần), M4 |
| L6 Marketing | Câu chữ và nhãn dashboard đã duyệt; không “chứng nhận”, không hứa vay, không benchmark thiếu căn cứ | Bản copy đã duyệt, disclaimer | M4 |
| L7 Trí tuệ nhân tạo (mới) | Đối chiếu danh mục rủi ro cao QĐ 33/2026; nghĩa vụ minh bạch Luật 134/2025 và NĐ 142/2026; hồ sơ chuyển dữ liệu nếu dùng mô hình nước ngoài | Memo phân loại rủi ro AI, ảnh chụp nhãn AI trên UI | Bước 12 |

Văn bản tham chiếu nghiệp vụ (không phải nghĩa vụ của app): Luật Đường bộ 35/2024; Luật TTATGTĐB 36/2024 sửa bởi Luật 118/2025 (lái liên tục tối đa 4 giờ; không hard-code 10 giờ/48 giờ); NĐ 158/2024 sửa bởi NĐ 218/2026; NĐ 319/2026 (thiết bị giám sát hành trình, hiệu lực 01/07/2027); QĐ 876/QĐ-TTg; NĐ 06/2022 sửa bởi NĐ 119/2025 và QĐ 42/2026 (danh mục cơ sở phải kiểm kê, có 53 cơ sở giao thông vận tải); QĐ 46/2026, QĐ 21/2025, TT 17/2022 sửa bởi TT 35/2026 (cho Readiness Pack); NĐ 34/2024 (hàng nguy hiểm, ngoài MVP).

### 9.2 Quyết định Product Owner cần chốt

| ID | Quyết định | Đề xuất mặc định |
| --- | --- | --- |
| D-01 | Phân khúc pilot | Xe tải hàng hóa, 1–2 kiểu đội xe |
| D-02 | Phương pháp và license | Tải GLEC v3.3 từ SFC và đọc điều khoản; mua ISO 14083/TCVN; khóa version; cân nhắc SFC Certification |
| D-03 | Thứ tự nguồn activity data | Nhiên liệu/điện thực > suất tiêu hao đo theo xe > ước tính theo tkm |
| D-04 | Nguồn quãng đường | Odometer/GPS đã lọc; route estimate là dự phòng |
| D-05 | Thời hạn lưu trữ | Theo từng tập dữ liệu, không dưới sàn mục 4.3 |
| D-06 | Giá và mô hình hóa đơn | Gói tháng/năm; GLP là seller of record; giá cụ thể: chưa có |
| D-07 | Vendor GPS đầu tiên | Sau khi có tài liệu ký và POC; CSV cho MVP |
| D-08 | Chia sẻ cho ngân hàng lúc ra mắt | Sau khi có định danh người nhận, phân quyền, thu hồi; trước đó chỉ xuất gói cho khách tự tải |
| D-09 | Chính sách benchmark | Không có trung bình ngành cho tới khi có dữ liệu đại diện |
| D-10 | Ra mắt simulator EV | Sau khi có hệ số năng lượng đã duyệt và giả định minh bạch |
| D-11 (mới) | Tái dùng stack app ESG hay theo bảng 5.1 | Giữ phần auth/upload/thanh toán/RAG đã chạy nếu cùng stack; module emissions viết Python |
| D-12 (mới) | Ngưỡng DQI, N ngày kịp thời, dải L/100 km theo loại xe | Duyệt dqi\_v1 mục 3.3; dải tiêu hao do Data Lead đề xuất |

### 9.3 Chưa xác minh – không được coi là sự thật

- API, schema, xác thực của BA GPS và Viettel V-Tracking.
- TCVN ISO 14083:2025 tương đương hoàn toàn ISO 14083:2023 (trang VSQI không mở được, chưa có nguồn thứ hai).
- Hệ số lưới điện chính thức các năm 2023, 2024 (mới thấy bản 2022).
- Điều khoản license của GLEC v3.3 với phần mềm thương mại và chatbot.
- PayOS có giấy phép trung gian thanh toán hay tiền vào thẳng tài khoản merchant; phí và điều kiện merchant.
- Số điều cụ thể của NĐ 356/2025, NĐ 333/2026 (Điều 19 hay 20), Luật AI và nội dung từng mục QĐ 33/2026.
- Thời điểm lập hóa đơn cho subscription SaaS; mức áp dụng QĐ 42/2026 cho từng nhà xe.

### 9.4 Rủi ro sản phẩm

| Rủi ro | Ảnh hưởng | Giảm thiểu |
| --- | --- | --- |
| Nhà xe biên lợi nhuận mỏng, nhạy giá | Khó thu phí | Pilot đo số khách chịu trả; thử bán cho chủ hàng/3PL cần số liệu Scope 3 |
| Phụ thuộc vendor GPS | Kết nối tự động chậm | MVP chạy CSV; adapter chung; đàm phán song song |
| Đối thủ quốc tế đã có SFC Certification | Khó khác biệt | Lợi thế hệ số và pháp luật Việt Nam, tiếng Việt, dữ liệu GPS nội địa; cân nhắc chứng nhận công cụ |
| Xây lại phần lõi so với app ESG đã chạy | Chậm demo | Tái dùng theo mục 5.3; M1 ngay sau bước 8 |
| Sai số trong báo cáo đã phát hành | Mất uy tín, rủi ro pháp lý | Engine thuần, Decimal, golden fixtures, snapshot bất biến, maker-checker hệ số |

### Nguồn

Nguồn lấy từ đặc tả v1.0 (kiểm ngày 11/11/2026) và bản rà soát ngày 12/11/2026; kiểm lại hiệu lực trước mỗi release lớn.

- [GLEC Framework v3.3 – Smart Freight Centre](https://smartfreightcentre.org/news/13311209)
- [TCVN ISO 14083:2025 – VSQI](https://tieuchuan.vsqi.gov.vn/tieuchuan/view?sohieu=TCVN+ISO+14083%3A2025)
- [PayOS API](https://payos.vn/docs/api/) · [PayOS webhook](https://payos.vn/docs/du-lieu-tra-ve/webhook/)
- [Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15](https://vanban.chinhphu.vn/?classid=1&docid=214590&pageid=27160) · [NĐ 356/2025/NĐ-CP](https://vanban.chinhphu.vn/?classid=1&docid=216387&pageid=27160)
- [Luật An ninh mạng 116/2025/QH15](https://vanban.chinhphu.vn/?docid=216499&pageid=27160) · [NĐ 333/2026/NĐ-CP](https://vanban.chinhphu.vn/?classid=1&docid=219244&pageid=27160&typegroupid=4)
- [Luật Thương mại điện tử 122/2025/QH15](https://vanban.chinhphu.vn/?classid=1&docid=216503&pageid=27160&typegroupid=3) · [NĐ 248/2026/NĐ-CP](https://vanban.chinhphu.vn/?docid=218747&orggroupid=2&pageid=27160)
- [NĐ 52/2024/NĐ-CP](https://chinhphu.vn/?classid=1&docid=210262&pageid=27160) · [NĐ 254/2026/NĐ-CP](https://vanban.chinhphu.vn/?docid=218689&pageid=27160&typegroupid=4)
- [QĐ 42/2026/QĐ-TTg](https://vanban.chinhphu.vn/?classid=0&docid=219154&pageid=27160) · [NĐ 06/2022/NĐ-CP](https://vanban.chinhphu.vn/?classid=1&docid=213875&pageid=27160) · [QĐ 876/QĐ-TTg](https://vanban.chinhphu.vn/?docid=206188&pageid=27160)
- [NĐ 319/2026/NĐ-CP](https://vanban.chinhphu.vn/?classid=1&docid=219202&orggroupid=2&pageid=27160) · [NĐ 218/2026/NĐ-CP](https://vanban.chinhphu.vn/?classid=1&docid=218537&pageid=27160)
- QĐ 46/2026/QĐ-TTg, QĐ 21/2025/QĐ-TTg, TT 35/2026/TT-NHNN, QĐ 2626/QĐ-BTNMT, Luật 134/2025/QH15, NĐ 142/2026/NĐ-CP, QĐ 33/2026/QĐ-TTg: theo bản rà soát ngày 12/11/2026; cần thêm link Công báo.
