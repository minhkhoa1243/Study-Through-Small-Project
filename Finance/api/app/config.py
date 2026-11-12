"""Cấu hình đọc từ biến môi trường. Mặc định là chế độ phát triển: SQLite, kho tệp trên đĩa,
đăng nhập thử và cổng thanh toán mô phỏng. Đổi sang hạ tầng thật chỉ bằng biến môi trường."""
import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_env_file() -> None:
    f = BASE_DIR / ".env"
    if not f.exists():
        return
    for line in f.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"'))


_load_env_file()


class Settings:
    data_dir = Path(os.getenv("DATA_DIR", BASE_DIR / "data"))
    database_url = os.getenv("DATABASE_URL", "")
    secret_key = os.getenv("SECRET_KEY", "dev-secret-change-me")
    web_url = os.getenv("WEB_URL", "http://localhost:3000")

    google_client_id = os.getenv("GOOGLE_CLIENT_ID", "")
    google_client_secret = os.getenv("GOOGLE_CLIENT_SECRET", "")
    # Đăng nhập thử chỉ bật khi chưa cấu hình Google, hoặc khi bật tường minh.
    dev_login = os.getenv("DEV_LOGIN", "") == "1" or not os.getenv("GOOGLE_CLIENT_ID")
    admin_emails = {e.strip().lower() for e in os.getenv("ADMIN_EMAILS", "admin@example.com").split(",") if e.strip()}

    session_idle_minutes = int(os.getenv("SESSION_IDLE_MINUTES", "30"))
    cookie_secure = os.getenv("COOKIE_SECURE", "0") == "1"

    payment_provider = os.getenv("PAYMENT_PROVIDER", "mock")
    payment_webhook_secret = os.getenv("PAYMENT_WEBHOOK_SECRET", "dev-webhook-secret")
    bank_account = os.getenv("BANK_ACCOUNT", "0000000000")
    bank_name = os.getenv("BANK_NAME", "Ngân hàng mẫu")
    bank_holder = os.getenv("BANK_HOLDER", "CONG TY NEN TANG ESG")
    # Bên bán (seller of record) của mọi dịch vụ, kể cả thẩm tra: nhận tiền vào tài khoản của mình và xuất hoá đơn.
    platform_legal_name = os.getenv("PLATFORM_LEGAL_NAME", "Pháp nhân vận hành nền tảng (chưa cấu hình PLATFORM_LEGAL_NAME)")
    platform_tax_code = os.getenv("PLATFORM_TAX_CODE", "")

    llm_provider = os.getenv("LLM_PROVIDER", "anthropic" if os.getenv("ANTHROPIC_API_KEY") else "rules")
    llm_model = os.getenv("LLM_MODEL", "claude-sonnet-5-5")

    smtp_host = os.getenv("SMTP_HOST", "")
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    smtp_user = os.getenv("SMTP_USER", "")
    smtp_password = os.getenv("SMTP_PASSWORD", "")
    mail_from = os.getenv("MAIL_FROM", "no-reply@example.com")

    max_file_mb = 50
    max_assessment_mb = 500
    allowed_ext = {".pdf", ".jpg", ".jpeg", ".png", ".docx", ".xlsx", ".zip"}
    inline_worker = os.getenv("INLINE_WORKER", "1") == "1"

    def __init__(self) -> None:
        self.data_dir = Path(self.data_dir)
        self.data_dir.mkdir(parents=True, exist_ok=True)
        if not self.database_url:
            self.database_url = f"sqlite:///{self.data_dir / 'esg.db'}"


settings = Settings()
