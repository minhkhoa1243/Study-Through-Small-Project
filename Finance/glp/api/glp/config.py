"""Cấu hình đọc từ biến môi trường."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings:
    def __init__(self) -> None:
        self.data_dir = Path(os.getenv("DATA_DIR", BASE_DIR / "data"))
        self.data_dir.mkdir(parents=True, exist_ok=True)
        url = os.getenv("DATABASE_URL", "") or f"sqlite:///{self.data_dir / 'glp.db'}"
        # Render/Railway/Heroku cấp dạng postgres:// hoặc postgresql://; dùng driver psycopg 3.
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                url = "postgresql+psycopg://" + url[len(prefix):]
        self.database_url = url
        self.static_dir = os.getenv("STATIC_DIR", "")
        self.cookie_secure = os.getenv("COOKIE_SECURE", "0") == "1"
        self.session_days = int(os.getenv("SESSION_DAYS", "7"))
        self.max_upload_mb = int(os.getenv("MAX_UPLOAD_MB", "5"))
        # Đăng nhập nhanh cho tester. TESTER_LOGIN=0 tắt hẳn (bản chạy thật).
        self.tester_login = os.getenv("TESTER_LOGIN", "1") == "1"
        # Chỉ lưu SHA-256 (hex) của mã admin; mã gốc phát riêng cho tester. Không đặt thì không vào được quyền Admin.
        self.tester_admin_code_sha256 = os.getenv("TESTER_ADMIN_CODE_SHA256", "").strip().lower()


settings = Settings()
