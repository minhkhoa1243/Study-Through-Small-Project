"""Lớp trung gian gọi mô hình ngôn ngữ. Mặc định 'rules': không gọi mô hình nào, trợ lý trả lời bằng trích đoạn.
Đổi nhà cung cấp chỉ sửa tệp này; nghiệp vụ không biết đang dùng mô hình nào."""
from .config import settings


def grounded_answer(question: str, passages: list[dict], lang: str) -> str | None:
    """Trả câu trả lời bám theo các đoạn đã truy xuất, hoặc None để dùng cách trích đoạn."""
    if settings.llm_provider == "rules":
        return None
    try:
        from . import llm_anthropic

        return llm_anthropic.grounded_answer(question, passages, lang)
    except Exception as e:  # mô hình lỗi thì vẫn trả lời bằng trích đoạn
        print(f"[llm] lỗi, dùng trích đoạn: {e}")
        return None
