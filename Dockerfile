# Image cho backend (gồm cả module ai/ và data/semantic_layer.yaml).
# Render / Railway: chọn Dockerfile này, đặt biến môi trường giống .env trên trang quản trị.
FROM python:3.12-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY ai ./ai
COPY backend ./backend
COPY data ./data

EXPOSE 8000
CMD ["sh", "-c", "uvicorn backend.app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
