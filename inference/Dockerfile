# GrowSmart inference API (Flask + PyTorch, CPU only).
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    MPLCONFIGDIR=/tmp/matplotlib

WORKDIR /app

# Current pip (the base image's 25.0.1 has known vulnerabilities), then CPU-only PyTorch (the default Linux build
# bundles several GB of CUDA libraries the models don't need), then the rest. requirements.txt pins the same torch
# version, so pip keeps this one.
COPY requirements.txt .
RUN pip install --upgrade pip==26.3 \
 && pip install --index-url https://download.pytorch.org/whl/cpu torch==2.14.1 \
 && pip install -r requirements.txt

COPY . .

# Run as an unprivileged user, not root. It gets a home folder because gunicorn keeps its control socket there.
RUN useradd --system --create-home --uid 10001 growsmart
USER 10001

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:4000/health', timeout=4)" || exit 1

# gunicorn instead of Flask's development server. One worker (each worker loads all models) with threads.
# Set GROWSMART_ALLOWED_ORIGINS to the web app's address, e.g. -e GROWSMART_ALLOWED_ORIGINS=https://growsmart.example.org
CMD ["gunicorn", "--bind", "0.0.0.0:4000", "--workers", "1", "--threads", "4", "--timeout", "120", "wsgi:application"]
