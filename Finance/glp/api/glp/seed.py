"""Factor Registry khởi đầu. Hệ số TEST lấy từ ví dụ trong đặc tả (mục 3.2), bị chặn khỏi báo cáo phát hành.
Hệ số lưới điện 2022 là ứng viên chính thức (G1), để ở trạng thái DRAFT chờ maker-checker — chưa dùng để tính."""
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import EmissionFactor

FACTORS = [
    dict(code="TEST-DIESEL", version=1, energy="DIESEL", value="3.00", unit="kgCO2e/L", boundary="WTW", valid_from=date(2020, 1, 1),
         source="Số minh họa, đặc tả GLP v1.1 mục 3.2", license="Chỉ dùng kiểm thử", is_test=True, status="APPROVED",
         created_by="system", approved_by="method-owner (demo)"),
    dict(code="TEST-ELECTRICITY", version=1, energy="ELECTRICITY", value="0.65", unit="kgCO2e/kWh", boundary="WTW", valid_from=date(2020, 1, 1),
         source="Số minh họa, đặc tả GLP v1.1 mục 3.2", license="Chỉ dùng kiểm thử", is_test=True, status="APPROVED",
         created_by="system", approved_by="method-owner (demo)"),
    dict(code="VN-GRID-2022", version=1, energy="ELECTRICITY", value="0.6766", unit="kgCO2/kWh", boundary="CHƯA PHÂN LOẠI", gas_coverage="CO2",
         valid_from=date(2022, 1, 1), valid_to=date(2022, 12, 31),
         source="Hệ số phát thải lưới điện Việt Nam năm 2022 do Cục Biến đổi khí hậu công bố (0,6766 tCO2/MWh) — theo đặc tả v1.1 G1",
         license="Văn bản công khai; cần đối chiếu bản gốc", is_test=False, status="DRAFT", created_by="data-lead (demo)"),
]


def seed(db: Session) -> None:
    for f in FACTORS:
        if not db.scalar(select(EmissionFactor.id).where(EmissionFactor.code == f["code"], EmissionFactor.version == f["version"])):
            db.add(EmissionFactor(**f))
    db.commit()
