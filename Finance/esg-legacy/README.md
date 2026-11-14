# Chấm điểm ESG cho doanh nghiệp

> **Đang chạy ở chế độ gọn (`SIMPLE_MODE=1`, mặc định).** Chỉ còn bốn phần: (1) tải tài liệu và chấm điểm, (2) trợ lý ESG cơ bản,
> (3) tra cứu văn bản pháp lý đã tổng hợp, (4) đóng gói một container để ai có link cũng dùng được.
> Đăng nhập, thanh toán, đặt lịch và thẩm tra chuyên viên, mã hồ sơ cho ngân hàng, danh bạ ngân hàng và trang quản trị **tạm ngắt**
> (mã vẫn còn, xem mục "Bật lại bản đầy đủ" ở cuối phần này).

## Chế độ gọn

| Trang | Đường dẫn | Làm gì |
| --- | --- | --- |
| Chấm điểm hồ sơ | `/` | Nhập tên, mã số thuế, ngành, quy mô → tải tài liệu → **Chấm điểm**: điểm 0–100, đủ/chưa đủ điều kiện, lý do và trích dẫn từng tiêu chí, việc nên làm trước. Khung **Dữ liệu mẫu** nhập tự động một trong ba kịch bản và chấm luôn: còn thiếu (72 điểm), đã bổ sung (87), đủ điều kiện (100); tải được bộ tài liệu .zip; nút **Điền thông tin mẫu** trong form doanh nghiệp. |
| Tra cứu pháp lý | `/legal` | 16 văn bản tóm tắt theo mục (Luật BVMT 2020, Bộ luật Lao động 2019, Luật BHXH 2024, Luật PCCC 2024, Luật Doanh nghiệp, Luật Quản lý thuế, NĐ 80/2021, QĐ 46/2026…), tìm có dấu hoặc không dấu, và bảng 35 tiêu chí kèm căn cứ. |
| Trợ lý ESG | `/assistant` và nút nổi ở mọi trang | Tìm đoạn liên quan nhất (BM25) trong kho văn bản và kết quả hồ sơ, trả lời kèm nguồn; không có căn cứ thì nói không biết. Chưa dùng mô hình ngôn ngữ. |

- **Không đăng nhập.** Lần đầu vào trang, máy chủ cấp một tài khoản khách ẩn danh qua cookie HttpOnly (giữ 7 ngày). Mỗi trình duyệt chỉ thấy hồ sơ của mình.
- **Không phải chọn tiêu chí tự nguyện trước.** Hệ thống xét mọi tiêu chí tự nguyện và tính những tiêu chí có tài liệu nộp kèm.
- Giới hạn bản công khai: 20 MB mỗi tệp, 100 MB mỗi hồ sơ (`MAX_FILE_MB`, `MAX_ASSESSMENT_MB`).
- Văn bản pháp lý là **bản tóm tắt** do nền tảng biên soạn, chưa đối chiếu Công báo; trang và câu trả lời đều ghi rõ điều này.

### Chạy nhanh trên máy (không cần Docker)

```bash
cd api && uv sync && cd ../web && npm install && cd ..
PORT=8080 bash scripts/run-local.sh      # build giao diện tĩnh rồi chạy web + API ở http://localhost:8080
```

### Docker

```bash
docker compose up -d --build             # http://localhost:8080, dữ liệu nằm trong volume esg-data
# hoặc
docker build -t esg-app . && docker run -p 8080:8000 -v esg-data:/data esg-app
```

Nếu báo `permission denied ... docker.sock`: `sudo usermod -aG docker $USER`, đăng xuất rồi đăng nhập lại (hoặc `newgrp docker`).

### Kubernetes / minikube

```bash
minikube start
docker build -t esg-app:latest . && minikube image load esg-app:latest
kubectl apply -f k8s/esg.yaml
minikube service esg --url               # in ra địa chỉ truy cập (NodePort 30080)
```

SQLite nên chỉ chạy 1 bản sao; muốn nhiều bản sao thì đặt `DATABASE_URL` sang PostgreSQL.

### Đường link công khai cho mọi người

**Cách nhanh nhất, không cần tài khoản** — Cloudflare Quick Tunnel trỏ vào app đang chạy trên máy bạn:

```bash
bash scripts/public-link.sh                                  # app ở cổng 8080
TARGET=http://$(minikube ip):30080 bash scripts/public-link.sh   # app trên minikube
```

Lệnh in ra một link `https://….trycloudflare.com`, gửi link đó là ai cũng mở được. Link đổi mỗi lần chạy lại và chỉ sống khi máy và lệnh còn chạy.

**Link cố định** — đưa đúng `Dockerfile` này lên một dịch vụ chạy container (Render, Railway, Fly.io, Google Cloud Run…):
chọn repo, thư mục gốc `Finance`, kiểu Docker, cổng lấy từ biến `PORT` (image đã tự đọc), health check `/api/health`,
gắn một ổ đĩa vào `/data` nếu muốn giữ dữ liệu qua các lần khởi động lại.

### Bật lại bản đầy đủ

- Máy chủ: đặt `SIMPLE_MODE=0` (bật lại đăng nhập thử, thẩm tra, quản trị, mã hồ sơ, webhook thanh toán).
- Giao diện: các trang cũ nằm nguyên trong `web/src/app/_disabled/` (thư mục bắt đầu bằng `_` không thành route).
  Chuyển chúng ra lại `web/src/app/`, bỏ `app/page.tsx`, `app/legal`, `app/assistant` mới, và bọc lại `<SessionProvider>` trong `components/Providers.tsx`.
  Chạy dev bằng `scripts/dev-api.sh` + `scripts/dev-web.sh` như bên dưới.

---

# Bản đầy đủ (đang tạm ngắt): nền tảng thẩm định ESG cho tín dụng

Web app xây theo `Đặc tả.md` và `Kế hoạch xây dựng.md`: doanh nghiệp tải hồ sơ, được chấm theo khung ESG Việt Nam, đặt lịch chuyên viên thẩm tra, rồi gửi một mã hồ sơ cho ngân hàng.

| Phần | Thư mục | Công nghệ |
| --- | --- | --- |
| Giao diện web, song ngữ Việt và Anh | `web/` | Next.js 16, React 19, Tailwind CSS 4 |
| Dịch vụ lõi và tiến trình nền | `api/` | Python, FastAPI, SQLAlchemy, PyMuPDF, WeasyPrint |
| Bộ hồ sơ mẫu để demo | `samples/` | 18 PDF hồ sơ chính và 3 PDF bổ sung, sinh bởi `python -m app.samples` |

## Chạy trên máy

Lần đầu:

```bash
cd api && uv sync && cd ../web && npm install && cd ..
```

Mở hai cửa sổ dòng lệnh:

```bash
bash scripts/dev-api.sh
```

```bash
bash scripts/dev-web.sh
```

Mở http://localhost:3000.

## Chạy thử mọi vai trò bằng một cú bấm

Khi chưa cấu hình Google, trang đăng nhập có khối **Vào nhanh để chạy thử** với ba nút:

- **Quản trị**: dashboard, bộ tiêu chí có phiên bản, kho tri thức, danh bạ ngân hàng, duyệt chuyên viên, lịch và hoàn tiền, phí và trọng số, rà soát trợ lý, nhật ký.
- **Doanh nghiệp mẫu**: có sẵn hồ sơ Công ty TNHH Ví Dụ, 9 tiêu chí tự nguyện đã chọn và 18 tài liệu mẫu đã tải lên; bấm "Bắt đầu kiểm tra" là chạy được ngay.
- **Chuyên viên mẫu**: đã được duyệt, có 40 ngày làm việc rảnh, nhận hồ sơ khi doanh nghiệp đặt lịch.

Sau khi vào, nút **⇄ Đổi vai trò** trên đầu mọi trang cho chuyển qua lại. Theo Đặc tả, quản trị không đọc được nội dung hồ sơ doanh nghiệp, nên muốn xem hồ sơ thì chuyển sang vai trò doanh nghiệp hoặc chuyên viên.

Phần vào nhanh và đăng nhập bằng email chỉ bật khi chưa đặt `GOOGLE_CLIENT_ID` (hoặc khi đặt `DEV_LOGIN=1`). Khi cấu hình Google thật, chúng tự tắt.

## Kịch bản demo gợi ý

1. Vào **Doanh nghiệp mẫu** → Tải tài liệu → **Bắt đầu kiểm tra**: 18 đủ, 2 thiếu (PCCC, quy tắc ứng xử).
2. Kết quả → **Chạy kiểm tra chuyên sâu** → **Mô phỏng chuyển khoản thành công**: 72 điểm, chưa đủ điều kiện, bắt buộc 9/11, tự nguyện 7/12; giấy phép môi trường hết hạn, bản kiểm kê khí nhà kính là bản quét nên "Cần người xem".
3. Tải 3 tệp trong `samples/bo-sung/` → chạy lại chuyên sâu: bắt buộc 11/11, 87 điểm, vẫn chưa đủ vì tự nguyện mới đạt 8/12.
4. **Thẩm tra** → Tìm lịch → Đặt lịch và thanh toán → chuyển sang **Chuyên viên mẫu** → khai báo xung đột lợi ích → kết luận từng mục → ký biên bản kèm cam kết.
5. Về doanh nghiệp → **Mã hồ sơ** → nhập email người nhận → phát hành → mở trang tra cứu `/lookup` như ngân hàng: nhập mã và đúng email đó, nhập mã xác thực (ở chế độ chạy thử, mã hiện ngay trên trang và có trong `api/data/outbox/`), rồi xem và tải bộ `.zip` kèm bảng kê mã băm. Mặc định chỉ có bản tóm tắt; tài liệu gốc chỉ kèm khi doanh nghiệp chọn.
6. Chuyển sang **Quản trị** → dashboard có số liệu của các bước trên.

## Kiểm thử

```bash
cd api && .venv/bin/python -m pytest -q
```

41 kiểm thử: 9 cho chế độ gọn (`tests/test_simple.py`: khách ẩn danh tách biệt, chấm không qua thanh toán, ba kịch bản dữ liệu mẫu, tra cứu pháp lý, trợ lý) và 32 đi trọn luồng A đến H phía máy chủ: công thức điểm và ngưỡng, quy tắc kết luận, thanh toán (chữ ký sai, số tiền sai, thông báo trùng), hoàn phí theo mốc ngày, phân quyền giữa các tài khoản, khoá sửa khi thẩm tra, mã hồ sơ (người nhận phải xác thực qua email, mặc định chỉ bản tóm tắt, sai nhiều lần, hết hạn, thu hồi, sửa tệp trong bản chụp), chuyên viên phải đồng ý hợp đồng cộng tác, trợ lý (kèm nguồn, từ chối khi không có căn cứ).

## Phần đang là mô phỏng hoặc dữ liệu mẫu

| Phần | Hiện tại | Khi chạy thật |
| --- | --- | --- |
| Đăng nhập | Vào nhanh và email thử | Đặt `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Cơ sở dữ liệu | SQLite trong `api/data/` | Đặt `DATABASE_URL` sang PostgreSQL |
| Thanh toán | Cổng mô phỏng, webhook có chữ ký HMAC | Viết `parse_webhook()` cho payOS hoặc SePay, đặt `PAYMENT_PROVIDER` |
| AI chấm | Quy tắc từ khoá, trích xuất trường và kiểm tra chéo bằng mã | Thêm OCR cho bản quét; lớp `app/llm.py` để gắn mô hình |
| Trợ lý | Tìm theo BM25 trên kho tri thức, trả lời bằng trích đoạn kèm nguồn | `LLM_PROVIDER` để mô hình viết câu trả lời; pgvector khi kho lớn |
| Email (gồm mã xác thực cho người nhận hồ sơ) | Ghi vào `api/data/outbox/`; mã xác thực còn hiện trên trang tra cứu | Đặt `SMTP_HOST` và tài khoản; khi tắt chế độ chạy thử, mã chỉ gửi qua email |
| Bên bán dịch vụ | Tên pháp nhân mẫu | Đặt `PLATFORM_LEGAL_NAME`, `PLATFORM_TAX_CODE`: in trên biên nhận và biên bản thẩm tra |
| Bộ tiêu chí | 35 tiêu chí mẫu dựng từ ví dụ trong Đặc tả | Nhập Phụ lục VI chính thức qua Quản trị → Bộ tiêu chí → CSV |
| Danh bạ ngân hàng | 4 ngân hàng hư cấu | Quản trị nhập thông tin đã công bố |
| Mức phí, tỷ lệ hoàn sớm | 500.000 đ, 5 và 12 triệu đ, 80% | Quản trị → Phí và trọng số |
