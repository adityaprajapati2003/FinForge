from celery import Celery

from app.core.config import settings

celery_app = Celery("fundability", broker=settings.redis_url or "redis://redis:6379/0", include=["app.workers.tasks"])
celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    worker_prefetch_multiplier=1,
    broker_transport_options={"visibility_timeout": 900},
)
