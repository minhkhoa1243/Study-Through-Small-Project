# Nền tảng thẩm định ESG cho tín dụng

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

32 kiểm thử đi trọn luồng A đến H phía máy chủ: công thức điểm và ngưỡng, quy tắc kết luận, thanh toán (chữ ký sai, số tiền sai, thông báo trùng), hoàn phí theo mốc ngày, phân quyền giữa các tài khoản, khoá sửa khi thẩm tra, mã hồ sơ (người nhận phải xác thực qua email, mặc định chỉ bản tóm tắt, sai nhiều lần, hết hạn, thu hồi, sửa tệp trong bản chụp), chuyên viên phải đồng ý hợp đồng cộng tác, trợ lý (kèm nguồn, từ chối khi không có căn cứ).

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
