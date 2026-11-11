"""Luồng J: hỏi trợ lý ESG. Tách dữ liệu theo quyền: chỉ dùng hồ sơ mà người hỏi được xem."""
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from . import assistant
from .core import audit, current_user, readable_assessment
from .db import get_db
from .models import ChatMessage, User

router = APIRouter(prefix="/api/assistant")


def _msg(m: ChatMessage) -> dict:
    return {"id": m.id, "role": m.role, "content": m.content, "sources": m.sources, "rating": m.rating, "at": m.at.isoformat()}


class AskIn(BaseModel):
    question: str = Field(min_length=2, max_length=1000)
    assessment_id: int | None = None


@router.post("/ask")
def ask(body: AskIn, request: Request, user: User = Depends(current_user), db: Session = Depends(get_db)):
    a = readable_assessment(db, user, body.assessment_id) if body.assessment_id else None
    out = assistant.answer(db, body.question.strip(), a)
    q = ChatMessage(user_id=user.id, assessment_id=a.id if a else None, role="user", content=body.question.strip())
    r = ChatMessage(user_id=user.id, assessment_id=a.id if a else None, role="assistant", content=out["content"], sources=out["sources"])
    db.add_all([q, r])
    # Ghi nhật ký câu hỏi và nguồn đã dùng để kiểm tra lại khi có khiếu nại.
    audit(db, request, user, "assistant_ask", str(a.id) if a else "", sources=[s["label"] for s in out["sources"]], grounded=out["grounded"])
    db.commit()
    return {"question": _msg(q), "answer": {**_msg(r), "grounded": out["grounded"]}}


@router.get("/history")
def history(assessment_id: int | None = None, user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = select(ChatMessage).where(ChatMessage.user_id == user.id)
    q = q.where(ChatMessage.assessment_id == assessment_id) if assessment_id else q.where(ChatMessage.assessment_id.is_(None))
    return [_msg(m) for m in db.scalars(q.order_by(ChatMessage.id.desc()).limit(60))][::-1]


@router.delete("/history")
def clear_history(assessment_id: int | None = None, user: User = Depends(current_user), db: Session = Depends(get_db)):
    q = delete(ChatMessage).where(ChatMessage.user_id == user.id)
    db.execute(q.where(ChatMessage.assessment_id == assessment_id) if assessment_id else q.where(ChatMessage.assessment_id.is_(None)))
    db.commit()
    return {"ok": True}


class RateIn(BaseModel):
    rating: str = Field(pattern="^(up|down)$")


@router.post("/messages/{mid}/rate")
def rate(mid: int, body: RateIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    m = db.get(ChatMessage, mid)
    if not m or m.user_id != user.id or m.role != "assistant":
        raise HTTPException(404, "not_found")
    m.rating, m.reviewed = body.rating, False  # câu 'Chưa đúng' vào hàng chờ rà soát của quản trị
    db.commit()
    return _msg(m)
