FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app/backend:/app

RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr \
    tesseract-ocr-eng \
    tesseract-ocr-hin \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY backend/requirements.txt /app/backend/requirements.txt
COPY ml/requirements.txt /app/ml/requirements.txt
RUN pip install --no-cache-dir -r /app/backend/requirements.txt -r /app/ml/requirements.txt \
    && groupadd --system app && useradd --system --gid app --home-dir /app app \
    && mkdir -p /app/var/uploads /app/models \
    && chown -R app:app /app

COPY backend /app/backend
COPY ml /app/ml
COPY db /app/db
USER app
WORKDIR /app/backend
EXPOSE 8000
