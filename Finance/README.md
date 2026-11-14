# Green Logistics Platform — bản demo M1

Xây theo `Green Logistics Platform — Đặc tả hoàn chỉnh & Pipeline xây dựng (v1.1).md`, tới mốc **M1 – Demo nội bộ** (sau bước 8 của pipeline), cộng kịch bản đội xe và Readiness Pack (bước 11) và trợ lý tài liệu (bước 12).

Luồng chính: **nhập dữ liệu → đối soát và chấm chất lượng (DQI) → tính phát thải trên snapshot đóng băng → báo cáo có phiên bản → hồ sơ tài trợ đội xe xanh.**

| Phần | Thư mục | Công nghệ |
| --- | --- | --- |
| API, bộ máy tính, DQI | `glp/api/` | Python 3.12+, FastAPI, SQLAlchemy, Decimal, WeasyPrint |
| Giao diện tiếng Việt | `glp/web/` | Next.js 16, React 19, Tailwind 4, xuất tĩnh |
| Đóng gói | `Dockerfile`, `docker-compose.yml`, `k8s/glp.yaml` | Một container, một cổng |
| App ESG cũ (đã thay) | `esg-legacy/` | Giữ để tham khảo; có thể xóa |

## Chạy

```bash
bash scripts/run-local.sh                 # không cần Docker → http://localhost:8080
docker compose up -d --build              # Docker → http://localhost:8080
bash scripts/public-link.sh               # link https công khai (*.trycloudflare.com) cho người khác mở
```

Kubernetes / minikube:

```bash
docker build -t glp-app:latest . && minikube image load glp-app:latest
kubectl apply -f k8s/glp.yaml && minikube service glp --url
```

Link cố định trên Render: tạo PostgreSQL (Free) → Web Service từ repo GitHub, Root Directory `Finance`, Runtime Docker, health check `/api/v1/health`, biến môi trường `DATABASE_URL` (Internal Database URL), `COOKIE_SECURE=1`, `TESTER_ADMIN_CODE_SHA256`. Có `DATABASE_URL` thì dữ liệu nằm ở Postgres, không mất khi máy chủ khởi động lại.

Nơi khác: đưa `Dockerfile` lên Render, Railway, Fly.io hoặc Cloud Run (thư mục gốc `Finance`, cổng đọc từ biến `PORT`, health check `/api/v1/health`, gắn ổ đĩa vào `/data` nếu muốn giữ dữ liệu).

Không cần đăng nhập: mỗi trình duyệt là một tổ chức (tenant) riêng qua cookie HttpOnly, vai trò mặc định là Chủ doanh nghiệp; mọi truy vấn kiểm tenant ở máy chủ, đoán id của tenant khác trả 404 và ghi security event (GLP-014).

### Đăng nhập nhanh cho tester

Menu người dùng (góc trên bên phải) → **Đăng nhập nhanh (tester)**. Giữ nguyên dữ liệu đang xem, đổi vai trò; mỗi lần đăng nhập là một người dùng mới (để thử maker-checker). Quyền kiểm ở máy chủ, không chỉ ẩn nút.

| Vai trò | Được làm | Không được |
| --- | --- | --- |
| Chủ doanh nghiệp (mặc định) | Mọi thao tác trong tổ chức, phát hành báo cáo | Quản trị hệ số |
| Chuyên viên dữ liệu | Nhập, hoàn tác, xử lý ngoại lệ, tính, tạo báo cáo, gửi duyệt | Phát hành, sửa hồ sơ tổ chức |
| Chỉ xem | Xem mọi trang, hỏi trợ lý | Mọi lệnh ghi (403) |
| Quản trị hệ số | Tạo / duyệt / ngừng dùng hệ số; người duyệt phải khác người tạo | Phát hành báo cáo |

Vai trò **Quản trị hệ số** cần mã. Máy chủ chỉ giữ SHA-256 của mã trong biến `TESTER_ADMIN_CODE_SHA256` và so sánh thời gian hằng định; sai 5 lần trong 15 phút bị khóa; mỗi lần đăng nhập, kể cả sai, ghi vào audit. `scripts/run-local.sh` tự tạo một mã ngẫu nhiên ở `DATA_DIR/tester-admin-code.txt` (quyền 600) và in ra khi khởi động. Với Docker/k8s, tự tạo mã rồi đặt mã băm:

```bash
CODE=$(head -c 24 /dev/urandom | base64 | tr -d '/+=' | head -c 28); echo "Mã Admin: $CODE"
export TESTER_ADMIN_CODE_SHA256=$(printf %s "$CODE" | sha256sum | cut -d' ' -f1)
docker compose up -d --build
```

Bản chạy thật: đặt `TESTER_LOGIN=0` để tắt hẳn đăng nhập tester.

## Thử nhanh

Trang **Tổng quan → “Nạp mẫu và chấm luôn”**: một nhà xe hư cấu (6 xe diesel/điện/đầu kéo, 6 tháng chuyến, vận đơn, nhiên liệu, điện, GPS và vận chuyển thuê ngoài) được nhập qua đúng luồng import, ngoại lệ được xử lý bằng lý do mẫu, tính và tạo báo cáo v1. Kết quả: 3.941,7 kgCO2e, 34.696 tkm, 113,6 gCO2e/tkm, DQI 89,3.

Muốn xem hệ thống bắt lỗi thì chọn **“Chỉ nạp dữ liệu mẫu”**, rồi đi lần lượt: Nhập dữ liệu (dòng lỗi) → Chất lượng dữ liệu (3 ngoại lệ chặn tính) → Tính & báo cáo → Hồ sơ tài trợ xanh.

| Dòng cố ý sai trong bộ mẫu | Hệ thống làm | Ca nghiệm thu |
| --- | --- | --- |
| Biển số trùng | Chặn dòng, không ghi đè | GLP-001 |
| Hóa đơn HD-1002 nhập hai lần | Giữ một bản | GLP-005 |
| 1.000 L mua về bồn depot | Giữ ở depot, không chia đều cho xe | GLP-006 |
| Vận đơn ghi 4000 kg | Đổi 4 t qua ánh xạ tường minh, giữ giá trị gốc | GLP-007 |
| Chuyến 3 điểm giao | tkm theo khối lượng còn lại 9 → 5 → 2 t | GLP-008 |
| Chiều về rỗng | Leg rỗng vẫn có phát thải, gánh vào hàng của chuyến | GLP-009 |
| 400 L / 250 km | SUSPECT, chặn tính tới khi người duyệt; DQI “Hợp lý” giảm | GLP-027 |
| Xe chỉ có hóa đơn mua | Không coi là tiêu thụ; ngoại lệ, cho ước tính có nhãn ESTIMATED | mục 3.1 |
| Leg có hàng nhưng thiếu vận đơn | NEEDS_DATA; không lấy tải trọng thiết kế thay | mục 3.4 |
| Hàng hóa chất | Đánh dấu ngoài phạm vi | GLP-023 |
| Tồn đầu 80 + mua 500 − tồn cuối 130 | 450 L, Tier A | ví dụ 5 |

## Đã làm theo đặc tả

- **Bộ máy tính** (`glp/api/glp/emissions.py`): thư viện thuần, Decimal, Tier A/B/ước tính, tkm theo leg, cường độ N/A khi tkm = 0, phân bổ share of tkm (tổng luôn bằng tổng chuyến), chặn cộng trùng WTW + WTT, chặn khi thiếu hệ số. 6 ví dụ mục 3.2 khớp tới từng chữ số (xem trang **Phương pháp & hệ số**).
- **DQI dqi_v1** (`dqi.py`): 5 thành phần, trọng số theo kgCO2e, ngưỡng 80/60, có phiên bản.
- **Nhập dữ liệu** (`ingestion.py`): 7 template CSV/XLSX (thêm `gps_points` và `subcontracted_transport`), hoàn tác một lần nhập kèm lý do (xe đang được dùng thì không xóa được), kiểm định dạng, chặn macro và mẫu EICAR, ClamAV tùy chọn (`VIRUS_SCAN=clamd`), raw bất biến theo SHA-256, lỗi theo dòng tải về được, nhập lại cùng tệp không ghi trùng, giờ VN lưu UTC.
- **Đối soát và ngoại lệ** (`quality.py`): DATA_READY / NEEDS_DATA, ngoại lệ HIGH chặn tính, mọi xử lý bắt ghi lý do và có audit.
- **Run và báo cáo** (`reporting.py`): snapshot + snapshot_hash, chạy lại ra cùng result_hash; state machine khai báo cho import job, run, report; báo cáo DRAFT → REVIEW → PUBLISHED, đính chính tạo phiên bản mới, bản cũ SUPERSEDED; hệ số TEST chặn phát hành; xuất PDF/CSV kèm SHA-256, không có chữ “chứng nhận”, không có trung bình ngành.
- **Readiness Pack**: ZIP 8 phần + manifest SHA-256, đối chiếu QĐ 46/2026 Phụ lục I Mục B, không có kết luận tín dụng. **Kịch bản đội xe** chỉ tính từ input, có khoảng và nhãn kịch bản. **Improvement Plan** gắn tín hiệu dữ liệu.
- **Trợ lý**: tìm trong tài liệu công khai lấy từ đặc tả, trích nguồn, nhãn “bạn đang hỏi AI”, không nạp dữ liệu doanh nghiệp. **Tra cứu pháp lý**: văn bản dẫn chiếu kèm gate và các điểm “chưa xác minh” của mục 9.3.
- **GPS** (adapter FILE_IMPORT): gán thiết bị cho xe, loại điểm trùng và tọa độ 0,0, bỏ điểm nhảy vô lý (trên 150 km/h), tính km GPS để đối soát km khai báo; lệch trên 15% thành ngoại lệ. GPS không thay km trong phép tính; giao diện không hiển thị tọa độ.
- **Thuê ngoài**: tkm = km × tấn, phát thải theo cường độ nhà thầu cung cấp; báo cáo tách riêng, không cộng vào tổng đội xe; thiếu cường độ thì chỉ báo tkm.
- **Vai trò và quản trị hệ số**: 4 vai trò kiểm ở máy chủ; Factor Registry maker-checker (khác người, đúng đơn vị, chỉ WTW); có hệ số thật đã duyệt thì báo cáo phát hành được.
- **Audit**: chỉ ghi thêm, chuỗi hash, ghi người thực hiện (vai trò#phiên).
- **Giao diện**: thanh bên thu gọn thành dải biểu tượng (nhớ trạng thái), trên điện thoại là ngăn kéo; đã kiểm không có chữ chồng hay cuộn ngang ở 12 trang × 8 bề rộng (390–1440 px).

## Chưa làm (cố ý, theo yêu cầu hoặc theo gate của đặc tả)

Đăng nhập thật (email/SSO, MFA, Keycloak) và đủ 9 vai trò; thanh toán PayOS và hóa đơn điện tử (bước 9); kết nối API GPS vendor (bước 10, chờ tài liệu API); chia sẻ cho ngân hàng (D-08); Postgres/PostGIS/RLS, Celery, MinIO (bản demo dùng SQLite và xử lý đồng bộ); giá trị hệ số thật (cần gate L2; công cụ maker-checker đã có). Tới khi có hệ số thật đã duyệt, số liệu dùng hệ số **TEST / ILLUSTRATIVE ONLY**.

## Kiểm thử

```bash
cd glp/api && .venv/bin/python -m pytest -q
```

30 kiểm thử: phân quyền và đăng nhập tester (mã băm, khóa sau 5 lần sai), maker-checker hệ số tới phát hành, hoàn tác lần nhập, đối soát GPS và thuê ngoài; 6 ví dụ chuẩn và các ca GLP-008/010/011/012 trên bộ máy tính, thuộc tính DQI (Hypothesis), và luồng nhập → ngoại lệ → tính → báo cáo → đính chính → Readiness Pack với các ca GLP-001, 005, 006, 007, 009, 014, 021, 022, 023, 024, 027.
