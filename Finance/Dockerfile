# Green Logistics Platform — một image gồm giao diện (Next.js xuất tĩnh) và API (FastAPI), chạy ở một cổng.
#   docker build -t glp-app .
#   docker run -p 8080:8000 -v glp-data:/data glp-app        -> http://localhost:8080

FROM node:22-alpine AS web
WORKDIR /web
COPY glp/web/package.json glp/web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY glp/web/ ./
ENV STATIC_EXPORT=1 NEXT_TELEMETRY_DISABLED=1
RUN npx next build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
# WeasyPrint (báo cáo PDF) cần Pango; DejaVu để hiển thị tiếng Việt.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir uv==0.13.5
WORKDIR /app
COPY glp/api/pyproject.toml glp/api/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY glp/api/glp ./glp
COPY --from=web /web/out ./static
RUN useradd --uid 1000 --create-home app && mkdir -p /data && chown app:app /data
USER app
ENV PATH=/app/.venv/bin:$PATH STATIC_DIR=/app/static DATA_DIR=/data
VOLUME /data
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD python -c "import urllib.request,os;urllib.request.urlopen(f'http://127.0.0.1:{os.getenv(\"PORT\",\"8000\")}/api/v1/health',timeout=4)"
# PORT do Render, Railway, Fly, Cloud Run... đặt sẵn; chạy trên máy thì mặc định 8000.
CMD ["sh", "-c", "exec uvicorn glp.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips '*'"]
