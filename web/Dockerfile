# GrowSmart web pages (static files). TLS is expected at Nemours' web server / reverse proxy in front of this;
# to serve HTTPS directly, mount a certificate and set GROWSMART_TLS_CERT / GROWSMART_TLS_KEY.
# Python 3.8 (used before) is end-of-life and no longer gets security fixes.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    GROWSMART_HOST=0.0.0.0 \
    PORT=8000

WORKDIR /app
# The server uses only the standard library; upgrade the base image's pip (25.0.1 has known vulnerabilities).
RUN pip install --no-cache-dir --upgrade pip==26.3
COPY . .

# Run as an unprivileged user, not root.
RUN useradd --system --no-create-home --uid 10001 growsmart
USER 10001

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/launch.html', timeout=4)" || exit 1

ENTRYPOINT ["python", "./main.py"]
