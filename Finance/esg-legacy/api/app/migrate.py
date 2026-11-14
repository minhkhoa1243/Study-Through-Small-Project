"""Bổ sung cột mới vào bảng đã có khi chạy bằng SQLite (môi trường phát triển).
create_all chỉ tạo bảng mới, không thêm cột; khi chạy PostgreSQL thật thì dùng Alembic thay cho tệp này."""
from sqlalchemy import inspect, text

from .db import Base, engine


def add_missing_columns() -> list[str]:
    if engine.dialect.name != "sqlite":
        return []
    added = []
    insp = inspect(engine)
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if not insp.has_table(table.name):
                continue
            have = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in have:
                    continue
                ddl = col.type.compile(dialect=engine.dialect)
                conn.execute(text(f'ALTER TABLE "{table.name}" ADD COLUMN "{col.name}" {ddl}'))
                added.append(f"{table.name}.{col.name}")
    return added
