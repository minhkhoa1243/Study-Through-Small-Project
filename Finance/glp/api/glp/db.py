from sqlalchemy import String, create_engine, event
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import settings

_sqlite = settings.database_url.startswith("sqlite")


@compiles(String, "postgresql")
def _pg_varchar(type_, compiler, **kw):
    """SQLite không giới hạn độ dài chuỗi; để Postgres cư xử giống vậy (tránh lỗi 500 khi dữ liệu nhập dài hơn khai báo)."""
    return "VARCHAR"
engine = create_engine(settings.database_url, connect_args={"check_same_thread": False, "timeout": 30} if _sqlite else {}, pool_pre_ping=True)

if _sqlite:
    @event.listens_for(engine, "connect")
    def _pragma(conn, _):
        cur = conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA busy_timeout=30000")
        cur.close()

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def migrate() -> None:
    """Thêm cột mới cho CSDL SQLite có từ phiên bản trước (create_all không sửa bảng đã có). Postgres dùng Alembic khi chạy thật."""
    if not _sqlite:
        return
    from sqlalchemy import inspect, text

    insp = inspect(engine)
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if not insp.has_table(table.name):
                continue
            have = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in have:
                    continue
                default = col.default.arg if col.default is not None and not callable(col.default.arg) else None
                lit = "NULL" if default is None else (str(int(default)) if isinstance(default, bool) else repr(str(default)) if isinstance(default, str) else str(default))
                conn.execute(text(f'ALTER TABLE {table.name} ADD COLUMN {col.name} {col.type.compile(engine.dialect)} DEFAULT {lit}'))
