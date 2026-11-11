"""Hàng việc chạy nền lưu trong cơ sở dữ liệu. Việc lỗi được thử lại; chạy được trong tiến trình API
(mặc định khi phát triển) hoặc ở tiến trình riêng: `python -m app.jobs`.
Giao diện enqueue/handler giữ nguyên khi sau này đổi sang Redis + Celery."""
import threading
import time
import traceback

from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import SessionLocal
from .models import Assessment, Job, now

MAX_ATTEMPTS = 3
_wake = threading.Event()


def enqueue(db: Session, kind: str, **payload) -> Job:
    job = Job(kind=kind, payload=payload)
    db.add(job)
    db.flush()
    _wake.set()
    return job


def _handle(db: Session, job: Job) -> None:
    from . import checks

    a = db.get(Assessment, job.payload["assessment_id"])
    if not a:
        return
    if job.kind == "basic_check":
        checks.run_basic(db, a)
    elif job.kind == "deep_check":
        checks.run_deep(db, a)
    else:
        raise ValueError(f"unknown job kind {job.kind}")


def run_pending(limit: int = 20) -> int:
    """Chạy các việc đang chờ. Trả số việc đã xử lý."""
    done = 0
    for _ in range(limit):
        with SessionLocal() as db:
            job = db.scalar(select(Job).where(Job.status == "queued").order_by(Job.id).limit(1))
            if not job:
                return done
            job.status, job.attempts = "running", job.attempts + 1
            db.commit()
            try:
                _handle(db, job)
                job.status, job.finished_at = "done", now()
            except Exception:
                db.rollback()
                job = db.get(Job, job.id)
                job.error = traceback.format_exc()[-2000:]
                job.status = "queued" if job.attempts < MAX_ATTEMPTS else "failed"
                if job.status == "failed":
                    a = db.get(Assessment, job.payload.get("assessment_id", 0))
                    if a:
                        a.progress = {"kind": job.kind, "failed": True}
            db.commit()
            done += 1
    return done


def loop(stop: threading.Event | None = None) -> None:
    while not (stop and stop.is_set()):
        try:
            run_pending()
        except Exception:
            traceback.print_exc()
        _wake.wait(timeout=1.0)
        _wake.clear()


def start_inline_worker() -> threading.Event:
    stop = threading.Event()
    threading.Thread(target=loop, args=(stop,), daemon=True, name="esg-worker").start()
    return stop


if __name__ == "__main__":
    print("Tiến trình nền đang chạy. Ctrl+C để dừng.")
    try:
        while True:
            run_pending()
            time.sleep(1)
    except KeyboardInterrupt:
        pass
